import { getDB } from './db.js';
import { getLogger } from './logger.js';

const log = getLogger('tokens');

export function logUsage(usage, options = {}) {
  const { skill, mode, model, requestId } = options;

  getDB().prepare(
    `INSERT INTO token_usage (request_id, skill, mode, input_tokens, output_tokens,
     cache_read_tokens, cache_create_tokens, cost_usd, model)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    requestId || null,
    skill || null,
    mode || null,
    usage.input_tokens || 0,
    usage.output_tokens || 0,
    usage.cache_read_input_tokens || 0,
    usage.cache_creation_input_tokens || 0,
    usage.total_cost_usd || 0,
    model || 'unknown',
  );

  log.debug('Token-Verbrauch geloggt', {
    input: usage.input_tokens,
    output: usage.output_tokens,
    cost: usage.total_cost_usd,
  });
}

export function getTodayUsage() {
  return getDB().prepare(
    `SELECT
       COUNT(*) as calls,
       SUM(input_tokens) as input_tokens,
       SUM(output_tokens) as output_tokens,
       SUM(cost_usd) as cost_usd
     FROM token_usage
     WHERE date(timestamp) = date('now')`
  ).get();
}

export function checkSoftLimit(config) {
  const today = getTodayUsage();
  const total = (today.input_tokens || 0) + (today.output_tokens || 0);
  const limit = config.tokens?.daily_soft_limit || 200000;
  const ratio = total / limit;

  return {
    total,
    limit,
    ratio,
    warn: ratio >= (config.tokens?.warn_at || 0.8),
    pauseCrons: ratio >= (config.tokens?.pause_crons_at || 0.9),
  };
}
