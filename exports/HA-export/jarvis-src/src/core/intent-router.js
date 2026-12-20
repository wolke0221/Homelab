import { readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { getLogger } from './logger.js';
import { recallGetRecent } from './memory.js';

const log = getLogger('intent');
const SKILLS_DIR = resolve(process.cwd(), 'src', 'skills');

let skills = [];

/**
 * Load all skill .md files from src/skills/
 */
export function loadSkills() {
  skills = [];

  const files = readdirSync(SKILLS_DIR).filter(f => f.endsWith('.md'));

  for (const file of files) {
    const raw = readFileSync(join(SKILLS_DIR, file), 'utf-8');
    const skill = parseSkillFile(raw, file);
    if (skill) skills.push(skill);
  }

  log.info(`${skills.length} Skills geladen`, { names: skills.map(s => s.name) });
  return skills;
}

/**
 * Parse a skill .md file with YAML frontmatter.
 */
function parseSkillFile(content, filename) {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    log.warn(`Skill-Datei ohne YAML-Header: ${filename}`);
    return null;
  }

  const header = parseYamlSimple(match[1]);
  const prompt = match[2].trim();

  return {
    name: header.name || filename.replace('.md', ''),
    description: header.description || '',
    keywords: header.keywords || [],
    model: header.model || 'sonnet',
    maxTurns: parseInt(header.maxTurns) || 10,
    timeout: header.timeout ? parseInt(header.timeout) : undefined,
    tier: parseInt(header.tier) || 0,
    tools: header.tools || [],
    selfbuilt: header.selfbuilt === 'true',
    prompt,
  };
}

/**
 * Simple YAML parser for skill frontmatter (no dependency needed).
 */
function parseYamlSimple(yaml) {
  const result = {};
  for (const line of yaml.split('\n')) {
    const match = line.match(/^(\w+):\s*(.+)/);
    if (!match) continue;

    let [, key, value] = match;
    value = value.trim();

    // Array: [item1, item2]
    if (value.startsWith('[') && value.endsWith(']')) {
      result[key] = value.slice(1, -1).split(',').map(s => s.trim());
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Route a message to the best matching skill using keyword scoring.
 * Multi-word keywords (containing spaces) score 3 points instead of 1,
 * so phrases like "erstelle automation" beat single-word matches.
 * On ties, higher-tier skills win (more specific = more restrictive).
 */
/**
 * Normalize German umlauts: ä→ae, ö→oe, ü→ue, ß→ss
 */
function normalizeUmlauts(text) {
  return text.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}

export function route(message, chatId, options = {}) {
  const msgLower = normalizeUmlauts(message.toLowerCase());
  let bestSkill = null;
  let bestScore = 0;

  for (const skill of skills) {
    if (skill.name === 'general') continue; // general is fallback only
    let score = 0;
    for (const rawKeyword of skill.keywords) {
      const keyword = normalizeUmlauts(rawKeyword.toLowerCase());
      if (keyword.includes(' ')) {
        // Multi-word keyword: all words must appear in message (not necessarily adjacent)
        const words = keyword.split(' ');
        if (words.every(w => msgLower.includes(w))) {
          score += 3; // phrase match = 3 points
        }
      } else if (msgLower.includes(keyword)) {
        score += 1;
      }
    }

    // On tie: prefer higher-tier skill (more specific/restrictive wins)
    if (score > bestScore || (score === bestScore && score > 0 && skill.tier > (bestSkill?.tier || 0))) {
      bestScore = score;
      bestSkill = skill;
    }
  }

  // Fallback: if no keyword match and chatId given, reuse last skill from conversation
  // Skip last-skill fallback when media is attached — general handles media best
  // Only for short messages that look like follow-ups (start with context words)
  const words = message.trim().split(/\s+/);
  const CONTEXT_STARTERS = ['und', 'auch', 'dort', 'da', 'davon', 'das', 'den', 'dem', 'die', 'der', 'es', 'sie', 'er', 'wie', 'was', 'welche', 'welcher', 'welches', 'welchem', 'welchen'];
  const isLikelyFollowUp = words.length <= 4 && CONTEXT_STARTERS.includes(words[0].toLowerCase());
  if ((!bestSkill || bestScore === 0) && chatId && !options.hasMedia && isLikelyFollowUp) {
    const recent = recallGetRecent(chatId, 2);
    const lastAssistant = recent.find(r => r.role === 'assistant' && r.skill && r.skill !== 'general');
    if (lastAssistant) {
      const prevSkill = skills.find(s => s.name === lastAssistant.skill);
      if (prevSkill) {
        bestSkill = prevSkill;
        bestScore = -1; // mark as context-based
        log.info(`Route Fallback: letzter Skill '${prevSkill.name}' wiederverwendet`);
      }
    }
  }

  // Fallback to general if still no match
  if (!bestSkill || bestScore === 0) {
    bestSkill = skills.find(s => s.name === 'general') || skills[0];
  }

  log.info(`Route: "${message.slice(0, 50)}..." → ${bestSkill.name} (Score: ${bestScore})`);
  return bestSkill;
}

/**
 * Get a skill by name.
 */
export function getSkill(name) {
  return skills.find(s => s.name === name) || null;
}

/**
 * Get all loaded skills.
 */
export function getAllSkills() {
  return [...skills];
}
