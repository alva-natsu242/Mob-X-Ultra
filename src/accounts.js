'use strict';

/*
 * Mob-X-Ultra — comptes du site (nom, e-mail, mot de passe).
 *
 *   data/accounts.json :
 *     users.<nom> = { name, email, emailVerified, salt, hash, createdAt, lastLoginAt,
 *                     telegramId, sessions: [{ h, exp }], verify: { h, exp } | null,
 *                     reset: { h, exp } | null }
 *
 * - Mots de passe : scrypt + sel aléatoire, comparaison à temps constant.
 *   Jamais enregistrés ni journalisés en clair.
 * - Sessions du site : jeton aléatoire remis dans un cookie HttpOnly ; seul son
 *   empreinte SHA-256 est enregistrée. Valables 7 jours.
 * - E-mail : la connexion accepte le nom du compte OU l'adresse e-mail. Les
 *   jetons de vérification (24 h) et de réinitialisation (1 h) ne sont
 *   enregistrés que hachés (SHA-256).
 * - Les comptes créés sans e-mail (SITE_ACCOUNTS, Telegram /adduser) restent
 *   valables : l'e-mail est facultatif pour create(), obligatoire pour register().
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
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const NAME_RE = /^[a-z0-9_.-]{3,24}$/;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

function normalizeName(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

function normalizeEmail(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  return email.length >= 6 && email.length <= 254 && EMAIL_RE.test(email);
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
      if (user.verify && !(user.verify.exp > now)) user.verify = null;
      if (user.reset && !(user.reset.exp > now)) user.reset = null;
      if (user.email === undefined) user.email = null;
      if (user.emailVerified === undefined) user.emailVerified = false;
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

  getByEmail(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!email) return null;
    return Object.values(this.users).find((user) => user && user.email === email) || null;
  }

  /* Retrouve un compte par son nom OU par son adresse e-mail. */
  resolve(rawId) {
    const value = String(rawId || '').trim().toLowerCase();
    if (!value) return null;
    if (value.includes('@')) return this.getByEmail(value);
    return this.get(value);
  }

  /* Fiche publique d'un compte (jamais le sel, le hachage ni les jetons). */
  view(user) {
    if (!user) return null;
    return {
      name: user.name,
      email: user.email || null,
      emailVerified: Boolean(user.emailVerified),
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

  /* Crée un compte. Nom : 3-24 caractères (lettres, chiffres, _ . -).
     E-mail facultatif ici (comptes SITE_ACCOUNTS / Telegram sans e-mail) ;
     s'il est fourni, il doit être valide et unique. */
  create(rawName, password, rawEmail) {
    const name = normalizeName(rawName);
    const pass = String(password || '');
    if (!NAME_RE.test(name)) {
      return { ok: false, code: 'invalid', error: 'Nom invalide : 3 à 24 caractères (lettres, chiffres, _ . -).' };
    }
    if (pass.length < 6) return { ok: false, code: 'invalid', error: 'Mot de passe trop court : 6 caractères minimum.' };
    const email = normalizeEmail(rawEmail);
    if (email && !isValidEmail(email)) {
      return { ok: false, code: 'emailInvalid', error: 'Adresse e-mail invalide (ex. nom@exemple.com).' };
    }
    if (this.has(name)) return { ok: false, code: 'taken', error: 'Ce nom est déjà pris.' };
    if (email && this.getByEmail(email)) {
      return { ok: false, code: 'emailTaken', error: 'Cette adresse e-mail est déjà utilisée.' };
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const user = {
      name,
      email: email || null,
      emailVerified: false,
      salt,
      hash: hashPassword(pass, salt),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      telegramId: null,
      sessions: [],
      verify: null,
      reset: null,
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

  /* Vérifie identifiant (nom ou e-mail) + mot de passe (comparaison à temps constant). */
  verify(rawName, password) {
    const user = this.resolve(rawName);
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

  /* Inscription libre : nom + e-mail + mot de passe. Crée le compte, ouvre
     tout de suite une session et prépare le jeton de vérification d'e-mail.
     Renvoie { ok: true, token, user, maxAgeSeconds, verifyToken } ou
     { ok: false, code, error } avec code : taken (nom pris), emailTaken,
     emailInvalid, invalid. */
  register(rawName, password, rawEmail) {
    const name = normalizeName(rawName);
    const pass = String(password || '');
    const email = normalizeEmail(rawEmail);
    if (!NAME_RE.test(name)) {
      return { ok: false, code: 'invalid', error: 'Nom invalide : 3 à 24 caractères (lettres, chiffres, _ . -).' };
    }
    if (pass.length < 6) return { ok: false, code: 'invalid', error: 'Mot de passe trop court : 6 caractères minimum.' };
    if (!isValidEmail(email)) {
      return { ok: false, code: 'emailInvalid', error: 'Adresse e-mail invalide (ex. nom@exemple.com).' };
    }
    const created = this.create(name, pass, email);
    if (!created.ok) return { ok: false, code: created.code, error: created.error };
    const session = this.login(name, pass);
    if (!session) return { ok: false, code: 'invalid', error: 'Création du compte impossible pour le moment.' };
    const verify = this.issueVerify(name);
    return { ok: true, ...session, verifyToken: verify.ok ? verify.token : null };
  }

  /* ── vérification de l'adresse e-mail ─────────────────────────────────── */

  /* Prépare un jeton de vérification (valable 24 h). Seule son empreinte est
     enregistrée ; le jeton en clair part uniquement dans l'e-mail. */
  issueVerify(rawName) {
    const user = this.get(rawName);
    if (!user) return { ok: false, code: 'noAccount', error: 'Compte introuvable.' };
    if (!user.email) return { ok: false, code: 'noEmail', error: "Ce compte n'a pas d'adresse e-mail." };
    if (user.emailVerified) return { ok: false, code: 'verified', error: 'Cette adresse e-mail est déjà vérifiée.' };
    const token = crypto.randomBytes(32).toString('hex');
    const exp = Date.now() + VERIFY_TTL_MS;
    user.verify = { h: hashToken(token), exp };
    this.save();
    return { ok: true, token, exp, name: user.name, email: user.email };
  }

  /* Confirme l'adresse e-mail à partir du jeton reçu par e-mail. */
  verifyEmail(token) {
    const raw = String(token || '').trim();
    if (!/^[0-9a-f]{64}$/.test(raw)) {
      return { ok: false, code: 'invalid', error: 'Lien de vérification invalide ou expiré.' };
    }
    const h = hashToken(raw);
    const now = Date.now();
    for (const user of Object.values(this.users)) {
      const v = user.verify;
      if (!v || !v.h || !(v.exp > now)) continue;
      const a = Buffer.from(String(v.h), 'hex');
      const b = Buffer.from(h, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        user.emailVerified = true;
        user.verify = null;
        this.save();
        return { ok: true, user: this.view(user) };
      }
    }
    return { ok: false, code: 'invalid', error: 'Lien de vérification invalide ou expiré.' };
  }

  /* ── mot de passe oublié ──────────────────────────────────────────────── */

  /* Prépare un jeton de réinitialisation (valable 1 h) pour l'adresse e-mail
     indiquée. Renvoie { ok: false } sans détail si aucun compte ne correspond
     (le serveur répond toujours la même chose au visiteur). */
  issueReset(rawEmail) {
    const user = this.getByEmail(rawEmail);
    if (!user || !user.email) return { ok: false };
    const token = crypto.randomBytes(32).toString('hex');
    const exp = Date.now() + RESET_TTL_MS;
    user.reset = { h: hashToken(token), exp };
    this.save();
    return { ok: true, token, exp, name: user.name, email: user.email };
  }

  /* Définit un nouveau mot de passe avec le jeton reçu par e-mail et
     déconnecte toutes les sessions existantes. */
  resetPassword(token, password) {
    const pass = String(password || '');
    if (pass.length < 6) return { ok: false, code: 'invalid', error: 'Mot de passe trop court : 6 caractères minimum.' };
    const raw = String(token || '').trim();
    if (!/^[0-9a-f]{64}$/.test(raw)) {
      return { ok: false, code: 'invalid', error: 'Lien de réinitialisation invalide ou expiré.' };
    }
    const h = hashToken(raw);
    const now = Date.now();
    for (const user of Object.values(this.users)) {
      const r = user.reset;
      if (!r || !r.h || !(r.exp > now)) continue;
      const a = Buffer.from(String(r.h), 'hex');
      const b = Buffer.from(h, 'hex');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        user.salt = crypto.randomBytes(16).toString('hex');
        user.hash = hashPassword(pass, user.salt);
        user.sessions = [];
        user.reset = null;
        this.save();
        return { ok: true, user: this.view(user) };
      }
    }
    return { ok: false, code: 'invalid', error: 'Lien de réinitialisation invalide ou expiré.' };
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

module.exports = {
  Accounts,
  normalizeName,
  normalizeEmail,
  isValidEmail,
  SESSION_TTL_MS,
  LOGIN_WINDOW_MS,
  VERIFY_TTL_MS,
  RESET_TTL_MS,
};
