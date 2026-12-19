'use strict';

/*
 * Mob-X-Ultra — cache des « vues uniques » (view once).
 *
 * Quand un message « vue une seule fois » arrive, son média est téléchargé
 * tout de suite (toutes les clés sont encore présentes) et gardé ~1 h :
 *   - en mémoire (rapide, par identifiant de message) ;
 *   - sur disque dans <dataDir>/viewonce/ (survit à un redémarrage Railway).
 *
 * Ainsi .vv / .vv2 peuvent rouvrir la vue unique même quand la citation
 * WhatsApp arrive sans clé média, sans url, ou vide (seul le stanzaId).
 */

const fs = require('fs');
const path = require('path');
const pino = require('pino');

const TTL = 60 * 60 * 1000; // 1 h
const MAX_MEMORY = 40;

const memory = new Map(); // id → { kind, buffer, chat, at }

function safeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function isFresh(entry) {
  return Boolean(entry && entry.at && Date.now() - entry.at < TTL);
}

/* Type lisible ('image' | 'video' | 'audio') d'un média vue unique. */
function kindOf(info) {
  const type = info?.type || String(info?.contentType || '').replace(/Message$/, '');
  if (type === 'video' || type === 'audio') return type;
  if (type === 'image') return 'image';
  return null;
}

/* Télécharge le média d'une vue unique : message d'origine, puis contenu
   interne, puis demande de renvoi (server-error) si mediaKey est présent. */
async function downloadViewOnce(lib, sock, key, raw) {
  const info = typeof lib.getViewOnceMedia === 'function' ? lib.getViewOnceMedia(raw) : null;
  if (!info) return null;
  const kind = kindOf(info);
  const opts = { logger: pino({ level: 'silent' }) };
  const ctxOpts = { reuploadRequest: sock?.updateMediaMessage };
  const tries = [];
  if (info.hasMediaKey !== false) {
    tries.push({ key, message: raw });
    if (info.messageContent) tries.push({ key, message: info.messageContent });
  }
  // Files séparés : le premier qui donne un buffer non vide gagne.
  for (const wa of tries) {
    try {
      const buffer = await lib.downloadMediaMessage(wa, 'buffer', opts, ctxOpts);
      if (buffer && buffer.length) return { buffer, kind: kind || 'image' };
    } catch {
      /* essai suivant */
    }
  }
  // Demande explicite de renvoi du média (le directPath d'origine a expiré).
  // Impossible sans mediaKey : la citation d'une vue unique est souvent vidée
  // de ses clés par WhatsApp (« Cannot derive from empty media key »).
  if (info.hasMediaKey === false) return null;
  if (typeof sock?.updateMediaMessage === 'function' && info.content) {
    try {
      const updated = await sock.updateMediaMessage({ key, message: raw });
      const next = updated?.message && typeof lib.getViewOnceMedia === 'function' ? lib.getViewOnceMedia(updated.message) : null;
      const nextRaw = updated?.message || info.messageContent;
      if (nextRaw) {
        const buffer = await lib.downloadMediaMessage({ key, message: nextRaw }, 'buffer', opts, ctxOpts);
        if (buffer && buffer.length) return { buffer, kind: kindOf(next) || kind || 'image' };
      }
    } catch {
      /* média définitivement perdu */
    }
  }
  return null;
}

/* Garde le média en mémoire + sur disque. */
function remember(id, kind, buffer, { chat = '', dataDir = '' } = {}) {
  const key = safeId(id);
  if (!key || !buffer || !buffer.length) return;
  const at = Date.now();
  memory.set(key, { kind, buffer, chat, at });
  if (memory.size > MAX_MEMORY) memory.delete(memory.keys().next().value);
  if (!dataDir) return;
  try {
    const dir = path.join(dataDir, 'viewonce');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${key}.bin`), buffer);
    fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify({ kind, chat, at }));
  } catch {
    /* disque non inscriptible : le cache mémoire suffit */
  }
}

/* Retrouve un média gardé (mémoire puis disque). */
function recall(id, { dataDir = '' } = {}) {
  const key = safeId(id);
  if (!key) return null;
  const hit = memory.get(key);
  if (isFresh(hit)) return { kind: hit.kind || 'image', buffer: hit.buffer };
  if (hit) memory.delete(key);
  if (!dataDir) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'viewonce', `${key}.json`), 'utf8'));
    if (!isFresh(meta)) return null;
    const buffer = fs.readFileSync(path.join(dataDir, 'viewonce', `${key}.bin`));
    if (!buffer.length) return null;
    const entry = { kind: meta.kind || 'image', buffer, chat: meta.chat || '', at: meta.at };
    memory.set(key, entry);
    return { kind: entry.kind, buffer };
  } catch {
    return null;
  }
}

function forget(id) {
  const key = safeId(id);
  if (key) memory.delete(key);
}

module.exports = { downloadViewOnce, remember, recall, forget, kindOf, TTL, MAX_MEMORY };
