import Database from 'better-sqlite3';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { getLogger } from './logger.js';

const log = getLogger('db');
const DB_PATH = resolve(process.cwd(), 'db', 'jarvis.db');
const MIGRATIONS_DIR = resolve(process.cwd(), 'db', 'migrations');

let db = null;

export function initDB() {
  db = new Database(DB_PATH);

  // Performance pragmas
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  log.info('DB geoeffnet', { path: DB_PATH });

  runMigrations();
  seedCoreMemory();

  return db;
}

function runMigrations() {
  // Ensure migrations table exists (bootstrap)
  db.exec(`CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY, filename TEXT NOT NULL UNIQUE, applied DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  const applied = new Set(
    db.prepare('SELECT filename FROM migrations').all().map(r => r.filename)
  );

  const files = readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf-8');
    log.info(`Migration ausfuehren: ${file}`);

    db.exec(sql);
    db.prepare('INSERT INTO migrations (filename) VALUES (?)').run(file);

    log.info(`Migration abgeschlossen: ${file}`);
  }
}

function seedCoreMemory() {
  const count = db.prepare('SELECT COUNT(*) as n FROM core_memory').get().n;
  if (count > 0) return;

  log.info('Core Memory Seed: Defaults anlegen');

  const insert = db.prepare('INSERT INTO core_memory (block, content) VALUES (?, ?)');
  insert.run('persona', 'Du bist Jarvis, ein persoenlicher KI-Assistent. Kommuniziere auf Deutsch, professionell aber freundlich.');
  insert.run('user', '(noch unbekannt). Details werden mit der Zeit gelernt.');
  insert.run('context', 'Laeuft auf Home Assistant OS. Zugriff auf Smart Home und Spotify via MCP.');
}

export function getDB() {
  if (!db) throw new Error('DB nicht initialisiert — initDB() zuerst aufrufen');
  return db;
}

export function closeDB() {
  if (db) {
    db.close();
    log.info('DB geschlossen');
    db = null;
  }
}
