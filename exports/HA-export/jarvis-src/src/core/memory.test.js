import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initLogger } from './logger.js';
import { initDB, closeDB } from './db.js';
import {
  coreMemoryRead, coreMemoryReadAll, coreMemoryUpdate, buildCoreMemoryPrompt,
  recallSave, recallSearch, recallGetRecent,
  archivalWrite, archivalRead, archivalQuery, archivalDelete, archivalDecay,
  memoryTools,
} from './memory.js';

process.chdir(new URL('../../', import.meta.url).pathname);

describe('Memory Manager', () => {
  before(() => {
    initLogger({ level: 'error' });
    initDB();
  });

  after(() => closeDB());

  // ─── Core Memory ───

  describe('Core Memory', () => {
    it('should read seeded blocks', () => {
      const persona = coreMemoryRead('persona');
      assert.ok(persona.includes('Jarvis'));
    });

    it('should read all blocks', () => {
      const blocks = coreMemoryReadAll();
      assert.equal(blocks.length, 3);
    });

    it('should update a block', () => {
      coreMemoryUpdate('user', 'Max Mustermann, Softwareentwickler, mag Technik');
      const updated = coreMemoryRead('user');
      assert.ok(updated.includes('Softwareentwickler'));
    });

    it('should truncate content over 500 chars', () => {
      const longContent = 'x'.repeat(600);
      coreMemoryUpdate('context', longContent);
      const result = coreMemoryRead('context');
      assert.equal(result.length, 500);
    });

    it('should build prompt string', () => {
      const prompt = buildCoreMemoryPrompt();
      assert.ok(prompt.includes('[persona]'));
      assert.ok(prompt.includes('[user]'));
      assert.ok(prompt.includes('[context]'));
    });
  });

  // ─── Recall ───

  describe('Recall', () => {
    before(() => {
      recallSave('test-chat', 'user', 'Ich mag Pizza mit Salami');
      recallSave('test-chat', 'assistant', 'Guter Geschmack! Pizza Salami ist ein Klassiker.');
      recallSave('test-chat', 'user', 'Spiel mir Jazz Musik');
      recallSave('test-chat', 'assistant', 'Starte Jazz Playlist auf Spotify.', { skill: 'spotify' });
    });

    it('should search via FTS', () => {
      const results = recallSearch('Pizza');
      assert.ok(results.length >= 1);
      assert.ok(results[0].message.includes('Pizza'));
    });

    it('should return recent messages', () => {
      const recent = recallGetRecent('test-chat', 4);
      assert.equal(recent.length, 4);
      assert.equal(recent[0].role, 'user');
      assert.equal(recent[3].role, 'assistant');
    });

    it('should search with no results', () => {
      const results = recallSearch('Quantenphysik');
      assert.equal(results.length, 0);
    });
  });

  // ─── Archival ───

  describe('Archival', () => {
    it('should write and read a fact', () => {
      archivalWrite('preference', 'essen', 'Pizza Salami');
      const fact = archivalRead('preference', 'essen');
      assert.equal(fact.value, 'Pizza Salami');
      // access_count gets bumped after read, verify with second read
      const fact2 = archivalRead('preference', 'essen');
      assert.equal(fact2.access_count, 2);
    });

    it('should update existing fact (upsert)', () => {
      archivalWrite('preference', 'essen', 'Sushi');
      const fact = archivalRead('preference', 'essen');
      assert.equal(fact.value, 'Sushi');
    });

    it('should query by category', () => {
      archivalWrite('preference', 'musik', 'Jazz');
      archivalWrite('info', 'beruf', 'Entwickler');

      const prefs = archivalQuery('preference');
      assert.ok(prefs.length >= 2);
      assert.ok(prefs.every(f => f.category === 'preference'));
    });

    it('should filter by min salience', () => {
      archivalWrite('preference', 'low_prio', 'unwichtig', 'agent', 0.05);
      const results = archivalQuery(null, 0.3);
      assert.ok(results.every(f => f.salience >= 0.3));
    });

    it('should delete a fact', () => {
      const id = archivalWrite('temp', 'test', 'delete_me');
      assert.ok(archivalDelete(id));
      assert.equal(archivalRead('temp', 'test'), null);
    });

    it('should run salience decay', () => {
      archivalWrite('decay_test', 'item', 'test', 'agent', 0.5);
      const { decayed } = archivalDecay(0.95, 0.1);
      assert.ok(decayed > 0);
    });
  });

  // ─── Memory Tools ───

  describe('Memory Tools', () => {
    it('should have 5 tools defined', () => {
      assert.equal(memoryTools.length, 5);
    });

    it('should have working handlers', () => {
      const readTool = memoryTools.find(t => t.name === 'core_memory_read');
      const result = readTool.handler({ block: 'persona' });
      assert.ok(result.includes('Jarvis'));
    });

    it('should have valid input schemas', () => {
      for (const tool of memoryTools) {
        assert.ok(tool.name, 'Tool braucht einen Namen');
        assert.ok(tool.description, 'Tool braucht eine Beschreibung');
        assert.ok(tool.input_schema, 'Tool braucht ein Schema');
        assert.ok(typeof tool.handler === 'function', 'Tool braucht einen Handler');
      }
    });
  });
});
