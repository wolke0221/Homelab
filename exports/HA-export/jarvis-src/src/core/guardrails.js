const SECRET_PATTERNS = [
  /sk_[a-zA-Z0-9]{32,}/g,
  /ghp_[a-zA-Z0-9]{36,}/g,
  /Bearer\s+[a-zA-Z0-9\-._~+/]+=*/g,
  /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g,  // JWT
];

const PATH_PATTERN = /\/config\/jarvis[^\s)"']*/g;

const ENV_KEYS = ['JARVIS_WEB_TOKEN', 'TELEGRAM_TOKEN', 'HA_TOKEN', 'SUPERVISOR_TOKEN', 'GOOGLE_API_KEY'];

export function sanitize(text) {
  if (!text) return text;

  // Known secret patterns
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, '[REDACTED]');
  }

  // Internal paths
  text = text.replace(PATH_PATTERN, '[INTERNAL_PATH]');

  // Environment variable values
  for (const key of ENV_KEYS) {
    const val = process.env[key];
    if (val && val.length > 8) {
      text = text.replaceAll(val, '[REDACTED]');
    }
  }

  return text;
}
