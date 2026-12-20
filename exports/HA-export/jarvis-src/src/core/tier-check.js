import { getDB } from './db.js';
import { getLogger } from './logger.js';

const log = getLogger('tier');

// Tier classification for tools
const TIER_MAP = {
  // T0 — No risk: read-only
  'mcp__homeassistant__ha_get_state': 0,
  'mcp__homeassistant__ha_get_bulk_status': 0,
  'mcp__homeassistant__ha_search_entities': 0,
  'mcp__homeassistant__ha_get_overview': 0,
  'mcp__homeassistant__ha_get_logbook': 0,
  'mcp__homeassistant__ha_eval_template': 0,
  'mcp__homeassistant__ha_get_domain_docs': 0,
  'mcp__homeassistant__ha_deep_search': 0,
  'mcp__homeassistant__ha_get_operation_status': 0,
  'mcp__homeassistant__ha_config_get_automation': 0,
  'mcp__homeassistant__ha_config_get_script': 0,
  'mcp__homeassistant__ha_config_list_helpers': 0,
  'mcp__spotify__getNowPlaying': 0,
  'mcp__spotify__getQueue': 0,
  'mcp__spotify__getRecentlyPlayed': 0,
  'mcp__spotify__getMyPlaylists': 0,
  'mcp__spotify__getPlaylistTracks': 0,
  'mcp__spotify__getAlbums': 0,
  'mcp__spotify__getAlbumTracks': 0,
  'mcp__spotify__getAvailableDevices': 0,
  'mcp__spotify__getUsersSavedTracks': 0,
  'mcp__spotify__checkUsersSavedAlbums': 0,
  'mcp__spotify__searchSpotify': 0,
  'core_memory_read': 0,
  'recall_search': 0,
  'db_query': 0,
  'mcp__jarvis-memory__core_memory_read': 0,
  'mcp__jarvis-memory__recall_search': 0,
  'mcp__jarvis-memory__db_query': 0,
  'mcp__jarvis-memory__media_search': 0,
  'mcp__jarvis-memory__media_list': 0,
  'mcp__jarvis-memory__media_send': 0,
  'mcp__jarvis-memory__media_delete': 3,
  'mcp__jarvis-memory__media_update_description': 1,

  // T1 — Low risk: everyday actions
  'mcp__homeassistant__ha_call_service': 1,
  'mcp__homeassistant__ha_bulk_control': 1,
  'mcp__spotify__playMusic': 1,
  'mcp__spotify__resumePlayback': 1,
  'mcp__spotify__pausePlayback': 1,
  'mcp__spotify__skipToNext': 1,
  'mcp__spotify__skipToPrevious': 1,
  'mcp__spotify__setVolume': 1,
  'mcp__spotify__adjustVolume': 1,
  'mcp__spotify__addToQueue': 1,
  'mcp__spotify__addTracksToPlaylist': 1,
  'mcp__spotify__createPlaylist': 1,
  'mcp__spotify__saveOrRemoveAlbumForUser': 1,
  'core_memory_update': 1,
  'db_write': 1,
  'mcp__jarvis-memory__core_memory_update': 1,
  'mcp__jarvis-memory__db_write': 1,

  // T2 — Medium risk: climate, automations, scenes
  'mcp__homeassistant__ha_config_set_automation': 2,
  'mcp__homeassistant__ha_config_set_script': 2,
  'mcp__homeassistant__ha_config_set_helper': 2,

  // T3 — High risk: needs approval
  'mcp__homeassistant__ha_config_remove_automation': 3,
  'mcp__homeassistant__ha_config_remove_script': 3,
  'mcp__homeassistant__ha_config_remove_helper': 3,

  // T4 — Critical: always blocked
  'mcp__homeassistant__ha_backup_create': 4,
  'mcp__homeassistant__ha_backup_restore': 4,

  // ── Claude-CLI Built-in Tools ──
  // Read-only built-ins: safe
  'Read': 0,
  'Glob': 0,
  'Grep': 0,
  'WebSearch': 0,
  'WebFetch': 0,
  // Shell/file-write built-ins: full system access — never via skills
  'Bash': 4,
  'Write': 4,
  'Edit': 4,
  'NotebookEdit': 4,
  'Task': 4,
};

/**
 * Get tier for a tool.
 * FAIL-CLOSED: unknown tools default to T3 (needs approval) — a security
 * system must not auto-allow what it cannot classify.
 */
export function getTier(toolName) {
  if (TIER_MAP[toolName] !== undefined) return TIER_MAP[toolName];

  // Pattern matching for unknown tools within known namespaces
  if (toolName.startsWith('mcp__homeassistant__ha_config_remove')) return 3;
  if (toolName.startsWith('mcp__homeassistant__ha_backup')) return 4;
  if (toolName.startsWith('mcp__homeassistant__')) return 1;
  if (toolName.startsWith('mcp__spotify__')) return 1;
  // Memory namespace: default T1 (not T0) — T0 only for explicitly listed tools.
  // A future write/delete tool must not be silently auto-allowed.
  if (toolName.startsWith('mcp__jarvis-memory__')) return 1;

  return 3; // Unknown tool → approval required (fail-closed)
}

/**
 * Expand a wildcard pattern ('prefix*' or '*') against the known TIER_MAP.
 * Returns the list of matching known tools. Unknown tools are intentionally
 * NOT included — fail-closed: what we can't classify, we don't hand out.
 */
export function expandWildcard(pattern) {
  const tools = Object.keys(TIER_MAP);
  if (pattern === '*') return tools;
  if (!pattern.endsWith('*')) return TIER_MAP[pattern] !== undefined ? [pattern] : [];
  const prefix = pattern.slice(0, -1);
  return tools.filter(t => t.startsWith(prefix));
}

/**
 * Check if a tool can be used right now.
 * Returns { allowed, reason, needsApproval }
 */
export function canUseTool(toolName, options = {}) {
  const tier = getTier(toolName);
  const hour = options.hour ?? new Date().getHours();
  const isNight = hour >= 23 || hour < 7;

  let decision;

  switch (tier) {
    case 0:
      decision = { allowed: true, reason: 'T0: auto-allow', needsApproval: false };
      break;

    case 1:
      decision = { allowed: true, reason: 'T1: auto-allow + log', needsApproval: false };
      break;

    case 2:
      if (isNight) {
        decision = { allowed: false, reason: 'T2: Nachtsperre (23-07)', needsApproval: true };
      } else {
        decision = { allowed: true, reason: 'T2: auto-allow (Tag)', needsApproval: false };
      }
      break;

    case 3:
      decision = { allowed: false, reason: 'T3: Genehmigung erforderlich', needsApproval: true };
      break;

    case 4:
      decision = { allowed: false, reason: 'T4: gesperrt', needsApproval: false };
      break;

    default:
      decision = { allowed: false, reason: `Unbekannter Tier: ${tier}`, needsApproval: false };
  }

  // Log to action_log
  logAction(toolName, tier, decision, options);

  return { ...decision, tier };
}

/**
 * Log every tier decision to the database.
 */
function logAction(toolName, tier, decision, options = {}) {
  try {
    getDB().prepare(
      `INSERT INTO action_log (tool, input, tier, decision, approved_by, skill, latency_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      toolName,
      options.input || '',
      tier,
      decision.allowed ? 'allowed' : (decision.needsApproval ? 'pending' : 'denied'),
      options.approvedBy || null,
      options.skill || null,
      options.latencyMs || null,
    );
  } catch (err) {
    log.error('Action-Log Fehler', { error: err.message });
  }
}

/**
 * Approve a pending T3 action.
 */
export function approveAction(actionId) {
  getDB().prepare(
    "UPDATE action_log SET decision = 'allowed', approved_by = 'user_telegram' WHERE id = ?"
  ).run(actionId);
  log.info(`Action ${actionId} genehmigt`);
}

/**
 * Deny a pending T3 action.
 */
export function denyAction(actionId) {
  getDB().prepare(
    "UPDATE action_log SET decision = 'denied', approved_by = 'user_telegram' WHERE id = ?"
  ).run(actionId);
  log.info(`Action ${actionId} abgelehnt`);
}

/**
 * Calculate the effective maximum tier across a tool list.
 * Expands wildcards against the tier map. T4 is excluded (always blocked globally).
 */
export function calcMaxTier(tools) {
  if (!tools || tools.length === 0) return 0;
  if (tools.includes('*')) return 3;

  let max = 0;
  for (const pattern of tools) {
    if (pattern.endsWith('*')) {
      const prefix = pattern.slice(0, -1);
      for (const [tool, tier] of Object.entries(TIER_MAP)) {
        if (tool.startsWith(prefix) && tier < 4 && tier > max) max = tier;
      }
    } else {
      const tier = getTier(pattern);
      if (tier < 4 && tier > max) max = tier;
    }
  }
  return max;
}

/**
 * Get the full tier map for display/API.
 */
export function getTierMap() {
  return { ...TIER_MAP };
}
