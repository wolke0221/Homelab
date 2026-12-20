import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initLogger } from './logger.js';
import { initDB, getDB, closeDB } from './db.js';

// Change cwd to project root for correct paths
process.chdir(new URL('../../', import.meta.url).pathname);

describe('Database', () => {
  before(() => {
    initLogger({ level: 'error' }); // Suppress logs during tests
    initDB();
  });

  after(() => {
    closeDB();
  });

  it('should have all tables', () => {
    const db = getDB();
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    ).all().map(r => r.name);

    const expected = [
      'action_log', 'conversations', 'core_memory', 'cron_log',
      'events', 'facts', 'incidents', 'knowledge', 'media',
      'migrations', 'music_preferences', 'skill_usage', 'token_usage',
    ];

    for (const table of expected) {
      assert.ok(tables.includes(table), `Tabelle '${table}' fehlt`);
    }
  });

  it('should have core memory seeds', () => {
    const db = getDB();
    const blocks = db.prepare('SELECT block FROM core_memory ORDER BY block').all().map(r => r.block);
    assert.deepEqual(blocks, ['context', 'persona', 'user']);
  });

  it('should read and update core memory', () => {
    const db = getDB();
    const persona = db.prepare('SELECT content FROM core_memory WHERE block = ?').get('persona');
    assert.ok(persona.content.includes('Jarvis'));

    db.prepare('UPDATE core_memory SET content = ? WHERE block = ?').run('Test-Update', 'user');
    const updated = db.prepare('SELECT content FROM core_memory WHERE block = ?').get('user');
    assert.equal(updated.content, 'Test-Update');
  });

  it('should CRUD facts', () => {
    const db = getDB();

    // Create
    db.prepare('INSERT INTO facts (category, key, value) VALUES (?, ?, ?)').run('preference', 'farbe', 'blau');

    // Read
    const fact = db.prepare('SELECT * FROM facts WHERE category = ? AND key = ?').get('preference', 'farbe');
    assert.equal(fact.value, 'blau');
    assert.equal(fact.salience, 0.5);

    // Update
    db.prepare('UPDATE facts SET value = ?, salience = ? WHERE id = ?').run('rot', 0.8, fact.id);
    const updated = db.prepare('SELECT * FROM facts WHERE id = ?').get(fact.id);
    assert.equal(updated.value, 'rot');
    assert.equal(updated.salience, 0.8);

    // Delete
    db.prepare('DELETE FROM facts WHERE id = ?').run(fact.id);
    const deleted = db.prepare('SELECT * FROM facts WHERE id = ?').get(fact.id);
    assert.equal(deleted, undefined);
  });

  it('should track migrations', () => {
    const db = getDB();
    const migrations = db.prepare('SELECT filename FROM migrations').all();
    assert.ok(migrations.length > 0);
    assert.equal(migrations[0].filename, '001_initial.sql');
  });

  it('should use WAL mode', () => {
    const db = getDB();
    const mode = db.pragma('journal_mode', { simple: true });
    assert.equal(mode, 'wal');
  });
});
