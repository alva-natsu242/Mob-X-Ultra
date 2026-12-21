'use strict';

/*
 * Chargement unique de Baileys.
 *
 * Le paquet officiel `@whiskeysockets/baileys` (7.x, publié en ESM mais
 * chargeable par require() sous Node >= 20.19 / 22.12) est déclaré dans
 * package.json. L'ancien alias `npm:baileys-2026` a été retiré de npm.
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
    const out =
      typeof lib.Browsers === 'function'
        ? lib.Browsers(name)
        : typeof lib.Browsers?.ubuntu === 'function'
          ? lib.Browsers.ubuntu(name)
          : null;
    if (Array.isArray(out) && out.length >= 2) return [String(out[0]), String(out[1]), String(out[2] || '1')];
  } catch {
    /* repli ci-dessous */
  }
  return ['Ubuntu', name, '4.0.0'];
}

/*
 * Compatibilité « vue unique » : l'ancien paquet baileys-2026 exposait
 * isViewOnceMessage / getViewOnceMedia / unwrapMessageContent. La version
 * officielle ne les fournit pas : on les ajoute (même contrat) pour que
 * .vv, .antivv et le cache des vues uniques continuent de marcher.
 */
const VIEW_ONCE_WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const INNER_WRAPPERS = ['ephemeralMessage', ...VIEW_ONCE_WRAPPERS, 'documentWithCaptionMessage'];

function unwrapMessageContent(content) {
  let cur = content;
  for (let i = 0; i < 5 && cur && typeof cur === 'object'; i += 1) {
    const wrap = INNER_WRAPPERS.find((k) => cur[k] && cur[k].message);
    if (!wrap) break;
    cur = cur[wrap].message;
  }
  return cur;
}

function isViewOnceMessage(content) {
  if (!content || typeof content !== 'object') return false;
  let cur = content;
  for (let i = 0; i < 5 && cur && typeof cur === 'object'; i += 1) {
    if (VIEW_ONCE_WRAPPERS.some((k) => cur[k] && cur[k].message)) return true;
    if (cur.ephemeralMessage && cur.ephemeralMessage.message) {
      cur = cur.ephemeralMessage.message;
      continue;
    }
    break;
  }
  const inner = unwrapMessageContent(content) || {};
  const media = inner.imageMessage || inner.videoMessage || inner.audioMessage;
  return Boolean(media && media.viewOnce);
}

function getViewOnceMedia(raw) {
  if (!isViewOnceMessage(raw)) return null;
  const inner = unwrapMessageContent(raw) || {};
  const key = inner.imageMessage
    ? 'imageMessage'
    : inner.videoMessage
      ? 'videoMessage'
      : inner.audioMessage
        ? 'audioMessage'
        : '';
  if (!key || !inner[key]) return null;
  const media = inner[key];
  return {
    type: key.replace(/Message$/, ''),
    contentType: key,
    messageContent: inner,
    content: media,
    hasMediaKey: Boolean(media.mediaKey),
  };
}

if (typeof lib.isViewOnceMessage !== 'function') lib.isViewOnceMessage = isViewOnceMessage;
if (typeof lib.getViewOnceMedia !== 'function') lib.getViewOnceMedia = getViewOnceMedia;
if (typeof lib.unwrapMessageContent !== 'function') lib.unwrapMessageContent = unwrapMessageContent;

module.exports = { lib, browserTuple };
