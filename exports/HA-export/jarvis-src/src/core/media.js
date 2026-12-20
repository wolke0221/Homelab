import { getDB } from './db.js';
import { getLogger } from './logger.js';
import { randomUUID } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import https from 'node:https';

const log = getLogger('media');

const MEDIA_BASE = join(process.cwd(), 'media');

const TYPE_DIRS = {
  photo: 'photos',
  document: 'docs',
  audio: 'audio',
};

/**
 * Download a file from Telegram by file_id.
 * Returns { buffer, filename, mimeType }.
 */
export async function downloadTelegramFile(bot, fileId) {
  const file = await bot.getFile(fileId);
  const filePath = file.file_path;
  const token = bot.token;
  const url = `https://api.telegram.org/file/bot${token}/${filePath}`;

  const buffer = await new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Telegram file download failed: ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });

  const filename = filePath.split('/').pop() || 'unknown';
  const mimeType = guessMimeType(filename);

  log.info(`Telegram-Datei heruntergeladen`, { fileId, filename, size: buffer.length });
  return { buffer, filename, mimeType };
}

/**
 * Save media to filesystem + DB.
 * Returns the media DB record.
 */
export function saveMedia({ buffer, filename, type, mimeType, size, chatId, source }) {
  const dir = TYPE_DIRS[type] || 'docs';
  const targetDir = join(MEDIA_BASE, dir);
  mkdirSync(targetDir, { recursive: true });

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const uid = randomUUID().slice(0, 8);
  const ext = extname(filename) || guessExtension(mimeType);
  const newFilename = `${date}_${chatId || 'unknown'}_${uid}${ext}`;
  const fullPath = join(targetDir, newFilename);

  writeFileSync(fullPath, buffer);

  const result = getDB().prepare(
    `INSERT INTO media (type, filename, path, mime_type, size_bytes, source, chat_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(type, newFilename, fullPath, mimeType || null, size || buffer.length, source || 'telegram', chatId || null);

  log.info(`Media gespeichert`, { id: result.lastInsertRowid, type, filename: newFilename, size: buffer.length });

  return {
    id: result.lastInsertRowid,
    type,
    filename: newFilename,
    path: fullPath,
    mimeType,
  };
}

/**
 * Register an existing file in the media DB (no copy/move).
 * Used for cron-generated PDFs etc.
 */
export function registerMedia({ path, filename, type, mimeType, size, description, source }) {
  const result = getDB().prepare(
    `INSERT INTO media (type, filename, path, mime_type, size_bytes, description, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(type || 'document', filename, path, mimeType || 'application/pdf', size || 0, description || null, source || 'cron');

  log.info('Media registriert', { id: result.lastInsertRowid, filename, source: source || 'cron' });

  return { id: result.lastInsertRowid, path, filename };
}

/**
 * Get a single media record by ID.
 */
export function getMedia(id) {
  return getDB().prepare('SELECT * FROM media WHERE id = ?').get(id) || null;
}

/**
 * Get recent media for a chat.
 */
export function getMediaByChat(chatId, limit = 10) {
  return getDB().prepare(
    'SELECT * FROM media WHERE chat_id = ? ORDER BY created DESC LIMIT ?'
  ).all(chatId, limit);
}

/**
 * Update description for a media record (used after Claude analyzes the file).
 */
export function updateMediaDescription(id, description) {
  const trimmed = description.slice(0, 500);
  getDB().prepare('UPDATE media SET description = ? WHERE id = ?').run(trimmed, id);
  log.info(`Media description gesetzt`, { id, description: trimmed.slice(0, 80) });
}

/**
 * Search media by description text (LIKE query).
 */
export function searchMedia(query, type = null, limit = 10) {
  if (type) {
    return getDB().prepare(
      `SELECT id, type, filename, path, description, created FROM media
       WHERE description LIKE ? AND type = ? ORDER BY created DESC LIMIT ?`
    ).all(`%${query}%`, type, limit);
  }
  return getDB().prepare(
    `SELECT id, type, filename, path, description, created FROM media
     WHERE description LIKE ? ORDER BY created DESC LIMIT ?`
  ).all(`%${query}%`, limit);
}

/**
 * List recent media.
 */
export function listRecentMedia(limit = 10) {
  return getDB().prepare(
    `SELECT id, type, filename, path, description, created FROM media
     ORDER BY created DESC LIMIT ?`
  ).all(limit);
}

// ─── Memory Tool definition (for Claude tool_use) ───

export const mediaTools = [
  {
    name: 'media_search',
    description: 'Durchsuche gespeicherte Medien (Fotos, Dokumente) nach Beschreibung. Um ein Ergebnis an den User zu schicken, schreibe [MEDIA_SEND:id] in deine Antwort.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Suchbegriff fuer die Beschreibung (z.B. "Eiffelturm", "Rechnung")' },
        type: { type: 'string', enum: ['photo', 'document'], description: 'Optional: nur Fotos oder Dokumente' },
        limit: { type: 'number', default: 10 },
      },
      required: ['query'],
    },
    handler: ({ query, type, limit }) => searchMedia(query, type || null, limit || 10),
  },
  {
    name: 'media_list',
    description: 'Liste die neuesten gespeicherten Medien auf. Um eines an den User zu schicken, schreibe [MEDIA_SEND:id] in deine Antwort.',
    input_schema: {
      type: 'object',
      properties: {
        limit: { type: 'number', default: 10, description: 'Anzahl (max 20)' },
      },
    },
    handler: ({ limit }) => listRecentMedia(Math.min(limit || 10, 20)),
  },
];

// ─── Helpers ───

function guessMimeType(filename) {
  const ext = extname(filename).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt': 'text/plain', '.csv': 'text/csv', '.json': 'application/json',
  };
  return map[ext] || 'application/octet-stream';
}

function guessExtension(mimeType) {
  if (!mimeType) return '';
  const map = {
    'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
    'application/pdf': '.pdf',
    'audio/ogg': '.ogg', 'audio/mpeg': '.mp3',
    'text/plain': '.txt',
  };
  return map[mimeType] || '';
}
