import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initLogger } from './logger.js';
import { initDB, getDB, closeDB } from './db.js';
import { getTier, canUseTool, expandWildcard, approveAction, denyAction } from './tier-check.js';

process.chdir(new URL('../../', import.meta.url).pathname);

describe('Tier-Check', () => {
  before(() => {
    initLogger({ level: 'error' });
    initDB();
  });

  after(() => closeDB());

  describe('getTier', () => {
    it('should return T0 for read-only HA tools', () => {
      assert.equal(getTier('mcp__homeassistant__ha_get_state'), 0);
      assert.equal(getTier('mcp__homeassistant__ha_search_entities'), 0);
    });

    it('should return T0 for read-only Spotify tools', () => {
      assert.equal(getTier('mcp__spotify__getNowPlaying'), 0);
      assert.equal(getTier('mcp__spotify__getQueue'), 0);
    });

    it('should return T0 for memory read tools', () => {
      assert.equal(getTier('core_memory_read'), 0);
      assert.equal(getTier('recall_search'), 0);
      assert.equal(getTier('db_query'), 0);
    });

    it('should return T1 for everyday actions', () => {
      assert.equal(getTier('mcp__homeassistant__ha_call_service'), 1);
      assert.equal(getTier('mcp__spotify__playMusic'), 1);
      assert.equal(getTier('core_memory_update'), 1);
    });

    it('should return T2 for automations/scripts', () => {
      assert.equal(getTier('mcp__homeassistant__ha_config_set_automation'), 2);
    });

    it('should return T3 for remove operations', () => {
      assert.equal(getTier('mcp__homeassistant__ha_config_remove_automation'), 3);
    });

    it('should return T4 for backup operations', () => {
      assert.equal(getTier('mcp__homeassistant__ha_backup_create'), 4);
      assert.equal(getTier('mcp__homeassistant__ha_backup_restore'), 4);
    });

    it('should default unknown tools to T3 (fail-closed)', () => {
      assert.equal(getTier('some_unknown_tool'), 3);
      assert.equal(getTier('voellig_unbekanntes_tool'), 3);
    });

    it('should require approval for unknown tools via canUseTool', () => {
      const result = canUseTool('some_unknown_tool');
      assert.equal(result.allowed, false);
      assert.equal(result.needsApproval, true);
    });

    it('should block shell/write built-ins as T4', () => {
      assert.equal(getTier('Bash'), 4);
      assert.equal(getTier('Write'), 4);
      assert.equal(getTier('Edit'), 4);
      assert.equal(getTier('NotebookEdit'), 4);
      assert.equal(getTier('Task'), 4);
    });

    it('should allow read-only built-ins as T0', () => {
      assert.equal(getTier('Read'), 0);
      assert.equal(getTier('Glob'), 0);
      assert.equal(getTier('Grep'), 0);
      assert.equal(getTier('WebSearch'), 0);
      assert.equal(getTier('WebFetch'), 0);
    });

    it('should default unknown jarvis-memory tools to T1, not T0', () => {
      assert.equal(getTier('mcp__jarvis-memory__future_delete_everything'), 1);
      // explicit entries keep their tier
      assert.equal(getTier('mcp__jarvis-memory__core_memory_read'), 0);
      assert.equal(getTier('mcp__jarvis-memory__media_delete'), 3);
    });
  });

  describe('expandWildcard', () => {
    it('should expand prefix wildcards to known tools only', () => {
      const spotify = expandWildcard('mcp__spotify__*');
      assert.ok(spotify.length > 0);
      assert.ok(spotify.every(t => t.startsWith('mcp__spotify__')));
      assert.ok(spotify.includes('mcp__spotify__playMusic'));
    });

    it('should include T4 tools in expansion (blocked later by canUseTool)', () => {
      const ha = expandWildcard('mcp__homeassistant__*');
      assert.ok(ha.includes('mcp__homeassistant__ha_backup_restore'));
      const decision = canUseTool('mcp__homeassistant__ha_backup_restore');
      assert.equal(decision.allowed, false);
      assert.equal(decision.needsApproval, false);
    });

    it('should return empty list for unknown prefixes (fail-closed)', () => {
      assert.deepEqual(expandWildcard('mcp__evil_server__*'), []);
    });

    it('should expand * to the full known tool map', () => {
      const all = expandWildcard('*');
      assert.ok(all.includes('Bash'));
      assert.ok(all.includes('mcp__homeassistant__ha_get_state'));
    });
  });

  describe('canUseTool', () => {
    it('should auto-allow T0', () => {
      const result = canUseTool('mcp__homeassistant__ha_get_state');
      assert.equal(result.allowed, true);
      assert.equal(result.tier, 0);
    });

    it('should auto-allow T1 with logging', () => {
      const result = canUseTool('mcp__spotify__playMusic');
      assert.equal(result.allowed, true);
      assert.equal(result.tier, 1);
    });

    it('should auto-allow T2 during day', () => {
      const result = canUseTool('mcp__homeassistant__ha_config_set_automation', { hour: 14 });
      assert.equal(result.allowed, true);
    });

    it('should block T2 at night', () => {
      const result = canUseTool('mcp__homeassistant__ha_config_set_automation', { hour: 2 });
      assert.equal(result.allowed, false);
      assert.equal(result.needsApproval, true);
    });

    it('should block T2 at 23:00', () => {
      const result = canUseTool('mcp__homeassistant__ha_config_set_automation', { hour: 23 });
      assert.equal(result.allowed, false);
    });

    it('should allow T2 at 07:00', () => {
      const result = canUseTool('mcp__homeassistant__ha_config_set_automation', { hour: 7 });
      assert.equal(result.allowed, true);
    });

    it('should require approval for T3', () => {
      const result = canUseTool('mcp__homeassistant__ha_config_remove_automation');
      assert.equal(result.allowed, false);
      assert.equal(result.needsApproval, true);
      assert.equal(result.tier, 3);
    });

    it('should block T4 completely', () => {
      const result = canUseTool('mcp__homeassistant__ha_backup_restore');
      assert.equal(result.allowed, false);
      assert.equal(result.needsApproval, false);
      assert.equal(result.tier, 4);
    });
  });

  describe('Action Log', () => {
    it('should log actions to database', () => {
      canUseTool('mcp__spotify__playMusic', { skill: 'spotify', input: 'play jazz' });
      const logs = getDB().prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 1').get();
      assert.equal(logs.tool, 'mcp__spotify__playMusic');
      assert.equal(logs.tier, 1);
      assert.equal(logs.decision, 'allowed');
      assert.equal(logs.skill, 'spotify');
    });

    it('should log denied actions', () => {
      canUseTool('mcp__homeassistant__ha_backup_restore');
      const logs = getDB().prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 1').get();
      assert.equal(logs.decision, 'denied');
      assert.equal(logs.tier, 4);
    });

    it('should log pending actions for T3', () => {
      canUseTool('mcp__homeassistant__ha_config_remove_automation');
      const logs = getDB().prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 1').get();
      assert.equal(logs.decision, 'pending');
    });

    it('should approve pending actions', () => {
      canUseTool('mcp__homeassistant__ha_config_remove_script', { skill: 'admin' });
      const pending = getDB().prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 1').get();
      approveAction(pending.id);
      const updated = getDB().prepare('SELECT * FROM action_log WHERE id = ?').get(pending.id);
      assert.equal(updated.decision, 'allowed');
      assert.equal(updated.approved_by, 'user_telegram');
    });

    it('should deny pending actions', () => {
      canUseTool('mcp__homeassistant__ha_config_remove_helper');
      const pending = getDB().prepare('SELECT * FROM action_log ORDER BY id DESC LIMIT 1').get();
      denyAction(pending.id);
      const updated = getDB().prepare('SELECT * FROM action_log WHERE id = ?').get(pending.id);
      assert.equal(updated.decision, 'denied');
    });
  });
});
