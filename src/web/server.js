'use strict';

/*
 * Mob-X-Ultra — serveur HTTP.
 *
 * Sert le site de jumelage (src/web/public) et l'API JSON minimale :
 *
 *   GET  /healthz                          état pour Railway (compteurs)
 *   GET  /api/auth/me                      compte connecté (ou null)
 *   POST /api/auth/login  { name, password }  connexion (nom + mot de passe) → cookie HttpOnly
 *   POST /api/auth/register { name, password }  création libre d'un compte → cookie HttpOnly
 *   POST /api/auth/logout                  déconnexion (cookie effacé)
 *   GET  /api/status[?attempt=<id>]        état de LA tentative de jumelage du visiteur (connecté)
 *   POST /api/pair            { number }   demande un code pour ce numéro (connecté)
 *
 * Tout le contenu du site est derrière la connexion : sans cookie valide,
 * /api/status et /api/pair répondent 401. Une fois connecté, /api/status
 * n'expose ni la liste des appareils liés, ni le nombre de sessions, ni aucun
 * numéro. Les actions d'administration (redémarrage, déconnexion) passent par
 * WhatsApp (.restart, .logout) ou Telegram, jamais par le site.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const { maskNumber } = require('../sessions');
const { Accounts } = require('../accounts');

const AUTH_COOKIE = 'mx_auth';
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
// Inscriptions : 20 créations (réussies ou non) par IP / 10 min.
const REGISTER_MAX_PER_WINDOW = 20;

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

function createServer({ manager, logger, accounts }) {
  const auth =
    accounts ||
    new Accounts({ file: config.accountsFile, bootstrap: config.siteAccounts, logger });

  // Limitation des essais de connexion : LOGIN_MAX_ATTEMPTS par IP / 10 min.
  const loginAttempts = new Map();
  // Limitation des inscriptions : REGISTER_MAX_PER_WINDOW par IP / 10 min.
  const registerAttempts = new Map();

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

    // ── Connexion au site (nom + mot de passe, sans e-mail ni Google) ──────
    if (pathname === '/api/auth/me' && (req.method === 'GET' || req.method === 'HEAD')) {
      const user = currentUser(req);
      return sendJson(res, 200, { ok: true, user: user ? { name: user.name } : null });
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
      return sendJson(res, 200, { ok: true, user: { name: session.user.name } });
    }

    if (pathname === '/api/auth/register') {
      const ip = clientIp(req);
      if (tooManyRegistrations(ip)) {
        return sendJson(res, 429, { ok: false, error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
      }
      noteRegistration(ip);
      const created = auth.register(body.name, body.password);
      if (!created.ok) {
        const status = created.code === 'taken' ? 409 : 400;
        return sendJson(res, status, { ok: false, code: created.code, error: created.error });
      }
      res.setHeader('Set-Cookie', authCookie(created.token, created.maxAgeSeconds));
      logger.info(`Nouveau compte créé : « ${created.user.name} ».`);
      return sendJson(res, 201, { ok: true, user: { name: created.user.name } });
    }

    if (pathname === '/api/auth/logout') {
      auth.logout(readCookie(req, AUTH_COOKIE));
      res.setHeader('Set-Cookie', authCookie('', 0));
      return sendJson(res, 200, { ok: true });
    }

    // ── Tout le reste de l'API exige une connexion valide ────────────────────
    const user = currentUser(req);
    if (!user) {
      return sendJson(res, 401, { ok: false, code: 'auth', error: 'Connexion requise.' });
    }

    if (pathname === '/api/pair') {
      try {
        const attempt = await manager.requestPairing(body.number);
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
    const user = currentUser(req);
    if (!user) {
      return sendJson(res, 401, { ok: false, code: 'auth', error: 'Connexion requise.' });
    }
    // Vue minimale : uniquement la tentative de jumelage demandée par CE
    // visiteur. Aucune liste d'appareils, aucun numéro, rien sur les autres
    // sessions (le projet est public).
    const attemptId = url.searchParams.get('attempt');
    const view = attemptId ? manager.status(attemptId).attempt : null;
    return sendJson(res, 200, {
      ok: true,
      user: { name: user.name },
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
