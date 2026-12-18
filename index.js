'use strict';

/*
 * Mob-X-Ultra — point d'entrée.
 * Démarre le site de jumelage (HTTP) puis la session WhatsApp du bot.
 *
 * Le serveur écoute sur PORT (fourni par Railway, 3000 par défaut) et aussi
 * sur les ports listés dans EXTRA_PORTS (8080 et 2420 par défaut) : si le
 * domaine public de Railway est configuré sur un port cible différent de
 * PORT, le site répond quand même.
 */

const { config } = require('./src/config');
const { Logger } = require('./src/logger');
const { MobXBot } = require('./src/bot');
const { createServer } = require('./src/web/server');

const logger = new Logger();
const bot = new MobXBot({ logger });

let stopping = false;
let started = false;

function startBot() {
  if (started) return;
  started = true;
  bot.start().catch((error) => logger.error('Démarrage du bot :', error.message));
}

function banner(port) {
  const base = config.publicUrl || `http://localhost:${port}`;
  logger.info('╔══════════════════════════════════════════╗');
  logger.info(`  Mob-X-Ultra v${config.version} — ${config.botName}`);
  logger.info(`  Dev : ${config.dev} (${config.country})`);
  logger.info(`  Site de jumelage : ${base}`);
  logger.info(`  Santé : ${base}/healthz`);
  logger.info(`  Écoute : port ${port}`);
  logger.info('╚══════════════════════════════════════════╝');
}

function listen(port, { primary = false } = {}) {
  const server = createServer({ bot, logger });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      if (primary) {
        logger.error(`Le port ${port} (PORT) est déjà utilisé : arrêt.`);
        process.exit(1);
      }
      logger.warn(`Port ${port} (EXTRA_PORTS) déjà utilisé : ignoré.`);
      return;
    }
    if (primary) {
      logger.error(`Serveur HTTP : ${error.message}`);
      process.exit(1);
    }
    logger.warn(`Serveur HTTP sur le port ${port} : ${error.message}`);
  });

  server.listen(port, config.host, () => {
    if (primary) {
      banner(port);
      // Une seule session WhatsApp, quel que soit le nombre de ports d'écoute.
      startBot();
    } else {
      logger.info(`Écoute aussi sur le port ${port} (EXTRA_PORTS).`);
    }
  });

  return server;
}

const servers = [listen(config.port, { primary: true })];
for (const extra of config.extraPorts) {
  if (extra !== config.port) servers.push(listen(extra));
}

bot.on('open', () => {
  logger.info('Session WhatsApp opérationnelle.');
});

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info(`${signal} reçu : arrêt propre…`);
  for (const server of servers) server.close();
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
