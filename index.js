'use strict';

/*
 * Mob-X-Ultra — point d'entrée.
 * Démarre le site de jumelage (HTTP) puis la session WhatsApp du bot.
 */

const { config } = require('./src/config');
const { Logger } = require('./src/logger');
const { MobXBot } = require('./src/bot');
const { createServer } = require('./src/web/server');

const logger = new Logger();
const bot = new MobXBot({ logger });
const server = createServer({ bot, logger });

let stopping = false;

server.on('error', (error) => {
  logger.error(`Serveur HTTP : ${error.message}`);
  if (error.code === 'EADDRINUSE') {
    logger.error(`Le port ${config.port} est déjà utilisé.`);
    process.exit(1);
  }
});

server.listen(config.port, config.host, () => {
  const where = config.publicUrl || `http://localhost:${config.port}`;
  logger.info(`╔══════════════════════════════════════════╗`);
  logger.info(`  Mob-X-Ultra v${config.version} — ${config.botName}`);
  logger.info(`  Dev : ${config.dev} (${config.country})`);
  logger.info(`  Site de jumelage : ${where}`);
  logger.info(`  Santé : ${where}/healthz`);
  logger.info(`╚══════════════════════════════════════════╝`);
  bot.start().catch((error) => logger.error('Démarrage du bot :', error.message));
});

bot.on('open', () => {
  logger.info('Session WhatsApp opérationnelle.');
});

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info(`${signal} reçu : arrêt propre…`);
  server.close();
  try {
    bot.sock?.end?.(new Error('arrêt du serveur'));
  } catch {
    /* déjà fermée */
  }
  setTimeout(() => process.exit(0), 400).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Promesse rejetée :', reason?.message || String(reason));
});

process.on('uncaughtException', (error) => {
  logger.error('Exception non gérée :', error?.stack || error?.message || String(error));
});
