import { getDB } from './db.js';
import { getLogger } from './logger.js';

const log = getLogger('memory');

// ─── CORE MEMORY (Tier 1: always in prompt) ───

export function coreMemoryRead(block) {
  const row = getDB().prepare('SELECT content FROM core_memory WHERE block = ?').get(block);
  return row?.content ?? null;
}

export function coreMemoryReadAll() {
  return getDB().prepare('SELECT block, content, updated FROM core_memory ORDER BY id').all();
}

export function coreMemoryUpdate(block, content) {
  const maxLen = 500;
  if (content.length > maxLen) {
    log.warn(`Core Memory Block '${block}' gekuerzt (${content.length} → ${maxLen})`);
    content = content.slice(0, maxLen);
  }

  const result = getDB().prepare(
    'UPDATE core_memory SET content = ?, updated = CURRENT_TIMESTAMP WHERE block = ?'
  ).run(content, block);

  if (result.changes === 0) {
    getDB().prepare('INSERT INTO core_memory (block, content) VALUES (?, ?)').run(block, content);
  }

  log.info(`Core Memory aktualisiert: ${block}`);
  return true;
}

export function buildCoreMemoryPrompt() {
  const blocks = coreMemoryReadAll();
  return blocks.map(b => `[${b.block}]\n${b.content}`).join('\n\n');
}

// ─── RECALL (Tier 2: searchable chat history) ───

export function recallSave(chatId, role, message, options = {}) {
  return getDB().prepare(
    `INSERT INTO conversations (chat_id, channel, role, message, skill, model)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(chatId, options.channel || 'telegram', role, message, options.skill || null, options.model || null);
}

export function recallSearch(query, limit = 10) {
  const rows = getDB().prepare(
    `SELECT c.id, c.chat_id, c.role, c.message, c.skill, c.created
     FROM conversations_fts f
     JOIN conversations c ON c.id = f.rowid
     WHERE conversations_fts MATCH ?
     ORDER BY c.created DESC
     LIMIT ?`
  ).all(query, limit);

  return rows;
}

export function recallGetRecent(chatId, limit = 10) {
  return getDB().prepare(
    `SELECT role, message, skill, created FROM conversations
     WHERE chat_id = ?
     ORDER BY created DESC LIMIT ?`
  ).all(chatId, limit).reverse();
}

export function recallGetUnprocessed(limit = 50) {
  return getDB().prepare(
    `SELECT id, chat_id, role, message, skill, created FROM conversations
     WHERE processed = 0 AND channel != 'cron'
     ORDER BY created ASC LIMIT ?`
  ).all(limit);
}

export function recallMarkProcessed(ids) {
  const placeholders = ids.map(() => '?').join(',');
  getDB().prepare(
    `UPDATE conversations SET processed = 1 WHERE id IN (${placeholders})`
  ).run(...ids);
}

// ─── ARCHIVAL (Tier 3: long-term facts with salience) ───

export function archivalWrite(category, key, value, source = 'user_said', salience = 0.5) {
  const existing = getDB().prepare(
    'SELECT id FROM facts WHERE category = ? AND key = ?'
  ).get(category, key);

  if (existing) {
    getDB().prepare(
      `UPDATE facts SET value = ?, source = ?, salience = ?, updated = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(value, source, salience, existing.id);
    log.debug(`Fact aktualisiert: ${category}/${key}`);
    return existing.id;
  }

  const result = getDB().prepare(
    'INSERT INTO facts (category, key, value, source, salience) VALUES (?, ?, ?, ?, ?)'
  ).run(category, key, value, source, salience);

  log.debug(`Fact erstellt: ${category}/${key}`);
  return result.lastInsertRowid;
}

export function archivalRead(category, key) {
  const row = getDB().prepare(
    'SELECT * FROM facts WHERE category = ? AND key = ?'
  ).get(category, key);

  if (row) {
    // Boost access count, then re-read to return updated values
    getDB().prepare(
      'UPDATE facts SET access_count = access_count + 1, last_accessed = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(row.id);
    return getDB().prepare('SELECT * FROM facts WHERE id = ?').get(row.id);
  }

  return null;
}

export function archivalQuery(category = null, minSalience = 0, limit = 20) {
  if (category) {
    return getDB().prepare(
      `SELECT * FROM facts WHERE category = ? AND salience >= ?
       ORDER BY salience DESC, updated DESC LIMIT ?`
    ).all(category, minSalience, limit);
  }

  return getDB().prepare(
    `SELECT * FROM facts WHERE salience >= ?
     ORDER BY salience DESC, updated DESC LIMIT ?`
  ).all(minSalience, limit);
}

export function archivalDelete(id) {
  return getDB().prepare('DELETE FROM facts WHERE id = ?').run(id).changes > 0;
}

export function archivalDecay(rate = 0.95, threshold = 0.1) {
  const decayed = getDB().prepare(
    'UPDATE facts SET salience = salience * ? WHERE salience >= ?'
  ).run(rate, threshold);

  const cleaned = getDB().prepare(
    "DELETE FROM facts WHERE salience < ? AND source != 'user_said'"
  ).run(threshold);

  log.info('Salience Decay ausgefuehrt', {
    decayed: decayed.changes,
    cleaned: cleaned.changes,
  });

  return { decayed: decayed.changes, cleaned: cleaned.changes };
}

// ─── MEMORY TOOLS (for Claude tool_use) ───

export const memoryTools = [
  {
    name: 'core_memory_read',
    description: 'Lies einen Core Memory Block (persona, user, context). Immer verfuegbar.',
    input_schema: {
      type: 'object',
      properties: {
        block: { type: 'string', enum: ['persona', 'user', 'context'], description: 'Welcher Block' },
      },
      required: ['block'],
    },
    handler: ({ block }) => coreMemoryRead(block),
  },
  {
    name: 'core_memory_update',
    description: 'Aktualisiere einen Core Memory Block. Max 500 Zeichen.',
    input_schema: {
      type: 'object',
      properties: {
        block: { type: 'string', enum: ['persona', 'user', 'context'] },
        content: { type: 'string', maxLength: 500 },
      },
      required: ['block', 'content'],
    },
    handler: ({ block, content }) => coreMemoryUpdate(block, content),
  },
  {
    name: 'recall_search',
    description: 'Durchsuche die Chat-History (Volltext). Gibt die letzten passenden Nachrichten zurueck.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Suchbegriff' },
        limit: { type: 'number', default: 10 },
      },
      required: ['query'],
    },
    handler: ({ query, limit }) => recallSearch(query, limit || 10),
  },
  {
    name: 'db_query',
    description: 'Lese persoenliche Fakten ueber den User aus dem Langzeitgedaechtnis. Kategorien: preference (Vorlieben), habit (Gewohnheiten), info (Persoenliches), person (Kontakte/Personen).',
    input_schema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['preference', 'habit', 'info', 'person'], description: 'Kategorie' },
        min_salience: { type: 'number', default: 0, description: 'Mindest-Wichtigkeit 0.0-1.0' },
        limit: { type: 'number', default: 20 },
      },
    },
    handler: ({ category, min_salience, limit }) =>
      archivalQuery(category || null, min_salience || 0, limit || 20),
  },
  {
    name: 'db_write',
    description: 'Speichere einen persoenlichen Fakt ueber den User im Langzeitgedaechtnis. NUR fuer dauerhafte persoenliche Informationen — keine Nachrichten-Inhalte, keine temporaeren Daten, keine Geraete-Status.',
    input_schema: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['preference', 'habit', 'info', 'person'], description: 'Kategorie' },
        key: { type: 'string', description: 'Eindeutiger Schluessel (z.B. lieblingsfarbe, schlafenszeit, name_bruder)' },
        value: { type: 'string', description: 'Wert (z.B. blau, 23:00, Max)' },
        salience: { type: 'number', default: 0.5, description: 'Wichtigkeit 0.0-1.0 (0.8+ = sehr wichtig)' },
      },
      required: ['category', 'key', 'value'],
    },
    handler: ({ category, key, value, salience }) => {
      // Validate category
      const validCats = ['preference', 'habit', 'info', 'person'];
      if (!validCats.includes(category)) {
        return { error: `Ungueltige Kategorie. Erlaubt: ${validCats.join(', ')}` };
      }
      return archivalWrite(category, key, value, 'agent', Math.min(Math.max(salience || 0.5, 0), 1));
    },
  },
];
