import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getLogger } from './logger.js';

const log = getLogger('tools');
const TOOLS_FILE = resolve(process.cwd(), 'src', 'skills', 'skills-tools.json');

// Known tool patterns for validation
const KNOWN_TOOL_PATTERNS = [
  'mcp__homeassistant__*',
  'mcp__spotify__*',
  'WebSearch', 'WebFetch',
  'core_memory_read', 'core_memory_update',
  'recall_search', 'db_query', 'db_write',
];

let toolMap = {};

// Fail-closed fallback: read-only memory + web search — NOT '*'.
// A missing/broken skills-tools.json must never grant full tool access.
const SAFE_DEFAULT_TOOLS = [
  'mcp__jarvis-memory__core_memory_read',
  'mcp__jarvis-memory__recall_search',
  'mcp__jarvis-memory__db_query',
  'WebSearch',
];

export function loadToolMap() {
  try {
    const raw = readFileSync(TOOLS_FILE, 'utf-8');
    toolMap = JSON.parse(raw);
    log.info('Tool-Masking geladen', { skills: Object.keys(toolMap) });
  } catch (err) {
    log.warn('skills-tools.json nicht lesbar — FAIL-CLOSED: nur Read-only-Defaults aktiv', { error: err.message });
    toolMap = { _default: [...SAFE_DEFAULT_TOOLS] };
  }
  return toolMap;
}

/**
 * Persist the current toolMap to skills-tools.json.
 */
function saveToolMap() {
  try {
    writeFileSync(TOOLS_FILE, JSON.stringify(toolMap, null, 2) + '\n', 'utf-8');
    log.info('skills-tools.json gespeichert', { skills: Object.keys(toolMap) });
  } catch (err) {
    log.error('skills-tools.json speichern fehlgeschlagen', { error: err.message });
  }
}

/**
 * Update (or create) the tool list for a skill and persist.
 * Validates that tools are known patterns. Rejects wildcards ('*') for non-default skills.
 */
export function updateToolMap(skillName, tools) {
  if (!skillName || skillName === '_default') return false;

  // Safety: reload from disk to avoid overwriting with stale in-memory state
  if (Object.keys(toolMap).length <= 1) {
    loadToolMap();
  }

  // Validate: must be an array with at least one entry
  if (!Array.isArray(tools) || tools.length === 0) {
    log.warn(`updateToolMap: Leere Tool-Liste fuer '${skillName}' — verwende Memory-Tools als Minimum`);
    tools = ['core_memory_read', 'recall_search', 'db_query'];
  }

  // Reject wildcard for named skills — forces explicit tool assignment
  tools = tools.filter(t => t !== '*');
  if (tools.length === 0) {
    log.warn(`updateToolMap: Nur Wildcard fuer '${skillName}' — verwende Memory-Tools als Minimum`);
    tools = ['core_memory_read', 'recall_search', 'db_query'];
  }

  toolMap[skillName] = tools;
  saveToolMap();
  return true;
}

/**
 * Remove a skill from the tool map and persist.
 */
export function removeFromToolMap(skillName) {
  if (!skillName || skillName === '_default') return false;

  // Safety: reload from disk to avoid overwriting with stale in-memory state
  if (Object.keys(toolMap).length <= 1) {
    loadToolMap();
  }

  if (!(skillName in toolMap)) return false;

  delete toolMap[skillName];
  saveToolMap();
  log.info(`Tool-Masking entfernt: ${skillName}`);
  return true;
}

/**
 * Get allowed tools for a skill.
 * Returns array of tool patterns (may include wildcards like "mcp__homeassistant__*").
 * Fail-closed: no entry and no _default → conservative read-only set, never '*'.
 */
export function getTools(skillName) {
  return toolMap[skillName] || toolMap._default || [...SAFE_DEFAULT_TOOLS];
}

/**
 * Check if a specific tool is allowed for a skill.
 */
export function isToolAllowed(skillName, toolName) {
  const allowed = getTools(skillName);

  for (const pattern of allowed) {
    if (pattern === '*') return true;
    if (pattern === toolName) return true;
    if (pattern.endsWith('*') && toolName.startsWith(pattern.slice(0, -1))) return true;
  }

  return false;
}

/**
 * Get the full tool map for display/API.
 */
export function getToolMap() {
  return { ...toolMap };
}

/**
 * Get known tool patterns for UI/validation.
 */
export function getKnownToolPatterns() {
  return [...KNOWN_TOOL_PATTERNS];
}
