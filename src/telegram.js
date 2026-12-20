'use strict';

/*
 * Mob-X-Ultra — Telegram control bot (optional).
 *
 * Turned on as soon as TELEGRAM_BOT_TOKEN is set (BotFather token). No extra
 * dependency: we talk to the Telegram Bot API in HTTPS (getUpdates long
 * polling). Everything is in English, with HTML formatting and inline buttons.
 *
 *   1. The user sends /pair <number> to the bot in private.
 *   2. Pairing is open to everyone: nothing to do on the website first.
 *      The menu and the pairing steps are shown straight away.
 *   3. The bot asks the SessionManager for a code and sends it (ABCD-1234).
 *   4. It waits for the confirmation on the phone, then says "Device linked".
 *
 * Commands
 *   PUBLIC : /start (photo card) · /login <name> · /pair <number> · /runtime ·
 *            /ping · /writedev [message] · /help · /id · /cancel
 *   ADMIN  : /alive · /listpair · /delpair <number|all> · /stopbot ·
 *            /startbot · /xbug <message | number reason> ·
 *            /spamnumber <number> <count> <text> ·
 *            /broadcast <message> (everyone who started the bot) ·
 *            /adduser <name> <password> · /deluser <name> · /users ·
 *            /linkuser <name> [telegram id]
 *   Admin commands only answer to the Telegram ids listed in
 *   TELEGRAM_ADMIN_IDS (config.telegramAdminIds). /id shows your own id.
 *
 * The public website never shows any Telegram link: everything happens in
 * Telegram.
 */

const fs = require('fs');
const path = require('path');
const { config } = require('./config');
const { normalizeName } = require('./accounts');

const POLL_TIMEOUT = 25;
const MAX_PAIR_MS = 120000;
const PAIR_CHECK_MS = 1500;
const LOGIN_CHECK_MS = 3000;
const MAX_LOGIN_WAIT_MS = 15 * 60 * 1000;
const MAX_BUG_REPORTS = 50;

const RULE = '───────────────';

/* Public commands shown in the Telegram command menu. */
const PUBLIC_MENU = [
  { command: 'start', description: 'Open the control panel' },
  { command: 'login', description: 'Optional account login (/login <name> <password>)' },
  { command: 'pair', description: 'Link a WhatsApp number (ex. /pair 24206…)' },
  { command: 'runtime', description: 'Live uptime and session stats' },
  { command: 'ping', description: 'Quick latency check' },
  { command: 'writedev', description: 'Send a message to the developer' },
  { command: 'help', description: 'Show every command' },
  { command: 'id', description: 'Show your Telegram id' },
  { command: 'getmyid', description: 'Show your Telegram id (alias)' },
  { command: 'info', description: 'Show the command list (alias of /help)' },
  { command: 'cancel', description: 'Cancel the current pairing' },
];

/* Admin commands (restricted to TELEGRAM_ADMIN_IDS). */
const ADMIN_MENU = [
  { command: 'alive', description: 'Health snapshot' },
  { command: 'listpair', description: 'List paired numbers' },
  { command: 'delpair', description: 'Unlink a number (or all)' },
  { command: 'stopbot', description: 'Pause every WhatsApp session' },
  { command: 'startbot', description: 'Resume paused sessions' },
  { command: 'xbug', description: 'Bug report, or user report: /xbug <number> <reason>' },
  { command: 'spamnumber', description: 'Repeat a message to a number (max 10)' },
  { command: 'broadcast', description: 'Announce to everyone who started the bot' },
  { command: 'adduser', description: 'Create a site account: /adduser <name> <password>' },
  { command: 'deluser', description: 'Delete a site account: /deluser <name>' },
  { command: 'users', description: 'List site accounts and their login status' },
  { command: 'linkuser', description: 'Link an account to a Telegram chat: /linkuser <name> [id]' },
];

const ADMIN_COMMANDS = new Set([
  'alive',
  'listpair',
  'delpair',
  'stopbot',
  'startbot',
  'xbug',
  'spamnumber',
  'broadcast',
  'adduser',
  'deluser',
  'users',
  'linkuser',
]);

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

/* « abcd1234 » → « ABCD-1234 » (WhatsApp code, 8 characters). */
function prettyCode(code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* 3725 → « 1h 02m 05s » */
function uptimeText(totalSeconds) {
  let s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h || d) parts.push(`${h}h`);
  parts.push(`${String(m).padStart(2, '0')}m`);
  parts.push(`${String(s).padStart(2, '0')}s`);
  return parts.join(' ');
}

/* 1797681000000 → « 19 Dec 2026, 14:30 UTC » */
function dateText(ms = Date.now()) {
  const d = new Date(ms);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

function parseIdList(raw) {
  return String(raw || '')
    .split(/[,\s;]+/)
    .map((value) => value.replace(/[^0-9]/g, ''))
    .filter((value) => value.length >= 5);
}

function createTelegram({
  manager,
  logger,
  token,
  botUrl = '',
  apiBase = 'https://api.telegram.org',
  fetchImpl,
  adminIds,
  devUrl,
  photoPath,
  usersFile: usersFileOpt,
  accounts = null,
}) {
  /* Comptes du site (nom + mot de passe), facultatifs : /login, /adduser,
     /deluser, /users, /linkuser. Le jumelage Telegram n'en dépend pas :
     /pair reste ouvert avec ou sans compte. */
  const auth = accounts || null;
  const doFetch = fetchImpl || globalThis.fetch;
  const base = `${apiBase}/bot${token}`;
  const admins = [...new Set(adminIds === undefined ? parseIdList(config.telegramAdminIds) : parseIdList([].concat(adminIds).join(',')))];
  const developerUrl = String(devUrl === undefined ? config.telegramDevUrl : devUrl || '');
  const channelUrl = String(config.telegramChannelUrl || 'https://t.me/DPLOIEMENT_DUN_BOT2');
  const buyWaUrl = String(config.buyWhatsAppUrl || 'https://wa.me/242053323191');
  const botPhoto = photoPath === undefined ? path.join(config.assetsDir, 'menu.jpg') : photoPath;
  /* Fichier JSON des discussions privées qui ont envoyé /start (audience de
     /broadcast). Vide ('') = pas de persistance (tests). */
  const botUsersFile =
    usersFileOpt === undefined ? path.join(config.dataDir, 'telegram-users.json') : String(usersFileOpt || '');

  let stopped = false;
  let polling = false;
  let offset = 0;
  let me = null;
  let publicUrl = botUrl || '';
  let pollAbort = null;
  let ticketSeq = 0;
  /** @type {Map<number|string, { attemptId: string, digits: string, lastCode: string|null, timer: NodeJS.Timeout|null }>} */
  const pending = new Map();
  /** Bug reports and user reports received through /xbug (newest first). */
  const bugReports = [];
  /** Chats waiting for a /login <name> to be completed: chatId → { name, userId, timer, startedAt }. */
  const loginWaiters = new Map();
  /** Private chats that started the bot (/start): /broadcast audience. */
  const botUsers = loadBotUsers();
  let botUsersDirty = false;

  function loadBotUsers() {
    const set = new Set();
    if (!botUsersFile) return set;
    try {
      const raw = JSON.parse(fs.readFileSync(botUsersFile, 'utf8'));
      const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.users) ? raw.users : [];
      for (const id of list) if (/^-?\d+$/.test(String(id))) set.add(String(id));
    } catch {
      /* premier démarrage */
    }
    return set;
  }

  function saveBotUsers() {
    if (!botUsersFile || !botUsersDirty) return;
    try {
      fs.mkdirSync(path.dirname(botUsersFile), { recursive: true });
      const tmp = `${botUsersFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ users: [...botUsers] }, null, 2), 'utf8');
      fs.renameSync(tmp, botUsersFile);
      botUsersDirty = false;
    } catch (error) {
      logger.warn('Telegram users file:', error.message);
    }
  }

  /* Mémorise une discussion privée qui a envoyé /start. */
  function rememberBotUser(chatId) {
    const id = String(chatId);
    if (!/^-?\d+$/.test(id) || botUsers.has(id)) return;
    botUsers.add(id);
    botUsersDirty = true;
    saveBotUsers();
  }

  /* ── Bot API calls ───────────────────────────────────────────────────── */

  async function request(method, body, { timeout = 15000, signal = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const abort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', abort, { once: true });
    }
    try {
      const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
      const res = await doFetch(`${base}/${method}`, {
        method: 'POST',
        ...(isForm ? { body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }),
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

  const call = (method, payload = {}, opts = {}) => request(method, payload, opts);

  /* Les identifiants de chat viennent parfois de TELEGRAM_ADMIN_IDS (texte) :
     Telegram accepte un nombre ou une chaîne, mais on normalise en nombre
     pour que tous les envois vers un même chat soient cohérents. */
  function chatIdOf(chatId) {
    return /^\d+$/.test(String(chatId)) ? Number(chatId) : chatId;
  }

  async function send(chatId, text, extra = {}) {
    try {
      return await call('sendMessage', {
        chat_id: chatIdOf(chatId),
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...extra,
      });
    } catch (error) {
      logger.warn('Telegram sendMessage:', error.message);
      return null;
    }
  }

  /* Photo message (multipart/form-data). Returns null when it cannot be sent. */
  async function sendPhoto(chatId, caption, extra = {}) {
    try {
      if (!botPhoto || !fs.existsSync(botPhoto)) return null;
      if (typeof FormData !== 'function' || typeof Blob !== 'function') return null;
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append('photo', new Blob([fs.readFileSync(botPhoto)], { type: 'image/jpeg' }), path.basename(botPhoto));
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      if (extra.reply_markup) form.append('reply_markup', JSON.stringify(extra.reply_markup));
      return await request('sendPhoto', form);
    } catch (error) {
      logger.warn('Telegram sendPhoto:', error.message);
      return null;
    }
  }

  async function answerCallback(id, text = '') {
    try {
      return await call('answerCallbackQuery', { callback_query_id: id, ...(text ? { text } : {}) });
    } catch (error) {
      logger.warn('Telegram answerCallbackQuery:', error.message);
      return null;
    }
  }

  /* ── écrans en place : un seul message du bot par discussion ───────────
     Le menu d'accueil, l'écran de jumelage, la connexion et la carte du menu
     sont le MÊME message : on remplace son texte (ou sa légende) et ses
     boutons au lieu d'en envoyer un nouveau à chaque clic. */

  const screens = new Map(); // chatId (texte) -> { messageId, kind: 'photo' | 'text' }

  /* Décrit le message sur lequel un bouton a été cliqué. */
  function screenOfMessage(message) {
    if (!message || !message.message_id) return null;
    const kind = message.photo || message.caption !== undefined ? 'photo' : 'text';
    return { messageId: message.message_id, kind };
  }

  async function removeMessage(chatId, messageId) {
    try {
      await call('deleteMessage', { chat_id: chatIdOf(chatId), message_id: messageId });
      return true;
    } catch {
      return false;
    }
  }

  /* Remplace l'écran courant (ou le message `source`) par un nouveau texte
     et un nouveau clavier. Un message photo ne porte qu'une légende (1024
     caractères max) : au-delà, on le retire et on envoie un texte. */
  async function renderScreen(chatId, { text, keyboard = null, photo = false, source = null }) {
    const key = String(chatId);
    const src = source && source.messageId ? source : screens.get(key) || null;
    const chat = chatIdOf(chatId);
    const markup = keyboard || { inline_keyboard: [] };
    if (src) {
      let done = false;
      if (src.kind === 'photo' && String(text).length <= 1024) {
        try {
          await call('editMessageCaption', {
            chat_id: chat,
            message_id: src.messageId,
            caption: text,
            parse_mode: 'HTML',
            reply_markup: markup,
          });
          done = true;
        } catch (error) {
          done = /not modified/i.test(error.message || '');
        }
      } else if (src.kind === 'text') {
        try {
          await call('editMessageText', {
            chat_id: chat,
            message_id: src.messageId,
            text,
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
            reply_markup: markup,
          });
          done = true;
        } catch (error) {
          done = /not modified/i.test(error.message || '');
        }
      }
      if (done) {
        screens.set(key, { messageId: src.messageId, kind: src.kind });
        return { ok: true, messageId: src.messageId, kind: src.kind };
      }
      // Édition impossible (message supprimé, trop ancien…) : on retire
      // l'ancien écran s'il s'agit bien de celui qu'on suit, puis on envoie.
      const prev = screens.get(key);
      if (prev && prev.messageId === src.messageId) screens.delete(key);
      if (prev) await removeMessage(chatId, src.messageId);
    }
    if (photo) {
      const sent = await sendPhoto(chatId, text, { reply_markup: markup });
      if (sent && sent.message_id) {
        screens.set(key, { messageId: sent.message_id, kind: 'photo' });
        return { ok: true, messageId: sent.message_id, kind: 'photo' };
      }
    }
    const sent = await send(chatId, text, { reply_markup: markup });
    if (sent && sent.message_id) {
      screens.set(key, { messageId: sent.message_id, kind: 'text' });
      return { ok: true, messageId: sent.message_id, kind: 'text' };
    }
    return { ok: false, messageId: null, kind: null };
  }

  /* Petit clavier « retour » vers l'écran d'accueil. */
  function backKeyboard(label = '◀ BACK') {
    return { inline_keyboard: [[{ text: label, callback_data: 'home' }]] };
  }

  /* Réponse texte dans l'écran courant (remplace le message précédent du bot
     au lieu d'en empiler un nouveau), avec le bouton retour. */
  function say(chatId, text, keyboard = backKeyboard()) {
    return renderScreen(chatId, { text, keyboard });
  }

  /* Clavier de la carte du menu (mêmes raccourcis que l'accueil). */
  function menuKeyboard() {
    return {
      inline_keyboard: [
        channelButtons(),
        [
          { text: '🔗 PAIR', callback_data: 'howto' },
          { text: '🛒 BUY', callback_data: 'buy' },
        ],
        [{ text: '🏠 HOME', callback_data: 'home' }],
      ].filter((row) => row.length),
    };
  }

  function isAdmin(userId) {
    return admins.includes(String(userId == null ? '' : userId));
  }

  /* Chats that receive /writedev messages and bug reports. */
  function devChats() {
    const list = [...admins];
    if (list.length === 0 && config.telegramDevChatId) list.push(String(config.telegramDevChatId));
    return list;
  }

  /* ── pairing attempt tracking ────────────────────────────────────────── */

  function cancelPending(chatId, silent = false) {
    const state = pending.get(chatId);
    if (!state) return false;
    clearTimeout(state.timer);
    pending.delete(chatId);
    return !silent;
  }

  function watch(chatId, attemptId, digits, user) {
    cancelPending(chatId, true);
    const state = { attemptId, digits, lastCode: null, timer: null, user };
    pending.set(chatId, state);
    const startedAt = Date.now();

    const tick = async () => {
      if (pending.get(chatId) !== state) return;
      let view = null;
      try {
        view = manager.status(attemptId).attempt;
      } catch {
        view = null;
      }

      if (!view) {
        pending.delete(chatId);
        await renderScreen(chatId, {
          text: '⌛ <b>This code is no longer valid</b> (server restarted?).\nSend /pair with your number to try again.',
          keyboard: backKeyboard(),
        });
        return;
      }

      if (view.state === 'code' && view.code && view.code !== state.lastCode) {
        state.lastCode = view.code;
        const code = prettyCode(view.code);
        const text = [
          `🔐 <b>PAIRING CODE</b> · <code>+${escapeHtml(digits)}</code>`,
          RULE,
          '',
          `<b><code>${escapeHtml(code)}</code></b>`,
          '',
          'Open <b>WhatsApp → Linked devices → Link a device → Link with phone number</b>, then enter this code.',
          '<i>Waiting for the confirmation on your phone…</i>',
        ].join('\n');
        // Bouton « Copy code » (Telegram copie le code dans le presse-papiers
        // sans que l'utilisateur ait à le recopier à la main). Si le client
        // refuse le bouton copy_text, on renvoie le message avec Cancel seul.
        const shown = await renderScreen(chatId, {
          text,
          keyboard: {
            inline_keyboard: [
              [{ text: '📋 COPY', copy_text: { text: code } }],
              [{ text: '✖ CANCEL', callback_data: 'cancel' }],
            ],
          },
        });
        if (!shown.ok) {
          await renderScreen(chatId, {
            text,
            keyboard: { inline_keyboard: [[{ text: '✖ CANCEL', callback_data: 'cancel' }]] },
          });
        }
      } else if (view.connected || view.state === 'connected') {
        pending.delete(chatId);
        await renderScreen(chatId, {
          text: [
            '✅ <b>Device linked!</b>',
            RULE,
            `<b>${escapeHtml(view.botName || config.botName)}</b> is now online.`,
            '',
            `Send <code>${escapeHtml(view.prefix || '.')}menu</code> in any WhatsApp chat to open the command menu.`,
          ].join('\n'),
          keyboard: backKeyboard('🏠 HOME'),
        });
        return;
      } else if (view.state === 'error') {
        pending.delete(chatId);
        await renderScreen(chatId, {
          text: `❌ <b>Pairing failed</b>\n${escapeHtml(view.error || 'Please try again with /pair.')}`,
          keyboard: backKeyboard(),
        });
        return;
      }

      if (Date.now() - startedAt > MAX_PAIR_MS) {
        pending.delete(chatId);
        await renderScreen(chatId, {
          text: '⌛ <b>Code expired</b>\nSend /pair with your number to restart.',
          keyboard: backKeyboard(),
        });
        return;
      }
      state.timer = setTimeout(tick, PAIR_CHECK_MS);
      if (typeof state.timer.unref === 'function') state.timer.unref();
    };

    state.timer = setTimeout(tick, 1200);
    if (typeof state.timer.unref === 'function') state.timer.unref();
  }

  async function pair(chatId, rawNumber, user) {
    const digits = String(rawNumber || '').replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
      await renderScreen(chatId, {
        text: [
          '⚠️ <b>Invalid number</b>',
          'Send /pair followed by the full number, country code included and no « + ».',
          'Example: <code>/pair 242061234567</code>',
        ].join('\n'),
        keyboard: backKeyboard(),
      });
      return;
    }
    cancelPending(chatId, true);
    let attempt;
    try {
      attempt = await manager.requestPairing(digits);
    } catch (error) {
      await renderScreen(chatId, {
        text: `❌ <b>Request refused</b>\n${escapeHtml(error.message || 'Unknown error.')}`,
        keyboard: backKeyboard(),
      });
      return;
    }
    await renderScreen(chatId, {
      text: `⏳ <b>Generating a pairing code for <code>+${escapeHtml(digits)}</code>…</b>\n<i>This takes a few seconds.</i>`,
      keyboard: { inline_keyboard: [[{ text: '✖ CANCEL', callback_data: 'cancel' }]] },
    });
    watch(chatId, attempt.id, digits, user);
  }

  /* ── comptes du site (facultatif) ────────────────────────────────────── */

  /* Le jumelage Telegram est OUVERT : aucune connexion site n'est demandée
     avant /pair. `accessFor` reste utile pour afficher le compte relié. */
  function accessFor(chatId, userId) {
    if (!auth) return { ok: true, user: null };
    const id = String(userId === undefined || userId === null ? chatId : userId);
    return { ok: true, user: auth.userByTelegram(id) || null };
  }

  function cancelLoginWait(chatId) {
    const waiter = loginWaiters.get(chatId);
    if (!waiter) return false;
    clearTimeout(waiter.timer);
    loginWaiters.delete(chatId);
    return true;
  }

  function watchLogin(chatId, userId, accountName) {
    cancelLoginWait(chatId);
    const waiter = { name: accountName, userId: String(userId), startedAt: Date.now(), timer: null };
    loginWaiters.set(chatId, waiter);

    const tick = async () => {
      if (loginWaiters.get(chatId) !== waiter) return;
      const account = auth.get(accountName);
      if (!account) {
        loginWaiters.delete(chatId);
        await renderScreen(chatId, {
          text: `⌛ <b>Account « ${escapeHtml(accountName)} » no longer exists.</b> Ask the admin.`,
          keyboard: backKeyboard(),
        });
        return;
      }
      if (auth.isLoggedInRecently(accountName)) {
        loginWaiters.delete(chatId);
        const res = auth.linkTelegram(accountName, waiter.userId);
        if (!res.ok) {
          await renderScreen(chatId, {
            text: `❌ <b>Could not link this chat</b>\n${escapeHtml(res.error || 'Unknown error.')}`,
            keyboard: backKeyboard(),
          });
          return;
        }
        // Un seul message : l'écran courant devient la carte du menu, avec la
        // confirmation de connexion dans l'en-tête.
        await sendMenu(chatId, waiter.userId, `✅ <b>Login detected!</b> — linked to <b>${escapeHtml(accountName)}</b>.`);
        return;
      }
      if (Date.now() - waiter.startedAt > MAX_LOGIN_WAIT_MS) {
        loginWaiters.delete(chatId);
        await renderScreen(chatId, {
          text: `⌛ <b>Still no login detected.</b>\nSend <code>/login ${escapeHtml(accountName)} &lt;password&gt;</code> here, or just <code>/pair 24206…</code>.`,
          keyboard: backKeyboard(),
        });
        return;
      }
      waiter.timer = setTimeout(tick, LOGIN_CHECK_MS);
      if (typeof waiter.timer.unref === 'function') waiter.timer.unref();
    };

    waiter.timer = setTimeout(tick, LOGIN_CHECK_MS);
    if (typeof waiter.timer.unref === 'function') waiter.timer.unref();
  }

  /* Limitation des essais de mot de passe par discussion (comme le site) :
     10 échecs sur 10 minutes → pause de 10 minutes. */
  const loginFails = new Map();
  const MAX_LOGIN_FAILS = 10;
  const LOGIN_FAIL_WINDOW_MS = 10 * 60 * 1000;

  function loginBlocked(chatId) {
    const entry = loginFails.get(chatId);
    if (!entry) return 0;
    const left = entry.until - Date.now();
    return left > 0 ? left : 0;
  }

  function noteLoginFail(chatId) {
    const now = Date.now();
    const entry = loginFails.get(chatId) || { count: 0, since: now, until: 0 };
    if (now - entry.since > LOGIN_FAIL_WINDOW_MS) {
      entry.count = 0;
      entry.since = now;
    }
    entry.count += 1;
    if (entry.count >= MAX_LOGIN_FAILS) entry.until = now + LOGIN_FAIL_WINDOW_MS;
    loginFails.set(chatId, entry);
  }

  async function deleteUserMessage(chatId, msg) {
    if (!msg || !msg.message_id) return;
    try {
      await call('deleteMessage', { chat_id: chatIdOf(chatId), message_id: msg.message_id });
    } catch {
      /* suppression facultative (le bot peut ne pas avoir le droit) */
    }
  }

  /* /login <nom> <mot de passe> : connexion directe dans Telegram (mêmes
     identifiants que le site). /login <nom> seul : attend la connexion du compte. */
  async function loginStart(chatId, userId, rawArgs, sourceMsg = null) {
    if (!auth) {
      await renderScreen(chatId, {
        text: '🔓 No account needed here — send <code>/pair 24206…</code> to link your number.',
        keyboard: backKeyboard(),
      });
      return;
    }
    const parts = String(rawArgs || '').trim().split(/\s+/).filter(Boolean);
    const accountName = normalizeName(parts[0] || '');
    const password = parts.slice(1).join(' ');
    if (!accountName) {
      await renderScreen(chatId, {
        text: [
          '🔐 <b>Account login</b> (optional)',
          '▸ <code>/login &lt;name&gt; &lt;password&gt;</code> — log in right here.',
          '',
          'Pairing works without an account: just send <code>/pair 24206…</code>.',
        ].join('\n'),
        keyboard: backKeyboard(),
      });
      return;
    }
    const id = String(userId === undefined || userId === null ? chatId : userId);
    if (password) {
      // Le message qui contient le mot de passe est supprimé dès que possible.
      await deleteUserMessage(chatId, sourceMsg);
      const wait = loginBlocked(chatId);
      if (wait > 0) {
        await renderScreen(chatId, {
          text: `⛔ <b>Too many attempts</b>\nTry again in ${Math.ceil(wait / 60000)} min.`,
          keyboard: backKeyboard(),
        });
        return;
      }
      const session = auth.login(accountName, password);
      if (!session) {
        noteLoginFail(chatId);
        await renderScreen(chatId, {
          text: [
            '❌ <b>Wrong name or password</b>',
            'Check the name and password, in one line: <code>/login &lt;name&gt; &lt;password&gt;</code>.',
          ].join('\n'),
          keyboard: backKeyboard(),
        });
        return;
      }
      loginFails.delete(chatId);
      const linked = auth.linkTelegram(accountName, id);
      if (!linked.ok) {
        await renderScreen(chatId, {
          text: `⚠️ <b>Login OK, but this chat could not be linked</b>\n${escapeHtml(linked.error || 'Unknown error.')}`,
          keyboard: backKeyboard(),
        });
        return;
      }
      // Un seul message : l'écran courant devient la carte du menu avec
      // « Logged in » dans l'en-tête (plus de message séparé puis de carte).
      await sendMenu(chatId, id, `✅ <b>Logged in!</b> — linked to <b>${escapeHtml(accountName)}</b>.`);
      return;
    }
    const account = auth.get(accountName);
    if (!account) {
      await renderScreen(chatId, {
        text: `❌ <b>Account not found</b>\nNo account named « ${escapeHtml(accountName)} ». Ask the admin to create it — or simply send <code>/pair 24206…</code>.`,
        keyboard: backKeyboard(),
      });
      return;
    }
    if (account.telegramId && String(account.telegramId) !== id) {
      await renderScreen(chatId, {
        text: `⚠️ <b>Account already linked</b>\n« ${escapeHtml(accountName)} » is linked to another Telegram chat. Ask the admin to unlink it first.`,
        keyboard: backKeyboard(),
      });
      return;
    }
    const other = auth.userByTelegram(id);
    if (other && other.name !== accountName) {
      await renderScreen(chatId, {
        text: `⚠️ <b>This chat is already linked</b> to account « ${escapeHtml(other.name)} ».`,
        keyboard: backKeyboard(),
      });
      return;
    }
    if (auth.isLoggedInRecently(accountName)) {
      const res = auth.linkTelegram(accountName, id);
      if (!res.ok) {
        await renderScreen(chatId, {
          text: `❌ <b>Could not link this chat</b>\n${escapeHtml(res.error || 'Unknown error.')}`,
          keyboard: backKeyboard(),
        });
        return;
      }
      await sendMenu(chatId, id, `✅ <b>Login detected!</b> — linked to <b>${escapeHtml(accountName)}</b>.`);
      return;
    }
    watchLogin(chatId, id, accountName);
    await renderScreen(chatId, {
      text: [
        '⏳ <b>Waiting for your login…</b>',
        RULE,
        `Log in right here: <code>/login ${escapeHtml(accountName)} &lt;password&gt;</code>`,
        '',
        'Pairing does not need an account: <code>/pair 24206…</code> works right away.',
      ].join('\n'),
      keyboard: backKeyboard(),
    });
  }

  /* ── admin: site accounts ────────────────────────────────────────────── */

  async function addUser(chatId, args) {
    if (!auth) {
      await say(chatId, 'Site accounts are not enabled on this server.');
      return;
    }
    const text = String(args || '').trim();
    const match = text.match(/^(\S+)\s+(.+)$/);
    if (!match) {
      await say(chatId, 'Usage: <code>/adduser &lt;name&gt; &lt;password&gt;</code> (name 3–24 chars, password 6+ chars).');
      return;
    }
    const res = auth.create(match[1], match[2]);
    if (!res.ok) {
      await say(chatId, `❌ <b>Account not created</b>\n${escapeHtml(res.error)}`);
      return;
    }
    await say(
      chatId,
      `✅ <b>Account created</b>\n▸ <b>Name</b> · <code>${escapeHtml(res.user.name)}</code>\nThe user can log in on Telegram with <code>/login ${escapeHtml(res.user.name)} &lt;password&gt;</code>.`,
    );
  }

  async function delUser(chatId, args) {
    if (!auth) {
      await say(chatId, 'Site accounts are not enabled on this server.');
      return;
    }
    const name = normalizeName(String(args || '').trim().split(/\s+/)[0]);
    if (!name) {
      await say(chatId, 'Usage: <code>/deluser &lt;name&gt;</code>');
      return;
    }
    const removed = auth.remove(name);
    await say(chatId, removed ? `🗑️ Account « ${escapeHtml(name)} » deleted.` : `❔ No account named « ${escapeHtml(name)} ».`);
  }

  async function listUsers(chatId) {
    if (!auth) {
      await say(chatId, 'Site accounts are not enabled on this server.');
      return;
    }
    const users = auth.list();
    if (!users.length) {
      await say(chatId, '👥 <b>No site account yet.</b>\nCreate one with <code>/adduser &lt;name&gt; &lt;password&gt;</code>.');
      return;
    }
    const lines = ['👥 <b>SITE ACCOUNTS</b>', RULE];
    for (const user of users) {
      const online = auth.isLoggedInRecently(user.name);
      const account = auth.get(user.name);
      const tg = account && account.telegramId ? ` · TG <code>${escapeHtml(account.telegramId)}</code>` : ' · no Telegram';
      lines.push(`▸ <b>${escapeHtml(user.name)}</b> · ${online ? '🟢 logged in on site' : '⚪ offline'}${tg}`);
    }
    lines.push('', '<i>Pairing on Telegram is always open — /pair works with or without an account.</i>');
    await say(chatId, lines.join('\n'));
  }

  async function linkUser(chatId, args) {
    if (!auth) {
      await say(chatId, 'Site accounts are not enabled on this server.');
      return;
    }
    const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
    const name = normalizeName(parts[0]);
    const target = parts[1] ? String(parts[1]).replace(/[^0-9]/g, '') : String(chatId);
    if (!name) {
      await say(chatId, 'Usage: <code>/linkuser &lt;name&gt; [telegram id]</code> (defaults to this chat).');
      return;
    }
    const res = auth.linkTelegram(name, target);
    if (!res.ok) {
      await say(chatId, `❌ <b>Not linked</b>\n${escapeHtml(res.error)}`);
      return;
    }
    await say(
      chatId,
      `🔗 Account <b>${escapeHtml(res.user.name)}</b> is linked to Telegram <code>${escapeHtml(target)}</code>.`,
    );
  }

  /* ── cards and command replies ───────────────────────────────────────── */

  /* Chaînes à rejoindre (GROUP, CHAINE¹, CHAÎNE²) : boutons-lien du menu. */
  function channelButtons() {
    return requiredChannels().map((ch) => ({
      text: `${ch.label === 'GROUP' ? '👥' : '📣'} ${ch.label}`,
      url: ch.url,
    }));
  }

  const panelKeyboard = () => ({
    inline_keyboard: [
      channelButtons(),
      [
        { text: '🔗 PAIR', callback_data: 'howto' },
        { text: '🛒 BUY', callback_data: 'buy' },
      ],
      [
        { text: '⚡ PING', callback_data: 'ping' },
        { text: '⏱ RUN', callback_data: 'runtime' },
      ],
      [
        { text: '👨‍💻 DEV', url: developerUrl },
        // Chaîne Telegram du bot, en bas à droite du menu.
        { text: '📢 CHN', url: channelUrl },
      ],
    ].filter((row) => row.length),
  });

  /* ── contrôle d'abonnement aux chaînes (join channel required) ───────── */

  function requiredChannels() {
    const list = config.telegramRequiredChannels;
    return Array.isArray(list) ? list.filter((c) => c && c.username) : [];
  }

  const joinCache = new Map(); // userId -> { ok, missing, until }

  /* Vérifie que l'utilisateur est membre (ou admin) de chaque chaîne via
     getChatMember. Le bot doit être administrateur des chaînes pour lire les
     membres. En cas d'erreur d'API autre que « utilisateur absent », on laisse
     passer (fail-open) pour ne pas bloquer tout le monde si le bot n'a pas
     encore ses droits d'admin. */
  async function checkJoin(userId, { fresh = false } = {}) {
    const channels = requiredChannels();
    if (!channels.length) return { ok: true, missing: [] };
    const key = String(userId);
    const hit = joinCache.get(key);
    if (!fresh && hit && hit.until > Date.now()) return hit;
    const missing = [];
    for (const ch of channels) {
      let joined = true;
      try {
        const res = await call('getChatMember', { chat_id: ch.username, user_id: Number(key) || key });
        const status = res && typeof res === 'object' ? res.status : '';
        if (status) {
          joined =
            ['creator', 'administrator', 'member'].includes(status) ||
            (status === 'restricted' && res.is_member !== false);
        }
      } catch (error) {
        const desc = String((error && error.message) || '');
        if (/user.?not.?participant|user not found|participant/i.test(desc)) joined = false;
        else logger.warn(`Telegram getChatMember ${ch.username}:`, desc);
      }
      if (!joined) missing.push(ch);
    }
    const entry = { ok: missing.length === 0, missing, until: Date.now() + 60000 };
    joinCache.set(key, entry);
    if (joinCache.size > 500) joinCache.delete(joinCache.keys().next().value);
    return entry;
  }

  function joinKeyboard() {
    const channels = requiredChannels();
    const rows = [];
    for (let i = 0; i < channels.length; i += 2) {
      rows.push(
        channels.slice(i, i + 2).map((ch) => ({
          text: `${ch.label === 'GROUP' ? '👥' : '📣'} ${ch.label}`,
          url: ch.url,
        })),
      );
    }
    rows.push([{ text: '✅ VERIFY', callback_data: 'checkjoin' }]);
    return { inline_keyboard: rows };
  }

  function joinText(missing = []) {
    const channels = requiredChannels();
    return [
      '🔒 <b>JOIN CHANNEL REQUIRED</b>',
      RULE,
      'Join every channel below to unlock the bot, then tap <b>✅ VERIFY</b>.',
      '',
      ...channels.map((ch) => {
        const ok = !missing.some((m) => m.username === ch.username);
        return `${ok ? '✅' : '❌'} <b>${escapeHtml(ch.label)}</b> · ${escapeHtml(ch.username)}`;
      }),
    ].join('\n');
  }

  async function showJoinGate(chatId, missing, source = null) {
    return renderScreen(chatId, { text: joinText(missing), keyboard: joinKeyboard(), source });
  }

  function startCaption(from) {
    const name = escapeHtml((from && (from.first_name || from.username)) || 'there');
    return [
      '<b>✦ MOB-X-ULTRA ✦</b>',
      '<i>WhatsApp automation · fast · reliable · always online</i>',
      RULE,
      `Welcome, <b>${name}</b> 👋`,
      '',
      'Link your WhatsApp number in seconds, then send <code>.menu</code> in any chat to unlock every command.',
      '',
      '<b>Get started</b> — tap <b>🔗 PAIR</b> or send <code>/pair 24206…</code>',
    ].join('\n');
  }

  /* Carte du menu, façon « Dentsu Crash » (capture 1) : en-tête (nom,
     propriétaire, version, statut, préfixe, compte relié) puis la section
     CONNECT MENU avec les commandes listées dans l'ordre :
     /pair, /delpair, /listpair, /deluser, /runtime, /getmyid, /info, /help.
     La section ADMIN MENU ne s'affiche que pour les administrateurs. */
  function menuCard(admin, chatId, userId, notice = '') {
    const id = String(userId === undefined || userId === null ? chatId : userId);
    const linked = auth ? auth.userByTelegram(id) : null;
    const boxTop = '╭──────────── ⋄ ────────────╮';
    const boxBottom = '╰──────────── ⋄ ────────────╯';
    const section = (title) => ['', boxTop, `      『 ${title} 』`, boxBottom];
    const cmd = (name, hint = '') => `» /${name}${hint ? ` ${escapeHtml(hint)}` : ''}`;
    const lines = [
      boxTop,
      `      ✦ ${escapeHtml(String(config.botName || 'Mob-X-Ultra').toUpperCase())} ✦`,
      boxBottom,
      ...(notice ? [notice] : []),
      `◈ Name : ${escapeHtml(config.botName || 'Mob-X-Ultra')}`,
      `◈ Owner : ${escapeHtml(config.ownerName || 'natsu')}`,
      `◈ Version : ${escapeHtml(String(config.version || '2.0.0'))}`,
      '◈ Status : Ready',
      `◈ Prefix : [ ${escapeHtml(config.defaultPrefix || '.')} ]`,
    ];
    if (auth) {
      lines.push(`◈ Chat : ${linked ? `${escapeHtml(linked.name)} · online` : 'not linked'}`);
    }
    lines.push(
      ...section('CONNECT MENU'),
      cmd('pair', '242xxx'),
      cmd('delpair', '242xxx'),
      cmd('listpair'),
      cmd('deluser'),
      cmd('runtime'),
      cmd('getmyid'),
      cmd('info'),
      cmd('help'),
    );
    if (admin) {
      lines.push(
        ...section('ADMIN MENU'),
        cmd('alive'),
        cmd('listpair'),
        cmd('delpair', '24206… | all'),
        cmd('stopbot'),
        cmd('startbot'),
        cmd('xbug', '<message> | <number> <reason>'),
        cmd('spamnumber', '<number> <count> <text>'),
        cmd('broadcast', '<message>'),
        cmd('adduser', '<name> <password>'),
        cmd('deluser', '<name>'),
        cmd('users'),
        cmd('linkuser', '<name> [telegram id]'),
      );
    }
    return lines.join('\n');
  }

  /* Affiche la carte du menu dans l'écran courant (connexion réussie, /help).
     `notice` ajoute une ligne de confirmation (Logged in / Login detected). */
  async function sendMenu(chatId, userId, notice = '', source = null) {
    return renderScreen(chatId, {
      text: menuCard(isAdmin(userId), chatId, userId, notice),
      keyboard: menuKeyboard(),
      source,
    });
  }

  function totalsOf() {
    try {
      const status = manager.status() || {};
      const totals = status.totals || {};
      const sessions = Array.isArray(status.sessions) ? status.sessions : [];
      return {
        sessions: Number(totals.sessions) || sessions.length || 0,
        connected: Number(totals.connected) || sessions.filter((s) => s.connected).length || 0,
        max: Number(totals.max) || config.maxSessions,
      };
    } catch {
      return { sessions: 0, connected: 0, max: config.maxSessions };
    }
  }

  /* Écran d'accueil (photo + légende + 6 boutons). Affiché dans l'écran
     courant s'il existe, sinon envoyé en photo (repli : texte). */
  async function startCard(chatId, from, isPrivate = true, source = null) {
    if (isPrivate) rememberBotUser(chatId);
    const userId = from && from.id !== undefined ? from.id : chatId;
    return renderScreen(chatId, {
      text: menuCard(isAdmin(userId), chatId, userId),
      keyboard: panelKeyboard(),
      photo: true,
      source,
    });
  }

  async function runtimeCard(chatId) {
    const totals = totalsOf();
    const startedAt = Date.now() - Math.floor(process.uptime() * 1000);
    return renderScreen(chatId, {
      text: [
        '⏱ <b>RUNTIME</b>',
        RULE,
        `▸ <b>Uptime</b> · ${uptimeText(process.uptime())}`,
        `▸ <b>Version</b> · ${escapeHtml(config.version)}`,
        `▸ <b>Sessions</b> · ${totals.sessions} / ${totals.max}`,
        `▸ <b>Online</b> · ${totals.connected}`,
        `▸ <b>Started</b> · ${dateText(startedAt)}`,
      ].join('\n'),
      keyboard: backKeyboard(),
    });
  }

  async function pingCard(chatId) {
    const t0 = Date.now();
    try {
      await call('getMe');
    } catch {
      /* latency is still reported */
    }
    const ms = Date.now() - t0;
    return renderScreen(chatId, {
      text: [
        '⚡ <b>PONG!</b>',
        RULE,
        `▸ <b>Telegram API</b> · <code>${ms} ms</code>`,
        `▸ <b>Uptime</b> · ${uptimeText(process.uptime())}`,
        '▸ <b>Status</b> · Online',
      ].join('\n'),
      keyboard: backKeyboard(),
    });
  }

  async function writeDev(chatId, userId, from, args) {
    const who = from && from.username ? `@${from.username}` : escapeHtml((from && from.first_name) || 'User');
    const link = developerUrl
      ? `\n\n<a href="${escapeHtml(developerUrl)}">Open the developer chat →</a>`
      : '';
    if (!args) {
      await renderScreen(chatId, {
        text: `👨‍💻 <b>WRITE TO THE DEVELOPER</b>\n${RULE}\nSend <code>/writedev your message</code> and I will deliver it straight to the developer.${link}`,
        keyboard: {
          inline_keyboard: [
            ...(developerUrl ? [[{ text: '👨‍💻 DEV', url: developerUrl }]] : []),
            [{ text: '◀ BACK', callback_data: 'home' }],
          ],
        },
      });
      return;
    }
    const targets = devChats().filter((id) => String(id) !== String(chatId));
    if (!targets.length) {
      await renderScreen(chatId, {
        text: `👨‍💻 <b>Developer contact</b>\n${RULE}\nThere is no separate developer inbox configured, so reach out directly:${link || ' no link configured.'}`,
        keyboard: backKeyboard(),
      });
      return;
    }
    const card = [
      '📨 <b>NEW MESSAGE FOR THE DEVELOPER</b>',
      RULE,
      `▸ <b>From</b> · ${who} (<code>${escapeHtml(userId)}</code>)`,
      `▸ <b>When</b> · ${dateText()}`,
      '',
      escapeHtml(args.slice(0, 1500)),
    ].join('\n');
    let delivered = 0;
    for (const id of targets) {
      if (await send(id, card)) delivered += 1;
    }
    await renderScreen(chatId, {
      text: delivered
        ? `✅ <b>Message delivered</b>\nThe developer will get back to you here on Telegram.${link}`
        : `⚠️ <b>Delivery failed</b>\nPlease try again later.${link}`,
      keyboard: backKeyboard(),
    });
  }

  /* ── admin commands ──────────────────────────────────────────────────── */

  async function listPair(chatId) {
    const list = typeof manager.adminList === 'function' ? manager.adminList() : [];
    const totals = totalsOf();
    if (!list.length) {
      await say(chatId, `📭 <b>NO PAIRED SESSION</b>\n${RULE}\nLink a number with <code>/pair 24206…</code>.`);
      return;
    }
    const lines = [`📱 <b>PAIRED SESSIONS</b> · ${list.length} / ${totals.max || config.maxSessions}`, RULE];
    list.forEach((session, index) => {
      const dot = session.state === 'connected' ? '🟢' : session.state === 'paused' ? '⏸️' : '🟡';
      lines.push(`${dot} <b>${index + 1}.</b> <code>+${escapeHtml(session.number)}</code> · <i>${escapeHtml(session.state)}</i>`);
      lines.push(`     └ <code>${escapeHtml(session.sid || '—')}</code> · ${escapeHtml(session.botName || config.botName)}`);
    });
    await say(chatId, lines.join('\n'));
  }

  async function delPair(chatId, args) {
    const list = typeof manager.adminList === 'function' ? manager.adminList() : [];
    if (!args) {
      await say(chatId, `🗑️ <b>UNLINK A NUMBER</b>\n${RULE}\nUsage: <code>/delpair 242061234567</code> or <code>/delpair all</code>`);
      return;
    }
    if (/^(all|tout|tous)$/i.test(args)) {
      if (!list.length) {
        await say(chatId, '📭 Nothing to unlink — no paired session.');
        return;
      }
      let removed = 0;
      for (const session of list) {
        try {
          if ((await manager.adminLogout(session.number))?.removed) removed += 1;
        } catch (error) {
          logger.warn('Telegram /delpair :', error.message);
        }
      }
      await say(chatId, `🧹 <b>ALL SESSIONS UNLINKED</b>\n${RULE}\n${removed} number(s) disconnected and removed.`);
      return;
    }
    const digits = String(args).replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) {
      await say(chatId, '⚠️ <b>Invalid number</b>\nUsage: <code>/delpair 242061234567</code> or <code>/delpair all</code>');
      return;
    }
    let result = null;
    try {
      result = await manager.adminLogout(digits);
    } catch (error) {
      await say(chatId, `❌ <b>Unlink failed</b>\n${escapeHtml(error.message || 'Unknown error.')}`);
      return;
    }
    if (!result) {
      await say(chatId, `🔍 <b>Not found</b>\nNo paired session for <code>+${escapeHtml(digits)}</code>. Check /listpair.`);
      return;
    }
    await say(chatId, `✅ <b>NUMBER UNLINKED</b>\n${RULE}\n<code>+${escapeHtml(digits)}</code> was disconnected and its session removed.`);
  }

  async function aliveCard(chatId) {
    const totals = totalsOf();
    let paused = 0;
    try {
      const list = typeof manager.adminList === 'function' ? manager.adminList() : [];
      paused = list.filter((session) => session.state === 'paused').length;
    } catch {
      paused = 0;
    }
    const online = totals.connected > 0;
    const icon = online ? '🟢' : paused > 0 ? '⏸️' : '🟡';
    const status = online
      ? 'Operational — WhatsApp online'
      : paused > 0
        ? 'Paused — use /startbot to resume'
        : 'Idle — no WhatsApp session online';
    await say(
      chatId,
      [
        `${icon} <b>BOT ALIVE</b>`,
        RULE,
        `▸ <b>Status</b> · ${status}`,
        `▸ <b>Uptime</b> · ${uptimeText(process.uptime())}`,
        `▸ <b>Version</b> · ${escapeHtml(config.version)}`,
        `▸ <b>WhatsApp</b> · ${totals.connected} online / ${totals.sessions} linked (max ${totals.max})`,
        `▸ <b>Time</b> · ${dateText()}`,
      ].join('\n'),
    );
  }

  async function stopBot(chatId) {
    if (typeof manager.adminStopAll !== 'function') {
      await say(chatId, '⚠️ This manager does not support /stopbot.');
      return;
    }
    const count = manager.adminStopAll();
    if (!count) {
      await say(chatId, '📭 There is no active session to pause.');
      return;
    }
    await say(
      chatId,
      [
        '🛑 <b>BOT PAUSED</b>',
        RULE,
        `${count} session(s) paused. Auto-reconnect is off.`,
        'Resume anytime with <code>/startbot</code> or by linking again via <code>/pair</code>.',
      ].join('\n'),
    );
  }

  async function startBot(chatId) {
    if (typeof manager.adminStartAll !== 'function') {
      await say(chatId, '⚠️ This manager does not support /startbot.');
      return;
    }
    const count = await manager.adminStartAll();
    if (!count) {
      await say(chatId, '📭 No linked session to resume. Link a number with <code>/pair 24206…</code>.');
      return;
    }
    await say(
      chatId,
      ['▶️ <b>RESUMING…</b>', RULE, `${count} session(s) are reconnecting to WhatsApp.`, 'Check <code>/alive</code> in a few seconds.'].join('\n'),
    );
  }

  /* « 242061234567 insultes » → { number: '242061234567', reason: 'insultes' }.
     Un numéro en premier argument fait de /xbug un signalement de compte. */
  function parseReportTarget(text) {
    const match = String(text || '').trim().match(/^\+?(\d[\d\s.-]{6,22}?)(?=\s|$)(?:\s+([\s\S]+))?$/);
    if (!match) return null;
    const digits = match[1].replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return null;
    return { number: digits, reason: (match[2] || '').trim() };
  }

  async function reportBug(chatId, userId, args) {
    const text = String(args || '').trim();
    if (text.length < 5) {
      await send(
        chatId,
        [
          '🐞 <b>BUG REPORT</b>',
          RULE,
          'Describe the problem: <code>/xbug .sticker does not answer</code>',
          'Or log a user report: <code>/xbug 242061234567 insults in private</code>',
        ].join('\n'),
      );
      return;
    }
    const target = parseReportTarget(text);
    ticketSeq += 1;
    const ticket = `${target ? 'RP' : 'MX'}-${Date.now().toString(36).toUpperCase()}${ticketSeq}`;
    const report = {
      ticket,
      kind: target ? 'report' : 'bug',
      at: new Date().toISOString(),
      from: String(userId),
      chat: String(chatId),
      ...(target ? { number: target.number, reason: target.reason } : {}),
      text: text.slice(0, 1500),
    };
    bugReports.unshift(report);
    if (bugReports.length > MAX_BUG_REPORTS) bugReports.length = MAX_BUG_REPORTS;
    logger.warn(`Telegram ${target ? 'user report' : 'bug report'} ${ticket} : ${report.text}`);

    const card = target
      ? [
          `🚩 <b>USER REPORT</b> · <code>${ticket}</code>`,
          RULE,
          `▸ <b>Number</b> · <code>+${escapeHtml(target.number)}</code>`,
          `▸ <b>Reported by</b> · <code>${escapeHtml(userId)}</code>`,
          `▸ <b>When</b> · ${dateText()}`,
          '',
          escapeHtml(target.reason || '(no reason given)'),
          '',
          '<i>Logged for admin review. To act on WhatsApp, use « Block &amp; report » from the phone — nothing is sent or mass-reported automatically.</i>',
        ].join('\n')
      : [
          `🐞 <b>BUG REPORT</b> · <code>${ticket}</code>`,
          RULE,
          `▸ <b>From</b> · <code>${escapeHtml(userId)}</code>`,
          `▸ <b>When</b> · ${dateText()}`,
          '',
          escapeHtml(report.text),
        ].join('\n');

    let delivered = 0;
    for (const id of devChats()) {
      if (String(id) === String(chatId)) continue;
      if (await send(id, card)) delivered += 1;
    }
    await say(
      chatId,
      target
        ? [
            `✅ <b>User report recorded</b> · ticket <code>${ticket}</code>`,
            `▸ <b>Number</b> · <code>+${escapeHtml(target.number)}</code>`,
            delivered ? `Forwarded to ${delivered} admin chat(s).` : 'Saved in the bot log.',
            "Use WhatsApp's official « Block &amp; report » to act on it.",
          ].join('\n')
        : `✅ <b>Bug report sent</b> · ticket <code>${ticket}</code>${delivered ? `\nForwarded to ${delivered} developer chat(s).` : '\nSaved in the bot log.'}`,
    );
  }

  async function spamNumber(chatId, args) {
    const parts = args.split(/\s+/).filter(Boolean);
    const digits = String(parts[0] || '').replace(/\D/g, '');
    const count = Number(parts[1]);
    const message = parts.slice(2).join(' ').trim();
    if (digits.length < 8 || digits.length > 15 || !Number.isInteger(count) || count < 1 || count > 10 || !message) {
      await send(
        chatId,
        [
          '📨 <b>SPAM NUMBER</b>',
          RULE,
          'Usage: <code>/spamnumber &lt;number&gt; &lt;count 1-10&gt; &lt;message&gt;</code>',
          'Example: <code>/spamnumber 242061234567 3 Hello 👋</code>',
        ].join('\n'),
      );
      return;
    }
    if (typeof manager.adminSendTo !== 'function') {
      await say(chatId, '⚠️ This manager does not support /spamnumber.');
      return;
    }
    const result = await manager.adminSendTo(digits, message.slice(0, 1000), count);
    if (!result || !result.sent) {
      await say(chatId, `⚠️ <b>Nothing sent</b>\n${escapeHtml((result && result.error) || 'No connected WhatsApp session.')}`);
      return;
    }
    await say(
      chatId,
      `📨 <b>MESSAGE SENT</b>\n${RULE}\n▸ <b>To</b> · <code>+${escapeHtml(digits)}</code>\n▸ <b>Count</b> · ${result.sent}×${result.botName ? `\n▸ <b>Via</b> · ${escapeHtml(result.botName)}` : ''}${result.error ? `\n▸ <b>Stopped early</b> · ${escapeHtml(result.error)}` : ''}`,
    );
  }

  /* /broadcast <message> : annonce envoyée à chaque discussion privée qui a
     lancé le bot (/start). Envoi un par un avec une petite pause pour rester
     sous la limite de débit de Telegram. */
  async function broadcast(chatId, args) {
    const message = String(args || '').trim();
    if (!message) {
      await send(
        chatId,
        `📢 <b>BROADCAST</b>\n${RULE}\nUsage: <code>/broadcast Server maintenance at 22:00</code>\nGoes to everyone who started the bot with /start.`,
      );
      return;
    }
    const targets = [...botUsers];
    if (!targets.length) {
      await send(
        chatId,
        `⚠️ <b>No recipient yet</b>\nNobody has started the bot with /start yet. Ask them to press /start first.`,
      );
      return;
    }
    const body = `📢 <b>MOB-X-ULTRA · ANNOUNCEMENT</b>\n${RULE}\n${escapeHtml(message.slice(0, 2000))}`;
    let delivered = 0;
    let failed = 0;
    for (const id of targets) {
      const ok = await send(id, body);
      if (ok) delivered += 1;
      else failed += 1;
      if (targets.length > 1) await new Promise((resolve) => setTimeout(resolve, 40));
    }
    const lines = [
      '📢 <b>BROADCAST SENT</b>',
      RULE,
      `▸ <b>Delivered</b> · ${delivered}`,
      `▸ <b>Recipients</b> · ${targets.length}`,
    ];
    if (failed) lines.push(`▸ <b>Failed</b> · ${failed}`);
    await say(chatId, lines.join('\n'));
  }

  /* ── callbacks (inline buttons) ──────────────────────────────────────── */

  async function handleCallback(cb) {
    if (!cb || !cb.id) return;
    const data = String(cb.data || '');
    const chatId = cb.message && cb.message.chat ? cb.message.chat.id : cb.from && cb.from.id;
    const userId = cb.from ? cb.from.id : chatId;
    const source = screenOfMessage(cb.message);
    const isPrivate = !cb.message || !cb.message.chat || cb.message.chat.type === 'private';

    /* Bouton ✅ VERIFY de l'écran « join channel required » : on revérifie
       l'abonnement aux chaînes puis on ouvre le menu. Les autres boutons
       (PAIR, BUY, PING, RUN, HOME) ne repassent pas par le contrôle. */
    if (data === 'checkjoin') {
      const gate = await checkJoin(userId, { fresh: true });
      if (!gate.ok) {
        await answerCallback(cb.id, '❌ Join all channels first.');
        await showJoinGate(chatId, gate.missing, source);
        return;
      }
      await answerCallback(cb.id, '✅ Verified — welcome!');
      cancelPending(chatId, true);
      await startCard(chatId, cb.from, isPrivate, source);
      return;
    }

    /* Accueil : le menu d'accueil remplace l'écran courant. */
    if (data === 'home') {
      await answerCallback(cb.id);
      cancelPending(chatId, true);
      await startCard(chatId, cb.from, isPrivate, source);
      return;
    }

    if (data === 'cancel') {
      const cancelled = cancelPending(chatId);
      await answerCallback(cb.id, cancelled ? 'Pairing cancelled.' : 'Nothing to cancel.');
      await say(
        chatId,
        cancelled ? '✅ <b>Pairing cancelled.</b>' : 'Nothing to cancel.',
        cancelled ? backKeyboard('🏠 HOME') : backKeyboard(),
      );
      return;
    }

    /* PAIR : l'écran d'accueil devient l'écran « LINK A WHATSAPP NUMBER »
       (pas de nouveau message), directement — aucune connexion demandée. */
    if (data === 'howto') {
      await answerCallback(cb.id, 'Pairing steps');
      await say(
        chatId,
        [
          '🔗 <b>LINK A WHATSAPP NUMBER</b>',
          RULE,
          '1. Send <code>/pair 242061234567</code> (country code, no « + »).',
          '2. Type the code I give you in WhatsApp.',
          '3. Done — your bot goes online automatically.',
        ].join('\n'),
      );
      return;
    }

    if (data === 'buy') {
      await answerCallback(cb.id, 'BUY FILE');
      await say(
        chatId,
        [
          '🛒 <b>BUY FILE</b>',
          RULE,
          '▸ <b>TG</b> · @Natsu_or_Dentsu',
          '▸ <b>WA</b> · +242 05 332 3191',
          '',
          'Pick the contact you prefer — quick reply, 7 days a week:',
        ].join('\n'),
        {
          inline_keyboard: [
            [
              { text: '✈️ TG', url: developerUrl },
              { text: '💬 WA', url: buyWaUrl },
            ],
            [{ text: '◀ BACK', callback_data: 'home' }],
          ],
        },
      );
      return;
    }

    if (data === 'ping') {
      const t0 = Date.now();
      try {
        await call('getMe');
      } catch {
        /* still report latency */
      }
      const ms = Date.now() - t0;
      await answerCallback(cb.id, `⚡ Pong · ${ms} ms`);
      await say(
        chatId,
        [
          '⚡ <b>PONG!</b>',
          RULE,
          `▸ <b>Telegram API</b> · <code>${ms} ms</code>`,
          `▸ <b>Uptime</b> · ${uptimeText(process.uptime())}`,
          '▸ <b>Status</b> · Online',
        ].join('\n'),
      );
      return;
    }

    if (data === 'runtime') {
      const totals = totalsOf();
      await answerCallback(cb.id, `⏱ Uptime ${uptimeText(process.uptime())} · ${totals.connected}/${totals.sessions} online`);
      await runtimeCard(chatId);
      return;
    }

    await answerCallback(cb.id);
    if (chatId !== undefined) {
      await say(chatId, `🤔 <b>Unknown action</b>\nType /help to see everything I can do.`);
    }
  }

  /* ── message handling ────────────────────────────────────────────────── */

  async function handleMessage(msg) {
    // Text only; bots are ignored.
    if (!msg || !msg.chat || msg.from?.is_bot) return;
    const chatId = msg.chat.id;
    const userId = String(msg.from?.id ?? chatId);
    const isPrivate = msg.chat.type === 'private';
    const text = String(msg.text || '').trim();
    if (!text) return;

    const cmd = parseCommand(text);
    if (!cmd) {
      if (isPrivate) {
        await say(chatId, 'Type /help to see everything I can do, or <code>/pair 24206…</code> to link a number.');
      }
      return;
    }

    const name =
      { aide: 'help', annuler: 'cancel', stop: 'cancel', getmyid: 'id', info: 'help' }[cmd.name] || cmd.name;

    /* Contrôle d'abonnement (join channel required) : l'utilisateur doit avoir
       rejoint GROUP, CHAINE¹ et CHAÎNE² avant toute commande. Les admins du
       bot Telegram ne sont pas bloqués. */
    if (!isAdmin(userId)) {
      const gate = await checkJoin(userId);
      if (!gate.ok) {
        await showJoinGate(chatId, gate.missing);
        return;
      }
    }

    if (name === 'start') {
      await startCard(chatId, msg.from, isPrivate);
      return;
    }

    if (name === 'help') {
      await sendMenu(chatId, userId);
      return;
    }

    if (name === 'id') {
      await send(
        chatId,
        `🪪 <b>YOUR TELEGRAM ID</b>\n${RULE}\n▸ <b>User id</b> · <code>${escapeHtml(userId)}</code>\n▸ <b>Chat id</b> · <code>${escapeHtml(chatId)}</code>`,
      );
      return;
    }

    if (name === 'ping') {
      await pingCard(chatId);
      return;
    }

    if (name === 'runtime') {
      await runtimeCard(chatId);
      return;
    }

    if (name === 'writedev') {
      await writeDev(chatId, userId, msg.from, cmd.args);
      return;
    }

    // Link this chat to an account.
    if (name === 'login') {
      if (!isPrivate) {
        await say(chatId, '🔒 <b>Private chat only</b>\nOpen a private chat with me to link your account.');
        return;
      }
      await loginStart(chatId, userId, cmd.args, msg);
      return;
    }

    // Pairing codes are personal: private chat only.
    if (name === 'pair' || name === 'cancel') {
      if (!isPrivate) {
        await say(chatId, '🔒 <b>Private chat only</b>\nOpen a private chat with me to link your WhatsApp.');
        return;
      }
      if (name === 'cancel') {
        const cancelled = cancelPending(chatId);
        await say(chatId, cancelled ? '✅ <b>Pairing cancelled.</b>' : 'Nothing to cancel.');
        return;
      }
      if (!cmd.args) {
        await say(chatId, 'Send <code>/pair</code> followed by your number, country code included and no « + ».\nExample: <code>/pair 242061234567</code>');
        return;
      }
      await pair(chatId, cmd.args, msg.from);
      return;
    }

    if (ADMIN_COMMANDS.has(name)) {
      if (!isAdmin(userId)) {
        await say(chatId, '🔒 <b>Admins only</b>\nThis command is reserved for the bot administrators.');
        return;
      }
      if (name === 'alive') return aliveCard(chatId);
      if (name === 'listpair') return listPair(chatId);
      if (name === 'delpair') return delPair(chatId, cmd.args);
      if (name === 'stopbot') return stopBot(chatId);
      if (name === 'startbot') return startBot(chatId);
      if (name === 'xbug') return reportBug(chatId, userId, cmd.args);
      if (name === 'spamnumber') return spamNumber(chatId, cmd.args);
      if (name === 'broadcast') return broadcast(chatId, cmd.args);
      if (name === 'adduser') return addUser(chatId, cmd.args);
      if (name === 'deluser') return delUser(chatId, cmd.args);
      if (name === 'users') return listUsers(chatId);
      if (name === 'linkuser') return linkUser(chatId, cmd.args);
    }

    await say(chatId, '🤔 <b>Unknown command</b>\nType /help to see everything I can do.');
  }

  async function handleUpdate(update) {
    if (update && update.callback_query) {
      await handleCallback(update.callback_query);
      return;
    }
    const msg = (update && (update.message || update.edited_message)) || null;
    await handleMessage(msg);
  }

  /* ── getUpdates loop (long polling) ───────────────────────────────────── */

  async function pollLoop() {
    if (polling || stopped) return;
    polling = true;
    while (!stopped) {
      pollAbort = new AbortController();
      try {
        const updates = await call(
          'getUpdates',
          { offset, timeout: POLL_TIMEOUT, allowed_updates: ['message', 'callback_query'] },
          { timeout: (POLL_TIMEOUT + 15) * 1000, signal: pollAbort.signal },
        );
        for (const update of updates || []) {
          offset = Math.max(offset, Number(update.update_id || 0) + 1);
          handleUpdate(update).catch((error) => logger.warn('Telegram:', error.message));
        }
      } catch (error) {
        if (stopped) break;
        logger.warn('Telegram getUpdates:', error.message);
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
    polling = false;
  }

  /* ── lifecycle ───────────────────────────────────────────────────────── */

  async function registerCommands() {
    try {
      await call('setMyCommands', { commands: PUBLIC_MENU });
      for (const id of admins) {
        await call('setMyCommands', {
          commands: [...PUBLIC_MENU, ...ADMIN_MENU],
          scope: { type: 'chat', chat_id: /^\d+$/.test(id) ? Number(id) : id },
        }).catch(() => {});
      }
    } catch (error) {
      logger.warn('Telegram setMyCommands:', error.message);
    }
  }

  async function start() {
    if (!token) {
      logger.info('Telegram: TELEGRAM_BOT_TOKEN missing, Telegram pairing disabled.');
      return false;
    }
    if (typeof doFetch !== 'function') {
      logger.warn('Telegram: fetch unavailable (Node.js 20+ required).');
      return false;
    }
    try {
      me = await call('getMe');
    } catch (error) {
      logger.warn('Telegram: connection failed (invalid token?):', error.message);
      return false;
    }
    if (!publicUrl && me && me.username) publicUrl = `https://t.me/${me.username}`;
    logger.info(
      `Telegram active: @${(me && me.username) || 'bot'}${publicUrl ? ` · ${publicUrl}` : ''} · ${admins.length} admin(s)`,
    );
    await registerCommands();
    pollLoop().catch((error) => logger.error('Telegram:', error.message));
    return true;
  }

  function stop() {
    stopped = true;
    for (const chatId of [...pending.keys()]) cancelPending(chatId, true);
    for (const chatId of [...loginWaiters.keys()]) cancelLoginWait(chatId);
    if (pollAbort) pollAbort.abort();
  }

  return {
    start,
    stop,
    handleUpdate,
    isAdmin,
    get username() {
      return (me && me.username) || null;
    },
    get url() {
      return publicUrl;
    },
    get bugReports() {
      return bugReports.slice();
    },
    get botUsers() {
      return [...botUsers];
    },
  };
}

module.exports = { createTelegram, parseCommand, prettyCode, escapeHtml, uptimeText };
