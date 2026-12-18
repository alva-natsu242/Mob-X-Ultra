'use strict';

/*
 * Chargement unique de Baileys.
 *
 * Le paquet est déclaré dans package.json sous le nom `@whiskeysockets/baileys`
 * avec l'alias npm `npm:baileys-2026@^1.3.0` : le code importe donc
 * `@whiskeysockets/baileys` et reçoit baileys-2026.
 *
 * Selon la version, `require()` renvoie soit directement les fonctions, soit
 * un objet avec `default` = makeWASocket. On normalise ici pour que le reste
 * du bot n'ait jamais à y penser : `makeWASocket` ET `default` sont toujours
 * la fonction makeWASocket, et tous les utilitaires sont à la racine.
 */

const raw = require('@whiskeysockets/baileys');

function build() {
  const ns = raw && typeof raw === 'object' ? raw : {};
  const fallback = ns.default && typeof ns.default === 'object' ? ns.default : {};
  const makeWASocket =
    (typeof ns.makeWASocket === 'function' && ns.makeWASocket) ||
    (typeof ns.default === 'function' && ns.default) ||
    (typeof fallback.makeWASocket === 'function' && fallback.makeWASocket);

  if (typeof makeWASocket !== 'function') {
    throw new Error('@whiskeysockets/baileys : makeWASocket introuvable dans les exports.');
  }

  const lib = { ...fallback, ...ns, default: makeWASocket, makeWASocket };
  // `useMultiFileAuthState` peut être porté par `default` quand default est un objet.
  for (const [key, value] of Object.entries(fallback)) {
    if (lib[key] === undefined) lib[key] = value;
  }
  return lib;
}

const lib = build();
lib.packageVersion = (() => {
  try {
    return require('@whiskeysockets/baileys/package.json').version;
  } catch {
    return 'inconnue';
  }
})();

/*
 * Navigateur annoncé à WhatsApp.
 * baileys-2026 expose `Browsers` comme une FONCTION : Browsers("Chrome")
 * renvoie [systeme, navigateur, version]. D'autres versions exposent
 * `Browsers.ubuntu(...)`. On fabrique la paire attendue par makeWASocket.
 */
function browserTuple(name = 'Chrome') {
  try {
    const out = typeof lib.Browsers === 'function' ? lib.Browsers(name) : null;
    if (Array.isArray(out) && out.length >= 2) return [String(out[0]), String(out[1]), String(out[2] || '1')];
  } catch {
    /* repli ci-dessous */
  }
  return ['Ubuntu', name, '4.0.0'];
}

module.exports = { lib, browserTuple };
