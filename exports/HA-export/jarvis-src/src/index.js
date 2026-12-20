import { loadConfig } from './core/config.js';
import { initLogger, getLogger } from './core/logger.js';
import { initDB, closeDB } from './core/db.js';
import { initExecutor } from './core/executor.js';
import { loadSkills } from './core/intent-router.js';
import { loadToolMap } from './core/tool-masking.js';
import { initTelegram, stopTelegram, sendToOwner } from './interfaces/telegram.js';
import { initWeb } from './interfaces/web.js';
import { initCron, stopCrons } from './core/cron.js';
import { setupGlobalHandlers } from './core/error-handler.js';

const config = loadConfig();

initLogger(config.logging);
const log = getLogger('system');

setupGlobalHandlers();
log.info(`${config.bot.name} startet...`);
log.info('Config geladen', { mode: config.bot.default_mode, language: config.bot.language });

// Core
initDB();
initExecutor(config);
loadSkills();
loadToolMap();

// Interfaces
const tgBot = await initTelegram(config);
initWeb(config);

// Cron-Jobs
initCron(config, sendToOwner);

log.info(`${config.bot.name} bereit.`);

// Graceful Shutdown
function shutdown(signal) {
  log.info(`${signal} empfangen — fahre herunter...`);
  stopCrons();
  stopTelegram();
  closeDB();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
