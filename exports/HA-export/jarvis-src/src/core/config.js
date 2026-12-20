import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

const CONFIG_PATH = resolve(process.cwd(), 'jarvis.config.yaml');

const DEFAULTS = {
  bot: { name: 'Jarvis', language: 'de', default_mode: 'assistent' },
  telegram: { polling: true, allowed_users: [] },
  web: { port: 8099, auth_token: 'changeme' },
  claude: { method: 'sdk', timeout: 120000, fallback: 'cli' },
  memory: { core_max_tokens: 500, recall_fts_limit: 10, archival_decay_rate: 0.95, archival_cleanup_threshold: 0.1 },
  tokens: { daily_soft_limit: 200000, warn_at: 0.8, pause_crons_at: 0.9 },
  tts: { engine: 'piper', model: 'thorsten-high', format: 'ogg' },
  stt: { engine: 'whisper', model: 'small' },
  cron: { morgenbrief: '0 7 * * 1-5', abendbrief: '0 21 * * *', memory_cleanup: '0 3 * * 0' },
  logging: { level: 'info', max_size_mb: 50, retention_days: 30 },
};

function deepMerge(target, source) {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(target[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

export function loadConfig(path = CONFIG_PATH) {
  if (!existsSync(path)) {
    console.warn(`Config nicht gefunden: ${path} — verwende Defaults`);
    return { ...DEFAULTS };
  }

  const raw = readFileSync(path, 'utf-8');
  const parsed = parse(raw);

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Ungueltige Config: ${path}`);
  }

  return deepMerge(DEFAULTS, parsed);
}
