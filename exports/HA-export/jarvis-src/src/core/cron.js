import cron from 'node-cron';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { getLogger } from './logger.js';
import { getDB } from './db.js';
import { execute } from './executor.js';
import { getSkill } from './intent-router.js';
import { getTools } from './tool-masking.js';
import { archivalDecay, recallGetUnprocessed, recallMarkProcessed, recallSave } from './memory.js';
import { rotateLogs } from './logger.js';
import { checkSoftLimit } from './token-tracker.js';
import { generatePDF } from './pdf.js';
import { registerMedia } from './media.js';
import { statSync } from 'node:fs';

const log = getLogger('cron');
const CONFIG_PATH = resolve(process.cwd(), 'config', 'cron-config.json');

let appConfig = {};
let cronConfig = {};
let activeJobs = new Map(); // name → { task, lastRun, lastStatus }
let telegramSend = null;

// ─── Built-in handlers (system jobs) ───

const SYSTEM_HANDLERS = {
  memory_librarian: runMemoryLibrarian,
  db_backup: runDbBackup,
  log_rotation: runLogRotation,
  health_report: runHealthReport,
};

// ─── Config I/O ───

function loadCronConfig() {
  try {
    cronConfig = JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
  } catch (err) {
    log.error('cron-config.json nicht lesbar', { error: err.message });
    cronConfig = {};
  }
  return cronConfig;
}

function saveCronConfig() {
  writeFileSync(CONFIG_PATH, JSON.stringify(cronConfig, null, 2) + '\n', 'utf-8');
}

// ─── Init ───

export function initCron(cfg, sendTelegramFn) {
  appConfig = cfg;
  telegramSend = sendTelegramFn;

  loadCronConfig();
  registerAll();
}

function registerAll() {
  // Stop all existing
  for (const [name, job] of activeJobs) {
    job.task.stop();
  }
  activeJobs.clear();

  for (const [name, def] of Object.entries(cronConfig)) {
    if (!def.enabled) continue;
    registerJob(name, def);
  }

  log.info(`${activeJobs.size} Cron-Jobs registriert`, { names: [...activeJobs.keys()] });
}

function registerJob(name, def) {
  if (!cron.validate(def.schedule)) {
    log.warn(`Ungueltiger Cron-Schedule: ${name} = ${def.schedule}`);
    return;
  }

  const handler = def.handler && SYSTEM_HANDLERS[def.handler]
    ? SYSTEM_HANDLERS[def.handler]
    : () => runSkillJob(name, def);

  const task = cron.schedule(def.schedule, () => runJob(name, handler), { timezone: 'Europe/Berlin' });
  activeJobs.set(name, { task, lastRun: null, lastStatus: null });
}

// ─── Job Runner ───

async function runJob(name, handler) {
  const budget = checkSoftLimit(appConfig);
  if (budget.pauseCrons) {
    log.warn(`Cron ${name} uebersprungen — Token-Budget bei ${(budget.ratio * 100).toFixed(0)}%`);
    logCron(name, 'skipped_budget', 0, 'Token-Budget ueberschritten');
    return;
  }

  const start = Date.now();
  log.info(`Cron startet: ${name}`);

  try {
    const output = await handler();
    const duration = Date.now() - start;
    logCron(name, 'success', duration, output || 'OK');

    const job = activeJobs.get(name);
    if (job) { job.lastRun = new Date(); job.lastStatus = 'success'; }

    log.info(`Cron abgeschlossen: ${name}`, { duration });
  } catch (err) {
    const duration = Date.now() - start;
    logCron(name, 'error', duration, err.message);

    const job = activeJobs.get(name);
    if (job) { job.lastRun = new Date(); job.lastStatus = 'error'; }

    log.error(`Cron fehlgeschlagen: ${name}`, { error: err.message, duration });
  }
}

function logCron(name, status, durationMs, output) {
  try {
    getDB().prepare(
      'INSERT INTO cron_log (job_name, status, duration_ms, output) VALUES (?, ?, ?, ?)'
    ).run(name, status, durationMs, (output || '').slice(0, 2000));
  } catch (err) {
    log.error('Cron-Log Fehler', { error: err.message });
  }
}

// ─── Generic skill-based job ───

async function runSkillJob(name, def) {
  const skill = def.skill ? getSkill(def.skill) : null;
  const tools = skill ? getTools(skill.name) : undefined;
  const prompt = def.prompt || `Fuehre den Job "${name}" aus.`;

  // PDF-faehige Skills
  const isPDFSkill = def.skill === 'newsletter' || def.skill === 'report-aggregation';
  const fullPrompt = prompt;

  const result = await execute(fullPrompt, {
    skill: skill || { name, prompt: `Du fuehrst den Cron-Job "${name}" aus.`, maxTurns: 10 },
    mode: 'cron',
    tools,
  });

  // Save cron output to recall (channel=cron) for later aggregation
  recallSave('cron', 'assistant', result.text, { channel: 'cron', skill: def.skill || name, model: result.model });

  if (def.telegram && telegramSend) {
    if (isPDFSkill) {
      // Generate PDF — but only if result has substantial content
      const MIN_PDF_LENGTH = 300;
      if (result.text.length < MIN_PDF_LENGTH) {
        log.warn(`PDF uebersprungen: Ergebnis zu kurz (${result.text.length} Zeichen, Minimum ${MIN_PDF_LENGTH})`, { job: name });
        await telegramSend(`${name}: Zu wenig Inhalt fuer PDF. Antwort:\n\n${result.text}`);
      } else {
        const dateStr = new Date().toISOString().slice(0, 10);
        const titleMap = { morgenbrief: 'Morgenbrief', abendbrief: 'Abendbrief', wochenbericht: 'Wochenbericht' };
        const title = titleMap[name] || name;
        const filename = `${name}-${dateStr}.pdf`;

        try {
          const pdfPath = await generatePDF(`${title} — ${dateStr}`, result.text, filename);
          // Register PDF in media DB so it's findable via media_search
          try {
            const fileSize = statSync(pdfPath).size;
            registerMedia({
              path: pdfPath,
              filename,
              type: 'document',
              mimeType: 'application/pdf',
              size: fileSize,
              description: `${title} vom ${dateStr}`,
              source: 'cron',
            });
          } catch (regErr) {
            log.warn('PDF Media-Registrierung fehlgeschlagen', { error: regErr.message });
          }
          const { sendPDFToOwner } = await import('../interfaces/telegram.js');
          await sendPDFToOwner(pdfPath, title);
          await telegramSend(`${title} fertig.`);
        } catch (err) {
          log.error('PDF-Generierung fehlgeschlagen, sende als Text', { error: err.message });
          await telegramSend(result.text);
        }
      }

      // Wochenbericht: Tagesberichte aus recall loeschen (Infos stehen im Wochenbericht)
      if (def.skill === 'report-aggregation') {
        try {
          const deleted = getDB().prepare(
            `DELETE FROM conversations WHERE channel = 'cron' AND skill = 'newsletter' AND created < datetime('now', '-1 day')`
          ).run();
          log.info('Tagesberichte nach Wochenbericht bereinigt', { deleted: deleted.changes });
        } catch (err) {
          log.error('Tagesberichte-Cleanup fehlgeschlagen', { error: err.message });
        }
      }
    } else {
      await telegramSend(result.text);
    }
  }

  return result.text.slice(0, 200);
}

// ─── System handlers ───

async function runMemoryLibrarian() {
  const unprocessed = recallGetUnprocessed(50);

  if (unprocessed.length > 0) {
    // Only process conversations that have at least one user message
    const hasUserMsg = unprocessed.some(c => c.role === 'user');

    if (hasUserMsg) {
      const chatText = unprocessed.map(c => `[${c.role}] ${c.message.slice(0, 500)}`).join('\n');

      const librarianPrompt = `Du bist der Memory Librarian. Deine Aufgabe:

## Was du speichern sollst (mit db_write)
- Persoenliche Vorlieben des Users (preference): Lieblingsmusik, Essen, Hobbys
- Gewohnheiten (habit): Schlafenszeit, Routinen, Arbeitszeiten
- Persoenliche Infos (info): Name, Beruf, Wohnort, Geraete
- Personen im Umfeld (person): Familie, Freunde, Kollegen

## Was du NICHT speichern sollst
- Nachrichten-Inhalte (Schlagzeilen, Wetter, Politik)
- Geraete-Status (Licht an/aus, Temperatur)
- Einmalige Anfragen ohne persoenlichen Bezug
- Dinge die bereits als Fact gespeichert sind (pruefe erst mit db_query)

## Regeln
- Pruefe erst mit db_query ob der Fact schon existiert
- Nur speichern was dauerhaft relevant ist
- salience: 0.3 = nebensaechlich, 0.5 = normal, 0.8 = wichtig, 1.0 = kritisch
- Wenn keine persoenlichen Fakten erkennbar: nichts speichern`;

      await execute(
        `Analysiere diese User-Gespraeche und extrahiere NUR dauerhafte persoenliche Fakten.\n\n${chatText}`,
        {
          skill: { name: 'librarian', prompt: librarianPrompt, maxTurns: 5, model: 'haiku' },
          mode: 'cron',
          tools: ['db_write', 'db_query'],
        }
      );

      log.info('Librarian: Fakten extrahiert', { conversations: unprocessed.length });
    } else {
      log.info('Librarian: Nur Cron/System-Nachrichten — uebersprungen', { count: unprocessed.length });
    }

    recallMarkProcessed(unprocessed.map(c => c.id));
  }

  const decayRate = appConfig.memory?.archival_decay_rate || 0.95;
  const threshold = appConfig.memory?.archival_cleanup_threshold || 0.1;
  archivalDecay(decayRate, threshold);

  return `${unprocessed.length} Conversations verarbeitet, Decay ausgefuehrt`;
}

async function runDbBackup() {
  const dbPath = resolve(process.cwd(), 'db', 'jarvis.db');
  const backupPath = resolve(process.cwd(), 'db', `backup-${new Date().toISOString().slice(0, 10)}.sql`);

  try {
    execSync(`sqlite3 "${dbPath}" ".dump" > "${backupPath}"`, { timeout: 30000 });
    log.info('DB-Backup erstellt', { path: backupPath });
    return `Backup: ${backupPath}`;
  } catch (err) {
    throw new Error(`DB-Backup fehlgeschlagen: ${err.message}`);
  }
}

async function runLogRotation() {
  rotateLogs();
  return 'Log-Rotation abgeschlossen';
}

async function runHealthReport() {
  const db = getDB();
  const tokenWeek = db.prepare(
    `SELECT COUNT(*) as calls, SUM(input_tokens + output_tokens) as tokens
     FROM token_usage WHERE timestamp >= datetime('now', '-7 days')`
  ).get();

  const incidents = db.prepare(
    `SELECT COUNT(*) as count FROM incidents WHERE timestamp >= datetime('now', '-7 days')`
  ).get();

  const facts = db.prepare('SELECT COUNT(*) as count FROM facts').get();

  const report = [
    `*Woechentlicher Health-Report*`,
    `Calls: ${tokenWeek.calls || 0}`,
    `Tokens: ${(tokenWeek.tokens || 0).toLocaleString()}`,
    `Incidents: ${incidents.count}`,
    `Facts im Gedaechtnis: ${facts.count}`,
    `Uptime: ${Math.floor(process.uptime() / 3600)}h`,
  ].join('\n');

  if (telegramSend) {
    await telegramSend(report);
  }

  return report;
}

// ─── CRUD API ───

export function getCronJobs() {
  const result = [];
  for (const [name, def] of Object.entries(cronConfig)) {
    const active = activeJobs.get(name);
    result.push({
      name,
      schedule: def.schedule,
      skill: def.skill || null,
      handler: def.handler || null,
      prompt: def.prompt || null,
      telegram: def.telegram || false,
      enabled: def.enabled !== false,
      system: def.system || false,
      lastRun: active?.lastRun || null,
      lastStatus: active?.lastStatus || null,
    });
  }
  return result;
}

export function getCronJob(name) {
  const def = cronConfig[name];
  if (!def) return null;
  const active = activeJobs.get(name);
  return {
    name,
    ...def,
    lastRun: active?.lastRun || null,
    lastStatus: active?.lastStatus || null,
  };
}

export function upsertCronJob(name, data) {
  if (!name || typeof name !== 'string') return { error: 'Name erforderlich' };
  if (!data.schedule || !cron.validate(data.schedule)) return { error: 'Ungueltiger Schedule' };

  const existing = cronConfig[name];
  const isSystem = existing?.system || false;

  // System jobs: only allow schedule, enabled, telegram changes
  if (isSystem) {
    cronConfig[name] = {
      ...existing,
      schedule: data.schedule,
      enabled: data.enabled !== false,
      telegram: data.telegram !== undefined ? data.telegram : existing.telegram,
    };
  } else {
    cronConfig[name] = {
      schedule: data.schedule,
      skill: data.skill || null,
      prompt: data.prompt || null,
      telegram: data.telegram || false,
      enabled: data.enabled !== false,
      system: false,
    };
  }

  saveCronConfig();
  registerAll();
  return { ok: true };
}

export function deleteCronJob(name) {
  if (!cronConfig[name]) return { error: 'Job nicht gefunden' };
  if (cronConfig[name].system) return { error: 'System-Jobs koennen nicht geloescht werden' };

  delete cronConfig[name];
  saveCronConfig();
  registerAll();
  return { ok: true };
}

export async function triggerCronJob(name) {
  const def = cronConfig[name];
  if (!def) return { error: 'Job nicht gefunden' };

  const handler = def.handler && SYSTEM_HANDLERS[def.handler]
    ? SYSTEM_HANDLERS[def.handler]
    : () => runSkillJob(name, def);

  // Run async — don't await (return immediately)
  runJob(name, handler);
  return { ok: true, message: `${name} wird im Hintergrund ausgefuehrt` };
}

export function stopCrons() {
  for (const [name, job] of activeJobs) {
    job.task.stop();
  }
  log.info('Alle Cron-Jobs gestoppt');
}
