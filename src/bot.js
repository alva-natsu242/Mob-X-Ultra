'use strict';

/*
 * Mob-X-Ultra — moteur du bot.
 *
 * Une seule session WhatsApp (dossier data/session). Le site de jumelage
 * pilote ce moteur :
 *   - requestPairing(numéro) démarre la session et demande un code ;
 *   - pair.state vaut idle → starting → code → connected (ou error) ;
 *   - les messages entrants passent par le registre de commandes.
 */

const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const pino = require('pino');

const { lib, browserTuple } = require('./baileys');
const { config } = require('./config');
const { Store } = require('./store');
const registry = require('./commands');
const { welcomeText } = require('./menu');
const {
  sleep,
  cleanNumber,
  jidUser,
  bareJid,
  isLidJid,
  pnFromJids,
  extractText,
} = require('./utils');

const MEDIA_TYPES = {
  image: 'imageMessage',
  video: 'videoMessage',
  audio: 'audioMessage',
  sticker: 'stickerMessage',
  document: 'documentMessage',
};

function classifyContent(content) {
  if (!content || typeof content !== 'object') return null;
  for (const [kind, key] of Object.entries(MEDIA_TYPES)) {
    if (content[key]) return { kind, node: content[key] };
  }
  return null;
}

class MobXBot extends EventEmitter {
  /*
   * Un MobXBot = une session WhatsApp (un numéro lié), avec ses propres
   * réglages et son propre dossier de session. Le SessionManager crée une
   * instance par numéro jumelé (jusqu'à 100).
   */
  constructor({ logger, dataDir = config.dataDir, ownerNumber = null } = {}) {
    super();
    this.logger = logger;
    this.version = config.version;
    this.dataDir = dataDir;
    this.store = new Store(dataDir, {
      prefix: config.defaultPrefix,
      botName: config.botName,
    });
    this.sessionDir = path.join(dataDir, 'session');
    this.sock = null;
    this.connecting = false;
    this.connected = false;
    this.pairBusy = false;
    this.pendingNumber = ownerNumber ? cleanNumber(ownerNumber) : null;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.startedAt = Date.now();
    this.started = false;
    // Identifiants des messages envoyés par le bot (pour ne pas les traiter
    // comme des commandes quand WhatsApp les renvoie dans le chat perso).
    this.sentIds = new Set();

    this.pair = { state: 'idle', number: null, code: null, error: null, updatedAt: Date.now() };
  }

  /* ── état exposé au site ─────────────────────────────────────────────── */

  setPair(patch) {
    Object.assign(this.pair, patch, { updatedAt: Date.now() });
    this.emit('pair', this.pair);
  }

  status() {
    const user = this.sock?.user || null;
    return {
      state: this.pair.state,
      code: this.pair.code || null,
      error: this.pair.error || null,
      number: this.pair.number || this.pendingNumber || null,
      connected: this.connected,
      paired: this.credsRegistered(),
      botNumber: user?.id ? `+${jidUser(user.id)}` : null,
      owner: this.ownerNumbers()[0] || null,
      botName: this.store.botName,
      mode: this.store.mode,
      prefix: this.store.prefix,
      version: this.version,
      baileys: lib.packageVersion,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  /* ── propriétaires ───────────────────────────────────────────────────── */

  ownerNumbers() {
    return [...new Set([...config.envOwners, ...this.store.ownersList()])];
  }

  ownerLabel() {
    const nums = this.ownerNumbers();
    const who = config.dev;
    if (!nums.length) return who;
    return `${who} · +${nums[0]}${nums.length > 1 ? ` (+${nums.length - 1})` : ''}`;
  }

  isOwnerNumber(number) {
    return this.ownerNumbers().includes(cleanNumber(number));
  }

  /* ── session ─────────────────────────────────────────────────────────── */

  credsInfo() {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.sessionDir, 'creds.json'), 'utf8'));
      return { registered: raw?.registered === true, me: raw?.me?.id || null };
    } catch {
      return { registered: false, me: null };
    }
  }

  credsRegistered() {
    return this.credsInfo().registered;
  }

  clearSession() {
    try {
      fs.rmSync(this.sessionDir, { recursive: true, force: true });
      this.logger.info('Session supprimée.');
    } catch (error) {
      this.logger.warn('Suppression de la session impossible :', error.message);
    }
  }

  /* ── connexion ───────────────────────────────────────────────────────── */

  async start() {
    if (this.started) return;
    this.started = true;
    if (this.credsRegistered()) {
      this.logger.info('Session existante trouvée : connexion à WhatsApp…');
      this.setPair({ state: 'starting', error: null });
      this.connect().catch((error) => {
        this.logger.error('Connexion impossible :', error.message);
        this.setPair({ state: 'error', error: `Connexion impossible : ${error.message}` });
        this.scheduleReconnect();
      });
    } else {
      // Session pas encore liée : le SessionManager pilote le jumelage
      // (formulaire du site ou WHATSAPP_NUMBER au démarrage).
      this.logger.info('Session en attente de jumelage.');
    }
  }

  async connect() {
    if (this.connecting) return this.sock;
    this.connecting = true;
    try {
      let version;
      try {
        ({ version } = await lib.fetchLatestBaileysVersion());
      } catch {
        version = undefined;
      }
      const { state, saveCreds } = await lib.useMultiFileAuthState(this.sessionDir);
      const logger = pino({ level: process.env.BAILEYS_LOG || 'silent' });
      const sock = lib.makeWASocket({
        logger,
        auth: state,
        version,
        browser: browserTuple('Chrome'),
        printQRInTerminal: false,
        connectTimeoutMs: 30000,
        defaultQueryTimeoutMs: 30000,
        keepAliveIntervalMs: 25000,
        emitOwnEvents: true,
        syncFullHistory: false,
        markOnlineOnConnect: true,
      });
      this.sock = sock;

      sock.ev.on('creds.update', saveCreds);
      sock.ev.on('connection.update', (update) => {
        if (this.sock !== sock) return;
        this.onConnectionUpdate(update, sock).catch((error) => this.logger.error('connection.update :', error.message));
      });
      sock.ev.on('messages.upsert', (update) => {
        if (this.sock !== sock) return;
        this.onMessagesUpsert(update).catch((error) => this.logger.error('messages.upsert :', error.message));
      });
      if (state.creds?.registered) this.logger.info(`Session chargée (${state.creds.me?.id || 'appareil inconnu'}).`);
      else this.logger.info('Nouvelle session : poignée de main avec WhatsApp…');
      return sock;
    } finally {
      this.connecting = false;
    }
  }

  async onConnectionUpdate(update, sock) {
    const { connection, lastDisconnect, qr } = update || {};

    if (qr) {
      // La librairie est prête à recevoir une demande de code de jumelage.
      this.logger.info('Signal QR reçu de WhatsApp (prêt pour le code).');
      this.emit('qr');
    }

    if (connection === 'connecting') {
      if (this.pair.state === 'idle') this.setPair({ state: 'starting' });
    }

    if (connection === 'open') {
      this.connected = true;
      this.reconnectAttempts = 0;
      this.logger.info(`✅ Connecté à WhatsApp : ${sock.user?.id || 'inconnu'}`);

      if (this.pendingNumber) {
        if (this.ownerNumbers().length === 0) {
          this.store.addOwner(this.pendingNumber);
          this.logger.info(`Premier propriétaire enregistré : +${this.pendingNumber}`);
        }
        this.pendingNumber = null;
      }
      this.setPair({ state: 'connected', code: null, error: null });
      this.emit('open');
      setTimeout(() => {
        this.onReady(sock).catch((error) => this.logger.warn('Après connexion :', error.message));
      }, 1500);
      return;
    }

    if (connection === 'close') {
      const wasConnected = this.connected;
      this.connected = false;
      if (this.sock === sock) this.sock = null;
      const error = lastDisconnect?.error;
      const status = error?.output?.statusCode || error?.data?.statusCode || 0;
      const note = String(error?.message || '');
      this.logger.warn(`Connexion fermée (code ${status || '?'}${note ? ` — ${note}` : ''}).`);

      const loggedOut = status === 401 || status === (lib.DisconnectReason?.loggedOut ?? 401);
      if (loggedOut) {
        this.clearSession();
        this.pendingNumber = null;
        this.setPair({ state: 'idle', code: null, error: 'Appareil déconnecté. Un nouveau jumelage est nécessaire.' });
        return;
      }

      const restartRequired = status === 515 || status === (lib.DisconnectReason?.restartRequired ?? 515);
      if (restartRequired) {
        // Cas normal juste après un jumelage réussi : WhatsApp demande de rouvrir la session.
        if (wasConnected || this.pair.state === 'code' || this.credsRegistered()) {
          this.setPair({ state: this.connected ? 'connected' : this.pair.state === 'idle' ? 'starting' : this.pair.state, error: null });
          this.scheduleReconnect(800);
          return;
        }
      }

      if (this.pair.state === 'starting' || this.pair.state === 'code') {
        this.setPair({ state: 'error', code: null, error: this.friendlyClose(status, note) });
        return;
      }

      if (wasConnected) this.setPair({ state: 'starting' });
      this.scheduleReconnect();
    }
  }

  friendlyClose(status, note) {
    if (status === 405) return 'WhatsApp a refusé la connexion (405). Réessaie le jumelage.';
    if (status === 403) return 'Connexion interdite par WhatsApp (403).';
    if (status === 429) return 'Trop de tentatives (429). Patiente une minute puis réessaie.';
    if (/timed? ?out/i.test(note)) return 'WhatsApp n\'a pas répondu à temps. Réessaie le jumelage.';
    if (status) return `La connexion s'est fermée (code ${status}). Réessaie le jumelage.`;
    return 'La connexion à WhatsApp s\'est fermée. Réessaie le jumelage.';
  }

  scheduleReconnect(minDelay = 0) {
    if (this.reconnectTimer) return;
    if (!this.credsRegistered()) {
      this.logger.info('Aucune session enregistrée : pas de reconnexion automatique.');
      if (this.pair.state !== 'error') this.setPair({ state: 'idle' });
      return;
    }
    this.reconnectAttempts += 1;
    const delay = Math.max(minDelay, Math.min(3000 * this.reconnectAttempts, 20000));
    this.logger.info(`Reconnexion dans ${Math.round(delay / 1000)} s (tentative ${this.reconnectAttempts}).`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect().catch((error) => {
        this.logger.error('Reconnexion :', error.message);
        this.scheduleReconnect();
      });
    }, delay);
    if (typeof this.reconnectTimer.unref === 'function') this.reconnectTimer.unref();
  }

  async restart(reason = 'manuel') {
    this.logger.info(`♻️ Redémarrage de la session (${reason}).`);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    const old = this.sock;
    this.sock = null;
    this.connected = false;
    this.setPair({ state: this.credsRegistered() ? 'starting' : 'idle', code: null, error: null });
    try {
      old?.end?.(new Error('redémarrage demandé'));
    } catch {
      /* déjà fermée */
    }
    await sleep(500);
    if (this.credsRegistered()) {
      try {
        await this.connect();
      } catch (error) {
        this.logger.error('Redémarrage :', error.message);
        this.scheduleReconnect();
      }
    }
  }

  async logout(reason = 'manuel') {
    this.logger.info(`🚪 Déconnexion demandée (${reason}).`);
    const old = this.sock;
    this.sock = null;
    this.connected = false;
    try {
      if (old) await old.logout();
    } catch (error) {
      this.logger.warn('logout :', error.message);
    }
    try {
      old?.end?.(new Error('déconnexion'));
    } catch {
      /* déjà fermée */
    }
    this.clearSession();
    this.pendingNumber = null;
    this.pairBusy = false;
    this.setPair({ state: 'idle', number: null, code: null, error: null });
  }

  /* ── jumelage par code ───────────────────────────────────────────────── */

  async requestPairing(rawNumber) {
    const number = cleanNumber(rawNumber);
    if (!number || number.length < 8 || number.length > 15) {
      const error = new Error('Numéro invalide : 8 à 15 chiffres, indicatif pays inclus (ex. 24206…).');
      error.status = 400;
      throw error;
    }

    if (this.connected && this.sock?.user) {
      this.setPair({ state: 'connected', number, code: null, error: null });
      return this.pair;
    }
    if (this.pairBusy) return this.pair;

    if (this.credsRegistered() && !this.connected) {
      // Session déjà liée : on reconnecte, pas de nouveau code.
      this.setPair({ state: 'starting', number, error: null, code: null });
      if (!this.sock && !this.connecting) {
        this.connect().catch((error) => {
          this.logger.error('Connexion :', error.message);
          this.setPair({ state: 'error', error: this.friendlyClose(0, error.message) });
        });
      }
      return this.pair;
    }

    this.pairBusy = true;
    this.pendingNumber = number;
    this.setPair({ state: 'starting', number, code: null, error: null });
    this._runPairing(number)
      .catch((error) => {
        this.logger.error('Jumelage :', error.message);
        this.setPair({ state: 'error', code: null, error: this.friendlyPairingError(error) });
      })
      .finally(() => {
        this.pairBusy = false;
      });
    return this.pair;
  }

  friendlyPairingError(error) {
    const text = String(error?.message || error || '');
    const data = error?.data ? JSON.stringify(error.data) : '';
    if (/rate-overlimit|429/i.test(text) || /rate-overlimit|429/.test(data)) {
      return 'WhatsApp limite les tentatives (rate-overlimit). Patiente une minute puis réessaie.';
    }
    if (/not-authorized|forbidden/i.test(text) || /forbidden|not-authorized/.test(data)) {
      return 'WhatsApp a refusé la demande de code pour ce numéro. Vérifie le numéro et réessaie.';
    }
    if (/did not accept|malformed|custom pairing code/i.test(text)) {
      return 'WhatsApp a refusé la demande de code. Réessaie dans un instant.';
    }
    if (/timed? ?out|timeout/i.test(text)) {
      return 'WhatsApp n\'a pas répondu à temps. Réessaie le jumelage.';
    }
    if (/connection (closed|terminated|failure)|closed/i.test(text)) {
      return 'La connexion à WhatsApp s\'est fermée avant l\'envoi du code. Réessaie.';
    }
    return text || 'Le code n\'a pas pu être généré. Réessaie.';
  }

  async _runPairing(number) {
    if (this.connecting) {
      for (let i = 0; i < 40 && this.connecting; i += 1) await sleep(200);
    }
    if (!this.sock || !this.sock.user) {
      if (this.sock) {
        const old = this.sock;
        this.sock = null;
        try {
          old.end(new Error('nouveau jumelage'));
        } catch {
          /* ignore */
        }
        await sleep(300);
      }
      // Une session non enregistrée peut contenir des clés d'un essai précédent :
      // on repart propre pour que WhatsApp accepte le nouveau code.
      if (fs.existsSync(this.sessionDir) && !this.credsRegistered()) this.clearSession();
      await this.connect();
    }
    const sock = this.sock;
    if (!sock) throw new Error('Session WhatsApp indisponible.');

    // Attend le premier signal qr (quelques centaines de ms) ou 7 s au plus.
    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.off('qr', done);
        this.off('open', done);
        resolve();
      };
      const timer = setTimeout(done, 7000);
      this.once('qr', done);
      this.once('open', done);
    });

    if (this.connected) {
      this.setPair({ state: 'connected', code: null, error: null });
      return;
    }
    if (this.sock !== sock) throw new Error('La session a changé pendant le jumelage.');

    const raw = await sock.requestPairingCode(number);
    const code = String(raw).match(/.{1,4}/g).join('-');
    this.setPair({ state: 'code', code, error: null });
    this.logger.info(`🔑 Code de jumelage pour +${number} : ${code}`);
  }

  /* ── messages entrants ───────────────────────────────────────────────── */

  /* ── chat perso (« Message à moi-même ») ─────────────────────────────── */

  ownJids() {
    const user = this.sock?.user || {};
    return [user.id, user.lid, user.jid].filter(Boolean).map(bareJid).filter(Boolean);
  }

  /*
   * Vrai si le message a été écrit par le propriétaire dans sa propre
   * discussion (« Message à moi-même ») : le bot tourne sur son numéro, donc
   * ces messages ont key.fromMe = true alors que c'est bien lui qui commande.
   */
  isSelfChat(key) {
    if (!key || key.remoteJid?.endsWith('@g.us')) return false;
    const own = this.ownJids();
    if (!own.length) return false;
    const candidates = [key.remoteJid, key.remoteJidAlt, key.senderPn].filter(Boolean).map(bareJid);
    return candidates.some((jid) => own.includes(jid));
  }

  track(result) {
    const id = result?.key?.id;
    if (!id) return result;
    this.sentIds.add(id);
    if (this.sentIds.size > 400) {
      const oldest = this.sentIds.values().next().value;
      this.sentIds.delete(oldest);
    }
    return result;
  }

  async onMessagesUpsert(update) {
    const { messages = [], type } = update || {};
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        if (!msg?.message || !msg.key?.remoteJid) continue;
        if (msg.key.remoteJid === 'status@broadcast') continue;
        const selfChat = this.isSelfChat(msg.key);
        if (msg.key.fromMe) {
          // Messages du propriétaire dans son chat perso : on les traite.
          // Tout le reste de « fromMe » (réponses envoyées par les autres
          // appareils, messages du bot lui-même) est ignoré.
          if (!selfChat) continue;
          // Les réponses envoyées par le bot lui-même sont tracées : on ne
          // les relance pas comme des commandes.
          if (this.sentIds.has(msg.key.id)) continue;
        }
        await this.handleMessage(msg, { selfChat });
      } catch (error) {
        this.logger.error('Traitement message :', error.message);
      }
    }
  }

  unwrap(content) {
    if (typeof lib.unwrapMessageContent === 'function') {
      return lib.unwrapMessageContent(content) || content;
    }
    return content;
  }

  async handleMessage(msg, { selfChat = false } = {}) {
    const chat = msg.key.remoteJid;
    const isGroup = chat.endsWith('@g.us');
    const sender = isGroup
      ? msg.key.participant || msg.key.participantAlt || msg.key.participantPn || ''
      : chat;
    // Un même compte arrive tantôt en numéro (@s.whatsapp.net), tantôt en LID
    // (@lid) : on garde toutes ses formes pour reconnaître le propriétaire.
    const senderIds = [
      msg.key.participant,
      msg.key.participantAlt,
      msg.key.participantPn,
      msg.key.participantLid,
      sender,
      msg.key.remoteJidAlt,
      msg.key.senderPn,
    ].filter(Boolean);
    const rawContent = msg.message;
    const content = this.unwrap(rawContent);
    if (!content) return;
    const text = extractText(content) || '';
    const prefix = this.store.prefix;

    const info = content.contextInfo || {};
    let quoted = null;
    if (info.quotedMessage) {
      quoted = {
        key: {
          remoteJid: chat,
          fromMe: false,
          id: info.stanzaId,
          participant: info.participant || undefined,
        },
        raw: info.quotedMessage,
        content: this.unwrap(info.quotedMessage) || info.quotedMessage,
      };
      quoted.wa = { key: quoted.key, message: quoted.raw };
    }

    let meta = null;
    const getGroupMeta = async () => {
      if (!isGroup) return null;
      if (!meta) meta = await this.sock.groupMetadata(chat).catch(() => null);
      return meta;
    };

    // Propriétaire : le numéro lié qui écrit (PN), ou tout message du chat
    // perso du bot (le propriétaire teste en s'écrivant à lui-même).
    const pnDigits = pnFromJids([msg.key.remoteJidAlt, msg.key.senderPn, sender, ...senderIds]);
    const isOwner =
      selfChat ||
      (pnDigits
        ? this.isOwnerNumber(pnDigits)
        : senderIds.some((jid) => !isLidJid(jid) && this.isOwnerNumber(jidUser(jid))));

    // ── Anti-lien (avant les commandes : un lien n'est pas une commande) ──
    if (isGroup && text && !text.startsWith(prefix)) {
      const groupCfg = this.store.groups.data[chat];
      if (groupCfg?.antilink && /(https?:\/\/|www\.|chat\.whatsapp\.com\/|t\.me\/)/i.test(text)) {
        const metaForLink = await getGroupMeta();
        if (metaForLink) {
          const senderIsAdmin = this.senderIsAdmin(metaForLink, senderIds);
          const botIsAdmin = this.botIsAdmin(metaForLink);
          if (!senderIsAdmin && botIsAdmin) {
            await this.sock.sendMessage(chat, { delete: msg.key }).catch(() => {});
            await this.sock
              .sendMessage(chat, { text: '🔗 Lien supprimé : l\'anti-lien est activé dans ce groupe.' }, { quoted: msg })
              .catch(() => {});
          }
        }
      }
      return;
    }

    if (!text.startsWith(prefix)) return;
    const body = text.slice(prefix.length).trim();
    if (!body) return;
    const [first, ...restParts] = body.split(/\s+/);
    const commandName = first.toLowerCase();
    const cmd = registry.get(commandName);
    if (!cmd) {
      if (!isGroup) {
        await this.sendMessage(chat, { text: `❓ Commande inconnue : *${prefix}${commandName}*\nTape ${prefix}menu pour voir la liste.` }, msg);
      }
      return;
    }

    const settings = {
      prefix,
      mode: this.store.mode,
      botName: this.store.botName,
    };

    // Mode self : tout est réservé au propriétaire.
    if (settings.mode === 'self' && !isOwner) return;

    if (cmd.ownerOnly && !isOwner) {
      await this.sendMessage(chat, { text: '⛔ Commande réservée au propriétaire du bot.' }, msg);
      return;
    }
    if (cmd.groupOnly && !isGroup) {
      await this.sendMessage(chat, { text: '👥 Cette commande s\'utilise uniquement dans un groupe.' }, msg);
      return;
    }

    if (isGroup && (cmd.adminOnly || cmd.botAdminOnly)) {
      const metaNow = await getGroupMeta();
      if (!metaNow) {
        await this.sendMessage(chat, { text: '❌ Impossible de lire les informations du groupe.' }, msg);
        return;
      }
      if (cmd.adminOnly && !this.senderIsAdmin(metaNow, senderIds)) {
        await this.sendMessage(chat, { text: '⛔ Commande réservée aux administrateurs du groupe.' }, msg);
        return;
      }
      if (cmd.botAdminOnly && !this.botIsAdmin(metaNow)) {
        await this.sendMessage(chat, { text: '🤖 Je dois être administrateur du groupe pour faire ça.' }, msg);
        return;
      }
    }

    const ctx = this.buildContext({
      msg,
      chat,
      isGroup,
      sender,
      senderIds,
      content,
      text: body,
      commandName,
      cmd,
      args: restParts,
      quoted,
      settings,
      isOwner,
      getGroupMeta,
    });

    this.logger.info(`▶ ${prefix}${commandName} par +${cleanNumber(sender)} (${isGroup ? 'groupe' : 'privé'})`);
    try {
      await cmd.run(ctx);
    } catch (error) {
      this.logger.error(`Commande ${commandName} :`, error.message);
      await this.sendMessage(chat, { text: `💥 Erreur dans *${prefix}${commandName}* : ${error.message}` }, msg).catch(() => {});
    }
  }

  senderIsAdmin(meta, senderIds) {
    const participants = meta?.participants || [];
    const users = senderIds.map(jidUser).filter(Boolean);
    const found = participants.find((p) => {
      const ids = [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).map(jidUser);
      return ids.some((id) => users.includes(id));
    });
    return Boolean(found && (found.admin === 'admin' || found.admin === 'superadmin'));
  }

  botIsAdmin(meta) {
    const bot = this.sock?.user || {};
    const ids = [bot.id, bot.lid].filter(Boolean).map(jidUser);
    const participants = meta?.participants || [];
    const found = participants.find((p) => {
      const list = [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).map(jidUser);
      return list.some((id) => ids.includes(id));
    });
    return Boolean(found && (found.admin === 'admin' || found.admin === 'superadmin'));
  }

  /* ── contexte de commande ────────────────────────────────────────────── */

  buildContext({ msg, chat, isGroup, sender, senderIds, content, text, commandName, cmd, args, quoted, settings, isOwner, getGroupMeta }) {
    const sock = this.sock;
    const bot = this;

    const reply = (message, options = {}) =>
      sock
        .sendMessage(chat, { text: String(message), ...options }, { quoted: msg })
        .then((sent) => bot.track(sent));

    const download = async (waMessage) => {
      const buffer = await lib.downloadMediaMessage(
        waMessage,
        'buffer',
        { logger: pino({ level: 'silent' }) },
        { reuploadRequest: sock.updateMediaMessage },
      );
      if (!buffer || !buffer.length) throw new Error('média vide');
      return buffer;
    };

    const findMedia = async (wanted, { quotedOnly = false } = {}) => {
      const candidates = [];
      if (!quotedOnly) candidates.push({ wa: msg, content });
      if (quoted?.wa) candidates.push({ wa: quoted.wa, content: quoted.content });
      for (const candidate of candidates) {
        const info = classifyContent(candidate.content);
        if (info && wanted.includes(info.kind)) {
          const buffer = await download(candidate.wa);
          return { kind: info.kind, buffer, node: info.node };
        }
      }
      return null;
    };

    return {
      bot,
      lib,
      sock,
      msg,
      chat,
      isGroup,
      sender,
      senderIds,
      content,
      text,
      command: commandName,
      commandDef: cmd,
      args,
      quoted,
      mentioned: content.contextInfo?.mentionedJid || [],
      settings,
      isOwner,
      prefix: settings.prefix,
      log: (...a) => bot.logger.info(...a),
      reply,
      replyWithMentions: (message, mentions) =>
        sock
          .sendMessage(chat, { text: String(message), mentions }, { quoted: msg })
          .then((sent) => bot.track(sent)),
      getGroupMeta,
      download,
      findMedia,
    };
  }

  sendMessage(jid, content, quoted) {
    return this.sock
      .sendMessage(jid, content, quoted ? { quoted } : undefined)
      .then((sent) => this.track(sent));
  }

  /* ── menus ───────────────────────────────────────────────────────────── */

  mainMenuText(prefix = this.store.prefix) {
    const ctxLike = {
      prefix,
      settings: { botName: this.store.botName, mode: this.store.mode },
      bot: { ownerLabel: () => this.ownerLabel() },
    };
    return registry.getMainMenu(ctxLike);
  }

  categoryMenu(ctx, key) {
    return registry.getCategoryMenu(ctx, key);
  }

  async sendMainMenu(ctx) {
    const caption = this.mainMenuText(ctx.prefix);
    const imagePath = path.join(config.assetsDir, 'menu.jpg');
    if (fs.existsSync(imagePath)) {
      return ctx.sock
        .sendMessage(
          ctx.chat,
          { image: fs.readFileSync(imagePath), caption, mimetype: 'image/jpeg' },
          { quoted: ctx.msg },
        )
        .then((sent) => this.track(sent));
    }
    return ctx.reply(caption);
  }

  async sendWelcome(sock = this.sock) {
    if (!sock) return;
    const numbers = this.ownerNumbers();
    if (!numbers.length) return;
    const jid = `${numbers[0]}@s.whatsapp.net`;
    const caption = welcomeText({
      botName: this.store.botName,
      ownerLabel: this.ownerLabel(),
      prefix: this.store.prefix,
      mode: this.store.mode,
      total: registry.all.length,
    });
    const sent = await sock.sendMessage(jid, { text: caption });
    this.track(sent);
    this.logger.info(`Message de bienvenue envoyé à +${numbers[0]}.`);
  }

  /* ── après connexion : bienvenue puis communauté ─────────────────────── */

  async onReady(sock) {
    try {
      await this.sendWelcome(sock);
    } catch (error) {
      this.logger.warn('Message de bienvenue :', error.message);
    }
    await this.joinCommunity(sock);
  }

  /*
   * Rejoint automatiquement les chaînes WhatsApp (config.autoChannels) et le
   * groupe (config.autoGroupInvite). Chaque cible n'est tentée qu'une fois par
   * session (mémorisé dans community.json) ; en cas d'échec, elle sera
   * retentée à la prochaine connexion.
   */
  async joinCommunity(sock = this.sock) {
    if (!sock) return;

    for (const jid of config.autoChannels || []) {
      if (this.store.channelJoined(jid)) continue;
      if (typeof sock.newsletterFollow !== 'function') {
        this.logger.warn('Cette version de Baileys ne sait pas suivre une chaîne.');
        break;
      }
      try {
        await sock.newsletterFollow(jid);
        this.store.markChannelJoined(jid);
        this.logger.info(`Chaîne suivie automatiquement : ${jid}`);
      } catch (error) {
        this.logger.warn(`Suivi de la chaîne ${jid} impossible :`, error.message);
      }
    }

    const code = config.autoGroupInvite;
    if (code && !this.store.groupJoined(code)) {
      if (typeof sock.groupAcceptInvite !== 'function') {
        this.logger.warn('Cette version de Baileys ne sait pas rejoindre un groupe par invitation.');
        return;
      }
      try {
        const joined = await sock.groupAcceptInvite(code);
        this.store.markGroupJoined(code);
        this.logger.info(`Groupe rejoint automatiquement : ${joined || code}`);
      } catch (error) {
        const reason = String(error?.message || '');
        // Déjà membre : WhatsApp répond souvent « conflict » / « already ».
        if (/already|conflict|participant|409/i.test(reason)) {
          this.store.markGroupJoined(code);
          this.logger.info('Groupe déjà rejoint.');
        } else {
          this.logger.warn('Entrée dans le groupe impossible :', reason);
        }
      }
    }
  }
}

module.exports = { MobXBot };
