'use strict';

/*
 * Mob-X-Ultra — point d'entrée.
 * Démarre le site de jumelage (HTTP) puis les sessions WhatsApp (jusqu'à 100).
 *
 * Le serveur écoute sur PORT (fourni par Railway, 3000 par défaut) et aussi
 * sur les ports listés dans EXTRA_PORTS (8080 et 2420 par défaut) : si le
 * domaine public de Railway est configuré sur un port cible différent de
 * PORT, le site répond quand même.
 */

const { config } = require('./src/config');
const { Logger } = require('./src/logger');
const { SessionManager } = require('./src/sessions');
const { createServer } = require('./src/web/server');
const { createTelegram } = require('./src/telegram');
const { Accounts } = require('./src/accounts');
const { createMailer } = require('./src/mailer');

const logger = new Logger();
const manager = new SessionManager({ logger });
// Comptes du site (nom + mot de passe), partagés entre le site et le bot
// Telegram : Telegram n'autorise le jumelage qu'après connexion sur le site.
const accounts = new Accounts({ file: config.accountsFile, bootstrap: config.siteAccounts, logger });
// E-mails du site (bienvenue, vérification, mot de passe oublié) : Resend ou
// Brevo via RESEND_API_KEY / BREVO_API_KEY + MAIL_FROM. Sans clé, aucun envoi.
const mailer = createMailer({ config, logger });
const telegram = createTelegram({
  manager,
  accounts,
  logger,
  token: config.telegramToken,
  botUrl: config.telegramBotUrl,
});

let stopping = false;
let started = false;

function banner(port) {
  const base = config.publicUrl || `http://localhost:${port}`;
  logger.info('╔══════════════════════════════════════════╗');
  logger.info(`  Mob-X-Ultra v${config.version} — ${config.botName}`);
  logger.info(`  Dev : ${config.dev} (${config.country})`);
  logger.info(`  Site de jumelage : ${base}`);
  logger.info(`  Santé : ${base}/healthz`);
  logger.info(`  Écoute : port ${port} · ${config.maxSessions} sessions max`);
  logger.info(
    `  Telegram : ${config.telegramBotUrl || (config.telegramToken ? 'actif (/pair)' : 'non configuré (TELEGRAM_BOT_TOKEN)')}`,
  );
  {
    const m = mailer.describe();
    logger.info(
      m.provider
        ? `  E-mails : ${m.provider} (expéditeur ${m.from})`
        : '  E-mails : non configurés (RESEND_API_KEY ou BREVO_API_KEY + MAIL_FROM)',
    );
  }
  logger.info('╚══════════════════════════════════════════╝');
}

function listen(port, { primary = false } = {}) {
  const server = createServer({ manager, accounts, mailer, logger });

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
    if (!primary) {
      logger.info(`Écoute aussi sur le port ${port} (EXTRA_PORTS).`);
      return;
    }
    banner(port);
    if (started) return;
    started = true;
    manager.start().catch((error) => logger.error('Démarrage des sessions :', error.message));
    telegram.start().catch((error) => logger.warn('Telegram :', error.message));
  });

  return server;
}

const servers = [listen(config.port, { primary: true })];
for (const extra of config.extraPorts) {
  if (extra !== config.port) servers.push(listen(extra));
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info(`${signal} reçu : arrêt propre…`);
  telegram.stop();
  for (const server of servers) server.close();
  await manager.shutdown().catch(() => {});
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
