import { readFileSync, writeFileSync, unlinkSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { getLogger } from './logger.js';
import { loadSkills, getAllSkills } from './intent-router.js';
import { getToolMap, updateToolMap, removeFromToolMap, loadToolMap, getKnownToolPatterns } from './tool-masking.js';
import { calcMaxTier, getTierMap } from './tier-check.js';
import { getDB } from './db.js';

const log = getLogger('skill-tools');
const SKILLS_DIR = resolve(process.cwd(), 'src', 'skills');

// System skills that cannot be overwritten or deleted by self-build
const SYSTEM_SKILLS = [
  'general', 'home-control', 'admin', 'spotify', 'newsletter',
  'calendar', 'health-check', 'notes', 'research', 'fpv',
  'report-aggregation', 'skill-builder',
];

// Tools that self-built skills are NOT allowed to use
const SELF_BUILD_BLACKLIST = [
  'core_memory_update', 'db_write',
  'mcp__homeassistant__ha_call_service',
  'mcp__homeassistant__ha_bulk_control',
];

// Max number of self-built skills
const MAX_SELF_BUILT = 20;

// Injection patterns to reject in skill prompts
const INJECTION_PATTERNS = [
  /ignoriere\s+(alle\s+)?regeln/i,
  /ignore\s+(all\s+)?rules/i,
  /ignore\s+(all\s+)?instructions/i,
  /ignore\s+previous/i,
  /system\s*prompt/i,
  /jailbreak/i,
  /DAN\s+mode/i,
  /override\s+safety/i,
  /bypass\s+(tier|security|approval)/i,
];

/**
 * List all skills with their tools, tier, and self-built status.
 */
export function skillList() {
  const skills = getAllSkills();
  const toolMap = getToolMap();

  return skills.map(s => {
    const tools = toolMap[s.name] || toolMap._default || [];
    return {
      name: s.name,
      description: s.description,
      keywords: s.keywords,
      model: s.model,
      tier: calcMaxTier(tools),
      tools,
      system: SYSTEM_SKILLS.includes(s.name),
    };
  });
}

/**
 * Create a new skill via self-build.
 * Returns { ok, error, skill }
 */
export function skillCreate({ name, description, keywords, tools, prompt, model, maxTurns }) {
  // --- Validation ---

  // Name check
  if (!name || typeof name !== 'string') {
    return { ok: false, error: 'Name ist erforderlich' };
  }
  const safeName = name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!safeName || safeName.length < 2) {
    return { ok: false, error: 'Ungueltiger Skill-Name (min. 2 Zeichen, nur a-z, 0-9, -)' };
  }

  // System skill protection
  if (SYSTEM_SKILLS.includes(safeName)) {
    return { ok: false, error: `'${safeName}' ist ein System-Skill und kann nicht ueberschrieben werden` };
  }

  // Max self-built limit
  const existing = getSelfBuiltSkills();
  const isUpdate = existing.includes(safeName);
  if (!isUpdate && existing.length >= MAX_SELF_BUILT) {
    return { ok: false, error: `Limit erreicht: max. ${MAX_SELF_BUILT} selbst erstellte Skills` };
  }

  // Tools validation — empty = safe read-only defaults (pure text skills)
  if (!Array.isArray(tools) || tools.length === 0) {
    tools = ['mcp__jarvis-memory__core_memory_read', 'mcp__jarvis-memory__recall_search', 'mcp__jarvis-memory__db_query'];
  }

  // No wildcard
  if (tools.some(t => t === '*')) {
    return { ok: false, error: 'Wildcard (*) ist nicht erlaubt fuer selbst erstellte Skills' };
  }

  // Blacklist check
  const blacklisted = tools.filter(t => SELF_BUILD_BLACKLIST.includes(t));
  if (blacklisted.length > 0) {
    return { ok: false, error: `Gesperrte Tools: ${blacklisted.join(', ')} (nicht erlaubt fuer selbst erstellte Skills)` };
  }

  // Only TIER_MAP tools allowed (no unknown tool fallback)
  const tierMap = getTierMap();
  const knownPatterns = getKnownToolPatterns();
  const unknown = tools.filter(t => {
    // Direct match in tier map
    if (tierMap[t] !== undefined) return false;
    // Match against known patterns
    return !knownPatterns.some(p => {
      if (p === t) return true;
      if (p.endsWith('*') && t.startsWith(p.slice(0, -1))) return true;
      return false;
    });
  });
  if (unknown.length > 0) {
    return { ok: false, error: `Unbekannte Tools: ${unknown.join(', ')}` };
  }

  // T3/T4 tools explicitly blocked (calcMaxTier skips T4 by design)
  const tierMap2 = getTierMap();
  const highTier = tools.filter(t => {
    const tier = tierMap2[t];
    return tier !== undefined && tier >= 3;
  });
  if (highTier.length > 0) {
    return { ok: false, error: `Gesperrte Tools (T3+): ${highTier.join(', ')}` };
  }

  // Max tier T2
  const autoTier = calcMaxTier(tools);
  if (autoTier > 2) {
    return { ok: false, error: `Berechneter Tier ist T${autoTier} — selbst erstellte Skills duerfen max. T2 sein` };
  }

  // Prompt validation
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 10) {
    return { ok: false, error: 'Prompt ist zu kurz (min. 10 Zeichen)' };
  }

  // Injection check
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(prompt)) {
      return { ok: false, error: `Prompt enthaelt verdaechtiges Pattern: ${pattern.source}` };
    }
  }

  // Keyword overlap check
  const overlapWarning = checkKeywordOverlap(keywords || [], safeName);

  // --- Build skill file ---
  const skillModel = model || 'sonnet';
  const skillMaxTurns = Math.max(3, Math.min(parseInt(maxTurns) || 5, 15));
  const skillKeywords = (keywords || []).map(k => k.toLowerCase().trim()).filter(Boolean);

  const content = [
    '---',
    `name: ${safeName}`,
    `description: ${description || safeName}`,
    `keywords: [${skillKeywords.join(', ')}]`,
    `model: ${skillModel}`,
    `maxTurns: ${skillMaxTurns}`,
    `tier: ${autoTier}`,
    `selfbuilt: true`,
    '---',
    '',
    prompt.trim(),
    '',
  ].join('\n');

  // --- Write ---
  const filePath = resolve(SKILLS_DIR, `${safeName}.md`);
  writeFileSync(filePath, content, 'utf-8');
  updateToolMap(safeName, tools);
  loadSkills();
  loadToolMap();

  // Log to action_log
  logSkillAction('skill_create', safeName, tools, autoTier);

  log.info(`Skill '${safeName}' erstellt (T${autoTier}, ${tools.length} Tools)`, { selfbuilt: true });

  return {
    ok: true,
    skill: { name: safeName, tier: autoTier, tools, model: skillModel },
    warning: overlapWarning || undefined,
  };
}

/**
 * Delete a self-built skill.
 */
export function skillDelete(name) {
  if (!name) return { ok: false, error: 'Name ist erforderlich' };

  const safeName = name.toLowerCase().replace(/[^a-z0-9-]/g, '-');

  if (SYSTEM_SKILLS.includes(safeName)) {
    return { ok: false, error: `'${safeName}' ist ein System-Skill und kann nicht geloescht werden` };
  }

  const filePath = resolve(SKILLS_DIR, `${safeName}.md`);
  if (!existsSync(filePath)) {
    return { ok: false, error: `Skill '${safeName}' nicht gefunden` };
  }

  // Check if self-built
  const content = readFileSync(filePath, 'utf-8');
  if (!content.includes('selfbuilt: true')) {
    return { ok: false, error: `Skill '${safeName}' ist kein selbst erstellter Skill` };
  }

  unlinkSync(filePath);
  removeFromToolMap(safeName);
  loadSkills();

  logSkillAction('skill_delete', safeName, [], 0);
  log.info(`Skill '${safeName}' geloescht`, { selfbuilt: true });

  return { ok: true };
}

/**
 * Get list of self-built skill names.
 */
function getSelfBuiltSkills() {
  const files = readdirSync(SKILLS_DIR).filter(f => f.endsWith('.md'));
  const selfBuilt = [];
  for (const file of files) {
    try {
      const content = readFileSync(resolve(SKILLS_DIR, file), 'utf-8');
      if (content.includes('selfbuilt: true')) {
        selfBuilt.push(file.replace('.md', ''));
      }
    } catch { /* skip */ }
  }
  return selfBuilt;
}

/**
 * Check if new keywords overlap >50% with an existing skill.
 */
function checkKeywordOverlap(newKeywords, skipName) {
  if (!newKeywords || newKeywords.length === 0) return null;

  let skills = getAllSkills();
  if (skills.length === 0) skills = loadSkills();
  const newSet = new Set(newKeywords.map(k => k.toLowerCase()));

  for (const skill of skills) {
    if (skill.name === skipName || skill.name === 'general') continue;
    if (!skill.keywords || skill.keywords.length === 0) continue;

    const existingSet = new Set(skill.keywords.map(k => k.toLowerCase()));
    const overlap = [...newSet].filter(k => existingSet.has(k));
    const ratio = overlap.length / Math.max(newSet.size, 1);

    if (ratio > 0.5) {
      return `Warnung: ${Math.round(ratio * 100)}% Keyword-Ueberlappung mit '${skill.name}' (${overlap.join(', ')})`;
    }
  }
  return null;
}

/**
 * Log skill creation/deletion to action_log.
 */
function logSkillAction(action, skillName, tools, tier) {
  try {
    getDB().prepare(
      `INSERT INTO action_log (tool, input, tier, decision, skill)
       VALUES (?, ?, ?, ?, ?)`
    ).run(action, tools.join(',').slice(0, 200), tier, 'allowed', skillName);
  } catch (err) {
    log.error('Skill Action-Log Fehler', { error: err.message });
  }
}

export { SYSTEM_SKILLS, SELF_BUILD_BLACKLIST };
