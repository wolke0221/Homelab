import { appendFileSync, readFileSync, mkdirSync, existsSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const LOG_DIR = resolve(process.cwd(), 'logs');

let currentLevel = LEVELS.info;
let maxSizeMb = 50;
let retentionDays = 30;

function getLogPath() {
  const date = new Date().toISOString().slice(0, 10);
  return join(LOG_DIR, `jarvis-${date}.log`);
}

function write(level, component, message, data) {
  if (LEVELS[level] > currentLevel) return;

  const entry = {
    t: new Date().toISOString(),
    level,
    component,
    msg: message,
  };

  if (data !== undefined) entry.data = data;

  const line = JSON.stringify(entry) + '\n';

  // Console output
  const prefix = `[${entry.t.slice(11, 19)}] ${level.toUpperCase().padEnd(5)} [${component}]`;
  if (level === 'error') {
    console.error(prefix, message, data ?? '');
  } else if (level === 'warn') {
    console.warn(prefix, message, data ?? '');
  } else {
    console.log(prefix, message, data ?? '');
  }

  // File output
  try {
    appendFileSync(getLogPath(), line);
  } catch {
    // Log dir might not exist on first call
  }
}

function createComponentLogger(component) {
  return {
    error: (msg, data) => write('error', component, msg, data),
    warn: (msg, data) => write('warn', component, msg, data),
    info: (msg, data) => write('info', component, msg, data),
    debug: (msg, data) => write('debug', component, msg, data),
  };
}

export function initLogger(config = {}) {
  if (config.level && LEVELS[config.level] !== undefined) {
    currentLevel = LEVELS[config.level];
  }
  if (config.max_size_mb) maxSizeMb = config.max_size_mb;
  if (config.retention_days) retentionDays = config.retention_days;

  if (!existsSync(LOG_DIR)) {
    mkdirSync(LOG_DIR, { recursive: true });
  }
}

export function getLogger(component) {
  return createComponentLogger(component);
}

export function getRecentLogs(limit = 100) {
  const logPath = getLogPath();
  if (!existsSync(logPath)) return [];
  const content = readFileSync(logPath, 'utf-8');
  const lines = content.trim().split('\n').filter(Boolean);
  return lines.slice(-limit).map(line => {
    try { return JSON.parse(line); } catch { return { msg: line, level: 'info', component: '?' }; }
  });
}

export function rotateLogs() {
  if (!existsSync(LOG_DIR)) return;

  const now = Date.now();
  const maxAge = retentionDays * 24 * 60 * 60 * 1000;
  const maxSize = maxSizeMb * 1024 * 1024;

  for (const file of readdirSync(LOG_DIR)) {
    const filePath = join(LOG_DIR, file);
    const stat = statSync(filePath);

    if (now - stat.mtimeMs > maxAge || stat.size > maxSize) {
      unlinkSync(filePath);
    }
  }
}
