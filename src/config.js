'use strict';

/*
 * Mob-X-Ultra — configuration centrale.
 * Tout ce qui peut changer d'un déploiement à l'autre passe par ici.
 */

const path = require('path');
const pkg = require('../package.json');

const ROOT = path.join(__dirname, '..');

function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

function parseOwners(raw) {
  return String(raw || '')
    .split(/[,\s;]+/)
    .map(digits)
    .filter((n) => n.length >= 8 && n.length <= 15);
}

const config = {
  root: ROOT,
  version: pkg.version,
  dev: 'Alva Dev 🇨🇬',
  country: 'Congo • Brazzaville',
  botName: process.env.BOT_NAME || 'Mob-X-Ultra',
  defaultPrefix: process.env.PREFIX || '.',
  port: Number(process.env.PORT) || 3000,
  // Ports d'écoute supplémentaires (8080 et 2420 par défaut) : quel que soit le
  // port cible choisi sur le domaine Railway, le site répond. EXTRA_PORTS=""
  // les désactive ; EXTRA_PORTS="2420" n'écoute que sur PORT + 2420.
  extraPorts: String(process.env.EXTRA_PORTS ?? '8080,2420')
    .split(/[,\s;]+/)
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0 && value < 65536),
  host: '0.0.0.0',
  dataDir: process.env.DATA_DIR || path.join(ROOT, 'data'),
  // Un sous-dossier par session jumelée : data/sessions/<numéro>/.
  sessionsDir: path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'sessions'),
  // Nombre maximal de sessions WhatsApp simultanées (100).
  maxSessions: Math.max(1, Number(process.env.MAX_SESSIONS) || 100),
  assetsDir: path.join(ROOT, 'assets'),
  envOwners: parseOwners(process.env.OWNER_NUMBER),
  // Numéro jumelé automatiquement au démarrage si présent (facultatif).
  autoPairNumber: digits(process.env.WHATSAPP_NUMBER || ''),
  maxBodyBytes: 1024 * 1024,
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
};

module.exports = { config };
