/**
 * Jarvis Memory MCP-Server
 *
 * Exposes memory + media tools as real MCP tools so Claude CLI can call them.
 * Runs as a stdio MCP server, spawned by Claude CLI via .mcp.json.
 *
 * Tools: core_memory_read, core_memory_update, recall_search,
 *        db_query, db_write, media_search, media_list, media_send
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import Database from 'better-sqlite3';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';

// ── DB Setup (same file as Jarvis main process) ──

const DB_PATH = process.env.JARVIS_DB_PATH || join(process.cwd(), 'db', 'jarvis.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

// ── Helpers ──

function log(msg) {
  process.stderr.write(`[jarvis-memory] ${msg}\n`);
}

// ── Memory Handlers (mirror memory.js logic) ──

function coreMemoryRead(block) {
  const row = db.prepare('SELECT content FROM core_memory WHERE block = ?').get(block);
  return row?.content ?? `Block '${block}' nicht gefunden.`;
}

function coreMemoryUpdate(block, content) {
  const maxLen = 500;
  const trimmed = content.length > maxLen ? content.slice(0, maxLen) : content;
  const result = db.prepare(
    'UPDATE core_memory SET content = ?, updated = CURRENT_TIMESTAMP WHERE block = ?'
  ).run(trimmed, block);
  if (result.changes === 0) {
    db.prepare('INSERT INTO core_memory (block, content) VALUES (?, ?)').run(block, trimmed);
  }
  return `Block '${block}' aktualisiert.`;
}

function recallSearch(query, limit = 10) {
  const rows = db.prepare(
    `SELECT role, message, skill, created FROM conversations
     WHERE message LIKE ? ORDER BY id DESC LIMIT ?`
  ).all(`%${query}%`, limit);
  if (rows.length === 0) return 'Keine Treffer.';
  return rows.map(r => `[${r.created}] ${r.role}: ${r.message.slice(0, 2000)}`).join('\n\n---\n\n');
}

function dbQuery(category, minSalience = 0, limit = 20, search = null) {
  if (search) {
    const pattern = `%${search}%`;
    if (category) {
      return db.prepare(
        `SELECT id, category, key, value, salience, updated FROM facts
         WHERE category = ? AND salience >= ? AND (key LIKE ? OR value LIKE ?)
         ORDER BY salience DESC, updated DESC LIMIT ?`
      ).all(category, minSalience, pattern, pattern, limit);
    }
    return db.prepare(
      `SELECT id, category, key, value, salience, updated FROM facts
       WHERE salience >= ? AND (key LIKE ? OR value LIKE ?)
       ORDER BY salience DESC, updated DESC LIMIT ?`
    ).all(minSalience, pattern, pattern, limit);
  }
  if (category) {
    return db.prepare(
      `SELECT id, category, key, value, salience, updated FROM facts
       WHERE category = ? AND salience >= ? ORDER BY salience DESC, updated DESC LIMIT ?`
    ).all(category, minSalience, limit);
  }
  return db.prepare(
    `SELECT id, category, key, value, salience, updated FROM facts
     WHERE salience >= ? ORDER BY salience DESC, updated DESC LIMIT ?`
  ).all(minSalience, limit);
}

function dbWrite(category, key, value, salience = 0.5) {
  const existing = db.prepare(
    'SELECT id FROM facts WHERE category = ? AND key = ?'
  ).get(category, key);

  if (existing) {
    db.prepare(
      `UPDATE facts SET value = ?, salience = ?, source = 'agent', updated = CURRENT_TIMESTAMP
       WHERE category = ? AND key = ?`
    ).run(value, salience, category, key);
    return `Fakt aktualisiert: ${category}/${key}`;
  }

  db.prepare(
    'INSERT INTO facts (category, key, value, source, salience) VALUES (?, ?, ?, ?, ?)'
  ).run(category, key, value, 'agent', salience);
  return `Fakt gespeichert: ${category}/${key}`;
}

function mediaSearch(query, type = null, limit = 10) {
  if (type) {
    return db.prepare(
      `SELECT id, type, filename, description, created FROM media
       WHERE description LIKE ? AND type = ? ORDER BY created DESC LIMIT ?`
    ).all(`%${query}%`, type, limit);
  }
  return db.prepare(
    `SELECT id, type, filename, description, created FROM media
     WHERE description LIKE ? ORDER BY created DESC LIMIT ?`
  ).all(`%${query}%`, limit);
}

function mediaList(limit = 10) {
  return db.prepare(
    `SELECT id, type, filename, description, created FROM media
     ORDER BY created DESC LIMIT ?`
  ).all(limit);
}

function mediaGetPath(id) {
  const row = db.prepare('SELECT path, type, description FROM media WHERE id = ?').get(id);
  if (!row) return { error: `Media #${id} nicht gefunden.` };
  return row;
}

function mediaDelete(id) {
  const row = db.prepare('SELECT id, type, filename, path, description FROM media WHERE id = ?').get(id);
  if (!row) return { error: `Media #${id} nicht gefunden.` };
  db.prepare('DELETE FROM media WHERE id = ?').run(id);
  try {
    if (row.path) unlinkSync(row.path);
  } catch { /* file may already be gone */ }
  return { ok: true, deleted: row };
}

function mediaUpdateDescription(id, description) {
  const row = db.prepare('SELECT id FROM media WHERE id = ?').get(id);
  if (!row) return { error: `Media #${id} nicht gefunden.` };
  db.prepare('UPDATE media SET description = ? WHERE id = ?').run(description, id);
  return { ok: true };
}

// ── MCP Server ──

const server = new McpServer({
  name: 'jarvis-memory',
  version: '1.0.0',
});

// Core Memory
server.tool(
  'core_memory_read',
  'Lies einen Core Memory Block (persona, user, context).',
  { block: z.enum(['persona', 'user', 'context']).describe('Welcher Block') },
  async ({ block }) => ({
    content: [{ type: 'text', text: coreMemoryRead(block) }],
  })
);

server.tool(
  'core_memory_update',
  'Aktualisiere einen Core Memory Block. Max 500 Zeichen. Nur fuer dauerhafte Aenderungen.',
  {
    block: z.enum(['persona', 'user', 'context']).describe('Welcher Block'),
    content: z.string().max(500).describe('Neuer Inhalt'),
  },
  async ({ block, content }) => ({
    content: [{ type: 'text', text: coreMemoryUpdate(block, content) }],
  })
);

// Recall (Chat History)
server.tool(
  'recall_search',
  'Durchsuche die Chat-History (Volltext). Gibt passende Nachrichten zurueck.',
  {
    query: z.string().describe('Suchbegriff'),
    limit: z.number().default(10).describe('Max Ergebnisse'),
  },
  async ({ query, limit }) => ({
    content: [{ type: 'text', text: recallSearch(query, limit) }],
  })
);

// Facts (Long-term Memory)
server.tool(
  'db_query',
  'Lese persoenliche Fakten ueber den User aus dem Langzeitgedaechtnis. Kategorien: preference, habit, info, person, saved (Herz-Reaktion), notiz, idee, todo, projekt, wichtig.',
  {
    category: z.enum(['preference', 'habit', 'info', 'person', 'saved', 'notiz', 'idee', 'todo', 'projekt', 'wichtig']).optional().describe('Kategorie (optional, alle wenn leer)'),
    min_salience: z.number().min(0).max(1).default(0).describe('Mindest-Wichtigkeit 0.0-1.0'),
    limit: z.number().default(20).describe('Max Ergebnisse'),
    search: z.string().optional().describe('Volltextsuche in key und value (optional)'),
  },
  async ({ category, min_salience, limit, search }) => {
    const results = dbQuery(category, min_salience, limit, search);
    if (Array.isArray(results) && results.length === 0) return { content: [{ type: 'text', text: 'Keine Fakten gefunden.' }] };
    return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] };
  }
);

server.tool(
  'db_write',
  'Speichere einen persoenlichen Fakt ueber den User im Langzeitgedaechtnis. NUR fuer dauerhafte persoenliche Informationen.',
  {
    category: z.enum(['preference', 'habit', 'info', 'person', 'notiz', 'idee', 'todo', 'projekt', 'wichtig']).describe('Kategorie'),
    key: z.string().describe('Eindeutiger Schluessel (z.B. lieblingsfarbe, name_bruder)'),
    value: z.string().describe('Wert (z.B. blau, Max)'),
    salience: z.number().min(0).max(1).default(0.5).describe('Wichtigkeit 0.0-1.0'),
  },
  async ({ category, key, value, salience }) => ({
    content: [{ type: 'text', text: dbWrite(category, key, value, salience) }],
  })
);

// Media
server.tool(
  'media_search',
  'Durchsuche gespeicherte Medien (Fotos, Dokumente) nach Beschreibung.',
  {
    query: z.string().describe('Suchbegriff (z.B. "Eiffelturm", "Rechnung")'),
    type: z.enum(['photo', 'document']).optional().describe('Nur Fotos oder Dokumente'),
    limit: z.number().default(10).describe('Max Ergebnisse'),
  },
  async ({ query, type, limit }) => {
    const results = mediaSearch(query, type, limit);
    if (results.length === 0) return { content: [{ type: 'text', text: 'Keine Medien gefunden.' }] };
    return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] };
  }
);

server.tool(
  'media_list',
  'Liste die neuesten gespeicherten Medien auf.',
  {
    limit: z.number().min(1).max(20).default(10).describe('Anzahl'),
  },
  async ({ limit }) => {
    const results = mediaList(limit);
    if (results.length === 0) return { content: [{ type: 'text', text: 'Keine Medien gespeichert.' }] };
    return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] };
  }
);

server.tool(
  'media_send',
  'Sende eine gespeicherte Mediendatei an den User. Gibt den Dateipfad zurueck — schreibe [MEDIA_SEND:id] in deine Antwort damit Telegram die Datei sendet.',
  {
    id: z.number().describe('Media ID aus der Datenbank'),
  },
  async ({ id }) => {
    const result = mediaGetPath(id);
    if (result.error) return { content: [{ type: 'text', text: result.error }] };
    return {
      content: [{
        type: 'text',
        text: `[MEDIA_SEND:${id}] Datei: ${result.path} (${result.type}: ${result.description || 'keine Beschreibung'})`,
      }],
    };
  }
);

server.tool(
  'media_delete',
  'Loesche eine gespeicherte Mediendatei (Bild, PDF, Dokument) dauerhaft. Entfernt DB-Eintrag und Datei.',
  {
    id: z.number().describe('Media ID aus der Datenbank'),
  },
  async ({ id }) => {
    const result = mediaDelete(id);
    if (result.error) return { content: [{ type: 'text', text: result.error }] };
    return { content: [{ type: 'text', text: `Media #${id} geloescht (${result.deleted.type}: ${result.deleted.filename || 'unbekannt'}).` }] };
  }
);

server.tool(
  'media_update_description',
  'Aktualisiere die Beschreibung einer gespeicherten Mediendatei.',
  {
    id: z.number().describe('Media ID aus der Datenbank'),
    description: z.string().describe('Neue Beschreibung'),
  },
  async ({ id, description }) => {
    const result = mediaUpdateDescription(id, description);
    if (result.error) return { content: [{ type: 'text', text: result.error }] };
    return { content: [{ type: 'text', text: `Beschreibung fuer Media #${id} aktualisiert.` }] };
  }
);

// ── Start ──

async function main() {
  log('Starting jarvis-memory MCP server...');
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log('Connected via stdio.');
}

main().catch((err) => {
  log(`Fatal error: ${err.message}`);
  process.exit(1);
});
