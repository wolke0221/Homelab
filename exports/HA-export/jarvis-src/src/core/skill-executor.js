import { getLogger } from './logger.js';
import { skillCreate, skillList, skillDelete } from './skill-tools.js';

const log = getLogger('skill-executor');

/**
 * Parse Claude's SKILL_SUGGEST output and validate.
 * Returns { ok, params, error } — does NOT create the skill yet (needs user confirmation).
 */
export function parseSkillSuggestion(text) {
  const match = text.match(/```SKILL_SUGGEST\s*([\s\S]*?)\s*```/);
  if (!match) {
    // Try fallback: maybe Claude wrapped it differently
    const fallback = text.match(/\{[\s\S]*"name"\s*:\s*"[\s\S]*"prompt"\s*:\s*"[\s\S]*\}/);
    if (!fallback) {
      return { ok: false, error: 'Kein SKILL_SUGGEST Block in Claudes Antwort gefunden' };
    }
    try {
      const params = JSON.parse(fallback[0]);
      return { ok: true, params };
    } catch (err) {
      return { ok: false, error: `JSON Parse-Fehler: ${err.message}` };
    }
  }

  try {
    const params = JSON.parse(match[1]);
    return { ok: true, params };
  } catch (err) {
    log.error('SKILL_SUGGEST Parse-Fehler', { error: err.message });
    return { ok: false, error: `JSON Parse-Fehler: ${err.message}` };
  }
}

/**
 * Validate and create a skill from parsed suggestion.
 * Calls skillCreate() which enforces all 9 security layers.
 */
export function executeSkillCreate(params) {
  return skillCreate(params);
}

/**
 * Format a skill suggestion as a readable preview string.
 */
export function formatSkillPreview(params) {
  const toolCount = (params.tools && params.tools.length > 0) ? params.tools.length : 0;
  const toolList = toolCount > 0 ? params.tools.join(', ') : 'keine (reiner Text-Skill)';
  return [
    `*Skill-Vorschlag:*`,
    `Name: ${params.name}`,
    `Beschreibung: ${params.description || '-'}`,
    `Keywords: ${(params.keywords || []).join(', ')}`,
    `Modell: ${params.model || 'sonnet'}`,
    `MaxTurns: ${params.maxTurns || 5}`,
    `Tools (${toolCount}): ${toolList}`,
  ].join('\n');
}

// Re-export for telegram.js direct use
export { skillList, skillDelete };

/**
 * Legacy: processSkillCommands for backwards compat with web.js
 * In hybrid mode, this is a no-op for the old JSON block format.
 */
export function processSkillCommands(text) {
  return { text, actions: [] };
}
