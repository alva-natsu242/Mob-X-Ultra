'use strict';

/*
 * Mob-X-Ultra — serveur HTTP.
 *
 * Sert le site de jumelage (src/web/public) et l'API JSON minimale :
 *
 *   GET  /healthz                          état pour Railway (compteurs)
 *   GET  /api/auth/me                      compte connecté (ou null)
 *   POST /api/auth/login  { name, password }  connexion (nom OU e-mail + mot de passe) → cookie HttpOnly
 *   POST /api/auth/register { name, email, password }  création d'un compte → cookie + e-mails
 *   POST /api/auth/verify  { token }       vérifie l'adresse e-mail (lien reçu par e-mail)
 *   POST /api/auth/resend-verification     renvoie l'e-mail de vérification (connecté)
 *   POST /api/auth/forgot  { email }       demande un lien de réinitialisation (réponse identique que le compte existe ou non)
 *   POST /api/auth/reset   { token, password }  nouveau mot de passe (lien reçu par e-mail)
 *   POST /api/auth/logout                  déconnexion (cookie effacé)
 *   GET  /api/status[?attempt=<id>]        état de LA tentative de jumelage du visiteur (connecté)
 *   POST /api/pair            { number }   demande un code pour ce numéro (connecté)
 *
 * Jumelage PUBLIC (sans compte) : /api/pair et /api/status ne demandent plus
 * de connexion. La sécurité repose sur l'identifiant de tentative (aléatoire,
 * connu du seul demandeur) + limitation par IP. /api/status n'expose ni la
 * liste des appareils liés, ni le nombre de sessions, ni aucun numéro. Les
 * comptes restent possibles (anciens cookies encore acceptés) mais ne sont
 * plus requis. Les actions d'administration passent par WhatsApp
 * (.restart, .logout) ou Telegram, jamais par le site.
 *
 * E-mails (bienvenue, vérification, mot de passe oublié) : voir src/mailer.js
 * (RESEND_API_KEY ou BREVO_API_KEY + MAIL_FROM). Sans clé, aucun e-mail n'est
 * envoyé mais le site reste pleinement fonctionnel.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const { maskNumber } = require('../sessions');
const { Accounts, normalizeEmail, isValidEmail } = require('../accounts');
const { createMailer, welcomeEmail, verifyEmail, resetEmail } = require('../mailer');

const AUTH_COOKIE = 'mx_auth';
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
// Inscriptions : 20 créations (réussies ou non) par IP / 10 min.
const REGISTER_MAX_PER_WINDOW = 20;
// Demandes de réinitialisation : 5 par IP / 10 min.
const FORGOT_MAX_PER_WINDOW = 5;

const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Cookie demandé dans l'en-tête Cookie de la requête. */
function readCookie(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

/** Cookie de session : HttpOnly, SameSite=Lax, valable maxAge secondes. */
function authCookie(value, maxAge) {
  return `${AUTH_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > config.maxBodyBytes) {
        failed = true;
        const error = new Error('Requête trop volumineuse.');
        error.status = 413;
        reject(error);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const error = new Error('Corps JSON invalide.');
          error.status = 400;
          return reject(error);
        }
        resolve(parsed);
      } catch {
        const error = new Error('Corps JSON invalide.');
        error.status = 400;
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Requête invalide');
    return true;
  }
  if (rel.includes('\0')) return false;
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) return false;

  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  const headers = {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': isHtml ? 'no-cache' : ext === '.css' || ext === '.js' ? 'no-cache' : 'public, max-age=3600',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(file)
    .on('error', () => {
      res.destroy();
    })
    .pipe(res);
  return true;
}

function createServer({ manager, logger, accounts, mailer }) {
  const auth =
    accounts ||
    new Accounts({ file: config.accountsFile, bootstrap: config.siteAccounts, logger });
  const mail = mailer || createMailer({ config, logger });
  const siteUrl = String(config.siteUrl || config.pairUrl || '').replace(/\/+$/, '');

  // Limitation des essais de connexion : LOGIN_MAX_ATTEMPTS par IP / 10 min.
  const loginAttempts = new Map();
  // Limitation des inscriptions : REGISTER_MAX_PER_WINDOW par IP / 10 min.
  const registerAttempts = new Map();
  // Limitation des demandes de mot de passe oublié : FORGOT_MAX_PER_WINDOW par IP / 10 min.
  const forgotAttempts = new Map();
  // Propriétaire de chaque tentative de jumelage demandée via le site
  // (filet de sécurité si le gestionnaire ne connaît pas encore le propriétaire).
  const attemptOwners = new Map();

  /* Fiche du compte renvoyée au navigateur (jamais le sel, le hachage, les jetons). */
  function publicUser(user) {
    if (!user) return null;
    return {
      name: user.name,
      email: user.email || null,
      emailVerified: Boolean(user.emailVerified),
    };
  }

  function linkTo(query) {
    return `${siteUrl}/?${query}`;
  }

  function rememberOwner(attemptId, owner) {
    if (!attemptId || !owner) return;
    attemptOwners.set(String(attemptId), String(owner));
    while (attemptOwners.size > 2000) attemptOwners.delete(attemptOwners.keys().next().value);
  }

  function ownerOfAttempt(attemptId) {
    const fromManager = typeof manager.attemptOwner === 'function' ? manager.attemptOwner(attemptId) : null;
    return fromManager || attemptOwners.get(String(attemptId)) || null;
  }

  function tooManyForgot(ip) {
    const now = Date.now();
    const entry = forgotAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      forgotAttempts.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
      return false;
    }
    return entry.count >= FORGOT_MAX_PER_WINDOW;
  }

  function noteForgot(ip) {
    const entry = forgotAttempts.get(ip);
    if (entry) entry.count += 1;
  }

  function tooManyRegistrations(ip) {
    const now = Date.now();
    const entry = registerAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      registerAttempts.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
      return false;
    }
    return entry.count >= REGISTER_MAX_PER_WINDOW;
  }

  function noteRegistration(ip) {
    const entry = registerAttempts.get(ip);
    if (entry) entry.count += 1;
  }

  function clientIp(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return forwarded || (req.socket && req.socket.remoteAddress) || 'local';
  }

  function tooManyAttempts(ip) {
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      loginAttempts.set(ip, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
      return false;
    }
    return entry.count >= LOGIN_MAX_ATTEMPTS;
  }

  function noteFailedLogin(ip) {
    const entry = loginAttempts.get(ip);
    if (entry) entry.count += 1;
  }

  function clearLoginAttempts(ip) {
    loginAttempts.delete(ip);
  }

  function currentUser(req) {
    return auth.session(readCookie(req, AUTH_COOKIE));
  }

  function health() {
    const t = manager.totals();
    const state = t.connected > 0 ? 'connected' : t.sessions > 0 ? 'starting' : 'idle';
    return {
      ok: true,
      service: 'mob-x-ultra',
      version: config.version,
      connected: t.connected > 0,
      state,
      sessions: t,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;

    // ── Connexion au site (nom ou e-mail + mot de passe) ────────────────────
    if (pathname === '/api/auth/me' && (req.method === 'GET' || req.method === 'HEAD')) {
      const user = currentUser(req);
      return sendJson(res, 200, { ok: true, user: publicUser(user) });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { ok: false, error: 'Méthode non autorisée.' });
    }

    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      return sendJson(res, error.status || 400, { ok: false, error: error.message });
    }

    if (pathname === '/api/auth/login') {
      const ip = clientIp(req);
      if (tooManyAttempts(ip)) {
        return sendJson(res, 429, { ok: false, error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
      }
      const session = auth.login(body.name, body.password);
      if (!session) {
        noteFailedLogin(ip);
        logger.warn(`Connexion refusée (${ip === 'local' ? 'local' : 'distante'}) pour « ${String(body.name || '').slice(0, 30)} ».`);
        return sendJson(res, 401, { ok: false, error: 'Nom ou mot de passe incorrect.' });
      }
      clearLoginAttempts(ip);
      res.setHeader('Set-Cookie', authCookie(session.token, session.maxAgeSeconds));
      return sendJson(res, 200, { ok: true, user: publicUser(session.user) });
    }

    if (pathname === '/api/auth/register') {
      const ip = clientIp(req);
      if (tooManyRegistrations(ip)) {
        return sendJson(res, 429, { ok: false, error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
      }
      noteRegistration(ip);
      const created = auth.register(body.name, body.password, body.email);
      if (!created.ok) {
        const status = created.code === 'taken' || created.code === 'emailTaken' ? 409 : 400;
        return sendJson(res, status, { ok: false, code: created.code, error: created.error });
      }
      res.setHeader('Set-Cookie', authCookie(created.token, created.maxAgeSeconds));
      logger.info(`Nouveau compte créé : « ${created.user.name} ».`);
      // E-mails automatiques : bienvenue (texte demandé) puis vérification de
      // l'adresse. Un échec d'envoi ne remet jamais en cause le compte créé.
      const welcome = welcomeEmail();
      const welcomeSent = await mail.send({ to: created.user.email, subject: welcome.subject, text: welcome.text });
      let verifySent = { ok: false };
      if (created.verifyToken) {
        const content = verifyEmail({
          name: created.user.name,
          url: linkTo(`verify=${encodeURIComponent(created.verifyToken)}`),
        });
        verifySent = await mail.send({ to: created.user.email, subject: content.subject, text: content.text });
      }
      logger.info(
        `Compte « ${created.user.name} » : e-mail de bienvenue ${welcomeSent.ok ? 'envoyé' : 'non envoyé'}, vérification ${verifySent.ok ? 'envoyée' : 'non envoyée'}.`,
      );
      return sendJson(res, 201, {
        ok: true,
        user: publicUser(created.user),
        mail: { welcome: Boolean(welcomeSent.ok), verify: Boolean(verifySent.ok) },
      });
    }

    // ── Vérification de l'adresse e-mail (lien reçu par e-mail) ─────────────
    if (pathname === '/api/auth/verify') {
      const result = auth.verifyEmail(body.token);
      if (!result.ok) return sendJson(res, 400, { ok: false, code: result.code, error: result.error });
      logger.info(`Adresse e-mail vérifiée : « ${result.user.name} ».`);
      return sendJson(res, 200, { ok: true, user: publicUser(result.user) });
    }

    // ── Mot de passe oublié : envoie un lien si le compte existe ────────────
    if (pathname === '/api/auth/forgot') {
      const ip = clientIp(req);
      if (tooManyForgot(ip)) {
        return sendJson(res, 429, { ok: false, error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
      }
      noteForgot(ip);
      const email = normalizeEmail(body.email);
      if (!isValidEmail(email)) {
        return sendJson(res, 400, { ok: false, code: 'emailInvalid', error: 'Adresse e-mail invalide (ex. nom@exemple.com).' });
      }
      const issued = auth.issueReset(email);
      if (issued.ok) {
        const content = resetEmail({ name: issued.name, url: linkTo(`reset=${encodeURIComponent(issued.token)}`) });
        const sent = await mail.send({ to: issued.email, subject: content.subject, text: content.text });
        logger.info(`Réinitialisation demandée pour « ${issued.name} » : e-mail ${sent.ok ? 'envoyé' : 'non envoyé'}.`);
        if (!sent.ok) logger.warn('e-mail de réinitialisation non envoyé (voir ci-dessus : clé API ou MAIL_FROM manquant ?).');
      }
      // Réponse identique que l'adresse soit associée à un compte ou non.
      return sendJson(res, 200, { ok: true });
    }

    // ── Nouveau mot de passe (lien reçu par e-mail) ─────────────────────────
    if (pathname === '/api/auth/reset') {
      const result = auth.resetPassword(body.token, body.password);
      if (!result.ok) return sendJson(res, 400, { ok: false, code: result.code, error: result.error });
      res.setHeader('Set-Cookie', authCookie('', 0));
      logger.info(`Mot de passe réinitialisé : « ${result.user.name} » (anciennes sessions déconnectées).`);
      return sendJson(res, 200, { ok: true, user: publicUser(result.user) });
    }

    if (pathname === '/api/auth/logout') {
      auth.logout(readCookie(req, AUTH_COOKIE));
      res.setHeader('Set-Cookie', authCookie('', 0));
      return sendJson(res, 200, { ok: true });
    }

    // ── API publique : jumelage sans compte (dentsu_cek PAIR BOT) ───────────
    // Un compte connecté est accepté s'il existe (propriétaire historique),
    // mais il n'est plus requis : l'identifiant de tentative fait office de
    // clé. Anti-abus : limitation des demandes de code par IP.
    const user = currentUser(req) || null;
    const pairAttempts = (() => {
      if (!global.__mxPairAttempts) global.__mxPairAttempts = new Map();
      return global.__mxPairAttempts;
    })();
    const PAIR_WINDOW_MS = 10 * 60 * 1000;
    const PAIR_MAX = 8;
    function pairRateOk(ip) {
      const now = Date.now();
      const entry = pairAttempts.get(ip);
      if (!entry || entry.resetAt <= now) {
        pairAttempts.set(ip, { count: 1, resetAt: now + PAIR_WINDOW_MS });
        return true;
      }
      entry.count += 1;
      return entry.count <= PAIR_MAX;
    }

    // ── Renvoyer l'e-mail de vérification (compte connecté) ─────────────────
    if (pathname === '/api/auth/resend-verification') {
      if (!user) return sendJson(res, 401, { ok: false, code: 'auth', error: 'Connexion requise.' });
      if (!user.email) {
        return sendJson(res, 400, { ok: false, code: 'noEmail', error: "Ce compte n'a pas d'adresse e-mail." });
      }
      if (user.emailVerified) {
        return sendJson(res, 400, { ok: false, code: 'verified', error: 'Cette adresse e-mail est déjà vérifiée.' });
      }
      const issued = auth.issueVerify(user.name);
      if (!issued.ok) return sendJson(res, 400, { ok: false, code: issued.code, error: issued.error });
      const content = verifyEmail({ name: user.name, url: linkTo(`verify=${encodeURIComponent(issued.token)}`) });
      const sent = await mail.send({ to: issued.email, subject: content.subject, text: content.text });
      return sendJson(res, 200, { ok: true, sent: Boolean(sent.ok) });
    }

    if (pathname === '/api/pair') {
      if (!pairRateOk(clientIp(req))) {
        return sendJson(res, 429, { ok: false, error: 'Trop de demandes de code. Réessaie dans quelques minutes.' });
      }
      try {
        const attempt = await manager.requestPairing(body.number, { owner: user ? user.name : null });
        if (attempt && attempt.id && user) rememberOwner(attempt.id, user.name);
        return sendJson(res, 202, { ok: true, attempt: manager.attemptView(attempt) });
      } catch (error) {
        logger.warn('API /api/pair :', error.message);
        return sendJson(res, error.status || 500, { ok: false, error: error.message });
      }
    }

    return sendJson(res, 404, { ok: false, error: 'Route inconnue.' });
  }

  async function handleStatus(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { ok: false, error: 'Méthode non autorisée.' });
    }
    const user = currentUser(req) || null;
    // Vue minimale : uniquement la tentative demandée (identifiant aléatoire
    // connu du seul demandeur). Aucune liste d'appareils, aucun numéro, rien
    // sur les autres sessions. Si la tentative appartenait à un compte
    // connecté, seuls ce compte (ou un visiteur anonyme sans propriétaire
    // enregistré) peut la lire.
    const attemptId = url.searchParams.get('attempt');
    let view = null;
    if (attemptId) {
      const owner = ownerOfAttempt(attemptId);
      const found = manager.status(attemptId).attempt;
      if (found && (!owner || !user || owner === user.name)) view = found;
    }
    return sendJson(res, 200, {
      ok: true,
      user: publicUser(user),
      status: {
        attempt: view,
        version: config.version,
        uptimeSeconds: Math.floor(process.uptime()),
      },
    });
  }

  const server = http.createServer(async (req, res) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);

    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Requête invalide');
      return;
    }
    const pathname = url.pathname;

    try {
      if (pathname === '/healthz') {
        return sendJson(res, 200, health());
      }

      if (pathname === '/api/status') {
        return await handleStatus(req, res, url);
      }

      // Vérification dentsu_cek : le numéro n'a pas besoin d'être lié au bot.
      if (pathname === '/api/check') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return sendJson(res, 405, { ok: false, error: 'Méthode non autorisée.' });
        }
        try {
          const result = await manager.checkNumber(url.searchParams.get('number'));
          return sendJson(res, 200, { ok: true, number: result.number, exists: result.exists, registered: result.exists });
        } catch (error) {
          return sendJson(res, error.status || 503, { ok: false, error: error.message });
        }
      }

      if (pathname.startsWith('/api/')) {
        return await handleApi(req, res, url);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
        res.end('Méthode non autorisée');
        return;
      }

      if (serveStatic(req, res, pathname)) return;

      // Page inconnue sans extension : on renvoie l'accueil (site à une page).
      if (!pathname.includes('.') && serveStatic(req, res, '/index.html')) return;
      sendJson(res, 404, { ok: false, error: 'Introuvable.' });
    } catch (error) {
      logger.error('HTTP :', error.message);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'Erreur interne du serveur.' });
      else res.end();
    }
  });

  return server;
}

module.exports = { createServer, maskNumber };
