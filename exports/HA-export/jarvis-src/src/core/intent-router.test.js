import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadSkills, route, getSkill, getAllSkills } from './intent-router.js';
import { loadToolMap, getTools, isToolAllowed } from './tool-masking.js';

process.chdir(new URL('../../', import.meta.url).pathname);

describe('Intent Router', () => {
  before(() => {
    loadSkills();
  });

  it('should load all skills', () => {
    const skills = getAllSkills();
    assert.ok(skills.length >= 3);
    assert.ok(skills.find(s => s.name === 'general'));
    assert.ok(skills.find(s => s.name === 'home-control'));
    assert.ok(skills.find(s => s.name === 'spotify'));
  });

  it('should parse skill metadata', () => {
    const hc = getSkill('home-control');
    assert.equal(hc.model, 'sonnet');
    assert.equal(hc.maxTurns, 3);
    assert.equal(hc.tier, 1);
    assert.ok(hc.keywords.includes('licht'));
    assert.ok(hc.prompt.includes('Home Assistant'));
  });

  it('should route "Mach das Licht an" to home-control', () => {
    const skill = route('Mach das Licht an');
    assert.equal(skill.name, 'home-control');
  });

  it('should route "Spiel Jazz Musik" to spotify', () => {
    const skill = route('Spiel Jazz Musik');
    assert.equal(skill.name, 'spotify');
  });

  it('should route "Mach die Musik leiser" to spotify', () => {
    const skill = route('Mach die Musik leiser');
    assert.equal(skill.name, 'spotify');
  });

  it('should route "Dimme das Schlafzimmer" to home-control', () => {
    const skill = route('Dimme das Schlafzimmer');
    assert.equal(skill.name, 'home-control');
  });

  it('should route "erstelle eine automation" to admin (not home-control)', () => {
    const skill = route('erstelle eine automation die das PC_Licht jeden Montag um 23:33h einschaltet');
    assert.equal(skill.name, 'admin');
  });

  it('should route "loesche die automation" to admin', () => {
    const skill = route('loesche die automation Nachtlicht');
    assert.equal(skill.name, 'admin');
  });

  it('should route "Was laeuft gerade" to spotify (Bug #2)', () => {
    const skill = route('Was laeuft gerade?');
    assert.equal(skill.name, 'spotify');
  });

  it('should route "Wie warm ist es im Wohnzimmer" to home-control (Bug #4)', () => {
    const skill = route('Wie warm ist es im Wohnzimmer?');
    assert.equal(skill.name, 'home-control');
  });

  it('should route "Erklaere mir Quantencomputer" to general not calendar (Bug #3)', () => {
    const skill = route('Erklaere mir Quantencomputer');
    assert.equal(skill.name, 'general');
  });

  it('should fallback to general for unknown input', () => {
    const skill = route('Was ist der Sinn des Lebens?');
    assert.equal(skill.name, 'general');
  });

  it('should fallback to general for empty input', () => {
    const skill = route('');
    assert.equal(skill.name, 'general');
  });
});

describe('Tool Masking', () => {
  before(() => {
    loadToolMap();
  });

  it('should return specific HA tools for home-control', () => {
    const tools = getTools('home-control');
    assert.ok(tools.includes('mcp__homeassistant__ha_call_service'));
    assert.ok(tools.includes('mcp__homeassistant__ha_get_state'));
    assert.ok(!tools.includes('mcp__homeassistant__ha_config_remove_automation'));
  });

  it('should return spotify tools for spotify', () => {
    const tools = getTools('spotify');
    assert.ok(tools.includes('mcp__spotify__*'));
    assert.ok(tools.includes('db_query'));
  });

  it('should return safe defaults for unknown skill', () => {
    const tools = getTools('nonexistent');
    assert.ok(tools.includes('core_memory_read'));
    assert.ok(!tools.includes('*'));
  });

  it('should check tool allowed for home-control', () => {
    assert.ok(isToolAllowed('home-control', 'mcp__homeassistant__ha_call_service'));
    assert.ok(!isToolAllowed('home-control', 'mcp__spotify__playMusic'));
    assert.ok(!isToolAllowed('home-control', 'mcp__homeassistant__ha_config_remove_automation'));
  });

  it('should allow admin T3 tools for admin skill', () => {
    assert.ok(isToolAllowed('admin', 'mcp__homeassistant__ha_config_remove_automation'));
    assert.ok(isToolAllowed('admin', 'mcp__homeassistant__ha_config_set_automation'));
    assert.ok(!isToolAllowed('admin', 'mcp__homeassistant__ha_backup_create'));
  });
});
