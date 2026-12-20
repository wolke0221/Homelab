import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { getLogger, getRecentLogs } from '../core/logger.js';
import { coreMemoryReadAll, coreMemoryUpdate, recallSearch, recallGetRecent, archivalQuery, archivalDelete } from '../core/memory.js';
import { getTodayUsage, checkSoftLimit } from '../core/token-tracker.js';
import { getAllSkills, loadSkills as reloadSkills, route } from '../core/intent-router.js';
import { getToolMap, getTools, loadToolMap, updateToolMap, removeFromToolMap, getKnownToolPatterns } from '../core/tool-masking.js';
import { getTierMap, getTier, calcMaxTier } from '../core/tier-check.js';
import { getDB } from '../core/db.js';
import { execute } from '../core/executor.js';
import { recallSave } from '../core/memory.js';
import { getCronJobs, getCronJob, upsertCronJob, deleteCronJob, triggerCronJob } from '../core/cron.js';
import { processSkillCommands } from '../core/skill-executor.js';

const log = getLogger('web');
const SKILLS_DIR = resolve(process.cwd(), 'src', 'skills');

let config = {};

// calcMaxTier is now imported from tier-check.js

/**
 * Force the tier value in a skill's YAML frontmatter.
 * Overwrites any manual tier with the auto-calculated value.
 */
function forceYamlTier(content, tier) {
  if (content.match(/^tier:\s*\d+/m)) {
    return content.replace(/^tier:\s*\d+/m, `tier: ${tier}`);
  }
  // Insert tier after maxTurns or model line
  const insertAfter = content.match(/^(maxTurns|model):\s*.+$/m);
  if (insertAfter) {
    return content.replace(insertAfter[0], `${insertAfter[0]}\ntier: ${tier}`);
  }
  return content;
}

/**
 * Resolve tools for a skill from explicit list or YAML header.
 * Priority: explicit tools param > tools field in YAML header.
 */
function resolveToolsForSkill(explicitTools, content) {
  // 1. Explicit tools from request body
  if (Array.isArray(explicitTools) && explicitTools.length > 0) {
    return explicitTools;
  }

  // 2. Parse tools from YAML header: tools: [tool1, tool2]
  const match = content.match(/^tools:\s*\[([^\]]*)\]/m);
  if (match) {
    return match[1].split(',').map(s => s.trim()).filter(Boolean);
  }

  return [];
}

/**
 * Timing-safe token comparison. Returns false for missing/short input
 * without leaking length information via early returns on the secret.
 */
function tokenMatches(provided, expected) {
  if (typeof provided !== 'string' || provided.length === 0) return false;
  const a = Buffer.from(provided, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Tokens that count as "not configured" — server must not start with these.
const INSECURE_TOKENS = ['', 'changeme'];
const MIN_TOKEN_LENGTH = 12;

export function initWeb(cfg) {
  config = cfg;
  const port = cfg.web?.port || 8099;
  const token = process.env.JARVIS_WEB_TOKEN || cfg.web?.auth_token || '';

  // ── Fail-closed: refuse to start without a real token ──
  if (INSECURE_TOKENS.includes(token) || token.length < MIN_TOKEN_LENGTH) {
    log.error(
      `Web-Dashboard NICHT gestartet: web_auth_token fehlt, ist 'changeme' oder kuerzer als ${MIN_TOKEN_LENGTH} Zeichen. ` +
      `Bitte in der Addon-Konfiguration ein starkes Token setzen (z.B. 'openssl rand -hex 24') und neu starten. ` +
      `Telegram laeuft normal weiter.`
    );
    // Best-effort owner notification — must not break startup if Telegram is down
    import('./telegram.js')
      .then(({ sendToOwner }) => sendToOwner(
        'Web-Dashboard deaktiviert: Kein sicheres web_auth_token konfiguriert. Bitte in der Addon-Konfiguration setzen.'
      ))
      .catch(() => {});
    return null;
  }

  const app = express();
  app.use(express.json());

  const api = express.Router();

  // Auth middleware — Bearer header only (query tokens leak into logs/history)
  api.use((req, res, next) => {
    if (req.path === '/health') return next();
    const h = req.headers.authorization || '';
    const provided = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (tokenMatches(provided, token)) return next();
    res.status(401).json({ error: 'Unauthorized' });
  });

  // ── Health (unauthenticated, minimal — no details) ──
  api.get('/health', (req, res) => {
    try { getDB().prepare('SELECT 1').get(); res.json({ status: 'ok' }); }
    catch { res.status(500).json({ status: 'error' }); }
  });

  // ── Status ──
  api.get('/status', (req, res) => {
    const tokens = getTodayUsage();
    const budget = checkSoftLimit(config);
    const skills = getAllSkills();
    const cronJobs = getCronJobs();
    res.json({
      name: config.bot?.name || 'Jarvis',
      uptime: Math.floor(process.uptime()),
      mode: config.bot?.default_mode,
      skills: skills.length,
      activeCrons: cronJobs.filter(c => c.enabled).length,
      today: { calls: tokens.calls || 0, input_tokens: tokens.input_tokens || 0, output_tokens: tokens.output_tokens || 0, cost_usd: tokens.cost_usd || 0 },
      budget: { ratio: budget.ratio, warn: budget.warn, pauseCrons: budget.pauseCrons },
    });
  });

  // ── Chat ──
  api.post('/chat', async (req, res) => {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'message required' });
    try {
      const skill = route(message);
      const tools = getTools(skill.name);

      // Tier-Check: T3+ blocked from web (approval only via Telegram)
      const maxTier = Math.max(calcMaxTier(tools), skill.tier || 0);
      if (maxTier >= 3) {
        return res.status(403).json({
          error: `Skill "${skill.name}" benoetigt Genehmigung (T${maxTier}). Bitte ueber Telegram ausfuehren.`,
          skill: skill.name,
          maxTier,
        });
      }

      recallSave('web', 'user', message);
      const result = await execute(message, { skill, mode: config.bot?.default_mode, tools, maxTurns: skill.maxTurns, chatId: 'web' });
      recallSave('web', 'assistant', result.text, { skill: skill.name, model: result.model });
      res.json({ text: result.text, skill: skill.name, model: result.model, usage: result.usage });
    } catch (err) {
      log.error('Chat-Fehler', { error: err.message });
      res.status(500).json({ error: err.message });
    }
  });

  // ── Skills CRUD ──
  api.get('/skills', (req, res) => {
    const skills = getAllSkills();
    const toolMap = getToolMap();
    const tierMap = getTierMap();
    res.json(skills.map(s => {
      const tools = toolMap[s.name] || toolMap._default || ['*'];
      const maxTier = Math.max(calcMaxTier(tools), s.tier || 0);
      return {
        ...s,
        tools,
        hasToolMask: s.name in toolMap,
        maxTier,
      };
    }));
  });

  api.get('/skills/:name', (req, res) => {
    const name = req.params.name.endsWith('.md') ? req.params.name : req.params.name + '.md';
    const filePath = resolve(SKILLS_DIR, name);
    if (!filePath.startsWith(SKILLS_DIR)) return res.status(400).json({ error: 'Invalid path' });
    try {
      const content = readFileSync(filePath, 'utf-8');
      const skillName = name.replace('.md', '');
      const toolMap = getToolMap();
      res.json({
        content,
        tools: toolMap[skillName] || toolMap._default || ['*'],
        hasToolMask: skillName in toolMap,
        knownTools: getKnownToolPatterns(),
      });
    } catch { res.status(404).json({ error: 'Skill not found' }); }
  });

  api.put('/skills/:name', (req, res) => {
    const name = req.params.name.endsWith('.md') ? req.params.name : req.params.name + '.md';
    const filePath = resolve(SKILLS_DIR, name);
    if (!filePath.startsWith(SKILLS_DIR)) return res.status(400).json({ error: 'Invalid path' });
    const { content, tools } = req.body;
    if (content == null) return res.status(400).json({ error: 'content required' });

    const skillName = name.replace('.md', '');

    // 1. Resolve tools
    let toolsToSet = resolveToolsForSkill(tools, content);
    if (toolsToSet.length === 0 && !(skillName in getToolMap())) {
      toolsToSet = ['core_memory_read', 'recall_search', 'db_query'];
      log.warn(`Skill '${skillName}' ohne Tools erstellt — sichere Defaults gesetzt`);
    }

    // 2. Auto-calculate tier from tools for self-built skills only
    //    System skills keep their manual tier (e.g. skill-builder has T3 for approval)
    let finalContent = content;
    const isSelfBuilt = content.includes('selfbuilt: true');
    if (isSelfBuilt && toolsToSet.length > 0) {
      const autoTier = calcMaxTier(toolsToSet);
      finalContent = forceYamlTier(content, autoTier);
    }

    // 3. Write skill .md file
    writeFileSync(filePath, finalContent, 'utf-8');

    // 4. Update tool masking
    if (toolsToSet.length > 0) {
      updateToolMap(skillName, toolsToSet);
    }

    // 5. Reload
    reloadSkills();
    loadToolMap();

    const finalTools = getTools(skillName);
    const maxTier = calcMaxTier(finalTools);
    res.json({ ok: true, tools: finalTools, tier: maxTier });
  });

  api.delete('/skills/:name', (req, res) => {
    const name = req.params.name.endsWith('.md') ? req.params.name : req.params.name + '.md';
    const filePath = resolve(SKILLS_DIR, name);
    if (!filePath.startsWith(SKILLS_DIR)) return res.status(400).json({ error: 'Invalid path' });
    const skillName = name.replace('.md', '');
    try {
      unlinkSync(filePath);
      removeFromToolMap(skillName);
      reloadSkills();
      res.json({ ok: true });
    } catch { res.status(404).json({ error: 'Skill not found' }); }
  });

  // ── Tool Masking ──
  api.get('/tools', (req, res) => {
    res.json({ toolMap: getToolMap(), knownPatterns: getKnownToolPatterns(), tierMap: getTierMap() });
  });

  api.put('/tools/:skill', (req, res) => {
    const { tools } = req.body;
    if (!Array.isArray(tools)) return res.status(400).json({ error: 'tools array required' });
    const ok = updateToolMap(req.params.skill, tools);
    if (!ok) return res.status(400).json({ error: 'Invalid skill name' });
    loadToolMap();
    res.json({ ok: true, tools: getTools(req.params.skill) });
  });

  // ── Crons ──
  api.get('/crons', (req, res) => {
    res.json(getCronJobs());
  });

  api.get('/crons/log', (req, res) => {
    const limit = parseInt(req.query.limit) || 20;
    res.json(getDB().prepare('SELECT * FROM cron_log ORDER BY id DESC LIMIT ?').all(limit));
  });

  api.get('/crons/:name', (req, res) => {
    const job = getCronJob(req.params.name);
    if (!job) return res.status(404).json({ error: 'Job nicht gefunden' });
    res.json(job);
  });

  api.put('/crons/:name', (req, res) => {
    const result = upsertCronJob(req.params.name, req.body);
    if (result.error) return res.status(400).json(result);
    res.json(result);
  });

  api.delete('/crons/:name', (req, res) => {
    const result = deleteCronJob(req.params.name);
    if (result.error) return res.status(400).json(result);
    res.json(result);
  });

  api.post('/crons/:name/run', async (req, res) => {
    const result = await triggerCronJob(req.params.name);
    if (result.error) return res.status(404).json(result);
    res.json(result);
  });

  // ── Memory ──
  api.get('/memory/core', (req, res) => res.json(coreMemoryReadAll()));

  api.put('/memory/core/:block', (req, res) => {
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: 'content required' });
    coreMemoryUpdate(req.params.block, content);
    res.json({ ok: true });
  });

  api.get('/memory/recall', (req, res) => {
    const { q, limit } = req.query;
    res.json(q ? recallSearch(q, parseInt(limit) || 10) : recallGetRecent('web', parseInt(limit) || 20));
  });

  api.delete('/memory/recall/:id', (req, res) => {
    try {
      getDB().prepare('DELETE FROM conversations WHERE id = ?').run(parseInt(req.params.id));
      res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
  });

  api.get('/memory/facts', (req, res) => {
    const { category, min_salience, limit } = req.query;
    res.json(archivalQuery(category || null, parseFloat(min_salience) || 0, parseInt(limit) || 50));
  });

  api.delete('/memory/facts/:id', (req, res) => {
    res.json({ ok: archivalDelete(parseInt(req.params.id)) });
  });

  // ── Media ──
  api.get('/media', (req, res) => {
    const limit = parseInt(req.query.limit) || 20;
    res.json(getDB().prepare(
      'SELECT id, type, filename, path, mime_type, description, size_bytes, chat_id, created FROM media ORDER BY created DESC LIMIT ?'
    ).all(limit));
  });

  // ── Tokens ──
  api.get('/tokens', (req, res) => res.json(getTodayUsage()));

  api.get('/tokens/history', (req, res) => {
    const days = parseInt(req.query.days) || 7;
    res.json(getDB().prepare(
      `SELECT date(timestamp) as day, COUNT(*) as calls, SUM(input_tokens) as input_tokens,
       SUM(output_tokens) as output_tokens, SUM(cost_usd) as cost_usd
       FROM token_usage WHERE timestamp >= datetime('now', ? || ' days')
       GROUP BY date(timestamp) ORDER BY day`
    ).all(`-${days}`));
  });

  // ── Actions (Security) ──
  api.get('/actions', (req, res) => {
    const { tier, decision, limit } = req.query;
    let sql = 'SELECT * FROM action_log WHERE 1=1';
    const params = [];
    if (tier !== undefined) { sql += ' AND tier = ?'; params.push(parseInt(tier)); }
    if (decision) { sql += ' AND decision = ?'; params.push(decision); }
    sql += ' ORDER BY id DESC LIMIT ?';
    params.push(parseInt(limit) || 50);
    res.json(getDB().prepare(sql).all(...params));
  });

  // ── Incidents ──
  api.get('/incidents', (req, res) => {
    const limit = parseInt(req.query.limit) || 20;
    res.json(getDB().prepare('SELECT * FROM incidents ORDER BY id DESC LIMIT ?').all(limit));
  });

  // ── Logs ──
  api.get('/logs', (req, res) => {
    const limit = parseInt(req.query.limit) || 100;
    try {
      const lines = getRecentLogs(limit);
      res.json({ lines });
    } catch (err) {
      res.json({ lines: [] });
    }
  });

  // NOTE: /logs/stream (SSE) entfernt — war ein Stub und nutzte Query-Token-Auth.
  // Live-Logs laufen jetzt ueber Polling von /logs im Frontend. Echte SSE: siehe ROADMAP WP6.

  // ── System ──
  api.post('/restart', (req, res) => {
    log.info('Neustart angefordert via Web-Dashboard');
    res.json({ ok: true, message: 'Jarvis wird neu gestartet...' });
    setTimeout(() => process.exit(0), 500);
  });

  // Mount
  app.use('/api', api);
  app.use(express.static(resolve(process.cwd(), 'src', 'interfaces', 'public')));

  // SPA fallback
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(resolve(process.cwd(), 'src', 'interfaces', 'public', 'index.html'));
    }
  });

  app.listen(port, () => {
    log.info(`Web-Dashboard gestartet auf Port ${port}`);
  });

  return app;
}
