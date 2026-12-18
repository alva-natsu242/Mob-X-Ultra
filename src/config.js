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
  host: '0.0.0.0',
  dataDir: process.env.DATA_DIR || path.join(ROOT, 'data'),
  assetsDir: path.join(ROOT, 'assets'),
  envOwners: parseOwners(process.env.OWNER_NUMBER),
  // Numéro jumelé automatiquement au démarrage si présent (facultatif).
  autoPairNumber: digits(process.env.WHATSAPP_NUMBER || ''),
  maxBodyBytes: 1024 * 1024,
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
};

module.exports = { config };
