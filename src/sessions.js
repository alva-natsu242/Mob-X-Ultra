'use strict';

/*
 * Mob-X-Ultra — gestionnaire de sessions WhatsApp (jusqu'à 100 numéros liés).
 *
 * Chaque numéro jumelé a sa propre session (un MobXBot) dans
 * data/sessions/<numéro>/ : dossier WhatsApp (session/), réglages, groupes,
 * propriétaires, rapports.
 *
 * Le site ne voit jamais le numéro en clair : chaque session (et chaque
 * tentative de jumelage) reçoit un identifiant public aléatoire.
 *
 *   - requestPairing(numéro) → crée (ou retrouve) la session du numéro, demande
 *     un code et renvoie une « tentative » à suivre : { id, sid, ... } ;
 *   - attemptStatus(id) → état de la tentative (starting / code / connected / error) ;
 *   - status() → vue publique : sessions liées (téléphones masqués), compteurs.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config } = require('./config');
const { MobXBot } = require('./bot');
const { cleanNumber, jidUser, sleep } = require('./utils');

function randomId(bytes = 5) {
  return crypto.randomBytes(bytes).toString('hex');
}

function maskNumber(raw) {
  const digits = cleanNumber(raw);
  if (!digits) return null;
  if (digits.length <= 4) return `+${digits}`;
  return `+${digits.slice(0, 3)} •••• ${digits.slice(-2)}`;
}

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

class SessionManager {
  constructor({ logger }) {
    this.logger = logger;
    this.dir = config.sessionsDir;
    this.max = config.maxSessions;
    /** @type {Map<string, MobXBot>} sid → session */
    this.sessions = new Map();
    /** @type {Map<string, string>} numéro → sid */
    this.byNumber = new Map();
    /** @type {Map<string, { id: string, sid: string, createdAt: number }>} aid → tentative */
    this.attempts = new Map();
  }

  /* ── démarrage ───────────────────────────────────────────────────────── */

  async start() {
    fs.mkdirSync(this.dir, { recursive: true });
    this.migrateLegacy();
    this.loadExisting();

    for (const session of this.sessions.values()) {
      session
        .start()
        .catch((error) => this.logger.error(`Session ${session.sid} :`, error.message));
    }

    const auto = cleanNumber(config.autoPairNumber);
    if (auto.length >= 8 && auto.length <= 15 && !this.byNumber.has(auto)) {
      this.requestPairing(auto)
        .then(() => this.logger.info(`Jumelage automatique de +${auto}…`))
        .catch((error) => this.logger.error('Jumelage automatique :', error.message));
    }

    if (!this.sessions.size) {
      this.logger.info('Aucune session : en attente d\'un jumelage sur le site.');
    }
  }

  /*
   * Ancienne disposition (une seule session à la racine de data/) :
   * data/session + settings.json… → data/sessions/<numéro>/.
   */
  migrateLegacy() {
    const legacySession = path.join(config.dataDir, 'session');
    if (!fs.existsSync(path.join(legacySession, 'creds.json'))) return;
    try {
      if (config.dataDir === this.dir) return;
      const raw = JSON.parse(fs.readFileSync(path.join(legacySession, 'creds.json'), 'utf8'));
      const number = jidUser(raw?.me?.id || '');
      if (number.length < 8) return;
      const target = path.join(this.dir, number);
      if (fs.existsSync(path.join(target, 'session', 'creds.json'))) return;
      fs.mkdirSync(target, { recursive: true });
      fs.renameSync(legacySession, path.join(target, 'session'));
      for (const name of ['settings.json', 'owners.json', 'groups.json', 'reports.json', 'community.json']) {
        const from = path.join(config.dataDir, name);
        if (fs.existsSync(from)) fs.renameSync(from, path.join(target, name));
      }
      this.logger.info(`Ancienne session (+${maskNumber(number)}) déplacée vers data/sessions.`);
    } catch (error) {
      this.logger.warn('Migration de l\'ancienne session impossible :', error.message);
    }
  }

  loadExisting() {
    let entries = [];
    try {
      entries = fs.readdirSync(this.dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(this.dir, entry.name);
      const number = cleanNumber(entry.name);
      let meta = null;
      try {
        meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      } catch {
        meta = null;
      }
      const sid = String(meta?.sid || randomId(4));
      const registered = fs.existsSync(path.join(dir, 'session', 'creds.json'));
      if (!registered) {
        // Brouillon laissé par une tentative de jumelage interrompue : on nettoie.
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
        continue;
      }
      if (this.sessions.size >= this.max) {
        this.logger.warn(`Limite de ${this.max} sessions atteinte : ${entry.name} ignorée.`);
        continue;
      }
      const session = new MobXBot({
        logger: this.logger,
        dataDir: dir,
        ownerNumber: number.length >= 8 ? number : null,
      });
      this.attach(session, { sid, number: number.length >= 8 ? number : null });
      this.writeMeta(session);
    }
  }

  attach(session, { sid, number }) {
    session.sid = sid;
    session.number = number;
    session.draft = false;
    session.createdAt = Date.now();
    this.sessions.set(sid, session);
    if (number) this.byNumber.set(number, sid);
    session.on('open', () => {
      session.draft = false;
      if (!session.ownerNumbers().length && session.number) {
        session.store.addOwner(session.number);
      }
    });
  }

  writeMeta(session) {
    try {
      fs.writeFileSync(
        path.join(session.dataDir, 'meta.json'),
        JSON.stringify({ sid: session.sid, number: session.number || null }, null, 2),
        'utf8',
      );
    } catch (error) {
      this.logger.warn('Écriture de meta.json impossible :', error.message);
    }
  }

  /* ── sessions ────────────────────────────────────────────────────────── */

  get(sid) {
    return this.sessions.get(String(sid || '')) || null;
  }

  pruneDrafts() {
    for (const [sid, session] of this.sessions) {
      if (!session.draft || session.pairBusy || session.connected) continue;
      if (session.credsRegistered()) {
        session.draft = false;
        continue;
      }
      // Brouillon en erreur : on libère la place pour un nouvel essai.
      if (session.pair.state !== 'error') continue;
      this.drop(sid);
      try {
        fs.rmSync(session.dataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  drop(sid) {
    const session = this.sessions.get(sid);
    if (!session) return;
    this.sessions.delete(sid);
    if (session.number && this.byNumber.get(session.number) === sid) this.byNumber.delete(session.number);
    for (const [aid, attempt] of this.attempts) {
      if (attempt.sid === sid) this.attempts.delete(aid);
    }
  }

  /* ── jumelage ────────────────────────────────────────────────────────── */

  async requestPairing(rawNumber, { owner = null } = {}) {
    const number = cleanNumber(rawNumber);
    if (!number || number.length < 8 || number.length > 15) {
      throw httpError('Numéro invalide : 8 à 15 chiffres, indicatif pays inclus (ex. 24206…).', 400);
    }

    this.pruneDrafts();
    let session = this.byNumber.has(number) ? this.get(this.byNumber.get(number)) : null;

    if (!session) {
      if (this.sessions.size >= this.max) {
        throw httpError(
          `Limite atteinte : le bot gère déjà ${this.max} sessions. Déconnecte un appareil avant d'en jumeler un autre.`,
          429,
        );
      }
      const sid = randomId(4);
      const dir = path.join(this.dir, number);
      session = new MobXBot({ logger: this.logger, dataDir: dir, ownerNumber: number });
      session.sid = sid;
      session.number = number;
      session.draft = true;
      session.createdAt = Date.now();
      this.sessions.set(sid, session);
      this.byNumber.set(number, sid);
      this.writeMeta(session);
      session.on('open', () => {
        session.draft = false;
        if (!session.ownerNumbers().length) session.store.addOwner(number);
      });
    }

    // `owner` = nom du compte du site qui a demandé ce jumelage (jamais exposé).
    const attempt = { id: randomId(8), sid: session.sid, createdAt: Date.now(), owner: owner ? String(owner) : null };
    this.attempts.set(attempt.id, attempt);
    this.trimAttempts();

    try {
      await session.requestPairing(number);
    } catch (error) {
      this.attempts.delete(attempt.id);
      throw error;
    }
    return attempt;
  }

  trimAttempts() {
    const max = Math.max(200, this.max * 4);
    if (this.attempts.size <= max) return;
    const sorted = [...this.attempts.values()].sort((a, b) => a.createdAt - b.createdAt);
    for (const attempt of sorted.slice(0, this.attempts.size - max)) this.attempts.delete(attempt.id);
  }

  attemptView(attempt) {
    const session = attempt ? this.get(attempt.sid) : null;
    if (!attempt || !session) return null;
    const s = session.status();
    const state = s.connected ? 'connected' : s.state;
    return {
      id: attempt.id,
      sid: session.sid,
      state,
      code: state === 'code' ? s.code : null,
      error: state === 'error' ? s.error : null,
      connected: Boolean(s.connected),
      number: maskNumber(session.number || s.number),
      botNumber: maskNumber(s.botNumber),
      botName: s.botName,
      mode: s.mode,
      prefix: s.prefix,
    };
  }

  /* ── état public ─────────────────────────────────────────────────────── */

  sessionView(session) {
    const s = session.status();
    return {
      sid: session.sid,
      paired: Boolean(s.paired),
      connected: Boolean(s.connected),
      state: s.connected ? 'connected' : s.state,
      number: maskNumber(session.number || s.number),
      botName: s.botName,
      mode: s.mode,
      prefix: s.prefix,
    };
  }

  /*
   * Les sessions liées d'abord (les plus récemment actives en tête), puis les
   * éventuels brouillons en cours de jumelage.
   */
  sessionsPublic() {
    const list = [...this.sessions.values()];
    const linked = list.filter((session) => session.credsRegistered());
    const drafts = list.filter((session) => !session.credsRegistered());
    linked.sort((a, b) => Number(b.connected) - Number(a.connected) || b.createdAt - a.createdAt);
    return [...linked, ...drafts].map((session) => this.sessionView(session));
  }

  totals() {
    const list = [...this.sessions.values()];
    const linked = list.filter((session) => session.credsRegistered());
    return {
      sessions: linked.length,
      connected: linked.filter((session) => session.connected).length,
      max: this.max,
    };
  }

  /* Propriétaire (compte du site) d'une tentative de jumelage, ou null. */
  attemptOwner(attemptId) {
    const attempt = attemptId ? this.attempts.get(String(attemptId)) : null;
    return attempt && attempt.owner ? attempt.owner : null;
  }

  status(attemptId = null) {
    const attempt = attemptId ? this.attemptView(this.attempts.get(String(attemptId))) : null;
    const t = this.totals();
    return {
      connected: t.connected > 0,
      totals: t,
      sessions: this.sessionsPublic(),
      attempt,
      version: config.version,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  /* ── actions propriétaire (par session) ──────────────────────────────── */

  async ownerAction(sid, rawNumber, action) {
    const session = this.get(sid);
    if (!session) throw httpError('Session introuvable.', 404);
    const number = cleanNumber(rawNumber);
    if (!number || !session.isOwnerNumber(number)) {
      throw httpError('Action réservée au propriétaire de cette session.', 403);
    }
    if (action === 'restart') {
      if (!session.credsRegistered()) throw httpError('Cette session n\'est pas encore liée.', 400);
      this.logger.info(`Redémarrage de la session ${session.sid} demandé depuis le site.`);
      session.restart('site de jumelage').catch((error) => this.logger.error('restart :', error.message));
      return this.sessionView(session);
    }
    if (action === 'logout') {
      this.logger.info(`Déconnexion de la session ${session.sid} demandée depuis le site.`);
      await session.logout('site de jumelage');
      await sleep(50);
      this.drop(session.sid);
      try {
        fs.rmSync(session.dataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      return { sid: null, removed: true };
    }
    throw httpError('Action inconnue.', 400);
  }

  /* ── administration (bot Telegram, identifiants administrateurs) ─────── */

  findLinked(rawNumber) {
    const digits = cleanNumber(rawNumber);
    const sid = digits ? this.byNumber.get(digits) : null;
    const session = sid ? this.get(sid) : null;
    return session && session.credsRegistered() ? session : null;
  }

  adminList() {
    return [...this.sessions.values()]
      .filter((session) => session.credsRegistered())
      .map((session) => {
        const s = session.status();
        return {
          sid: session.sid,
          number: cleanNumber(session.number || s.number),
          connected: Boolean(s.connected),
          state: session.paused ? 'paused' : s.connected ? 'connected' : s.state,
          botName: s.botName,
        };
      });
  }

  /* Déconnexion forcée d'un numéro (commande Telegram /delpair). */
  async adminLogout(rawNumber) {
    const session = this.findLinked(rawNumber);
    if (!session) return null;
    const number = cleanNumber(session.number);
    this.logger.info(`Déconnexion de la session ${session.sid} demandée par un administrateur Telegram.`);
    await session.logout('bot Telegram');
    await sleep(50);
    this.drop(session.sid);
    try {
      fs.rmSync(session.dataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    return { sid: session.sid, number, removed: true };
  }

  /* /stopbot : met toutes les sessions en pause (sans effacer les sessions). */
  adminStopAll(reason = 'arrêt demandé depuis Telegram') {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.pause(reason)) count += 1;
    }
    return count;
  }

  /* /startbot : relance les sessions en pause. */
  async adminStartAll() {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (!session.credsRegistered()) continue;
      const ok = await session.resume();
      if (ok) count += 1;
    }
    return count;
  }

  /*
   * Vérification dentsu_cek (check ban) — via UN appareil bot connecté :
   * `onWhatsApp` (Baileys) demande à WhatsApp lui-même si le numéro existe
   * sur le réseau. Un numéro banni/non enregistré revient `exists: false`,
   * un numéro actif revient `exists: true`. Le numéro vérifié n'a PAS besoin
   * d'être lié au bot : seule la session qui interroge doit être connectée.
   * Si aucun appareil n'est connecté, on le dit proprement (le client
   * dentsu_cek retombe alors sur son test wa.me, qui marche sans bot).
   */
  async checkNumber(rawNumber) {
    const number = cleanNumber(rawNumber);
    if (!number || number.length < 6 || number.length > 15) {
      throw httpError('Numéro invalide : 6 à 15 chiffres, indicatif pays inclus.', 400);
    }
    const sessions = this.connectedSessions();
    if (!sessions.length) {
      throw httpError('Aucun appareil connecté pour vérifier.', 503);
    }
    const jid = `${number}@s.whatsapp.net`;
    for (const session of sessions) {
      try {
        const res = await session.sock.onWhatsApp(jid);
        const hit = Array.isArray(res) ? res.find((r) => r && r.jid && String(r.jid).startsWith(number)) || res[0] : null;
        if (hit && typeof hit.exists === 'boolean') {
          return { number, exists: hit.exists, source: 'bot' };
        }
        // Réponse vide = WhatsApp dit « ce numéro n'existe pas » (banni ou jamais
        // enregistré) : Baileys renvoie un tableau vide plutôt qu'un exists:false.
        if (Array.isArray(res) && res.length === 0) {
          return { number, exists: false, source: 'bot' };
        }
        // Forme inattendue : on journalise la forme réelle pour la prochaine fois.
        this.logger.warn(`checkNumber : forme inattendue pour +${number} :`, JSON.stringify(res).slice(0, 200));
      } catch (error) {
        this.logger.warn('checkNumber onWhatsApp :', error.message);
      }
    }
    throw httpError('Vérification impossible pour le moment.', 502);
  }

  connectedSessions() {
    return [...this.sessions.values()].filter((session) => session.connected && session.sock);
  }

  /* /broadcast : chaque session connectée écrit à son propriétaire. */
  async adminBroadcast(rawText) {
    const text = String(rawText || '').trim();
    const totals = { sent: 0, failed: 0, sessions: 0 };
    for (const session of this.connectedSessions()) {
      totals.sessions += 1;
      const owners = session.ownerNumbers().length ? session.ownerNumbers() : [session.number];
      for (const owner of new Set(owners.map(cleanNumber).filter(Boolean))) {
        try {
          await session.sendMessage(`${owner}@s.whatsapp.net`, { text });
          totals.sent += 1;
        } catch (error) {
          totals.failed += 1;
          this.logger.warn(`broadcast vers +${owner} :`, error.message);
        }
      }
    }
    return totals;
  }

  /* /spamnumber : envoie le même message N fois (max 10) à un numéro. */
  async adminSendTo(rawNumber, rawText, count = 1) {
    const number = cleanNumber(rawNumber);
    const sessions = this.connectedSessions();
    if (!sessions.length) return { sent: 0, error: 'Aucune session WhatsApp connectée.' };
    const session = sessions[0];
    const jid = `${number}@s.whatsapp.net`;
    const text = String(rawText || '');
    const total = Math.max(1, Math.min(10, Number(count) || 1));
    let sent = 0;
    for (let i = 0; i < total; i += 1) {
      try {
        await session.sendMessage(jid, { text });
        sent += 1;
      } catch (error) {
        return { sent, error: error.message };
      }
      if (i < total - 1) await sleep(700);
    }
    return { sent, botName: session.store.botName };
  }

  async shutdown() {
    for (const session of this.sessions.values()) {
      try {
        session.sock?.end?.(new Error('arrêt du serveur'));
      } catch {
        /* ignore */
      }
    }
  }
}

module.exports = { SessionManager, maskNumber };
