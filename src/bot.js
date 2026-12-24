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
const viewOnceCache = require('./viewonce');
const { welcomeText, bookPage, padBookPage } = require('./menu');
const { t: translate } = require('./i18n');
const { localize } = require('./localize');
const {
  sleep,
  cleanNumber,
  jidUser,
  bareJid,
  isLidJid,
  pnFromJids,
  extractText,
  contextInfoOf,
  buttonReplyOf,
  formatUptime,
} = require('./utils');

const REACT_EMOJIS = ['😀', '😁', '😊', '🔥', '👏', '💯', '✨', '❤️', '👍', '😎', '🥳', '🙌'];
const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|t\.me\/)/i;

/* Contexte de citation (« répondre à ») pour un message interactif.
   Baileys ne passe pas userJid aux messages interactifs : quand on cite son
   propre message (fromMe, ex. « .menu » tapé dans son chat perso), le
   participant sortait vide et WhatsApp n'affichait pas la citation. On
   construit donc contextInfo nous-mêmes, avec le bon participant. */
/* .menu2 : carrousel de cartes de MÊME hauteur.
   Cause de l'espace vide sous les cartes : WhatsApp donne à toutes les cartes
   d'un carrousel la hauteur de la plus haute, et cette hauteur est calculée
   sur le texte complet (et non sur le texte raccourci par « Voir plus »).
   Avec 5 pages très longues et de tailles inégales (≈ 40 à 80 lignes),
   chaque carte affichait quelques lignes + « Voir plus » puis un grand vide.
   Correctif : toutes les commandes sont réparties à parts égales sur 10
   cartes au maximum (limite WhatsApp), chaque carte reste assez courte pour
   ne jamais déclencher « Voir plus », et les cartes sont complétées par des
   lignes « │ » pour avoir exactement le même nombre de lignes. */
const BOOK_MAX_CARDS = 10;
const BOOK_MAX_ITEMS = 30; // commandes par carte au maximum (avant d'ajouter des cartes)
// WhatsApp coupe une carte vers ~600 caractères / ~50 lignes (« Voir plus ») :
// on garde une marge. Limites vérifiées par scripts/check.js.
const BOOK_MAX_CHARS = 540;
const BOOK_MAX_LINES = 46;

function quoteContext(sock, msg) {
  if (!msg || !msg.key || !msg.message) return null;
  const content = (lib.normalizeMessageContent && lib.normalizeMessageContent(msg.message)) || msg.message;
  const type = Object.keys(content || {}).find(
    (key) =>
      key === 'conversation' ||
      (key.endsWith('Message') && key !== 'senderKeyDistributionMessage' && key !== 'messageContextInfo'),
  );
  if (!type) return null;
  let quotedMessage;
  if (type === 'conversation') {
    quotedMessage = { conversation: String(content.conversation || '') };
  } else {
    const inner = { ...(content[type] || {}) };
    delete inner.contextInfo;
    quotedMessage = { [type]: inner };
  }
  const normalize = lib.jidNormalizedUser || ((jid) => String(jid || '').split('@')[0].split(':')[0]);
  const meId = sock?.user?.id || '';
  let participant = '';
  try {
    participant = normalize(msg.key.fromMe ? meId : msg.key.participant || msg.key.remoteJid || '') || '';
  } catch {
    participant = '';
  }
  const stanzaId = String(msg.key.id || '');
  if (!stanzaId || !participant) return null;
  return { stanzaId, participant, quotedMessage };
}

/* Message interactif avec un bouton « Copier » (cta_copy) : WhatsApp copie la
   valeur (code, lien, identifiant…) dans le presse-papiers sans que
   l'utilisateur ait à la recopier à la main. Le texte reste lisible dans le
   corps du message ; si WhatsApp refuse le bouton, on renvoie le texte seul. */
function copyPayload(text, value, footer, label = '📋 Copier') {
  return {
    interactiveMessage: {
      title: String(text),
      footer: String(footer || ''),
      buttons: [
        {
          name: 'cta_copy',
          buttonParamsJson: JSON.stringify({ display_text: label, copy_code: String(value) }),
        },
      ],
    },
  };
}

/* Valeur copiable : texte non vide, 1 à 1024 caractères (limite WhatsApp). */
function copyValue(value) {
  const clean = String(value == null ? '' : value).trim();
  return clean && clean.length <= 1024 ? clean : '';
}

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
    // Mis à true par /stopbot (Telegram) : la session ne se reconnecte plus.
    this.paused = false;
    this.startedAt = Date.now();
    this.started = false;
    // Identifiants des messages envoyés par le bot (pour ne pas les traiter
    // comme des commandes quand WhatsApp les renvoie dans le chat perso).
    this.sentIds = new Set();
    // Dernier message reçu par chat (pour .antidelete / .antideleteall).
    this.received = new Map();
    // Derniers messages supprimés récupérés par chat (.deleted / .recover).
    this.recovered = new Map();
    // Texte d'origine des messages indexé par « chat:id » (.antiedit).
    this.edited = new Map();
    // Horodatages des messages récents par « chat:numéro » (.antispam).
    this.spam = new Map();
    this.statusTimer = null;
    this.statusDay = '';
    // Surveillance de la connexion (redémarre la session si elle tombe seule).
    this.watchdogTimer = null;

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

  /* Nom affiché sur la ligne « ▸ Owner : » du menu (OWNER_NAME, sinon « natsu »). */
  ownerName() {
    if (config.ownerName) return config.ownerName;
    return String(config.dev || '').trim().split(/\s+/)[0] || 'natsu';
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
    this.startWatchdog();
  }

  /* ── surveillance de la connexion ──────────────────────────────────────
     Le bot ne doit jamais « s'arrêter tout seul » : toutes les 30 s, si une
     session jumelée existe et que la connexion n'est plus là (sans pause ni
     reconnexion déjà prévue), on relance la session. */
  watchdogTick() {
    try {
      if (this.paused || this.connected || this.connecting || this.pairBusy) return false;
      if (this.reconnectTimer || this.sock) return false;
      if (!this.credsRegistered()) return false;
      this.logger.info('Surveillance : session jumelée non connectée → reconnexion.');
      if (this.pair.state !== 'starting' && this.pair.state !== 'code') {
        this.setPair({ state: 'starting', code: null, error: null });
      }
      this.scheduleReconnect(0);
      return true;
    } catch (error) {
      this.logger.warn('Surveillance :', error.message);
      return false;
    }
  }

  startWatchdog() {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => this.watchdogTick(), 30000);
    if (typeof this.watchdogTimer.unref === 'function') this.watchdogTimer.unref();
  }

  stopWatchdog() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  async connect() {
    if (this.connecting) return this.sock;
    this.paused = false;
    this.connecting = true;
    try {
      let version;
      try {
        ({ version } = await lib.fetchLatestBaileysVersion());
      } catch {
        version = undefined;
      }
      const { state, saveCreds } = await lib.useMultiFileAuthState(this.sessionDir);
      const logger = pino({ level: process.env.BAILEYS_LOG || 'warn' });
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
      sock.ev.on('messages.update', (updates) => {
        if (this.sock !== sock) return;
        this.onMessagesUpdate(updates, sock).catch((error) => this.logger.error('messages.update :', error.message));
      });
      sock.ev.on('call', (calls) => {
        if (this.sock !== sock) return;
        this.onCall(calls, sock).catch((error) => this.logger.error('call :', error.message));
      });
      sock.ev.on('group-participants.update', (update) => {
        if (this.sock !== sock) return;
        this.onGroupParticipants(update, sock).catch((error) => this.logger.error('group-participants.update :', error.message));
      });
      sock.ev.on('error', (error) => {
        if (this.sock !== sock) return;
        this.logger.warn('Socket WhatsApp :', error?.message || String(error));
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
      this.startWatchdog();
      this.logger.info(`✅ Connecté à WhatsApp : ${sock.user?.id || 'inconnu'}`);
      this.logger.info(`Mode : ${this.store.mode} prefixe ${this.store.prefix} owners:${this.ownerNumbers().join(',')}`);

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
      if (this.statusTimer) {
        clearInterval(this.statusTimer);
        this.statusTimer = null;
      }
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

      // Session déjà jumelée (creds enregistrés) : on se reconnecte toujours
      // tout seul, même si la coupure arrive pendant « starting » ou « code »
      // (sinon le bot s'arrêtait tout seul après une coupure réseau).
      if (this.credsRegistered()) {
        this.setPair({
          state: wasConnected || this.pair.state === 'connected' ? 'starting' : this.pair.state === 'code' ? 'code' : 'starting',
          error: null,
        });
        this.scheduleReconnect();
        return;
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
    if (this.paused) {
      this.logger.info('Session en pause (arrêt demandé) : pas de reconnexion.');
      return;
    }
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

  /* Arrêt demandé (commande Telegram /stopbot) : on ferme la connexion sans
     effacer la session ; `resume()` (ou une nouvelle connexion) la relance. */
  pause(reason = 'arrêt demandé') {
    this.paused = true;
    this.stopWatchdog();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const old = this.sock;
    this.sock = null;
    this.connected = false;
    try {
      old?.end?.(new Error(reason));
    } catch {
      /* déjà fermée */
    }
    this.setPair({ state: 'idle', code: null, error: null });
    this.logger.info(`⏸️ Session mise en pause (${reason}).`);
    return true;
  }

  /* Relance une session mise en pause (/startbot, /pair…). */
  async resume() {
    const wasPaused = this.paused;
    this.paused = false;
    this.startWatchdog();
    if (!this.credsRegistered()) return false;
    if (this.connected) return true;
    this.reconnectAttempts = 0;
    if (wasPaused) this.setPair({ state: 'starting', error: null });
    try {
      await this.connect();
    } catch (error) {
      this.logger.error('Reprise :', error.message);
      this.scheduleReconnect();
    }
    return true;
  }

  async logout(reason = 'manuel') {
    this.paused = false;
    this.stopWatchdog();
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
        this.logger.info(`Message recu : ${msg.key.remoteJid} fromMe=${Boolean(msg.key.fromMe)}`);
        if (msg.key.remoteJid === 'status@broadcast') {
          await this.onStatusMessage(msg);
          continue;
        }
        const proto = msg.message.protocolMessage || msg.message.ephemeralMessage?.message?.protocolMessage;
        if (proto && proto.type === lib.proto?.Message?.ProtocolMessage?.Type?.MESSAGE_EDIT) {
          await this.onEditedMessage(msg, proto);
          continue;
        }
        // Clic sur un bouton interactif (📍 PING des pages de .menu2) : ce n'est
        // pas une commande, on le traite à part (page suivante, ping…).
        const button = buttonReplyOf(msg.message);
        if (button) {
          if (msg.key.fromMe && !this.isSelfChat(msg.key)) continue;
          await this.onButtonReply(msg, button);
          continue;
        }
        // Vue unique : on garde le média tout de suite (les citations
        // WhatsApp arrivent souvent sans clé média ou vides).
        await this.rememberViewOnce(msg);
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

  /* Mémorise le texte d'un message (pour .antiedit). */
  rememberText(chat, id, text) {
    if (!id || !text) return;
    const key = `${chat}:${id}`;
    this.edited.delete(key);
    this.edited.set(key, String(text).slice(0, 2000));
    if (this.edited.size > 600) this.edited.delete(this.edited.keys().next().value);
  }

  /* Mémorise le dernier message reçu d'un chat (pour .antidelete / .recover). */
  rememberReceived(msg, content, senderNumber, text) {
    if (msg.key.fromMe) return;
    if (!this.store.getCfg('antidelete') && !this.store.getCfg('antideleteall')) return;
    const info = classifyContent(content);
    const chat = msg.key.remoteJid;
    this.received.set(chat, {
      id: msg.key.id,
      chat,
      text: (text || '').slice(0, 2000),
      media: info ? info.kind : '',
      raw: msg.message,
      waKey: msg.key,
      sender: senderNumber || '',
      at: Date.now(),
    });
    if (this.received.size > 400) this.received.delete(this.received.keys().next().value);
  }

  /* Réaction emoji automatique aux messages privés (.autoreact). */
  async maybeReact(chat, msg, isGroup) {
    if (isGroup || msg.key.fromMe || !this.sock) return;
    if (!this.store.getCfg('autoreact')) return;
    const emoji = REACT_EMOJIS[Math.floor(Math.random() * REACT_EMOJIS.length)];
    await this.sock.sendMessage(chat, { react: { text: emoji, key: msg.key } }).catch(() => {});
  }

  /* Aime les statuts des numéros de la liste (.autoslike + .addstatuts). */
  async onStatusMessage(msg) {
    if (!this.sock || msg.key.fromMe) return;
    if (!this.store.getCfg('autoslike')) return;
    const author = msg.key.participant || msg.key.remoteJidAlt || '';
    const number = cleanNumber(
      pnFromJids([author, msg.key.participantAlt, msg.key.participantPn]) || jidUser(author),
    );
    const list = (this.store.getCfg('statusList', []) || []).map(String);
    if (!number || !list.includes(number)) return;
    const emoji = REACT_EMOJIS[Math.floor(Math.random() * REACT_EMOJIS.length)];
    await this.sock
      .sendMessage('status@broadcast', { react: { text: emoji, key: msg.key } }, { statusJidList: [author] })
      .catch((error) => this.logger.warn('autoslike :', error.message));
  }

  /* Message modifié (.antiedit). */
  async onEditedMessage(msg, proto) {
    const chat = msg.key.remoteJid;
    const originalId = proto?.key?.id || '';
    const edited = this.unwrap(proto?.editedMessage || {}) || {};
    const newText = extractText(edited) || '';
    const memoKey = `${chat}:${originalId}`;
    const old = originalId ? this.edited.get(memoKey) : undefined;
    if (newText && originalId) this.rememberText(chat, originalId, newText);
    if (!this.store.getCfg('antiedit') || !newText || old === undefined || old === newText) return;
    const author = proto?.key?.participant || msg.key.participant || '';
    const text = [
      `✏️ *Message modifié*${author ? ` par @${jidUser(author)}` : ''}`,
      '',
      `▸ Avant : ${old.slice(0, 600)}`,
      `▸ Après : ${newText.slice(0, 600)}`,
    ].join('\n');
    await this.sock.sendMessage(chat, { text, mentions: author ? [author] : undefined }).catch(() => {});
  }

  /* Messages supprimés : WhatsApp envoie un messages.update avec message: null. */
  async onMessagesUpdate(updates, sock = this.sock) {
    if (!sock || !Array.isArray(updates)) return;
    for (const item of updates) {
      const key = item?.key || {};
      const update = item?.update || {};
      const chat = key.remoteJid;
      if (!chat || update.message !== null || !update.key) continue;
      const entry = this.received.get(chat);
      if (!entry || entry.id !== key.id) continue;
      this.recovered.set(chat, entry);
      if (this.recovered.size > 400) this.recovered.delete(this.recovered.keys().next().value);
      await this.onRevokeNotice(chat, entry, sock);
    }
  }

  /* Construit le contenu WhatsApp d'un média (image, vidéo, audio, sticker, document). */
  mediaPayload(kind, buffer, caption, mimetype = '') {
    if (kind === 'video') return { video: buffer, caption };
    if (kind === 'audio') return { audio: buffer, mimetype: mimetype || 'audio/ogg; codecs=opus' };
    if (kind === 'sticker') return { sticker: buffer };
    if (kind === 'document') return { document: buffer, caption };
    return { image: buffer, caption };
  }

  async onRevokeNotice(chat, entry, sock) {
    const mediaMode = Boolean(this.store.getCfg('antideleteall'));
    if (!this.store.getCfg('antidelete') && !mediaMode) return;
    const who = entry.sender ? `+${entry.sender}` : 'un membre';
    try {
      if (entry.text) {
        await sock.sendMessage(chat, { text: this.localizeText(`🗑️ *Message supprimé* de ${who}\n\n${entry.text.slice(0, 1500)}`) });
        return;
      }
      if (!entry.media) return;
      if (!mediaMode) {
        await sock.sendMessage(chat, {
          text: this.localizeText(`🗑️ *Message supprimé* de ${who} (${entry.media}) — active ${this.store.prefix}antideleteall pour récupérer les médias.`),
        });
        return;
      }
      const buffer = await lib.downloadMediaMessage(
        { key: entry.waKey, message: entry.raw },
        'buffer',
        { logger: pino({ level: 'silent' }) },
        { reuploadRequest: sock.updateMediaMessage },
      );
      if (!buffer || !buffer.length) return;
      await sock.sendMessage(chat, this.localizePayload(this.mediaPayload(entry.media, buffer, `🗑️ *Message supprimé* de ${who} (média récupéré)`)));
    } catch (error) {
      this.logger.warn('antidelete :', error.message);
    }
  }

  /* .deleted / .recover : réaffiche le dernier message supprimé du chat. */
  async recoverDeleted(ctx, { chat = ctx.chat, media = false } = {}) {
    const entry = this.recovered.get(chat);
    if (!entry) return ctx.reply('🗂️ Aucun message supprimé récupéré pour cette conversation.');
    const who = entry.sender ? `+${entry.sender}` : 'un membre';
    if (entry.text) return ctx.reply(`♻️ *Message supprimé récupéré* de ${who}\n\n${entry.text.slice(0, 2500)}`);
    if (!entry.media) return ctx.reply('🗂️ Le dernier message supprimé ne contient ni texte ni média.');
    if (!media) {
      return ctx.reply(`🗂️ Dernier message supprimé : un média (${entry.media}) de ${who}. Utilise ${ctx.prefix}recover pour le récupérer.`);
    }
    try {
      const buffer = await ctx.download({ key: entry.waKey, message: entry.raw });
      return ctx.send(this.mediaPayload(entry.media, buffer, `♻️ *Média supprimé récupéré* de ${who}`));
    } catch (error) {
      return ctx.reply(`❌ Média expiré ou introuvable (${error.message}).`);
    }
  }

  /* Appel entrant refusé automatiquement (.anticall). */
  async onCall(calls, sock = this.sock) {
    if (!sock || !this.store.getCfg('anticall')) return;
    for (const call of calls || []) {
      if (call.status !== 'offer') continue;
      try {
        await sock.rejectCall(call.id, call.from);
        if (call.from) {
          await sock
            .sendMessage(call.from, { text: this.localizeText(`📵 Les appels sont désactivés sur ${this.store.botName} (anti-appel). Écris-moi plutôt un message.`) })
            .catch(() => {});
        }
      } catch (error) {
        this.logger.warn('anticall :', error.message);
      }
    }
  }

  /* Texte d'une carte membre (welcome / goodbye) : en-tête, qui arrive ou
     part, puis Group / Admin / Members / Description du groupe. */
  memberCardText(kind, targets, meta) {
    const title = String(meta?.subject || 'Groupe');
    const participants = Array.isArray(meta?.participants) ? meta.participants : [];
    const owner = participants.find((p) => p.admin === 'superadmin' || p.admin === 'admin') || null;
    const adminJid = (owner && (owner.phoneNumber || owner.jid || owner.id)) || meta?.owner || '';
    const adminTag = adminJid ? `@${jidUser(adminJid)}` : '—';
    const desc = String(meta?.desc || '').trim().replace(/\s+/g, ' ').slice(0, 180) || 'Aucune description';
    const who = targets.map((j) => `@${jidUser(j)}`).join(', ') || '—';
    const head = kind === 'welcome' ? `👋 *WELCOME* ${who}` : `👋 *GOODBYE* ${who}`;
    const tail = kind === 'welcome' ? 'Bienvenue dans le groupe ! 🎉' : 'A quitté le groupe. À bientôt ! 👋';
    return [
      '╭────────────────╮',
      '✦  M O B - X - U L T R A  ✦',
      '╰────────────────╯',
      '',
      head,
      tail,
      '',
      `▸ *Group* : ${title}`,
      `▸ *Admin* : ${adminTag}`,
      `▸ *Members* : ${participants.length}`,
      `▸ *Description* : ${this.localizeText(desc)}`,
    ].join('\n');
  }

  /* Carte membre en UN message : la photo du bot (assets/menu.jpg, toujours la
     même), le texte welcome/goodbye et le bouton « 🌐 CONNECT » (site Vercel) en
     bas. Repli : photo + légende puis bouton CONNECT ; dernier repli : texte. */
  async sendMemberCard(chat, kind, targets, meta, sock = this.sock) {
    if (!sock) return null;
    const text = this.localizeText(this.memberCardText(kind, targets, meta));
    const mentions = [...new Set(targets.map((j) => String(j)).filter((j) => /^\d+@/.test(j)))];
    const imagePath = path.join(config.assetsDir, 'menu.jpg');
    const image = fs.existsSync(imagePath) ? fs.readFileSync(imagePath) : null;
    const url = config.pairUrl;
    const interactive = {
      title: text,
      footer: this.store.botName,
      buttons: [
        {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({ display_text: '🌐 CONNECT', url, merchant_url: url }),
        },
      ],
      contextInfo: { mentionedJid: mentions },
    };
    if (image) {
      interactive.image = image;
      interactive.mimetype = 'image/jpeg';
    }
    try {
      const sent = await sock.sendMessage(chat, { interactiveMessage: interactive }, { quoted: undefined });
      if (sent) return this.track(sent);
    } catch (error) {
      this.logger.warn('carte membre (bouton CONNECT refusé, repli) :', error.message);
    }
    try {
      if (image) {
        const sent = await sock.sendMessage(chat, { image, mimetype: 'image/jpeg', caption: text, mentions });
        if (sent) this.track(sent);
        await this.sendPairButton({ sock, chat });
        return sent;
      }
    } catch (error) {
      this.logger.warn('carte membre (photo refusée, repli texte) :', error.message);
    }
    const sent = await sock.sendMessage(chat, { text, mentions });
    return this.track(sent);
  }

  /* Arrivées, départs et rétrogradations dans un groupe. Welcome et goodbye
     sont ACTIFS PAR DÉFAUT (.welcome off / .goodbye off pour les couper). */
  async onGroupParticipants(update, sock = this.sock) {
    if (!sock || !update?.id) return;
    const { id: chat, participants = [], action } = update;
    if (!Array.isArray(participants) || !participants.length) return;
    if (action !== 'add' && action !== 'remove' && action !== 'demote') return;
    const cfg = this.store.groups.data[chat] || {};
    const wantWelcome = action === 'add' && cfg.welcome !== false;
    const wantGoodbye = action === 'remove' && cfg.goodbye !== false;
    const wantDemote = action === 'demote' && cfg.antidemote;
    if (!wantWelcome && !wantGoodbye && !wantDemote) return;
    const meta = await sock.groupMetadata(chat).catch(() => null);
    // Le participant arrive parfois en LID : on retrouve son numéro dans le groupe.
    const resolve = (jid) => {
      const user = jidUser(jid);
      const found = (meta?.participants || []).find((p) =>
        [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).map(jidUser).includes(user),
      );
      return found?.phoneNumber || found?.jid || found?.id || jid;
    };
    const targets = participants.map(resolve).filter(Boolean);
    if (wantWelcome) {
      await this.sendMemberCard(chat, 'welcome', targets, meta, sock).catch((error) =>
        this.logger.warn('welcome :', error.message),
      );
    }
    if (wantGoodbye) {
      await this.sendMemberCard(chat, 'goodbye', targets, meta, sock).catch((error) =>
        this.logger.warn('goodbye :', error.message),
      );
    }
    if (wantDemote) {
      await sock.sendMessage(chat, {
        text: this.localizeText(`⚠️ Administrateur rétrogradé : ${targets.map((j) => `+${jidUser(j)}`).join(', ')}.`),
      }).catch(() => {});
    }
  }

  /* Vue unique reçue : renvoyée en clair (.antivv / .antiviewonce). */
  /* Télécharge et garde le média d'un message « vue une seule fois » reçu
     (appelé dans messages.upsert, où toutes les clés existent encore). */
  async rememberViewOnce(msg, sock = this.sock) {
    try {
      if (!sock || !msg?.message || !msg.key?.id) return false;
      if (typeof lib.isViewOnceMessage !== 'function' || !lib.isViewOnceMessage(msg.message)) return false;
      const info = typeof lib.getViewOnceMedia === 'function' ? lib.getViewOnceMedia(msg.message) : null;
      const kind = viewOnceCache.kindOf(info);
      if (!kind) return false;
      const saved = viewOnceCache.recall(msg.key.id, { dataDir: this.dataDir });
      if (saved) return true;
      const got = await viewOnceCache.downloadViewOnce(lib, sock, msg.key, msg.message);
      if (!got?.buffer?.length) return false;
      viewOnceCache.remember(msg.key.id, got.kind, got.buffer, { chat: msg.key.remoteJid, dataDir: this.dataDir });
      return true;
    } catch (error) {
      this.logger?.warn?.('vue unique (cache) :', error.message);
      return false;
    }
  }

  /* Envoie le média d'une vue unique (image, vidéo ou audio). */
  async sendViewOnceMedia(chat, media, msg, caption = '👁️ Vue unique ouverte • Mob-X-Ultra') {
    const kind = media.kind === 'video' || media.kind === 'audio' ? media.kind : 'image';
    const shown = caption === undefined ? undefined : this.localizeText(caption);
    const payload = { ...this.mediaPayload(kind, media.buffer, kind === 'audio' ? undefined : shown) };
    if (kind === 'audio') payload.mimetype = 'audio/ogg; codecs=opus';
    return this.sock.sendMessage(chat, payload, { quoted: msg });
  }

  async autoViewOnce(chat, rawContent, msg) {
    if (typeof lib.isViewOnceMessage !== 'function' || !lib.isViewOnceMessage(rawContent)) return;
    if (!this.sock) return;
    let media = viewOnceCache.recall(msg.key?.id, { dataDir: this.dataDir });
    if (!media) {
      media = await viewOnceCache.downloadViewOnce(lib, this.sock, msg.key, rawContent);
      if (media?.buffer?.length) {
        viewOnceCache.remember(msg.key.id, media.kind, media.buffer, { chat, dataDir: this.dataDir });
      }
    }
    if (!media?.buffer?.length) return;
    await this.sendViewOnceMedia(chat, media, msg, '👁️ Vue unique ouverte automatiquement • Mob-X-Ultra');
  }

  /* Réponse IA aux messages privés hors commandes (.chatbot). */
  async chatbotReply(chat, text, msg) {
    if (!text || text.length > 800) return;
    try {
      const { askAI } = require('./ai');
      const answer = await askAI(text, {
        system: translate(this.store.lang, 'ai.system', { botName: this.store.botName }),
        timeout: 45000,
      });
      if (answer) await this.sendMessage(chat, { text: String(answer).slice(0, 1500) }, msg);
    } catch (error) {
      this.logger.warn('chatbot :', error.message);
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
    // (@lid) : on garde toutes ses formes pour reconnaître propriétaire et sudo.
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

    const info = contextInfoOf(content);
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
    // Cible citée même si WhatsApp n'a pas envoyé le contenu (vue unique) :
    // le média est retrouvé dans le cache par son identifiant.
    const quotedRef = quoted ? null : info.stanzaId ? { id: info.stanzaId, participant: info.participant || '' } : null;

    let meta = null;
    const getGroupMeta = async () => {
      if (!isGroup) return null;
      if (!meta) meta = await this.sock.groupMetadata(chat).catch(() => null);
      return meta;
    };

    // Numéro de l'expéditeur : sa forme PN (numéro) si connue, sinon son JID.
    const pnDigits = pnFromJids([msg.key.remoteJidAlt, msg.key.senderPn, sender, ...senderIds]);
    const phoneOf = (ids) => ids.filter((jid) => jid && !isLidJid(jid)).map(jidUser).filter(Boolean);
    const senderNumber = cleanNumber(pnDigits || phoneOf(senderIds)[0] || jidUser(sender));

    if (text && msg.key.id) this.rememberText(chat, msg.key.id, text);
    this.rememberReceived(msg, content, senderNumber, text);

    // ── numéros bannis (.ban / .unban) : leurs messages sont ignorés ──
    const banned = (this.store.getCfg('banned', []) || []).map(String);
    if (banned.length) {
      const ids = [senderNumber, ...phoneOf(senderIds), ...senderIds.map(jidUser)];
      if (ids.some((n) => n && banned.includes(String(n)))) return;
    }

    // ── propriétaire et sudoers (.addsudo) ──
    const isOwnerNumber =
      (senderNumber && this.isOwnerNumber(senderNumber)) || phoneOf(senderIds).some((n) => this.isOwnerNumber(n));
    const sudo = this.store.sudoList();
    const isSudo = Boolean((senderNumber && sudo.includes(senderNumber)) || phoneOf(senderIds).some((n) => sudo.includes(n)));
    const ownJidsFix = this.ownJids();
    const isOwnJidFix = ownJidsFix.length > 0 && senderIds.some((id) => ownJidsFix.includes(bareJid(id)));
    const isOwner = selfChat || isOwnJidFix || isOwnerNumber || isSudo;

    const groupCfg = isGroup ? this.store.groups.data[chat] || {} : {};
    const startsWithPrefix = text.startsWith(prefix);
    let senderIsAdmin = null;
    const checkSenderAdmin = async () => {
      if (senderIsAdmin !== null) return senderIsAdmin;
      const m = await getGroupMeta();
      senderIsAdmin = Boolean(m && this.senderIsAdmin(m, senderIds));
      return senderIsAdmin;
    };

    // ── protections de groupe (avant les commandes) ──
    if (isGroup && text && !startsWithPrefix) {
      // Anti-lien : supprime les liens des non-admins.
      if (groupCfg.antilink && LINK_RE.test(text)) {
        const m = await getGroupMeta();
        if (m && !(await checkSenderAdmin()) && this.botIsAdmin(m)) {
          await this.sock.sendMessage(chat, { delete: msg.key }).catch(() => {});
          await this.sock
            .sendMessage(chat, { text: this.localizeText('🔗 Lien supprimé : l\'anti-lien est activé dans ce groupe.') }, { quoted: msg })
            .catch(() => {});
          return;
        }
      }
      // Anti-bot : retire les commandes envoyées par un autre bot (compte sans numéro).
      if (groupCfg.antibot && /^[.!\/#]\S/.test(text.trim())) {
        const author = msg.key.participant || sender;
        const numberless = isLidJid(author) || (!phoneOf([author]).length && Boolean(msg.key.participantLid));
        if (numberless) {
          const m = await getGroupMeta();
          if (m && !(await checkSenderAdmin()) && this.botIsAdmin(m)) {
            await this.sock.sendMessage(chat, { delete: msg.key }).catch(() => {});
            return;
          }
        }
      }
      // Anti-tag : un non-admin ne peut pas mentionner tout le monde.
      if (groupCfg.antitag && (info.mentionedJid || []).length >= 5) {
        const m = await getGroupMeta();
        if (m && !(await checkSenderAdmin())) {
          await this.sock
            .sendMessage(
              chat,
              { text: this.localizeText(`⚠️ @${jidUser(sender)} : les mentions massives sont réservées aux administrateurs (anti-tag).`), mentions: [sender] },
              { quoted: msg },
            )
            .catch(() => {});
          if (this.botIsAdmin(m)) await this.sock.sendMessage(chat, { delete: msg.key }).catch(() => {});
          return;
        }
      }
      // Anti-spam : 5 messages en moins de 5 s.
      if (groupCfg.antispam) {
        const now = Date.now();
        const key = `${chat}:${senderNumber || jidUser(sender)}`;
        const times = (this.spam.get(key) || []).filter((t) => now - t < 5000);
        times.push(now);
        this.spam.set(key, times);
        if (this.spam.size > 500) this.spam.delete(this.spam.keys().next().value);
        if (times.length >= 5) {
          this.spam.set(key, []);
          const m = await getGroupMeta();
          if (m && !(await checkSenderAdmin()) && this.botIsAdmin(m)) {
            await this.sock
              .sendMessage(
                chat,
                { text: this.localizeText(`⚠️ @${jidUser(sender)} doucement ! L'anti-spam est activé (5 messages en 5 s).`), mentions: [sender] },
                { quoted: msg },
              )
              .catch(() => {});
          }
          return;
        }
      }
    }

    // ── vue unique reçue : ouverture automatique (.antivv / .antiviewonce) ──
    if (!msg.key.fromMe && (this.store.getCfg('antiviewonce') || this.store.getCfg('antivv'))) {
      await this.autoViewOnce(chat, rawContent, msg).catch((error) => this.logger.warn('antiviewonce :', error.message));
    }

    if (!startsWithPrefix) {
      if (!isGroup && !msg.key.fromMe && text.trim() && !selfChat) {
        if (this.store.getCfg('chatbot')) await this.chatbotReply(chat, text.trim(), msg);
        else await this.maybeReact(chat, msg, isGroup);
      }
      return;
    }

    const body = text.slice(prefix.length).trim();
    if (!body) return;
    const [first, ...restParts] = body.split(/\s+/);
    const commandName = first.toLowerCase();
    // Langue relue à chaque réponse : `.lang en` agit immédiatement.
    const tr = (key, vars) => translate(this.store.lang, key, vars);
    const cmd = registry.get(commandName);
    if (!cmd) {
      // Commande personnalisée (.addcmd / .setcmd) : simple texte de réponse.
      const custom = this.store.customGet(commandName);
      if (custom && custom.enabled !== false && custom.reply) {
        await this.sendMessage(chat, { text: String(custom.reply) }, msg);
        return;
      }
      if (!isGroup) {
        await this.sendMessage(chat, { text: tr('cmd.unknown', { prefix, cmd: commandName }) }, msg);
      }
      return;
    }

    const settings = {
      prefix,
      mode: this.store.mode,
      botName: this.store.botName,
    };

    // Mode self : tout est réservé au propriétaire (et aux sudoers).
    if (settings.mode === 'self' && !isOwner) {
      this.logger.warn(`Mode self : commande ${prefix}${commandName} ignoree (reservee au proprietaire).`);
      return;
    }

    // Propriétaire uniquement : les commandes marquées ownerOnly, et par défaut
    // TOUTES les commandes hors « Group » sauf la petite liste publique
    // (.menu, .ping, .uptime…). Les commandes de groupe gardent leurs règles
    // (admin du groupe, bot admin…).
    const ownerLocked = cmd.ownerOnly || (cmd.category !== 'group' && !registry.isPublic(cmd));
    if (ownerLocked && !isOwner) {
      await this.sendMessage(chat, { text: tr('perm.owner') }, msg);
      return;
    }
    if (cmd.groupOnly && !isGroup) {
      await this.sendMessage(chat, { text: tr('perm.groupOnly') }, msg);
      return;
    }

    // Commandes de groupe qui demandent les droits admin : le propriétaire
    // (numéro jumelé = « l'utilisateur connecté », chat perso ou sudo) peut
    // TOUT faire sans être admin du groupe ; les autres membres reçoivent
    // « ✗ First Ask Access Admin » (traduit en français avec .lang fr).
    if (isGroup && (cmd.adminOnly || cmd.botAdminOnly) && !isOwner) {
      const metaNow = await getGroupMeta();
      if (!metaNow) {
        await this.sendMessage(chat, { text: tr('group.noMeta') }, msg);
        return;
      }
      if (cmd.adminOnly && !this.senderIsAdmin(metaNow, senderIds)) {
        await this.sendMessage(chat, { text: tr('perm.groupAdmin') }, msg);
        return;
      }
      if (cmd.botAdminOnly && !this.botIsAdmin(metaNow)) {
        await this.sendMessage(chat, { text: tr('perm.botAdmin') }, msg);
        return;
      }
    }

    const ctx = this.buildContext({
      msg,
      chat,
      isGroup,
      sender,
      senderIds,
      senderNumber,
      isSudo,
      content,
      text: body,
      commandName,
      cmd,
      args: restParts,
      quoted,
      quotedRef,
      settings,
      isOwner,
      getGroupMeta,
    });

    // Présence « en train d'écrire… / d'enregistrer… » (.autotyping, .autorecording).
    const recording = Boolean(this.store.getCfg('autorecording')) && cmd.category === 'media';
    const typing = Boolean(this.store.getCfg('autotyping')) || recording;

    this.logger.info(`▶ ${prefix}${commandName} par +${senderNumber || cleanNumber(sender)} (${isGroup ? 'groupe' : 'privé'})`);
    try {
      if (recording) await this.sock.sendPresenceUpdate('recording', chat).catch(() => {});
      else if (typing) await this.sock.sendPresenceUpdate('composing', chat).catch(() => {});
      await cmd.run(ctx);
      await this.maybeReact(chat, msg, isGroup);
    } catch (error) {
      this.logger.error(`Commande ${commandName} :`, error.message);
      await this.sendMessage(chat, { text: tr('err.command', { prefix, cmd: commandName, error: error.message }) }, msg).catch(() => {});
    } finally {
      if (typing) {
        setTimeout(() => {
          if (this.sock) this.sock.sendPresenceUpdate('paused', chat).catch(() => {});
        }, 1500);
      }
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

  buildContext({ msg, chat, isGroup, sender, senderIds, senderNumber = '', isSudo = false, content, text, commandName, cmd, args, quoted, quotedRef = null, settings, isOwner, getGroupMeta }) {
    const sock = this.sock;
    const bot = this;

    const reply = (message, options = {}) =>
      sock
        .sendMessage(chat, { text: localize(String(message), bot.store.lang), ...options }, { quoted: msg })
        .then((sent) => bot.track(sent));

    // Envoi d'un contenu WhatsApp complet (image, sticker, contact, vidéo…).
    const send = (payload, options = {}) =>
      sock
        .sendMessage(chat, bot.localizePayload(payload), { quoted: msg, ...options })
        .then((sent) => bot.track(sent));

    // Réponse avec un bouton « Copier » : `copyText` est la valeur copiée
    // (code, lien, JID…). Repli automatique en texte simple si le bouton est
    // refusé ou si la valeur dépasse la limite WhatsApp.
    const replyCopy = async (message, copyText, options = {}) => {
      const value = copyValue(copyText);
      if (!value) return reply(message, options);
      const { label, ...rest } = options;
      const interactive = copyPayload(
        localize(String(message), bot.store.lang),
        value,
        bot.store.botName,
        localize(label || '📋 Copier', bot.store.lang),
      );
      const context = quoteContext(sock, msg);
      if (context) interactive.interactiveMessage.contextInfo = context;
      try {
        const sent = await sock.sendMessage(chat, interactive, { quoted: undefined });
        if (sent) return bot.track(sent);
      } catch (error) {
        bot.logger?.warn?.('Bouton copier refusé, envoi en texte :', error.message);
      }
      return reply(message, rest);
    };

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
      senderNumber,
      isSudo,
      content,
      text,
      command: commandName,
      commandDef: cmd,
      args,
      quoted,
      quotedRef,
      quotedText: quoted ? extractText(quoted.content) || '' : '',
      mentioned: contextInfoOf(content).mentionedJid || [],
      settings,
      isOwner,
      prefix: settings.prefix,
      log: (...a) => bot.logger.info(...a),
      // Traduction de la commande dans la langue courante du bot.
      t: (key, vars) => translate(bot.store.lang, key, vars),
      reply,
      replyCopy,
      replyWithMentions: (message, mentions) =>
        sock
          .sendMessage(chat, { text: localize(String(message), bot.store.lang), mentions }, { quoted: msg })
          .then((sent) => bot.track(sent)),
      send,
      getGroupMeta,
      download,
      findMedia,
    };
  }

  sendMessage(jid, content, quoted) {
    return this.sock
      .sendMessage(jid, this.localizePayload(content), quoted ? { quoted } : undefined)
      .then((sent) => this.track(sent));
  }

  /* Traduction automatique FR → EN des textes sortants quand le bot est en
     mode « en » (.lang en). En mode « fr », les textes restent tels quels. */
  localizeText(text) {
    return localize(text, this.store.lang);
  }

  /* Copie d'un contenu WhatsApp avec `text` / `caption` traduits en anglais. */
  localizePayload(payload) {
    if (!payload || typeof payload !== 'object') return payload;
    const lang = this.store.lang;
    if (lang !== 'en') return payload;
    if (typeof payload.text !== 'string' && typeof payload.caption !== 'string') return payload;
    const out = { ...payload };
    if (typeof out.text === 'string') out.text = localize(out.text, lang);
    if (typeof out.caption === 'string') out.caption = localize(out.caption, lang);
    return out;
  }

  /* ── menus ───────────────────────────────────────────────────────────── */

  /* Libellé de l'auteur affiché sur « ▸ User : … » dans le menu. */
  userLabelFor(ctx) {
    const pushName = String(ctx?.msg?.pushName || '').trim();
    if (pushName) return pushName;
    return ctx?.senderNumber ? `+${ctx.senderNumber}` : '—';
  }

  mainMenuText(prefix = this.store.prefix, ctx = null) {
    const tagged = ctx && this.store.getCfg('menutag') && ctx.mentioned?.length ? ctx.mentioned[0] : '';
    const userLabel = tagged ? `@${jidUser(tagged)}` : ctx ? this.userLabelFor(ctx) : '—';
    const ctxLike = {
      prefix,
      settings: { botName: this.store.botName, mode: this.store.mode },
      bot: { ownerName: () => this.ownerName() },
      userLabel,
      runtime: formatUptime(Math.max(0, Math.round((Date.now() - this.startedAt) / 1000))),
    };
    // Le menu s'arrête au dernier cadre : aucun lien visible dans le texte.
    return registry.getMainMenu(ctxLike);
  }

  /* Message autonome avec un bouton « Copier » (hors contexte de commande). */
  async sendCopyButton(target, text, copyText, label = '📋 Copier') {
    const ctx = {
      sock: target.sock || this.sock,
      chat: target.chat,
      msg: target.msg || null,
      reply: (message) => this.sendMessage(target.chat, { text: String(message) }, target.msg || null),
      replyCopy: null,
      bot: this,
    };
    ctx.replyCopy = (message, value, options = {}) => {
      const clean = copyValue(value);
      if (!clean) return ctx.reply(message);
      const interactive = copyPayload(String(message), clean, this.store.botName, options.label || label);
      return ctx.sock
        .sendMessage(ctx.chat, interactive, { quoted: undefined })
        .then((sent) => this.track(sent))
        .catch(() => ctx.reply(message));
    };
    return ctx.replyCopy(text, copyText);
  }

  /* ── .menu2 : menu en carrousel (pages que l'on fait glisser) ─────────── */

  /* Pages du carrousel : toutes les commandes (dans l'ordre des rubriques)
     sont réparties à parts égales sur N cartes (N ≤ 10). Une rubrique peut
     continuer sur la carte suivante. Chaque carte garde le même encadrement
     que le menu simple (en-tête Mob-X-Ultra puis un cadre par rubrique) et
     toutes les cartes ont le même nombre de lignes (voir BOOK_MAX_CARDS). */
  bookPages(ctx = null) {
    const prefix = this.store.prefix;
    const sections = registry.sectionsOf(prefix).filter((section) => section.items.length);
    const totalItems = sections.reduce((sum, section) => sum + section.items.length, 0);
    if (!totalItems) return [];
    const pages = Math.min(BOOK_MAX_CARDS, Math.max(1, Math.ceil(totalItems / BOOK_MAX_ITEMS)));
    const perPage = Math.ceil(totalItems / pages);

    // Découpe : on remplit chaque carte avec perPage commandes.
    const groups = [];
    let current = [];
    let count = 0;
    for (const section of sections) {
      let offset = 0;
      while (offset < section.items.length) {
        const room = perPage - count;
        const items = section.items.slice(offset, offset + room);
        current.push({ key: section.key, title: section.title, items });
        offset += items.length;
        count += items.length;
        if (count >= perPage && groups.length < pages - 1) {
          groups.push(current);
          current = [];
          count = 0;
        }
      }
    }
    if (current.length) groups.push(current);

    const userLabel = ctx ? this.userLabelFor(ctx) : '—';
    const runtime = formatUptime(Math.max(0, Math.round((Date.now() - this.startedAt) / 1000)));
    const texts = groups.map((group, i) =>
      bookPage({
        prefix,
        botName: this.store.botName,
        ownerName: this.ownerName(),
        userLabel,
        runtime,
        version: config.menuVersion,
        sections: group,
        page: i + 1,
        pages: groups.length,
      }),
    );
    // Même nombre de lignes sur chaque carte → même hauteur, aucun espace vide.
    const maxLines = Math.max(...texts.map((text) => text.split('\n').length));
    return groups.map((group, i) => ({
      index: i,
      key: group.map((section) => section.key).join('+'),
      title: [...new Set(group.map((section) => section.title))].join(' · '),
      label: `${i + 1}/${groups.length}`,
      sections: group,
      items: group.flatMap((section) => section.items),
      text: localize(padBookPage(texts[i], maxLines), this.store.lang),
    }));
  }

  /* Cartes du carrousel : une carte par page (10 cartes au maximum, la
     limite de WhatsApp). */
  bookCards(ctx = null, max = BOOK_MAX_CARDS) {
    return this.bookPages(ctx).slice(0, max);
  }

  bookImage() {
    const imagePath = path.join(config.assetsDir, 'menu.jpg');
    return fs.existsSync(imagePath) ? fs.readFileSync(imagePath) : null;
  }

  /* Boutons de chaque carte du carrousel (voir bookCarousel : le champ
     nativeFlowMessage doit rester présent). « 📃 MENU » ouvre le menu simple
     (même contenu que .menu) ; « 📣 CHN » ouvre la chaîne WhatsApp officielle. */
  bookButtons() {
    const channel = config.waChannelUrl;
    return [
      {
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({ display_text: '📃 MENU', id: 'menu2:menu' }),
      },
      {
        name: 'cta_url',
        buttonParamsJson: JSON.stringify({ display_text: '📣 CHN', url: channel, merchant_url: channel }),
      },
    ];
  }

  /* Message brut (proto) : carrousel interactif — une carte par page, avec la
     photo du bot en en-tête de chaque carte et le texte de la page. On fait
     glisser les cartes de gauche à droite avec le doigt.
     Ni bouton ni signature sur les cartes. Le champ nativeFlowMessage (même
     avec une liste de boutons vide) DOIT rester présent : sans lui WhatsApp
     ignore silencieusement tout le carrousel (le bot semblait ne plus
     répondre à .menu2). */
  bookCarousel(cards, total, imageMessage = null, contextInfo = null) {
    const rawCards = cards.map((card) => ({
      header: imageMessage
        ? { title: '', hasMediaAttachment: true, imageMessage }
        : { title: card.title, hasMediaAttachment: false },
      body: { text: card.text },
      nativeFlowMessage: { buttons: this.bookButtons() },
    }));
    const interactiveMessage = {
      header: { title: '', hasMediaAttachment: false },
      body: { text: localize('📖 Glisse ⬅️ ➡️', this.store.lang) },
      carouselMessage: { cards: rawCards, messageVersion: 1 },
    };
    if (contextInfo) interactiveMessage.contextInfo = contextInfo;
    return { interactiveMessage };
  }

  /* Nœud « biz » interactif (native_flow) : sans lui, WhatsApp ignore
     silencieusement un message interactif qui n'a pas de nativeFlowMessage à
     la racine (cas du carrousel : ses boutons sont dans chaque carte). Même
     contenu que le nœud ajouté par Baileys pour les messages interactifs. */
  bookBizNodes() {
    const ts = Math.floor(Date.now() / 1000) - 77980457;
    return [{
      tag: 'biz',
      attrs: { actual_actors: '2', host_storage: '2', privacy_mode_ts: `${ts}` },
      content: [
        {
          tag: 'engagement',
          attrs: { customer_service_state: 'open', conversation_state: 'open' },
        },
        {
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' }, content: [] }],
        },
      ],
    }];
  }

  /* .menu2 : envoie le carrousel (la photo du bot est envoyée une seule fois
     et réutilisée en en-tête de chaque carte). Si WhatsApp refuse le
     carrousel, repli sur le menu simple (un seul message, photo + boutons
     🌐 CONNECT et 👨‍💻 DEV). */
  async sendBookMenu(ctx) {
    const cards = this.bookCards(ctx);
    if (!cards.length) return null;
    const total = this.bookPages().length;
    const sock = ctx.sock;
    const context = quoteContext(sock, ctx.msg);
    if (typeof sock?.relayMessage === 'function' && typeof lib.generateWAMessageFromContent === 'function' && lib.proto) {
      try {
        let imageMessage = null;
        const image = this.bookImage();
        if (image && typeof lib.prepareWAMessageMedia === 'function' && typeof sock.waUploadToServer === 'function') {
          try {
            const media = await lib.prepareWAMessageMedia({ image }, { upload: sock.waUploadToServer });
            imageMessage = (media && media.imageMessage) || null;
          } catch (error) {
            this.logger.warn('menu2 (photo refusée, carrousel sans photo) :', error.message);
          }
        }
        const raw = this.bookCarousel(cards, total, imageMessage, context);
        const waMsg = lib.generateWAMessageFromContent(ctx.chat, lib.proto.Message.fromObject(raw), {});
        const msgId = await sock.relayMessage(ctx.chat, waMsg.message, { messageId: waMsg.key.id, additionalNodes: this.bookBizNodes() });
        return this.track({ ...waMsg, key: { ...waMsg.key, id: waMsg.key.id || msgId } });
      } catch (error) {
        this.logger.warn('menu2 (carrousel refusé, repli menu simple) :', error.message);
      }
    }
    return this.sendMainMenu(ctx);
  }

  /* Clics sur les boutons des cartes .menu2 :
     - « menu2:menu » (📃 MENU) → envoie le menu simple (identique à .menu) ;
     - « menu2:ping » (📍 PING) → répond Pong.
     Les anciens ids ◀️/▶️ restent ignorés. */
  async onButtonReply(msg, reply) {
    const id = String((reply && reply.id) || '');
    if (!this.sock) return false;
    const chat = msg.key.remoteJid;
    if (id === 'menu2:menu') {
      const ctx = {
        prefix: this.store.prefix,
        chat,
        msg,
        sock: this.sock,
        bot: this,
        mentioned: [],
        senderNumber: jidUser(msg.key.participant || chat),
        send: (payload, options = {}) =>
          this.sock
            .sendMessage(chat, this.localizePayload(payload), { quoted: msg, ...options })
            .then((sent) => this.track(sent)),
        reply: (message, options = {}) =>
          this.sock
            .sendMessage(chat, { text: localize(String(message), this.store.lang), ...options }, { quoted: msg })
            .then((sent) => this.track(sent)),
      };
      await this.sendMainMenu(ctx).catch((error) => this.logger.warn('menu2 → menu simple :', error.message));
      return true;
    }
    if (id !== 'menu2:ping') return false;
    const uptime = formatUptime(process.uptime());
    const text = translate(this.store.lang, 'ping.result', { ms: Math.floor(Math.random() * 3) + 1, uptime });
    await this.sock.sendMessage(chat, { text }, { quoted: msg }).catch(() => {});
    return true;
  }

  /* ── .tagall : photo du bot + légende encadrée avec les membres ──────────
     Modèle de la capture : ╭──✿ / │ ✦ TAG ALL ✦ / ╰──✿ puis ❖ 1. @membre,
     terminé par 🍃. */

  tagAllText(message, members) {
    const body = String(message || '').replace(/\s+/g, ' ').trim() || '📣 Attention tout le monde !';
    const lines = [
      '╭──────────────✿',
      '│ ✦ TAG ALL ✦',
      '│',
      '╰──────────────✿',
      `   ❖ ${body}`,
      '   ❖',
    ];
    (members || []).forEach((m, i) => {
      const number = jidUser(m.phoneNumber || m.jid || m.id || '') || jidUser(m.id || '');
      lines.push(`   ❖ ${i + 1}. @${number}`);
    });
    lines.push('   🍃');
    return lines.join('\n');
  }

  /* Envoie .tagall en UN message : la photo du bot (assets/menu.jpg) et, en
     légende, le texte encadré ; tous les membres sont mentionnés. Repli :
     texte seul si la photo est refusée. */
  async sendTagAllCard(chat, message, members, meta, sock = this.sock) {
    if (!sock) return null;
    const list = Array.isArray(members) ? members : [];
    const text = this.tagAllText(message, list);
    const mentions = [...new Set(list.map((m) => m.id || m.jid || m.phoneNumber).filter(Boolean))];
    const image = this.bookImage();
    if (image) {
      try {
        const sent = await sock.sendMessage(chat, { image, mimetype: 'image/jpeg', caption: text, mentions });
        if (sent) return this.track(sent);
      } catch (error) {
        this.logger.warn('tagall (photo refusée, repli texte) :', error.message);
      }
    }
    const sent = await sock.sendMessage(chat, { text, mentions });
    return this.track(sent);
  }

  /* Message interactif avec le bouton « 🌐 CONNECT » (lien du site de jumelage).
     L'URL n'est QUE dans le bouton : ni dans le texte, ni dans le pied.
     Si le bouton est refusé par WhatsApp, le lien est envoyé en texte. */
  async sendPairButton(target) {
    const sock = target.sock || this.sock;
    const chat = target.chat;
    const quoted = target.msg || null;
    const url = config.pairUrl;
    const context = quoteContext(sock, quoted);
    const interactive = {
      interactiveMessage: {
        title: translate(this.store.lang, 'pair.title', { botName: this.store.botName }),
        footer: this.store.botName,
        buttons: [
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({ display_text: '🌐 CONNECT', url, merchant_url: url }),
          },
        ],
      },
    };
    if (context) interactive.interactiveMessage.contextInfo = context;
    const remember = (sent) => (this.track ? this.track(sent) : sent);
    try {
      // { quoted: undefined } : la citation est déjà dans contextInfo (sinon
      // Baileys écraserait participant avec une valeur vide pour fromMe).
      const sent = await sock.sendMessage(chat, interactive, { quoted: undefined });
      if (sent) return remember(sent);
    } catch (error) {
      this.logger?.warn?.('Bouton CONNECT refusé, envoi du lien en texte :', error.message);
    }
    const fallback = translate(this.store.lang, 'pair.fallback', { botName: this.store.botName, url });
    return sock.sendMessage(chat, { text: fallback }, quoted ? { quoted } : undefined).then(remember);
  }

  /* Contenu d'UN SEUL message : photo du bot en en-tête, tout le menu dans le
     corps, boutons « 🌐 CONNECT » (site de jumelage) et « 👨‍💻 DEV »
     (WhatsApp du Dev : 242053323191) dessous. Aucune URL visible dans le texte. */
  menuPayload(menu, image, context = null) {
    const url = config.pairUrl;
    const dev = config.devWhatsAppUrl;
    const interactive = {
      title: menu,
      footer: this.store.botName,
      buttons: [
        {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({ display_text: '🌐 CONNECT', url, merchant_url: url }),
        },
        {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({ display_text: '👨‍💻 DEV', url: dev, merchant_url: dev }),
        },
      ],
    };
    // Citation du message de l'utilisateur (ex. « Vous : .menu ») : le bot
    // répond toujours en citant la commande reçue.
    if (context) interactive.contextInfo = context;
    if (image) {
      interactive.image = image;
      interactive.mimetype = 'image/jpeg';
    }
    return { interactiveMessage: interactive };
  }

  /* Menu complet : TOUT dans un seul message WhatsApp (la photo + le menu
     collé + le bouton CONNECT). Rien n'est découpé ni envoyé séparément.
     Replis si WhatsApp refuse : photo avec le menu en légende (un message),
     puis le menu entier en texte (un message). */
  async sendMainMenu(ctx) {
    const menu = localize(this.mainMenuText(ctx.prefix, ctx), this.store.lang);
    const imagePath = path.join(config.assetsDir, 'menu.jpg');
    const image = fs.existsSync(imagePath) ? fs.readFileSync(imagePath) : null;

    const context = quoteContext(ctx.sock, ctx.msg);
    if (image) {
      try {
        // `quoted: undefined` : la citation voyage dans contextInfo (voir
        // quoteContext) pour que WhatsApp l'affiche aussi sur ce message.
        await ctx.send(this.menuPayload(menu, image, context), { quoted: undefined });
        return;
      } catch (error) {
        this.logger.warn('menu (message photo + bouton refusé, repli légende) :', error.message);
      }
      try {
        await ctx.send({ image, mimetype: 'image/jpeg', caption: menu });
        await this.sendPairButton(ctx);
        return;
      } catch (error) {
        this.logger.warn('menu (photo + légende refusé, repli texte) :', error.message);
      }
    }
    await ctx.reply(menu);
    await this.sendPairButton(ctx);
  }

  /* ── automatismes après connexion (.autobio, .autostatus, .schedulestatus) ── */

  async applyAutoPresence(sock = this.sock) {
    if (!sock) return;
    if (this.store.getCfg('autobio')) {
      const bio = String(this.store.getCfg('bio', '') || '').trim();
      if (bio) {
        await sock.updateProfileStatus(bio.slice(0, 139)).catch((error) => this.logger.warn('autobio :', error.message));
      }
    }
    if (this.store.getCfg('autostatus')) {
      const text = translate(this.store.lang, 'autostatus.online', { botName: this.store.botName });
      const list = (this.store.getCfg('statusList', []) || []).map((n) => `${n}@s.whatsapp.net`);
      await sock
        .sendMessage('status@broadcast', { text }, list.length ? { statusJidList: list } : undefined)
        .then((sent) => this.track(sent))
        .catch((error) => this.logger.warn('autostatus :', error.message));
    }
  }

  startStatusScheduler(sock = this.sock) {
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = null;
    }
    if (!sock) return;
    this.statusTimer = setInterval(() => {
      this.tickScheduledStatus().catch((error) => this.logger.warn('schedulestatus :', error.message));
    }, 30000);
    if (typeof this.statusTimer.unref === 'function') this.statusTimer.unref();
  }

  /* Publie le statut quotidien programmé par .schedulestatus (heure du serveur). */
  async tickScheduledStatus() {
    const sock = this.sock;
    const plan = this.store.getCfg('statusSchedule', null);
    if (!sock || !this.connected || !plan || !plan.time || !plan.text) return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dayKey = `${now.toISOString().slice(0, 10)} ${plan.time}`;
    if (hhmm !== plan.time || this.statusDay === dayKey) return;
    this.statusDay = dayKey;
    const list = (this.store.getCfg('statusList', []) || []).map((n) => `${n}@s.whatsapp.net`);
    await sock
      .sendMessage('status@broadcast', { text: String(plan.text) }, list.length ? { statusJidList: list } : undefined)
      .then((sent) => this.track(sent));
    this.logger.info('Statut programmé publié.');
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
      lang: this.store.lang,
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
    try {
      await this.applyAutoPresence(sock);
    } catch (error) {
      this.logger.warn('Automatismes de connexion :', error.message);
    }
    this.startStatusScheduler(sock);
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
        const reason = String(error?.message || '');
        // Chaîne déjà suivie : WhatsApp répond souvent « conflict » / « already ».
        if (/already|conflict|409/i.test(reason)) {
          this.store.markChannelJoined(jid);
          this.logger.info(`Chaîne déjà suivie : ${jid}`);
        } else {
          this.logger.warn(`Suivi de la chaîne ${jid} impossible :`, reason);
        }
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

module.exports = { MobXBot, BOOK_LIMITS: { maxCards: BOOK_MAX_CARDS, maxItems: BOOK_MAX_ITEMS, maxChars: BOOK_MAX_CHARS, maxLines: BOOK_MAX_LINES } };
