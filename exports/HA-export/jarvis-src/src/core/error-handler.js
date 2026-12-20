import { getDB } from './db.js';
import { getLogger } from './logger.js';
import { execSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
const log = getLogger('error');

let authAlertSent = false;

const CRED_PATH = resolve(process.cwd(), '.claude', '.credentials.json');

/**
 * Log an incident to the database.
 */
export function logIncident(type, detail, context) {
  try {
    getDB().prepare(
      'INSERT INTO incidents (type, detail, context) VALUES (?, ?, ?)'
    ).run(type, String(detail).slice(0, 2000), context || null);
  } catch (err) {
    log.error('Incident-Log Fehler', { error: err.message });
  }
}

/**
 * Check if an error is an MCP crash.
 */
export function isMcpCrash(err) {
  const msg = err?.message || '';
  return msg.includes('MCP') || msg.includes('mcp') ||
         msg.includes('server disconnected') || msg.includes('connection refused') ||
         msg.includes('ECONNREFUSED') || msg.includes('spawn');
}

/**
 * Check if an error is an authentication failure.
 */
export function isAuthError(err) {
  const msg = err?.message || '';
  return msg.includes('authenticate') || msg.includes('auth') ||
         msg.includes('401') || msg.includes('credential') ||
         msg.includes('token') || msg.includes('Unauthorized');
}

/**
 * Reset the auth alert flag (e.g. after successful credential refresh).
 */
export function resetAuthAlert() {
  authAlertSent = false;
}

/**
 * Check if a result text (not an Error) contains an auth failure from Claude CLI.
 * CLI sometimes exits 0 but returns the auth error as text.
 */
export function isAuthErrorInText(text) {
  if (!text || text.length > 500) return false;
  return /Failed to authenticate|authentication_error|token.*revoked|OAuth.*expired/i.test(text);
}

/**
 * Attempt to refresh the OAuth token via Claude CLI.
 * `claude auth status` and `claude --version` can trigger auto-refresh
 * if the access token is expired but the refresh token is still valid.
 * Returns true if the credentials file was updated (new token written).
 */
export async function refreshAuthToken() {
  try {
    const before = existsSync(CRED_PATH) ? statSync(CRED_PATH).mtimeMs : 0;

    // `claude auth status --json` triggers token auto-refresh internally
    const output = execSync('claude auth status --json 2>&1', {
      timeout: 15000,
      stdio: 'pipe',
    }).toString();

    const after = existsSync(CRED_PATH) ? statSync(CRED_PATH).mtimeMs : 0;

    let loggedIn = false;
    try { loggedIn = JSON.parse(output).loggedIn === true; } catch {}

    if (after > before) {
      log.info('Auth-Token refreshed via CLI (Credentials-Datei aktualisiert)');
      resetAuthAlert();
      return true;
    }
    if (loggedIn) {
      log.info('Auth-Status: eingeloggt (Token noch gueltig)');
      return true;
    }
    log.info('Auth-Refresh: Status nicht eingeloggt, Datei unveraendert');
    return false;
  } catch (err) {
    log.warn('Auth-Refresh fehlgeschlagen', { error: err.message?.slice(0, 200) });
    return false;
  }
}

/**
 * Check if an error is a rate limit (429).
 */
export function isRateLimit(err) {
  const msg = err?.message || '';
  return msg.includes('429') || msg.includes('rate limit') ||
         msg.includes('Rate limit') || msg.includes('too many requests');
}

/**
 * Wrap a function with MCP crash recovery (1x retry + incident log).
 */
export async function callWithRecovery(fn, context) {
  try {
    return await fn();
  } catch (err) {
    if (isMcpCrash(err)) {
      log.warn('MCP-Crash erkannt, 1x Retry...', { error: err.message, context });
      logIncident('mcp_crash', err.message, context);

      // One retry — MCP server may auto-restart
      try {
        return await fn();
      } catch (retryErr) {
        log.error('MCP-Crash Retry fehlgeschlagen', { error: retryErr.message });
        logIncident('mcp_crash_retry_failed', retryErr.message, context);
        throw retryErr;
      }
    }

    if (isAuthError(err)) {
      log.error('Auth-Fehler erkannt', { error: err.message, context });
      logIncident('auth_error', err.message, context);

      const refreshed = await refreshAuthToken();
      if (refreshed) {
        log.info('Auth-Recovery: Token refreshed, 1x Retry...', { context });
        try {
          const retryResult = await fn();
          log.info('Auth-Recovery: Retry erfolgreich', { context });
          return retryResult;
        } catch (retryErr) {
          log.error('Auth-Recovery: Retry fehlgeschlagen', { error: retryErr.message });
          logIncident('auth_retry_failed', retryErr.message, context);
        }
      }

      if (!authAlertSent) {
        authAlertSent = true;
        try {
          const { sendToOwner } = await import('../interfaces/telegram.js');
          await sendToOwner(
            'Jarvis Auth-Fehler: OAuth-Token abgelaufen.\n\n' +
            'Bitte Addon-Login erneuern:\n' +
            '1. Claude Terminal Addon oeffnen\n' +
            '2. HOME=/tmp/j claude auth login --claudeai\n' +
            '3. cp /tmp/j/.claude/.credentials.json /config/jarvis-v3/.claude/.credentials.json\n' +
            '4. Jarvis Addon neustarten'
          );
        } catch (alertErr) {
          log.error('Auth-Alert fehlgeschlagen', { error: alertErr.message });
        }
      }
      throw err;
    }

    if (isRateLimit(err)) {
      log.warn('Rate-Limit erreicht', { error: err.message, context });
      logIncident('rate_limit', err.message, context);
      throw err; // Caller handles waiting/notification
    }

    throw err;
  }
}

/**
 * Get recent incidents.
 */
export function getRecentIncidents(limit = 20) {
  return getDB().prepare(
    'SELECT * FROM incidents ORDER BY id DESC LIMIT ?'
  ).all(limit);
}

/**
 * Resolve an incident.
 */
export function resolveIncident(id) {
  getDB().prepare('UPDATE incidents SET resolved = 1 WHERE id = ?').run(id);
}

/**
 * Setup global uncaught error handlers.
 */
export function setupGlobalHandlers() {
  process.on('uncaughtException', (err) => {
    log.error('Uncaught Exception', { error: err.message, stack: err.stack?.slice(0, 500) });
    logIncident('uncaught_exception', err.message, err.stack?.slice(0, 500));
    // Don't exit — let the bot keep running
  });

  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    log.error('Unhandled Rejection', { error: msg });
    logIncident('unhandled_rejection', msg);
    // Don't exit — let the bot keep running
  });
}
