'use strict';

/* Mob-X-Ultra — utilitaires partagés (formatage, calcul, texte, cibles). */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanNumber(value) {
  return String(value == null ? '' : value).replace(/\D/g, '');
}

function jidUser(jid) {
  return String(jid || '')
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} o`;
  const units = ['Ko', 'Mo', 'Go', 'To'];
  let value = n / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

function formatUptime(totalSeconds) {
  let s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const parts = [];
  if (d) parts.push(`${d}j`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}min`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function formatDate(value) {
  const d = value ? new Date(Number(value) * 1000) : new Date();
  if (Number.isNaN(d.getTime())) return '-';
  return d.toISOString().slice(0, 10);
}

/* ── Calculatrice : analyseur récursif, sans eval ─────────────────────────── */

function calc(expression) {
  const src = String(expression || '')
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .trim();
  if (!src) throw new Error('Expression vide.');
  if (src.length > 120) throw new Error('Expression trop longue.');

  let pos = 0;
  const peek = () => src[pos];
  const skip = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  };

  function number() {
    skip();
    const start = pos;
    while (pos < src.length && /[0-9.]/.test(src[pos])) pos += 1;
    if (start === pos) throw new Error(`Nombre attendu à la position ${pos + 1}.`);
    const raw = src.slice(start, pos);
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`Nombre invalide : ${raw}`);
    return value;
  }

  function primary() {
    skip();
    const ch = peek();
    if (ch === '(') {
      pos += 1;
      const value = expr();
      skip();
      if (peek() !== ')') throw new Error('Parentèse fermante manquante.');
      pos += 1;
      return value;
    }
    if (ch === '-') {
      pos += 1;
      return -primary();
    }
    if (ch === '+') {
      pos += 1;
      return primary();
    }
    return number();
  }

  function power() {
    const base = primary();
    skip();
    if (peek() === '^') {
      pos += 1;
      return base ** power();
    }
    return base;
  }

  function term() {
    let value = power();
    for (;;) {
      skip();
      const op = peek();
      if (op !== '*' && op !== '/' && op !== '%') return value;
      pos += 1;
      const right = power();
      if (op === '*') value *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division par zéro.');
        value /= right;
      } else {
        if (right === 0) throw new Error('Modulo par zéro.');
        value %= right;
      }
    }
  }

  function expr() {
    let value = term();
    for (;;) {
      skip();
      const op = peek();
      if (op !== '+' && op !== '-') return value;
      pos += 1;
      value = op === '+' ? value + term() : value - term();
    }
  }

  const result = expr();
  skip();
  if (pos < src.length) throw new Error(`Caractère inattendu « ${src[pos]} ».`);
  if (!Number.isFinite(result)) throw new Error('Résultat hors limites.');
  return Number(result.toFixed(10));
}

/* ── vCard ────────────────────────────────────────────────────────────────── */

function buildVCard(name, phone) {
  const full = String(name || 'Contact').replace(/[\r\n;:]/g, ' ').trim() || 'Contact';
  const [first, ...rest] = full.split(/\s+/);
  const last = rest.join(' ');
  const number = String(phone || '').startsWith('+') ? String(phone) : `+${cleanNumber(phone)}`;
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${full}`,
    `N:${last};${first};;;`,
    `TEL;type=CELL;type=VOICE;waid=${cleanNumber(phone)}:${number}`,
    'END:VCARD',
  ].join('\n');
}

/* ── Texte d'un message ───────────────────────────────────────────────────── */

function extractText(content) {
  if (!content || typeof content !== 'object') return '';
  if (typeof content.conversation === 'string') return content.conversation;
  const candidates = [
    'extendedTextMessage',
    'imageMessage',
    'videoMessage',
    'documentMessage',
    'documentWithCaptionMessage',
    'buttonsResponseMessage',
    'listResponseMessage',
    'templateButtonReplyMessage',
  ];
  for (const key of candidates) {
    const node = content[key];
    if (!node) continue;
    if (key === 'documentWithCaptionMessage') {
      const inner = content.documentWithCaptionMessage?.message?.documentMessage;
      if (inner?.caption) return inner.caption;
      continue;
    }
    if (typeof node.text === 'string' && node.text) return node.text;
    if (typeof node.caption === 'string' && node.caption) return node.caption;
    if (typeof node.selectedDisplayText === 'string' && node.selectedDisplayText) return node.selectedDisplayText;
    if (typeof node.title === 'string' && node.title) return node.title;
  }
  return '';
}

/* Réponse à un bouton / une liste : renvoie { id, text } ou null.
   WhatsApp envoie les boutons « quick_reply » dans interactiveResponseMessage
   (nativeFlowResponseMessage.paramsJson = {"id":"menu2:next"}). Les anciens
   formats (buttonsResponseMessage, templateButtonReplyMessage, liste) sont
   aussi acceptés. */
function buttonReplyOf(content) {
  if (!content || typeof content !== 'object') return null;
  const body =
    (content.ephemeralMessage && content.ephemeralMessage.message) ||
    (content.viewOnceMessage && content.viewOnceMessage.message) ||
    content;
  const flow = body.interactiveResponseMessage;
  if (flow) {
    let id = '';
    const params = flow.nativeFlowResponseMessage && flow.nativeFlowResponseMessage.paramsJson;
    if (params) {
      try {
        const parsed = typeof params === 'string' ? JSON.parse(params) : params;
        id = (parsed && (parsed.id || parsed.selected_id || parsed.selectedId)) || '';
      } catch {
        id = '';
      }
    }
    const text = (flow.body && flow.body.text) || '';
    return id || text ? { id: String(id || ''), text: String(text || '') } : null;
  }
  const buttons = body.buttonsResponseMessage;
  if (buttons) return { id: String(buttons.selectedButtonId || ''), text: String(buttons.selectedDisplayText || '') };
  const template = body.templateButtonReplyMessage;
  if (template) return { id: String(template.selectedId || ''), text: String(template.selectedDisplayText || '') };
  const list = body.listResponseMessage;
  if (list) {
    return {
      id: String((list.singleSelectReply && list.singleSelectReply.selectedRowId) || ''),
      text: String(list.title || ''),
    };
  }
  return null;
}

/* contextInfo d'un message : WhatsApp le place DANS le contenu
   (extendedTextMessage.contextInfo, imageMessage.contextInfo…), pas à la
   racine. On accepte aussi la racine (anciens formats / messages interactifs). */
function contextInfoOf(content) {
  if (!content || typeof content !== 'object') return {};
  if (content.contextInfo && typeof content.contextInfo === 'object') return content.contextInfo;
  for (const node of Object.values(content)) {
    if (node && typeof node === 'object' && node.contextInfo && typeof node.contextInfo === 'object') {
      return node.contextInfo;
    }
  }
  return {};
}

/* ── Cibles (@mentions, réponse, numéro) ─────────────────────────────────── */

function uniqueNumbers(list) {
  return [...new Set(list.map(cleanNumber).filter((n) => n.length >= 8 && n.length <= 15))];
}

function resolveTargets({ argsText = '', mentioned = [], quotedParticipant = '' }) {
  // 1. Un numéro tapé dans le texte est prioritaire : .add 242… doit viser
  //    242…, même si le message répond à quelqu'un d'autre (le message cité
  //    peut être celui du bot, donc un identifiant LID, pas un numéro).
  const numeric = String(argsText || '').match(/\d{8,15}/g) || [];
  if (numeric.length) return uniqueNumbers(numeric);
  // 2. Sinon les membres mentionnés (@…).
  const tagged = (mentioned || []).filter(Boolean).map(jidUser);
  if (tagged.length) return uniqueNumbers(tagged);
  // 3. Sinon la personne citée (réponse à son message).
  if (quotedParticipant) return uniqueNumbers([jidUser(quotedParticipant)]);
  return [];
}

function formatPhone(jid) {
  const user = jidUser(jid);
  return user ? `+${user}` : String(jid || '');
}

/* ── Identités WhatsApp (numéro PN ou identifiant LID) ───────────────────── */

function jidServer(jid) {
  const text = String(jid || '');
  const at = text.indexOf('@');
  return at === -1 ? '' : text.slice(at + 1);
}

// `123456@lid` : identifiant interne, ses chiffres ne sont pas un numéro.
function isLidJid(jid) {
  return jidServer(jid) === 'lid';
}

// `242065141056@s.whatsapp.net` (ou `@c.us`) : vrai numéro de téléphone.
function isPnJid(jid) {
  const server = jidServer(jid);
  return server === 's.whatsapp.net' || server === 'c.us';
}

// `242065141056:12@s.whatsapp.net` → `242065141056@s.whatsapp.net` (sans appareil).
function bareJid(jid) {
  const text = String(jid || '');
  if (!text.includes('@')) return '';
  const [left, server] = text.split('@');
  return `${left.split(':')[0]}@${server}`;
}

// Premier numéro de téléphone (PN) trouvé parmi plusieurs JID ; '' sinon.
function pnFromJids(jids) {
  for (const jid of jids || []) {
    if (isPnJid(jid)) {
      const digits = jidUser(jid);
      if (digits) return digits;
    }
  }
  return '';
}

module.exports = {
  buttonReplyOf,
  sleep,
  cleanNumber,
  jidUser,
  formatBytes,
  formatUptime,
  formatDate,
  calc,
  buildVCard,
  extractText,
  contextInfoOf,
  resolveTargets,
  uniqueNumbers,
  formatPhone,
  jidServer,
  isLidJid,
  isPnJid,
  bareJid,
  pnFromJids,
};
