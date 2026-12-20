import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getLogger } from './logger.js';
import { buildCoreMemoryPrompt, recallGetRecent } from './memory.js';
import { sanitize } from './guardrails.js';
import { logUsage } from './token-tracker.js';
import { callWithRecovery, isRateLimit, isAuthError, isAuthErrorInText, refreshAuthToken, logIncident } from './error-handler.js';
import { getTier, canUseTool, expandWildcard } from './tier-check.js';

const log = getLogger('executor');

let config = {};

export function initExecutor(cfg) {
  config = cfg;
}

/**
 * Main entry point: send a message to Claude and get a response.
 */
export async function execute(message, options = {}) {
  const { skill, mode, tools, maxTurns, chatId, media } = options;
  const requestId = randomUUID().slice(0, 8);

  // Tier-Check: filter tools that are blocked right now
  // If media attached, inject Read tool so Claude can access the file
  let effectiveTools = tools;
  if (media?.path) {
    effectiveTools = [...(tools || [])];
    if (!effectiveTools.includes('Read')) {
      effectiveTools.push('Read');
    }
  }

  // Defense-in-Depth: Skills mit Web-Tools duerfen nicht in DB schreiben
  const WEB_TOOLS = ['WebSearch', 'WebFetch'];
  const WRITE_TOOLS = ['mcp__jarvis-memory__db_write', 'mcp__jarvis-memory__core_memory_update'];
  const hasWebAccess = effectiveTools?.some(t => WEB_TOOLS.includes(t));
  if (hasWebAccess) {
    const removed = WRITE_TOOLS.filter(t => effectiveTools.includes(t));
    if (removed.length > 0) {
      effectiveTools = effectiveTools.filter(t => !WRITE_TOOLS.includes(t));
      log.warn(`Web+Write Isolation: ${removed.join(', ')} entfernt fuer Skill ${skill?.name}`, { requestId });
    }
  }

  const filteredTools = filterToolsByTier(effectiveTools, { skill: skill?.name, mode, requestId });

  const systemPrompt = buildSystemPrompt(skill, chatId, mode, media);

  log.info(`Request ${requestId}: "${message.slice(0, 80)}..."`, { skill, mode });

  let result;
  try {
    result = await callWithRecovery(
      () => callClaude(systemPrompt, message, { tools: filteredTools, maxTurns: maxTurns || 10, model: skill?.model, timeout: skill?.timeout, requestId }),
      `skill:${skill?.name || 'unknown'} req:${requestId}`
    );
  } catch (err) {
    if (isRateLimit(err)) {
      log.warn(`Rate-Limit bei Request ${requestId}`);
      return { text: 'Rate-Limit erreicht. Bitte warte einen Moment und versuche es erneut.', usage: null, model: null, requestId };
    }
    if (isAuthError(err)) {
      log.error(`Auth-Fehler bei Request ${requestId}`, { error: err.message });
      return { text: 'Authentifizierung fehlgeschlagen. Credentials wurden automatisch erneuert — bitte nochmal versuchen.', usage: null, model: null, requestId };
    }
    throw err;
  }

  // Auth-error-in-text recovery: CLI exits 0 but returns auth error as text
  if (isAuthErrorInText(result.text)) {
    log.warn(`Auth-Fehler in Ergebnis erkannt [${requestId}] — versuche Token-Refresh`);
    logIncident('auth_error_in_text', result.text.slice(0, 200), `skill:${skill?.name || 'unknown'} req:${requestId}`);

    const refreshed = await refreshAuthToken();

    if (refreshed) {
      log.info(`Auth-Recovery: Token refreshed, Retry [${requestId}]`);
      try {
        result = await callWithRecovery(
          () => callClaude(systemPrompt, message, { tools: filteredTools, maxTurns: maxTurns || 10, model: skill?.model, timeout: skill?.timeout, requestId: requestId + '-r' }),
          `skill:${skill?.name || 'unknown'} req:${requestId}-retry`
        );
        if (isAuthErrorInText(result.text)) {
          log.error(`Auth-Recovery: Retry liefert erneut Auth-Fehler [${requestId}]`);
          logIncident('auth_retry_still_failed', result.text.slice(0, 200), `skill:${skill?.name || 'unknown'} req:${requestId}`);
          return { text: 'Authentifizierung fehlgeschlagen. Token konnte nicht erneuert werden — bitte im Terminal "claude login" ausfuehren.', usage: null, model: null, requestId };
        }
        log.info(`Auth-Recovery: Retry erfolgreich [${requestId}]`);
      } catch (retryErr) {
        log.error(`Auth-Recovery: Retry fehlgeschlagen [${requestId}]`, { error: retryErr.message });
        return { text: 'Authentifizierung fehlgeschlagen. Credentials konnten nicht erneuert werden.', usage: null, model: null, requestId };
      }
    } else {
      return { text: 'Authentifizierung fehlgeschlagen. Keine neueren Credentials verfuegbar.', usage: null, model: null, requestId };
    }
  }

  // Guardrails: sanitize output
  result.text = sanitize(result.text);

  // Token tracking
  if (result.usage) {
    logUsage(result.usage, { skill: skill?.name, mode, model: result.model, requestId });
  }

  log.info(`Request ${requestId} abgeschlossen`, {
    tokens: result.usage?.input_tokens,
    model: result.model,
  });

  return result;
}

/**
 * Pre-flight tier filter: removes tools that canUseTool() blocks.
 * Wildcards are expanded against the known TIER_MAP and each candidate runs
 * through the same check — nothing passes unclassified (fail-closed).
 * This is an ADDITIONAL layer on top of tool masking — it never adds tools
 * beyond what the pattern already covered, only removes.
 */
function filterToolsByTier(tools, context = {}) {
  if (!tools || tools.length === 0) return tools;

  const allowed = [];
  const blocked = [];
  const seen = new Set();

  // Expand wildcards to known tools; keep explicit names as-is
  const candidates = [];
  for (const tool of tools) {
    if (tool.includes('*')) {
      const expanded = expandWildcard(tool);
      if (expanded.length === 0) {
        blocked.push({ tool, reason: 'Wildcard ohne bekannte Tools (fail-closed)' });
        continue;
      }
      for (const t of expanded) {
        if (!seen.has(t)) { seen.add(t); candidates.push(t); }
      }
    } else if (!seen.has(tool)) {
      seen.add(tool);
      candidates.push(tool);
    }
  }

  for (const tool of candidates) {
    const result = canUseTool(tool, {
      skill: context.skill,
      // For cron mode: skip approval (already authorized by schedule)
      // canUseTool logs to action_log automatically
    });

    if (result.allowed) {
      allowed.push(tool);
    } else if (result.needsApproval && context.mode === 'cron') {
      // Cron jobs: T3 tools need pre-approval, block them
      blocked.push({ tool, reason: result.reason });
    } else if (result.needsApproval) {
      // Interactive: approval was already handled by telegram/web pre-check
      allowed.push(tool);
    } else {
      // T4 or hard-blocked
      blocked.push({ tool, reason: result.reason });
    }
  }

  if (blocked.length > 0) {
    log.warn(`Tier-Filter [${context.requestId}]: ${blocked.length} Tools blockiert`, {
      skill: context.skill,
      blocked: blocked.map(b => `${b.tool} (${b.reason})`),
    });
  }

  return allowed;
}

/**
 * Build the system prompt from Core Memory + Skill context + short-term context.
 */
function buildSystemPrompt(skill, chatId, mode, media) {
  const coreMemory = buildCoreMemoryPrompt();

  let prompt = `Du bist Jarvis, ein persoenlicher KI-Assistent.\n\n`;
  prompt += `## Gedaechtnis\n${coreMemory}\n\n`;

  // Short-term memory: last 2 conversation pairs (only for interactive, not cron)
  // Filter out skill-builder entries and polluted responses
  if (chatId && mode !== 'cron') {
    const recent = recallGetRecent(chatId, 12)
      .filter(r => r.skill !== 'skill-builder')
      .filter(r => !(r.role === 'user' && /erstelle.*skill|skill.*erstellen|skill.*bauen|neuer.*skill/i.test(r.message)))
      .slice(0, 4);
    if (recent.length > 0) {
      const contextLines = recent.map(r => {
        const msg = r.message.length > 500 ? r.message.slice(0, 500) + '...' : r.message;
        return `${r.role === 'user' ? 'User' : 'Jarvis'}: ${msg}`;
      });
      prompt += `## Letzter Kontext\n${contextLines.join('\n')}\n\n`;
    }
  }

  // Media context: tell Claude about the attached file
  if (media?.path) {
    prompt += `## Angehaengte Datei\n`;
    prompt += `Der User hat eine Datei gesendet (media#${media.id}): ${media.path} (${media.mimeType || 'unbekannt'})\n`;
    prompt += `Die Datei ist bereits in der Medienbibliothek gespeichert (ID: ${media.id}).\n`;
    prompt += `Nutze das Read-Tool um die Datei zu oeffnen und zu analysieren.\n\n`;
  }

  // Media hint: MEDIA_SEND pattern for sending stored files back
  prompt += `Um ein gespeichertes Bild/Dokument an den User zurueckzuschicken, schreibe [MEDIA_SEND:id] in deine Antwort (z.B. [MEDIA_SEND:42]). Nutze media_search oder media_list um Medien zu finden.\n\n`;

  prompt += `Antworte auf Deutsch. Sei knapp und hilfreich.\n`;

  if (skill?.prompt) {
    prompt += `\n## Skill: ${skill.name}\n${skill.prompt}\n`;
  }

  return prompt;
}

/**
 * Call Claude via CLI stream-json.
 */
function callClaude(systemPrompt, message, options = {}) {
  return new Promise((resolve, reject) => {
    const { tools, maxTurns, model, timeout: skillTimeout, requestId } = options;
    const timeout = skillTimeout || config.claude?.timeout || 120000;

    const MODEL_MAP = {
      opus: 'claude-opus-4-6',
      sonnet: 'claude-sonnet-4-6',
      haiku: 'claude-haiku-4-5-20251001',
    };

    const args = [
      '-p',
      '--output-format', 'json',
      '--verbose',
      '--max-turns', String(maxTurns),
      '--system-prompt', systemPrompt,
    ];

    // Model selection from skill config
    if (model && MODEL_MAP[model]) {
      args.push('--model', MODEL_MAP[model]);
    }

    // Tool filtering — comma-separated list in single argument
    if (tools && tools.length > 0) {
      args.push('--allowedTools', tools.join(','));
    }

    log.info(`CLI call [${requestId}]`, { tools: tools || [], model: args.find((a, i) => args[i-1] === '--model') || 'default' });

    const proc = spawn('claude', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout,
    });

    // Send message via stdin (more reliable than positional arg)
    proc.stdin.write(message);
    proc.stdin.end();

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });

    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      reject(new Error(`Claude Timeout nach ${timeout}ms [${requestId}]`));
    }, timeout);

    proc.on('close', (code) => {
      clearTimeout(timer);

      // Always log stderr if present
      if (stderr.trim()) {
        log.warn(`CLI stderr [${requestId}]`, { code, stderr: stderr.slice(0, 500) });
      }

      if (code !== 0 && !stdout) {
        log.error(`CLI Exit ${code} [${requestId}]`, { stderr: stderr.slice(0, 500) });
        reject(new Error(`Claude CLI Exit ${code}: ${stderr.slice(0, 200)}`));
        return;
      }

      try {
        const result = parseStreamJson(stdout, requestId);
        log.info(`CLI result [${requestId}]`, { textLen: result.text?.length, textPreview: result.text?.slice(0, 150) });
        resolve(result);
      } catch (err) {
        log.error(`Parse-Fehler [${requestId}]`, { error: err.message, stdoutLen: stdout.length });
        reject(err);
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Parse stream-json output from Claude CLI.
 * Extracts the final assistant message and usage stats.
 */
function parseStreamJson(output, requestId) {
  // Support both JSON (single object) and stream-json (newline-delimited)
  const trimmed = output.trim();
  let text = '';
  let usage = null;
  let model = null;

  // Try parsing as JSON array first (--output-format json)
  try {
    const json = JSON.parse(trimmed);
    if (Array.isArray(json)) {
      // JSON format: array of events — find result and last assistant text
      let longestAssistantText = '';
      let lastAssistantText = '';
      for (const event of json) {
        if (event.type === 'assistant' && event.message?.content) {
          let assistantText = '';
          for (const block of event.message.content) {
            if (block.type === 'text') assistantText += block.text;
          }
          if (assistantText) {
            lastAssistantText = assistantText;
            if (assistantText.length > longestAssistantText.length) {
              longestAssistantText = assistantText;
            }
          }
        }
        if (event.type === 'result') {
          if (event.result) text = event.result;
          if (event.usage) usage = event.usage;
          if (event.model) model = event.model;
          if (event.total_cost_usd !== undefined) {
            usage = usage || {};
            usage.total_cost_usd = event.total_cost_usd;
          }
        }
        if (event.type === 'system' && event.model) model = event.model;
      }
      // Fallback: if result is empty or very short, use the longest assistant text block
      if ((!text || text.length < 100) && longestAssistantText.length > (text?.length || 0)) {
        log.warn(`Result zu kurz (${text?.length || 0} Zeichen) [${requestId}] — verwende laengsten Assistant-Text (${longestAssistantText.length} Zeichen)`);
        text = longestAssistantText;
      }
      if (text) {
        return { text: text.trim(), usage, model, requestId };
      }
    } else if (json.result !== undefined) {
      // Single object format
      text = typeof json.result === 'string' ? json.result : '';
      model = json.model || null;
      if (json.usage) usage = json.usage;
      if (json.total_cost_usd !== undefined) {
        usage = usage || {};
        usage.total_cost_usd = json.total_cost_usd;
      }
      // Fallback: if result is empty but we had assistant text blocks, use the longest one
      if (!text && json.type === 'result') {
        // result field empty — scan conversation messages for assistant text
        // This shouldn't happen often, but handles edge cases where Claude
        // ends with a tool_use and no final text
        log.warn(`Result leer [${requestId}] — kein Fallback im Single-Object-Format verfuegbar`);
      }
      if (text) {
        return { text: text.trim(), usage, model, requestId };
      }
    }
  } catch {
    // Not valid JSON — fall through to stream parsing
  }

  // Stream-json fallback: newline-delimited JSON events
  const lines = trimmed.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;

    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }

    // Collect assistant text blocks (take last assistant message's text)
    if (event.type === 'assistant' && event.message?.content) {
      let assistantText = '';
      for (const block of event.message.content) {
        if (block.type === 'text') {
          assistantText += block.text;
        }
      }
      if (assistantText) {
        text = assistantText;
      }
    }

    // Content block deltas (streaming)
    if (event.type === 'content_block_delta' && event.delta?.text) {
      text += event.delta.text;
    }

    // Result message (final)
    if (event.type === 'result') {
      if (event.result) {
        text = event.result;
      }
      if (event.usage) usage = event.usage;
      if (event.model) model = event.model;
      if (event.total_cost_usd !== undefined) {
        usage = usage || {};
        usage.total_cost_usd = event.total_cost_usd;
      }
    }

    // System message with model info
    if (event.type === 'system' && event.model) {
      model = event.model;
    }
  }

  if (!text) {
    // Dump raw output to file for debugging
    try {
      writeFileSync(join(process.cwd(), 'logs', `debug-${requestId}.json`), output);
      log.warn(`Keine Antwort erhalten [${requestId}] — raw output in logs/debug-${requestId}.json`);
    } catch {
      log.warn(`Keine Antwort erhalten [${requestId}]`, { stdoutLen: output.length });
    }
    text = 'Entschuldigung, ich konnte keine Antwort generieren.';
  }

  return { text: text.trim(), usage, model, requestId };
}

/**
 * Heartbeat injection for long-running tasks.
 * Called by the skill executor when turns > 5.
 */
export function buildHeartbeat(originalPrompt, turn) {
  return `[SYSTEM: HEARTBEAT] Reminder: Dein Ziel war: "${originalPrompt.slice(0, 200)}"
Du bist bei Turn ${turn}. Kurze Reflexion: Was fehlt noch? Dann weiter.`;
}
