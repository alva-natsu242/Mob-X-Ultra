'use strict';

/*
 * Mob-X-Ultra — serveur HTTP.
 *
 * Sert le site de jumelage (src/web/public) et une petite API JSON qui pilote
 * la session WhatsApp du bot :
 *   GET  /healthz        état pour Railway
 *   GET  /api/status     état public (sans données sensibles)
 *   GET  /api/session    état + session enregistrée
 *   POST /api/pair       { number }          demande un code de jumelage
 *   POST /api/restart    { number }          redémarre la session (propriétaire)
 *   POST /api/logout     { number }          déconnecte l'appareil (propriétaire)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const { cleanNumber } = require('../utils');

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

function maskNumber(raw) {
  const digits = cleanNumber(raw);
  if (!digits) return null;
  if (digits.length <= 4) return `+${digits}`;
  return `+${digits.slice(0, 3)} •••• ${digits.slice(-2)}`;
}

function publicStatus(bot) {
  const s = bot.status();
  return {
    state: s.state,
    code: s.code || null,
    error: s.error || null,
    connected: Boolean(s.connected),
    botName: s.botName,
    mode: s.mode,
    prefix: s.prefix,
    version: s.version,
    uptimeSeconds: s.uptimeSeconds,
    number: maskNumber(s.number),
    botNumber: maskNumber(s.botNumber),
  };
}

function sessionInfo(bot) {
  const creds = typeof bot.credsInfo === 'function' ? bot.credsInfo() : { registered: false };
  return {
    ...publicStatus(bot),
    paired: Boolean(creds.registered),
    dev: config.dev,
    country: config.country,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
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
    'Cache-Control': isHtml ? 'no-cache' : ext === '.css' || ext === '.js' ? 'public, max-age=300' : 'public, max-age=3600',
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

function createServer({ bot, logger }) {
  async function isOwnerRequest(body) {
    const number = cleanNumber(body?.number);
    if (!number) return false;
    return bot.ownerNumbers().includes(number);
  }

  async function handleApi(req, res, pathname) {
    if (pathname === '/api/status' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, status: publicStatus(bot) });
    }

    if (pathname === '/api/session' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, session: sessionInfo(bot) });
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

    if (pathname === '/api/pair') {
      const number = cleanNumber(body.number);
      if (number.length < 8 || number.length > 15) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Numéro invalide : 8 à 15 chiffres, indicatif pays inclus (ex. 242 06 123 4567).',
        });
      }
      try {
        const pair = await bot.requestPairing(number);
        return sendJson(res, 202, { ok: true, status: publicStatus(bot), pair });
      } catch (error) {
        logger.warn('API /api/pair :', error.message);
        return sendJson(res, error.status || 500, { ok: false, error: error.message });
      }
    }

    if (pathname === '/api/restart') {
      if (!(await isOwnerRequest(body))) {
        return sendJson(res, 403, { ok: false, error: 'Action réservée au propriétaire du bot.' });
      }
      logger.info('API : redémarrage de la session demandé.');
      bot.restart('site de jumelage').catch((error) => logger.error('API restart :', error.message));
      return sendJson(res, 202, { ok: true, status: publicStatus(bot) });
    }

    if (pathname === '/api/logout') {
      if (!(await isOwnerRequest(body))) {
        return sendJson(res, 403, { ok: false, error: 'Action réservée au propriétaire du bot.' });
      }
      if (body.confirm !== true) {
        return sendJson(res, 400, { ok: false, error: 'Confirmation requise pour déconnecter l\'appareil.' });
      }
      logger.info('API : déconnexion de l\'appareil demandée.');
      bot.logout('site de jumelage').catch((error) => logger.error('API logout :', error.message));
      return sendJson(res, 202, { ok: true, status: publicStatus(bot) });
    }

    return sendJson(res, 404, { ok: false, error: 'Route inconnue.' });
  }

  const server = http.createServer(async (req, res) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);

    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Requête invalide');
      return;
    }

    try {
      if (pathname === '/healthz') {
        const s = publicStatus(bot);
        return sendJson(res, 200, {
          ok: true,
          service: 'mob-x-ultra',
          version: s.version,
          connected: s.connected,
          state: s.state,
          uptimeSeconds: s.uptimeSeconds,
        });
      }

      if (pathname.startsWith('/api/')) {
        return await handleApi(req, res, pathname);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
        res.end('Méthode non autorisée');
        return;
      }

      if (serveStatic(req, res, pathname)) return;

      // Page inconnue : on renvoie l'accueil (site à une seule page).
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

module.exports = { createServer, publicStatus, maskNumber };
