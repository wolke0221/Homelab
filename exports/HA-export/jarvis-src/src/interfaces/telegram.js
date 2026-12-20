import TelegramBot from 'node-telegram-bot-api';
import { randomUUID } from 'node:crypto';
import { getLogger } from '../core/logger.js';
import { route, loadSkills, getAllSkills } from '../core/intent-router.js';
import { loadToolMap, getTools } from '../core/tool-masking.js';
import { getTier, calcMaxTier } from '../core/tier-check.js';
import { execute } from '../core/executor.js';
import { recallSave } from '../core/memory.js';
import { getTodayUsage, checkSoftLimit } from '../core/token-tracker.js';
import { getDB } from '../core/db.js';
import { generatePDF } from '../core/pdf.js';
import { parseSkillSuggestion, executeSkillCreate, formatSkillPreview, skillList, skillDelete, processSkillCommands } from '../core/skill-executor.js';
import { downloadTelegramFile, saveMedia } from '../core/media.js';

const log = getLogger('telegram');

let bot = null;
let config = {};

// Pending approval requests: approvalId → { resolve, timer, chatId, msgId }
const pendingApprovals = new Map();

// Pending skill creations: confirmId → { params, chatId, timer }
const pendingSkillCreates = new Map();

// Regex patterns for skill-builder commands handled in code (no Claude call)
// Matches: "loesche skill witze", "skill loeschen witze", "lösch witze", "entferne skill 'witze'"
const SKILL_DELETE_RE = /^(?:skill\s+)?(?:loesch|lösch|entfern|delete|remove)\w*\s+(?:skill\s+)?['""']?([a-z0-9-]+)['""']?\s*$/i;
// Matches: "skills", "liste skills", "zeige skills", "welche skills", "skill liste"
const SKILL_LIST_RE = /^(?:skills?(?:\s+(?:list|liste|auflisten|zeig\w*))?|(?:list|liste|auflisten|zeig\w*)\s+skills?|welche\s+skills?(?:\s+\w+){0,3})\s*[?]?\s*$/i;

export async function initTelegram(cfg) {
  config = cfg;

  const token = process.env.TELEGRAM_TOKEN;
  if (!token) {
    log.warn('TELEGRAM_TOKEN nicht gesetzt — Telegram deaktiviert');
    return null;
  }

  bot = new TelegramBot(token, {
    polling: false, // start manually after clearing webhook
  });

  // Force Telegram to accept new allowed_updates via setWebhook with empty URL
  // (getUpdates polling doesn't reliably propagate allowed_updates to Telegram)
  try {
    await bot.setWebHook('', { allowed_updates: ['message', 'callback_query', 'message_reaction'] });
  } catch (e) {
    log.warn('setWebHook fuer allowed_updates fehlgeschlagen', { error: e.message });
  }

  bot.startPolling({
    params: {
      allowed_updates: ['message', 'callback_query', 'message_reaction'],
    },
  });

  // Message handler
  bot.on('message', (msg) => handleMessage(msg));

  // Heart reaction handler — handled via raw processUpdate intercept (library event unreliable)

  // Callback query handler (inline buttons)
  bot.on('callback_query', (query) => {
    log.info('callback_query empfangen', { data: query.data, from: query.from?.id });
    handleCallbackQuery(query);
  });

  // Debug: log all incoming update types
  bot.on('polling_error', () => {});
  const origProcessUpdate = bot.processUpdate.bind(bot);
  bot.processUpdate = (update) => {
    const types = Object.keys(update).filter(k => k !== 'update_id');
    log.info('Update empfangen', { type: types.join(','), keys: JSON.stringify(types) });
    // Manual handling for message_reaction (library may not emit event)
    if (update.message_reaction) {
      log.info('Raw message_reaction', { data: JSON.stringify(update.message_reaction).slice(0, 300) });
      handleReaction(update.message_reaction);
    }
    return origProcessUpdate(update);
  };

  // Commands
  bot.onText(/\/status/, (msg) => handleStatus(msg));
  bot.onText(/\/tokens/, (msg) => handleTokens(msg));
  bot.onText(/\/skills/, (msg) => handleSkillsList(msg));
  bot.onText(/\/help/, (msg) => handleHelp(msg));

  // Error handling
  bot.on('polling_error', (err) => {
    log.error('Telegram Polling-Fehler', { error: err.message });
  });

  log.info('Telegram Bot gestartet (Polling)');
  return bot;
}

function isAllowedUser(chatId) {
  const allowed = config.telegram?.allowed_users || [];
  if (allowed.length === 0) return true; // No whitelist = allow all
  return allowed.includes(chatId);
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;

  // User check
  if (!isAllowedUser(chatId)) {
    log.warn('Unerlaubter Zugriff', { chatId });
    return;
  }

  // ── Media handling: photos and documents ──
  let media = null;
  let text = msg.text;

  if (msg.photo || msg.document) {
    try {
      media = await handleMediaDownload(msg);
      // Use caption as text, or fallback
      text = msg.caption || (media.type === 'photo'
        ? 'Beschreibe dieses Bild.'
        : 'Analysiere dieses Dokument.');
    } catch (err) {
      log.error('Media-Download fehlgeschlagen', { error: err.message, chatId });
      bot.sendMessage(chatId, `Fehler beim Herunterladen der Datei: ${err.message.slice(0, 100)}`);
      return;
    }
  }

  // Non-text: ignore
  if (!text) return;

  // Unknown commands: respond with hint
  if (text.startsWith('/')) {
    bot.sendMessage(chatId, 'Unbekannter Befehl. Verfuegbar: /status, /tokens, /skills, /help');
    return;
  }

  log.info(`Nachricht von ${chatId}: "${text.slice(0, 80)}"${media ? ` [+${media.type}]` : ''}`);

  // ── Skill-Builder: Delete/List handled purely in code (no Claude call) ──
  const deleteMatch = text.match(SKILL_DELETE_RE);
  if (deleteMatch) {
    bot.sendChatAction(chatId, 'typing');
    const skillName = deleteMatch[1].toLowerCase();
    log.info(`Skill-Delete Anfrage: '${skillName}'`, { chatId });

    // T3 approval required for skill operations
    const { approved, error } = await requestApproval(chatId, { name: 'skill-builder', tier: 3 }, text);
    if (error) { bot.sendMessage(chatId, `Fehler: ${error}`); return; }
    if (!approved) { bot.sendMessage(chatId, 'Aktion abgelehnt.'); return; }

    const result = skillDelete(skillName);
    if (result.ok) {
      bot.sendMessage(chatId, `Skill '${skillName}' geloescht.`);
    } else {
      bot.sendMessage(chatId, `Fehler: ${result.error}`);
    }
    return;
  }

  if (SKILL_LIST_RE.test(text)) {
    bot.sendChatAction(chatId, 'typing');
    log.info('Skill-List Anfrage', { chatId });
    const skills = skillList();
    const lines = skills.map(s => {
      const badge = s.system ? '[System]' : '[Self]';
      return `- *${s.name}* ${badge} T${s.tier}: ${s.description}`;
    });
    await bot.sendMessage(chatId, `*Skills (${skills.length}):*\n${lines.join('\n')}`, { parse_mode: 'Markdown' }).catch(() => {
      bot.sendMessage(chatId, `Skills (${skills.length}):\n${skills.map(s => `- ${s.name} (T${s.tier}): ${s.description}`).join('\n')}`);
    });
    return;
  }

  // "Typing" indicator
  bot.sendChatAction(chatId, 'typing');

  try {
    // Route to skill
    const skill = route(text, String(chatId), { hasMedia: !!media });

    // Save user message to recall (skip skill-builder to avoid context pollution)
    if (skill.name !== 'skill-builder') {
      const userMsg = media ? `[${media.type === 'photo' ? 'Bild' : 'Dokument'}: media#${media.id}] ${text}` : text;
      recallSave(String(chatId), 'user', userMsg);
    }
    const tools = getTools(skill.name);

    // Tier-Check: max of tool tier and skill's declared tier (e.g. skill-builder declares T3)
    const maxTier = Math.max(calcMaxTier(tools), skill.tier || 0);
    const hour = new Date().getHours();
    const isNight = hour >= 23 || hour < 7;

    logAction(skill.name, tools, maxTier, 'check');

    // T4: always blocked
    if (maxTier >= 4) {
      log.warn(`Skill ${skill.name} blockiert — T4 Tools`, { chatId });
      bot.sendMessage(chatId, `Aktion blockiert — Skill "${skill.name}" enthaelt gesperrte Tools (T4).`);
      return;
    }

    // Approval logic: T3 always, T2 only at night. T3 approval covers T2.
    const needsApproval = maxTier >= 3 || (maxTier >= 2 && isNight);

    if (needsApproval) {
      const { approved, error } = await requestApproval(chatId, skill, text);
      if (error) {
        bot.sendMessage(chatId, `Fehler bei Genehmigungsanfrage: ${error}`);
        return;
      }
      if (!approved) {
        log.info(`Skill ${skill.name} abgelehnt durch User`, { chatId });
        logAction(skill.name, tools, maxTier, maxTier >= 3 ? 'denied' : 'denied_night');
        bot.sendMessage(chatId, `Aktion abgelehnt.`);
        return;
      }
      logAction(skill.name, tools, maxTier, maxTier >= 3 ? 'approved' : 'approved_night');
    }

    // ── Skill-Builder Create: Hybrid flow ──
    if (skill.name === 'skill-builder') {
      await handleSkillCreate(chatId, text, skill);
      return;
    }

    // Status message for long-running skills
    const isLongRunning = (skill.maxTurns || 5) >= 5 && skill.name !== 'general';
    if (isLongRunning) {
      await bot.sendMessage(chatId, `_${skill.name} gestartet..._`, { parse_mode: 'Markdown' });
    }

    // Execute
    const execStart = Date.now();
    const result = await execute(text, {
      skill,
      mode: config.bot?.default_mode,
      tools,
      maxTurns: skill.maxTurns,
      chatId: String(chatId),
      media,
    });
    const execDuration = ((Date.now() - execStart) / 1000).toFixed(1);

    // Save assistant response to recall (skip skill-builder to avoid context pollution)
    recallSave(String(chatId), 'assistant', result.text, {
      skill: skill.name,
      model: result.model,
    });

    // Auto-save media description from Claude's analysis
    if (media?.id && result.text) {
      try {
        const { updateMediaDescription } = await import('../core/media.js');
        updateMediaDescription(media.id, result.text);
      } catch (err) {
        log.warn('Media-Description speichern fehlgeschlagen', { error: err.message });
      }
    }

    // PDF-Skills: newsletter, deep-research
    const PDF_SKILLS = ['newsletter', 'deep-research'];
    if (PDF_SKILLS.includes(skill.name)) {
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        const titleMap = { newsletter: 'Newsletter', 'deep-research': 'Deep Research' };
        const title = titleMap[skill.name] || skill.name;
        const filename = `${skill.name}-${dateStr}-${Date.now()}.pdf`;
        const pdfPath = await generatePDF(`${title} — ${dateStr}`, result.text, filename);

        await bot.sendDocument(chatId, pdfPath, { caption: title });
        await bot.sendMessage(chatId, `${title} fertig. (${execDuration}s)`);
      } catch (err) {
        log.error('PDF-Generierung fehlgeschlagen', { error: err.message });
        await sendResponse(chatId, result.text + `\n\n${shortModel(result.model)} | ${skill.name} | ${execDuration}s`);
      }
    } else {
      // Extract and send MEDIA_SEND markers before text response
      const { text: cleanText, mediaIds } = extractMediaSends(result.text);
      await sendMediaFiles(chatId, mediaIds);

      // Normal response with skill info footer
      await sendResponse(chatId, cleanText + `\n\n${shortModel(result.model)} | ${skill.name} | ${execDuration}s`);
    }

  } catch (err) {
    log.error('Fehler bei Nachrichtenverarbeitung', { error: err.message, chatId });
    bot.sendMessage(chatId, `Fehler: ${err.message.slice(0, 200)}`);
  }
}

/**
 * Handle heart reaction — auto-save the reacted message to facts DB.
 * No Claude call needed — pure code handler.
 */
async function handleReaction(reaction) {
  const chatId = reaction.chat?.id;
  if (!chatId || !isAllowedUser(chatId)) return;

  // Check if a heart emoji was added
  const newReactions = reaction.new_reaction || [];
  const isHeart = newReactions.some(r =>
    (r.type === 'emoji' && (r.emoji === '❤' || r.emoji === '❤️' || r.emoji === '👍')) ||
    (r.type === 'custom_emoji')
  );
  if (!isHeart) return;

  const messageId = reaction.message_id;
  log.info('Heart-Reaction erkannt', { chatId, messageId });

  try {
    // Find the assistant message in recall by looking for recent messages
    const db = getDB();
    const recent = db.prepare(
      `SELECT id, message, skill, created FROM conversations
       WHERE chat_id = ? AND role = 'assistant'
       ORDER BY id DESC LIMIT 10`
    ).all(String(chatId));

    if (recent.length === 0) {
      log.warn('Heart-Reaction: Keine Nachricht zum Speichern gefunden');
      return;
    }

    // Take the most recent assistant message
    const msg = recent[0];
    const preview = msg.message.length > 200 ? msg.message.slice(0, 200) + '...' : msg.message;

    // Save to facts
    const key = `saved_${Date.now()}`;
    db.prepare(
      `INSERT OR REPLACE INTO facts (category, key, value, source, salience)
       VALUES (?, ?, ?, ?, ?)`
    ).run('saved', key, msg.message, 'heart_reaction', 0.8);

    log.info('Heart-Reaction: Nachricht gespeichert', { factKey: key, preview: preview.slice(0, 80) });
    await bot.sendMessage(chatId, `💾 Gespeichert.`);
  } catch (err) {
    log.error('Heart-Reaction Fehler', { error: err.message });
  }
}

/**
 * Extract [MEDIA_SEND:id] markers from text.
 * Returns { text: cleaned text, mediaIds: number[] }
 */
function extractMediaSends(text) {
  const MEDIA_SEND_RE = /\[MEDIA_SEND:(\d+)\]/g;
  const mediaIds = [];
  let match;
  while ((match = MEDIA_SEND_RE.exec(text)) !== null) {
    mediaIds.push(parseInt(match[1], 10));
  }
  const cleanText = text.replace(MEDIA_SEND_RE, '').replace(/\n{3,}/g, '\n\n').trim();
  return { text: cleanText, mediaIds };
}

/**
 * Send stored media files back to the user via Telegram.
 */
async function sendMediaFiles(chatId, mediaIds) {
  if (!mediaIds.length) return;

  const { getMedia } = await import('../core/media.js');

  for (const id of mediaIds) {
    try {
      const record = getMedia(id);
      if (!record) {
        log.warn(`MEDIA_SEND: media#${id} nicht gefunden`);
        continue;
      }

      if (record.type === 'photo') {
        await bot.sendPhoto(chatId, record.path);
      } else {
        await bot.sendDocument(chatId, record.path);
      }
      log.info(`MEDIA_SEND: media#${id} gesendet`, { type: record.type, chatId });
    } catch (err) {
      log.error(`MEDIA_SEND fehlgeschlagen: media#${id}`, { error: err.message });
    }
  }
}

/**
 * Download photo or document from Telegram and save to media store.
 * Returns { id, type, path, mimeType } or throws on failure.
 */
async function handleMediaDownload(msg) {
  const chatId = msg.chat.id;

  let fileId, filename, mimeType, type;

  if (msg.photo) {
    // Photo array: last element = highest resolution
    const photo = msg.photo[msg.photo.length - 1];
    fileId = photo.file_id;
    type = 'photo';
  } else if (msg.document) {
    fileId = msg.document.file_id;
    filename = msg.document.file_name;
    mimeType = msg.document.mime_type;
    // Classify: images sent as document are still photos
    type = mimeType?.startsWith('image/') ? 'photo' : 'document';
  }

  log.info(`Media empfangen`, { type, fileId: fileId?.slice(0, 20), chatId });

  const downloaded = await downloadTelegramFile(bot, fileId);
  const media = saveMedia({
    buffer: downloaded.buffer,
    filename: filename || downloaded.filename,
    type,
    mimeType: mimeType || downloaded.mimeType,
    size: downloaded.buffer.length,
    chatId: String(chatId),
    source: 'telegram',
  });

  return media;
}

/**
 * Hybrid skill-builder: Create flow.
 * 1. Call Claude to get prompt + tool suggestion (SKILL_SUGGEST)
 * 2. Code validates the suggestion
 * 3. Show preview with confirm/cancel buttons
 * 4. On confirm → skillCreate() with all security layers
 */
async function handleSkillCreate(chatId, userMessage, skill) {
  await bot.sendMessage(chatId, '_Skill wird entworfen..._', { parse_mode: 'Markdown' });

  try {
    const tools = getTools(skill.name);
    const result = await execute(userMessage, {
      skill,
      mode: config.bot?.default_mode,
      tools,
      maxTurns: skill.maxTurns,
      chatId: String(chatId),
    });

    // Parse Claude's suggestion
    const parsed = parseSkillSuggestion(result.text);
    if (!parsed.ok) {
      log.warn('Skill-Suggest Parse fehlgeschlagen', { error: parsed.error });
      await bot.sendMessage(chatId, `Skill-Erstellung fehlgeschlagen: ${parsed.error}`);
      return;
    }

    const params = parsed.params;
    const preview = formatSkillPreview(params);
    const confirmId = randomUUID().slice(0, 8);
    const TIMEOUT_MS = 120000;

    // Show preview with confirm/cancel buttons
    const keyboard = {
      reply_markup: {
        inline_keyboard: [[
          { text: 'Erstellen', callback_data: `skill_ok:${confirmId}` },
          { text: 'Abbrechen', callback_data: `skill_no:${confirmId}` },
        ]],
      },
      parse_mode: 'Markdown',
    };

    const sentMsg = await bot.sendMessage(chatId, `${preview}\n\nSkill erstellen?`, keyboard);

    const timer = setTimeout(() => {
      pendingSkillCreates.delete(confirmId);
      bot.editMessageText('Timeout — Skill-Erstellung abgebrochen.', {
        chat_id: chatId,
        message_id: sentMsg.message_id,
      }).catch(() => {});
      log.info(`Skill-Create ${confirmId} Timeout`);
    }, TIMEOUT_MS);

    pendingSkillCreates.set(confirmId, { params, chatId, msgId: sentMsg.message_id, timer });

  } catch (err) {
    log.error('Skill-Create Fehler', { error: err.message });
    await bot.sendMessage(chatId, `Fehler: ${err.message.slice(0, 200)}`);
  }
}

async function sendResponse(chatId, text) {
  const MAX_LEN = 4000;

  if (text.length <= MAX_LEN) {
    await bot.sendMessage(chatId, text, { parse_mode: 'Markdown' }).catch(() => {
      // Fallback without Markdown if parsing fails
      bot.sendMessage(chatId, text);
    });
    return;
  }

  // Split long messages
  const parts = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= MAX_LEN) {
      parts.push(remaining);
      break;
    }
    // Find a good split point
    let splitAt = remaining.lastIndexOf('\n', MAX_LEN);
    if (splitAt < MAX_LEN * 0.5) splitAt = MAX_LEN;
    parts.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }

  for (const part of parts) {
    await bot.sendMessage(chatId, part, { parse_mode: 'Markdown' }).catch(() => {
      bot.sendMessage(chatId, part);
    });
  }
}

async function handleStatus(msg) {
  if (!isAllowedUser(msg.chat.id)) return;

  const uptime = process.uptime();
  const h = Math.floor(uptime / 3600);
  const m = Math.floor((uptime % 3600) / 60);
  const skills = getAllSkills();
  const tokens = getTodayUsage();

  const status = [
    `*Jarvis Status*`,
    `Uptime: ${h}h ${m}m`,
    `Modus: ${config.bot?.default_mode || 'assistent'}`,
    `Skills: ${skills.length} geladen`,
    `Heute: ${tokens.calls || 0} Calls, ${tokens.input_tokens || 0} Input-Tokens`,
  ].join('\n');

  bot.sendMessage(msg.chat.id, status, { parse_mode: 'Markdown' });
}

async function handleTokens(msg) {
  if (!isAllowedUser(msg.chat.id)) return;

  const usage = getTodayUsage();
  const budget = checkSoftLimit(config);

  const text = [
    `*Token-Verbrauch heute*`,
    `Calls: ${usage.calls || 0}`,
    `Input: ${usage.input_tokens || 0}`,
    `Output: ${usage.output_tokens || 0}`,
    `Kosten: $${(usage.cost_usd || 0).toFixed(4)}`,
    `Budget: ${(budget.ratio * 100).toFixed(0)}% (Limit: ${budget.limit})`,
    budget.warn ? '⚠ Warnschwelle erreicht!' : '',
  ].filter(Boolean).join('\n');

  bot.sendMessage(msg.chat.id, text, { parse_mode: 'Markdown' });
}

async function handleSkillsList(msg) {
  if (!isAllowedUser(msg.chat.id)) return;

  const skills = getAllSkills();
  const lines = skills.map(s => `- *${s.name}*: ${s.description} (T${s.tier})`);
  bot.sendMessage(msg.chat.id, `*Skills:*\n${lines.join('\n')}`, { parse_mode: 'Markdown' });
}

async function handleHelp(msg) {
  if (!isAllowedUser(msg.chat.id)) return;

  const text = [
    '*Jarvis Befehle:*',
    '/status — Bot-Status',
    '/tokens — Token-Verbrauch',
    '/skills — Verfuegbare Skills',
    '/help — Diese Hilfe',
  ].join('\n');

  bot.sendMessage(msg.chat.id, text, { parse_mode: 'Markdown' });
}

/**
 * Send a message to the first allowed user (owner).
 * Used by cron jobs to push notifications.
 */
export async function sendToOwner(text) {
  if (!bot) return;
  const owner = config.telegram?.allowed_users?.[0];
  if (!owner) {
    log.warn('Kein allowed_user konfiguriert — Cron-Nachricht verworfen');
    return;
  }
  await bot.sendMessage(owner, text, { parse_mode: 'Markdown' }).catch(() => {
    bot.sendMessage(owner, text);
  });
}

/**
 * Send a PDF document to the owner with a caption.
 */
export async function sendPDFToOwner(filePath, caption) {
  if (!bot) return;
  const owner = config.telegram?.allowed_users?.[0];
  if (!owner) return;

  try {
    await bot.sendDocument(owner, filePath, { caption });
  } catch (err) {
    log.error('PDF senden fehlgeschlagen', { error: err.message });
    await sendToOwner(caption);
  }
}

function shortModel(model) {
  if (!model) return '?';
  if (model.includes('opus')) return 'opus';
  if (model.includes('sonnet')) return 'sonnet';
  if (model.includes('haiku')) return 'haiku';
  return model.split('-').slice(0, 2).join('-');
}

// ─── Approval System ───

/**
 * Send inline buttons to Telegram and wait for user response.
 * Returns { approved: boolean, error?: string }.
 */
function requestApproval(chatId, skill, userMessage) {
  return new Promise((resolve) => {
    const approvalId = randomUUID().slice(0, 8);
    const TIMEOUT_MS = 60000;

    // Escape MarkdownV2 special chars
    const escMd2 = (s) => s.replace(/[_*\[\]()~`>#+=|{}.!-]/g, '\\$&');
    const safeMsg = escMd2(userMessage.slice(0, 100));
    const safeName = escMd2(skill.name);

    const text = [
      `*Genehmigung erforderlich*`,
      `Skill: *${safeName}* \\(T${skill.tier}\\)`,
      `Nachricht: "${safeMsg}"`,
      ``,
      `Erlauben?`,
    ].join('\n');

    const keyboard = {
      reply_markup: {
        inline_keyboard: [[
          { text: 'Erlauben', callback_data: `approve:${approvalId}` },
          { text: 'Ablehnen', callback_data: `deny:${approvalId}` },
        ]],
      },
      parse_mode: 'MarkdownV2',
    };

    bot.sendMessage(chatId, text, keyboard).then((sentMsg) => {
      const timer = setTimeout(() => {
        pendingApprovals.delete(approvalId);
        bot.editMessageText(`Timeout — Aktion abgelehnt. (${skill.name})`, {
          chat_id: chatId,
          message_id: sentMsg.message_id,
        }).catch(() => {});
        log.info(`Approval ${approvalId} Timeout`, { skill: skill.name });
        resolve({ approved: false });
      }, TIMEOUT_MS);

      pendingApprovals.set(approvalId, { resolve, timer, chatId, msgId: sentMsg.message_id, skill: skill.name });
    }).catch((err) => {
      log.error('Approval-Nachricht fehlgeschlagen', { error: err.message });
      resolve({ approved: false, error: err.message });
    });
  });
}

/**
 * Handle callback queries from inline buttons.
 * Supports: approve/deny (T3 approval), skill_ok/skill_no (skill creation confirm).
 */
function handleCallbackQuery(query) {
  const data = query.data;
  if (!data) return;

  const [action, id] = data.split(':');

  // ── Skill creation confirmation ──
  if (action === 'skill_ok' || action === 'skill_no') {
    const pending = pendingSkillCreates.get(id);
    if (!pending) {
      bot.answerCallbackQuery(query.id, { text: 'Anfrage abgelaufen.' });
      return;
    }

    clearTimeout(pending.timer);
    pendingSkillCreates.delete(id);

    if (action === 'skill_no') {
      bot.editMessageText('Skill-Erstellung abgebrochen.', {
        chat_id: pending.chatId,
        message_id: pending.msgId,
      }).catch(() => {});
      bot.answerCallbackQuery(query.id, { text: 'Abgebrochen' });
      log.info(`Skill-Create ${id}: Abgebrochen`);
      return;
    }

    // Execute creation with all security layers
    const result = executeSkillCreate(pending.params);
    if (result.ok) {
      const msg = `Skill '${result.skill.name}' erstellt (T${result.skill.tier}, ${result.skill.tools.length} Tools, ${result.skill.model}).`;
      const warning = result.warning ? `\n${result.warning}` : '';
      bot.editMessageText(msg + warning, {
        chat_id: pending.chatId,
        message_id: pending.msgId,
      }).catch(() => {});
      bot.answerCallbackQuery(query.id, { text: 'Erstellt!' });
      log.info(`Skill '${result.skill.name}' erstellt via Telegram`, { tier: result.skill.tier });
    } else {
      bot.editMessageText(`Fehler: ${result.error}`, {
        chat_id: pending.chatId,
        message_id: pending.msgId,
      }).catch(() => {});
      bot.answerCallbackQuery(query.id, { text: 'Fehler' });
      log.warn(`Skill-Create fehlgeschlagen: ${result.error}`);
    }
    return;
  }

  // ── T3 Approval ──
  const pending = pendingApprovals.get(id);

  if (!pending) {
    bot.answerCallbackQuery(query.id, { text: 'Anfrage abgelaufen.' });
    return;
  }

  clearTimeout(pending.timer);
  pendingApprovals.delete(id);

  const approved = action === 'approve';
  const statusText = approved ? 'Genehmigt' : 'Abgelehnt';

  bot.editMessageText(`${statusText} — ${pending.skill}`, {
    chat_id: pending.chatId,
    message_id: pending.msgId,
  }).catch(() => {});

  bot.answerCallbackQuery(query.id, { text: statusText });

  log.info(`Approval ${id}: ${statusText}`, { skill: pending.skill });
  pending.resolve({ approved });
}

// ─── Tier Helpers ───

// calcMaxTier is imported from tier-check.js

/**
 * Log action to action_log table.
 */
function logAction(skillName, tools, tier, decision) {
  try {
    getDB().prepare(
      `INSERT INTO action_log (tool, input, tier, decision, skill)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      tools.join(',').slice(0, 200),
      '',
      tier,
      decision,
      skillName,
    );
  } catch (err) {
    log.error('Action-Log Fehler', { error: err.message });
  }
}

export function stopTelegram() {
  // Clean up pending approvals
  for (const [id, pending] of pendingApprovals) {
    clearTimeout(pending.timer);
    pending.resolve(false);
  }
  pendingApprovals.clear();

  // Clean up pending skill creates
  for (const [id, pending] of pendingSkillCreates) {
    clearTimeout(pending.timer);
  }
  pendingSkillCreates.clear();

  if (bot) {
    bot.stopPolling();
    log.info('Telegram Bot gestoppt');
  }
}
