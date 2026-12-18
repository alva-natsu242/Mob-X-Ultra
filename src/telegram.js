'use strict';

/*
 * Mob-X-Ultra — jumelage par Telegram (facultatif).
 *
 * Activé dès que TELEGRAM_BOT_TOKEN est défini (jeton BotFather). Aucune
 * dépendance : on parle directement à l'API Bot de Telegram en HTTPS (long
 * polling getUpdates).
 *
 *   1. L'utilisateur envoie /pair <numéro> en privé au bot Telegram.
 *   2. Le bot demande un code au SessionManager et le renvoie (ABCD-1234).
 *   3. Il attend la validation dans WhatsApp puis confirme « Appareil lié ».
 *
 * Commandes : /start, /aide, /pair <numéro>, /annuler.
 * Le site public n'affiche aucun lien Telegram : tout se passe dans Telegram.
 */

const { config } = require('./config');

const POLL_TIMEOUT = 25;
const MAX_PAIR_MS = 120000;
const PAIR_CHECK_MS = 1500;

/* « /pair@MobXBot 242 06… » → { name: 'pair', mention: 'mobxbot', args: '242 06…' } */
function parseCommand(text) {
  const raw = String(text || '').trim();
  const match = raw.match(/^\/([a-zA-Z0-9_]+)(?:@([a-zA-Z0-9_]+))?(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return {
    name: match[1].toLowerCase(),
    mention: match[2] ? match[2].toLowerCase() : '',
    args: (match[3] || '').trim(),
  };
}

/* « abcd1234 » → « ABCD-1234 » (code WhatsApp à 8 caractères). */
function prettyCode(code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

const HELP_TEXT = [
  '👋 Mob-X-Ultra — connexion WhatsApp',
  '',
  '1. Envoie /pair suivi de ton numéro, indicatif pays inclus et sans « + » :',
  '   /pair 242061234567',
  '2. Le bot te répond avec un code à 8 caractères.',
  '3. Dans WhatsApp : Appareils liés → Lier un appareil → Lier avec un numéro de téléphone, puis saisis ce code.',
  '',
  'Commandes : /pair <numéro> · /annuler · /aide',
].join('\n');

function createTelegram({ manager, logger, token, botUrl = '', apiBase = 'https://api.telegram.org', fetchImpl }) {
  const doFetch = fetchImpl || globalThis.fetch;
  const base = `${apiBase}/bot${token}`;

  let stopped = false;
  let polling = false;
  let offset = 0;
  let me = null;
  let publicUrl = botUrl || '';
  let pollAbort = null;
  /** @type {Map<number|string, { attemptId: string, digits: string, lastCode: string|null, timer: NodeJS.Timeout|null }>} */
  const pending = new Map();

  /* ── appels API Bot ──────────────────────────────────────────────────── */

  async function call(method, payload = {}, { timeout = 15000, signal = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const abort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', abort, { once: true });
    }
    try {
      const res = await doFetch(`${base}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      if (!data || data.ok !== true) {
        const error = new Error((data && data.description) || `HTTP ${res.status}`);
        error.code = data && data.error_code;
        throw error;
      }
      return data.result;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', abort);
    }
  }

  async function send(chatId, text) {
    try {
      return await call('sendMessage', {
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      });
    } catch (error) {
      logger.warn('Telegram sendMessage :', error.message);
      return null;
    }
  }

  /* ── suivi d'une tentative de jumelage ───────────────────────────────── */

  function cancelPending(chatId) {
    const state = pending.get(chatId);
    if (!state) return;
    clearTimeout(state.timer);
    pending.delete(chatId);
  }

  function watch(chatId, attemptId, digits) {
    cancelPending(chatId);
    const state = { attemptId, digits, lastCode: null, timer: null };
    pending.set(chatId, state);
    const startedAt = Date.now();

    const tick = async () => {
      if (pending.get(chatId) !== state) return;
      const view = manager.status(attemptId).attempt;

      if (!view) {
        pending.delete(chatId);
        await send(chatId, '⌛ Ce code n\'est plus valable (serveur redémarré ?). Renvoie /pair suivi de ton numéro.');
        return;
      }

      if (view.state === 'code' && view.code && view.code !== state.lastCode) {
        state.lastCode = view.code;
        await send(
          chatId,
          [
            `🔑 Code de jumelage pour +${digits} : ${prettyCode(view.code)}`,
            '',
            'Sur WhatsApp : Appareils liés → Lier un appareil → Lier avec un numéro de téléphone, puis saisis ce code.',
            '⏳ En attente de la validation sur le téléphone…',
          ].join('\n'),
        );
      } else if (view.connected || view.state === 'connected') {
        pending.delete(chatId);
        await send(
          chatId,
          [
            `✅ Appareil lié ! ${view.botName || config.botName} est en ligne.`,
            `Tape ${view.prefix || '.'}menu dans une discussion WhatsApp pour afficher le menu.`,
          ].join('\n'),
        );
        return;
      } else if (view.state === 'error') {
        pending.delete(chatId);
        await send(chatId, `❌ ${view.error || 'Le jumelage a échoué. Réessaie avec /pair.'}`);
        return;
      }

      if (Date.now() - startedAt > MAX_PAIR_MS) {
        pending.delete(chatId);
        await send(chatId, '⌛ Le code a expiré. Renvoie /pair suivi de ton numéro pour recommencer.');
        return;
      }
      state.timer = setTimeout(tick, PAIR_CHECK_MS);
    };

    state.timer = setTimeout(tick, 1200);
  }

  /* ── traitement des messages ─────────────────────────────────────────── */

  async function pair(chatId, rawNumber) {
    const digits = String(rawNumber || '').replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
      await send(chatId, '❌ Numéro invalide.\nEnvoie /pair suivi de ton numéro complet, indicatif pays inclus et sans « + ».\nExemple : /pair 242061234567');
      return;
    }
    cancelPending(chatId);
    let attempt;
    try {
      attempt = await manager.requestPairing(digits);
    } catch (error) {
      await send(chatId, `❌ ${error.message || 'Demande refusée.'}`);
      return;
    }
    await send(chatId, `⏳ WhatsApp prépare le code pour +${digits}… Ça prend quelques secondes.`);
    watch(chatId, attempt.id, digits);
  }

  async function handleMessage(msg) {
    // On ne traite que le texte ; les bots sont ignorés.
    if (!msg || !msg.chat || msg.from?.is_bot) return;
    const chatId = msg.chat.id;
    const text = String(msg.text || '').trim();
    if (!text) return;

    const cmd = parseCommand(text);
    if (!cmd) {
      if (msg.chat.type !== 'private') return;
      await send(chatId, 'Envoie /pair suivi de ton numéro pour connecter WhatsApp, ou /aide pour l\'aide.');
      return;
    }

    if (cmd.name === 'start' || cmd.name === 'help' || cmd.name === 'aide') {
      await send(chatId, HELP_TEXT);
      return;
    }

    // Le code de jumelage est personnel : uniquement en discussion privée.
    if (msg.chat.type !== 'private') {
      await send(chatId, '🔒 Écris-moi en privé pour connecter ton WhatsApp.');
      return;
    }

    if (cmd.name === 'pair') {
      if (!cmd.args) {
        await send(chatId, 'Envoie /pair suivi de ton numéro, indicatif pays inclus et sans « + ».\nExemple : /pair 242061234567');
        return;
      }
      await pair(chatId, cmd.args);
      return;
    }

    if (cmd.name === 'annuler' || cmd.name === 'cancel' || cmd.name === 'stop') {
      cancelPending(chatId);
      await send(chatId, 'Jumelage en cours annulé.');
      return;
    }

    await send(chatId, 'Commande inconnue.\n/pair <numéro> · /annuler · /aide');
  }

  async function handleUpdate(update) {
    const msg = (update && (update.message || update.edited_message)) || null;
    await handleMessage(msg);
  }

  /* ── boucle getUpdates (long polling) ────────────────────────────────── */

  async function pollLoop() {
    if (polling || stopped) return;
    polling = true;
    while (!stopped) {
      pollAbort = new AbortController();
      try {
        const updates = await call(
          'getUpdates',
          { offset, timeout: POLL_TIMEOUT, allowed_updates: ['message'] },
          { timeout: (POLL_TIMEOUT + 15) * 1000, signal: pollAbort.signal },
        );
        for (const update of updates || []) {
          offset = Math.max(offset, Number(update.update_id || 0) + 1);
          handleUpdate(update).catch((error) => logger.warn('Telegram :', error.message));
        }
      } catch (error) {
        if (stopped) break;
        logger.warn('Telegram getUpdates :', error.message);
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
    polling = false;
  }

  /* ── cycle de vie ────────────────────────────────────────────────────── */

  async function start() {
    if (!token) {
      logger.info('Telegram : TELEGRAM_BOT_TOKEN absent, jumelage via Telegram désactivé.');
      return false;
    }
    if (typeof doFetch !== 'function') {
      logger.warn('Telegram : fetch indisponible (Node.js 20+ requis).');
      return false;
    }
    try {
      me = await call('getMe');
    } catch (error) {
      logger.warn('Telegram : connexion impossible (jeton invalide ?) :', error.message);
      return false;
    }
    if (!publicUrl && me && me.username) publicUrl = `https://t.me/${me.username}`;
    logger.info(`Telegram actif : @${(me && me.username) || 'bot'}${publicUrl ? ` · ${publicUrl}` : ''}`);
    try {
      await call('setMyCommands', {
        commands: [
          { command: 'start', description: 'Démarrer / aide' },
          { command: 'pair', description: 'Connecter un numéro WhatsApp (ex. /pair 24206…)' },
          { command: 'annuler', description: 'Annuler le jumelage en cours' },
          { command: 'aide', description: 'Comment connecter WhatsApp' },
        ],
      });
    } catch (error) {
      logger.warn('Telegram setMyCommands :', error.message);
    }
    pollLoop().catch((error) => logger.error('Telegram :', error.message));
    return true;
  }

  function stop() {
    stopped = true;
    for (const chatId of [...pending.keys()]) cancelPending(chatId);
    if (pollAbort) pollAbort.abort();
  }

  return {
    start,
    stop,
    handleUpdate,
    get username() {
      return (me && me.username) || null;
    },
    get url() {
      return publicUrl;
    },
  };
}

module.exports = { createTelegram, parseCommand, prettyCode };
