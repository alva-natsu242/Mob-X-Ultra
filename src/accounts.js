'use strict';

/*
 * Mob-X-Ultra — comptes du site (nom + mot de passe, sans e-mail ni Google).
 *
 *   data/accounts.json :
 *     users.<nom> = { name, salt, hash, createdAt, lastLoginAt, telegramId, sessions: [{ h, exp }] }
 *
 * - Mots de passe : scrypt + sel aléatoire, comparaison à temps constant.
 * - Sessions du site : jeton aléatoire remis dans un cookie HttpOnly ; seul son
 *   empreinte SHA-256 est enregistrée. Valables 7 jours.
 * - Telegram : un compte peut être relié à une discussion Telegram. Le bot
 *   n'autorise le jumelage que si le compte s'est connecté sur le site
 *   (loginWindowMs), ou si la discussion est déjà reliée au compte.
 *
 * Le fichier est écrit de façon atomique (tmp + rename) comme les autres
 * fichiers de data/.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 30 * 60 * 1000;
const NAME_RE = /^[a-z0-9_.-]{3,24}$/;

function normalizeName(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

class Accounts {
  constructor({ file, bootstrap = [], logger = null } = {}) {
    this.file = file || '';
    this.logger = logger;
    this.users = {};
    this._load();
    // Comptes de secours fournis par l'environnement (SITE_ACCOUNTS=nom:pass,…) :
    // importés uniquement s'ils n'existent pas encore.
    for (const entry of bootstrap || []) {
      const idx = String(entry).indexOf(':');
      if (idx <= 0) continue;
      const name = normalizeName(entry.slice(0, idx));
      const password = entry.slice(idx + 1);
      if (!this.has(name)) this.create(name, password);
    }
  }

  _load() {
    if (!this.file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw.users === 'object' && raw.users) this.users = raw.users;
    } catch {
      /* premier démarrage */
    }
    this._prune();
  }

  _prune() {
    const now = Date.now();
    for (const user of Object.values(this.users)) {
      if (!Array.isArray(user.sessions)) user.sessions = [];
      user.sessions = user.sessions.filter((s) => s && s.exp > now);
    }
  }

  save() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ users: this.users }, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (error) {
      if (this.logger) this.logger.warn('accounts : écriture impossible :', error.message);
    }
  }

  has(rawName) {
    return Object.prototype.hasOwnProperty.call(this.users, normalizeName(rawName));
  }

  get(rawName) {
    return this.users[normalizeName(rawName)] || null;
  }

  /* Fiche publique d'un compte (jamais le sel ni le hachage). */
  view(user) {
    if (!user) return null;
    return {
      name: user.name,
      createdAt: user.createdAt || null,
      lastLoginAt: user.lastLoginAt || null,
      telegramLinked: Boolean(user.telegramId),
    };
  }

  list() {
    return Object.values(this.users)
      .map((user) => this.view(user))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /* Crée un compte. Nom : 3-24 caractères (lettres, chiffres, _ . -). */
  create(rawName, password) {
    const name = normalizeName(rawName);
    const pass = String(password || '');
    if (!NAME_RE.test(name)) {
      return { ok: false, error: 'Nom invalide : 3 à 24 caractères (lettres, chiffres, _ . -).' };
    }
    if (pass.length < 6) return { ok: false, error: 'Mot de passe trop court : 6 caractères minimum.' };
    if (this.has(name)) return { ok: false, error: 'Ce nom est déjà pris.' };
    const salt = crypto.randomBytes(16).toString('hex');
    const user = {
      name,
      salt,
      hash: hashPassword(pass, salt),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      telegramId: null,
      sessions: [],
    };
    this.users[name] = user;
    this.save();
    return { ok: true, user: this.view(user) };
  }

  setPassword(rawName, password) {
    const user = this.get(rawName);
    const pass = String(password || '');
    if (!user) return { ok: false, error: 'Compte introuvable.' };
    if (pass.length < 6) return { ok: false, error: 'Mot de passe trop court : 6 caractères minimum.' };
    user.salt = crypto.randomBytes(16).toString('hex');
    user.hash = hashPassword(pass, user.salt);
    user.sessions = [];
    this.save();
    return { ok: true };
  }

  remove(rawName) {
    const name = normalizeName(rawName);
    if (!this.has(name)) return false;
    delete this.users[name];
    this.save();
    return true;
  }

  /* Vérifie nom + mot de passe (comparaison à temps constant). */
  verify(rawName, password) {
    const user = this.get(rawName);
    if (!user) {
      // Travail factice pour ne pas révéler l'existence du compte par le temps.
      hashPassword(password || 'x', '00000000000000000000000000000000');
      return null;
    }
    const candidate = Buffer.from(hashPassword(password || '', user.salt), 'hex');
    const expected = Buffer.from(String(user.hash || ''), 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) return null;
    return user;
  }

  /* Connexion au site : renvoie un jeton de session (cookie) ou null. */
  login(rawName, password) {
    const user = this.verify(rawName, password);
    if (!user) return null;
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    user.lastLoginAt = new Date(now).toISOString();
    if (!Array.isArray(user.sessions)) user.sessions = [];
    user.sessions = user.sessions.filter((s) => s && s.exp > now);
    // Maximum 10 sessions actives par compte (les plus anciennes sont retirées).
    while (user.sessions.length >= 10) user.sessions.shift();
    user.sessions.push({ h: hashToken(token), exp: now + SESSION_TTL_MS });
    this.save();
    return { token, user: this.view(user), maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000) };
  }

  /* Inscription libre : crée le compte puis ouvre tout de suite une session.
     Renvoie { ok: true, token, user, maxAgeSeconds } ou { ok: false, code, error }
     (code « taken » si le nom est déjà pris, « invalid » sinon). */
  register(rawName, password) {
    const name = normalizeName(rawName);
    if (this.has(name)) return { ok: false, code: 'taken', error: 'Ce nom est déjà pris.' };
    const created = this.create(name, password);
    if (!created.ok) return { ok: false, code: 'invalid', error: created.error };
    const session = this.login(name, password);
    if (!session) return { ok: false, code: 'invalid', error: "Création du compte impossible pour le moment." };
    return { ok: true, ...session };
  }

  /* Compte associé à un jeton de session du site (ou null). */
  session(token) {
    if (!token) return null;
    const h = hashToken(token);
    const now = Date.now();
    for (const user of Object.values(this.users)) {
      const found = (user.sessions || []).find((s) => s.h === h && s.exp > now);
      if (found) return user;
    }
    return null;
  }

  logout(token) {
    if (!token) return false;
    const h = hashToken(token);
    let removed = false;
    for (const user of Object.values(this.users)) {
      const before = (user.sessions || []).length;
      user.sessions = (user.sessions || []).filter((s) => s.h !== h);
      if (user.sessions.length !== before) removed = true;
    }
    if (removed) this.save();
    return removed;
  }

  /* Vrai si le compte s'est connecté sur le site récemment et a une session active. */
  isLoggedInRecently(rawName, windowMs = LOGIN_WINDOW_MS) {
    const user = this.get(rawName);
    if (!user) return false;
    const now = Date.now();
    const active = (user.sessions || []).some((s) => s.exp > now);
    const last = user.lastLoginAt ? Date.parse(user.lastLoginAt) : 0;
    return active && last > 0 && now - last <= windowMs;
  }

  userByTelegram(telegramId) {
    const id = String(telegramId || '');
    if (!id) return null;
    return Object.values(this.users).find((user) => String(user.telegramId || '') === id) || null;
  }

  /* Relie une discussion Telegram à un compte (un seul compte par discussion). */
  linkTelegram(rawName, telegramId) {
    const user = this.get(rawName);
    const id = String(telegramId || '');
    if (!user) return { ok: false, error: 'Compte introuvable.' };
    if (!/^\d+$/.test(id)) return { ok: false, error: 'Identifiant Telegram invalide.' };
    const other = this.userByTelegram(id);
    if (other && other.name !== user.name) {
      return { ok: false, error: `Cette discussion Telegram est déjà reliée au compte « ${other.name} ».` };
    }
    user.telegramId = id;
    this.save();
    return { ok: true, user: this.view(user) };
  }

  unlinkTelegram(telegramId) {
    const user = this.userByTelegram(telegramId);
    if (!user) return false;
    user.telegramId = null;
    this.save();
    return true;
  }
}

module.exports = { Accounts, normalizeName, SESSION_TTL_MS, LOGIN_WINDOW_MS };
