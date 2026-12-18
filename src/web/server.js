'use strict';

/*
 * Mob-X-Ultra — serveur HTTP.
 *
 * Sert le site de jumelage (src/web/public) et l'API JSON qui pilote le
 * gestionnaire de sessions (jusqu'à 100 numéros liés) :
 *
 *   GET  /healthz                          état pour Railway
 *   GET  /api/status[?attempt=<id>]        état public : sessions liées (masquées) + tentative en cours
 *   POST /api/pair            { number }   demande un code pour ce numéro (crée une session)
 *   POST /api/session/:sid/restart { number }          redémarre une session (propriétaire)
 *   POST /api/session/:sid/logout  { number, confirm } déconnecte l'appareil (propriétaire)
 *
 * Aucun numéro n'est renvoyé en clair : tout est masqué (+242 •••• 56).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const { maskNumber } = require('../sessions');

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

function createServer({ manager, logger }) {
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

    if (pathname === '/api/status' && (req.method === 'GET' || req.method === 'HEAD')) {
      const attemptId = url.searchParams.get('attempt');
      return sendJson(res, 200, { ok: true, status: manager.status(attemptId) });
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
      try {
        const attempt = await manager.requestPairing(body.number);
        return sendJson(res, 202, { ok: true, attempt: manager.attemptView(attempt) });
      } catch (error) {
        logger.warn('API /api/pair :', error.message);
        return sendJson(res, error.status || 500, { ok: false, error: error.message });
      }
    }

    const actionMatch = pathname.match(/^\/api\/session\/([a-f0-9]{4,16})\/(restart|logout)$/);
    if (actionMatch) {
      const [, sid, action] = actionMatch;
      if (action === 'logout' && body.confirm !== true) {
        return sendJson(res, 400, { ok: false, error: 'Confirmation requise pour déconnecter l\'appareil.' });
      }
      try {
        const result = await manager.ownerAction(sid, body.number, action);
        return sendJson(res, 202, { ok: true, result });
      } catch (error) {
        logger.warn(`API /api/session/${sid}/${action} :`, error.message);
        return sendJson(res, error.status || 500, { ok: false, error: error.message });
      }
    }

    return sendJson(res, 404, { ok: false, error: 'Route inconnue.' });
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
