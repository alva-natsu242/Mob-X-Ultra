'use strict';

/*
 * Smoke test de TOUTES les commandes WhatsApp : chaque commande est exécutée
 * avec un faux sock WhatsApp (aucun vrai envoi, aucun réseau : fetch est
 * neutralisé). On classe ensuite les échecs :
 *   - network  : la commande a tenté d'aller sur Internet (normal hors ligne)
 *   - bug      : TypeError / ReferenceError / SyntaxError… → vrai défaut à corriger
 *   - timeout  : la commande ne rend pas la main
 * Usage : node scripts/smoke-commands.js (hors ligne, ~15 s)
 *         SMOKE_NET=1 SMOKE_ONLY=weather,translate node scripts/smoke-commands.js
 * Sortie : résumé + JSON (chemin dans SMOKE_OUT, sinon dossier temporaire).
 * Code de sortie 1 si une commande plante (hors réseau).
 */

const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'mx-smoke-results.json');
const PER_CMD_TIMEOUT = process.env.SMOKE_NET === '1' ? 40000 : 4000;

const NETWORK_PASS = process.env.SMOKE_NET === '1';
if (!NETWORK_PASS) {
  global.fetch = async () => {
    throw new Error('SMOKE_NO_NETWORK');
  };
}

// Arguments réalistes pour le passage « réseau » (les API réelles).
const NET_ARGS = {
  mypp: [],
  url: ['https://example.com'],
  swgcmusic: ['faded alan walker'],
  lyrics: ['alan walker faded'],
  song: ['faded alan walker'],
  play: ['faded alan walker'],
  yts: ['faded alan walker'],
  ytmp3: ['faded alan walker'],
  ytmp4: ['faded alan walker'],
  movie: ['avatar'],
  photo: ['un chat mignon'],
  myip: [],
  recipe: ['poulet'],
  time: ['paris'],
  weather: ['paris'],
  wiki: ['WhatsApp'],
  translate: ['bonjour le monde'],
};
const ONLY = (process.env.SMOKE_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);

const { Logger } = require(path.join(ROOT, 'src/logger'));
const { Store } = require(path.join(ROOT, 'src/store'));
const { config } = require(path.join(ROOT, 'src/config'));
const registry = require(path.join(ROOT, 'src/commands'));
const { t: translate } = require(path.join(ROOT, 'src/i18n'));

const silent = { info() {}, warn() {}, error() {}, log() {} };
console.log = silent.info;
console.warn = silent.warn;
console.error = silent.error;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-smoke-'));
const logger = new Logger();

const OWNER_JID = '242053323191@s.whatsapp.net';
const USER_JID = '242061112233@s.whatsapp.net';
const GROUP_JID = '120363000000000000@g.us';

function makeSock(chat, sender) {
  const base = {
    user: { id: '242053323191:1@s.whatsapp.net', name: 'Mob-X-Ultra', lid: '123456789@lid' },
    sendMessage: async (jid, content) => ({
      key: { id: 'SMOKE' + Math.random().toString(36).slice(2, 8), remoteJid: jid, fromMe: true },
      message: content && typeof content === 'object' ? content : { conversation: String(content) },
    }),
    groupMetadata: async (jid) => ({
      id: jid,
      subject: 'Groupe test',
      desc: 'Groupe de test',
      owner: OWNER_JID,
      participants: [
        { id: OWNER_JID, admin: 'superadmin' },
        { id: '242053323191@s.whatsapp.net', admin: 'admin' },
        { id: USER_JID, admin: null },
      ],
    }),
    groupInviteCode: async () => 'SmokeInvite123',
    groupCreate: async () => ({ id: '120363000000000001@g.us' }),
    groupGetInviteInfo: async () => ({ id: '120363000000000001@g.us', subject: 'Groupe invité' }),
    onWhatsApp: async (...jids) =>
      jids.map((j) => ({ exists: true, jid: typeof j === 'string' ? j : j && j.jid ? j.jid : String(j) })),
    profilePictureUrl: async () => process.env.SMOKE_AVATAR || 'https://example.invalid/avatar.jpg',
    fetchStatus: async () => ({ status: 'Salut', setAt: new Date() }),
    getBusinessProfile: async () => ({ description: 'Boutique test', category: 'Test' }),
    fetchPrivacySettings: async () => ({}),
    getPrivacySettings: async () => ({}),
    updateBlockStatus: async () => ({}),
    readMessages: async () => {},
    sendPresenceUpdate: async () => {},
    presenceSubscribe: async () => {},
    groupParticipantsUpdate: async () => [],
    groupSettingUpdate: async () => {},
    groupUpdateSubject: async () => {},
    groupUpdateDescription: async () => {},
    groupRevokeInvite: async () => 'SmokeInvite456',
    groupLeave: async () => {},
    groupRequestParticipantsList: async () => [],
    groupRequestParticipantsUpdate: async () => [],
    chatModify: async () => {},
    star: async () => {},
    rejectCall: async () => {},
    updateMediaMessage: async () => null,
    sendReceipt: async () => {},
    subscribePresence: async () => {},
    newsletterMetadata: async () => ({ name: 'Chaîne test', description: 'Test' }),
    newsletterFollow: async () => {},
    newsletterUnfollow: async () => {},
    newsletterReaction: async () => {},
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol' || prop === 'then' || prop === 'toJSON') return undefined;
      return async () => undefined;
    },
  });
}

function makeCtx(cmd, { group, args, text, chat, sender, sock, sent, isOwner }) {
  const msg = {
    key: { id: 'SMOKE' + Math.random().toString(36).slice(2, 8), remoteJid: chat, fromMe: false, participant: sender },
    pushName: 'Testeur',
    message: { conversation: text },
  };
  const content = { conversation: text };
  const store = ctxStore;
  const bot = {
    store,
    logger,
    version: config.version,
    pair: { state: 'idle', number: null, code: null, error: null, updatedAt: Date.now() },
    credsInfo: () => ({ registered: true, me: '242053323191:1@s.whatsapp.net' }),
    credsRegistered: () => true,
    startedAt: new Date(Date.now() - 3600 * 1000),
    connected: true,
    sock,
    ownerNumbers: () => [OWNER_JID.split('@')[0]],
    ownerName: () => 'Alva Dev',
    status: () => ({ sessions: 0, connected: true }),
    sendPairButton: async () => {
      sent.push('[pair-button]');
    },
    sendMainMenu: async () => {
      sent.push('[main-menu]');
    },
    sendBookMenu: async () => {
      sent.push('[book-menu]');
    },
    sendTagAllCard: async () => {
      sent.push('[tagall-card]');
    },
    recoverDeleted: async () => {
      sent.push('[recoverDeleted]');
    },
    restart: async () => {
      sent.push('[restart]');
    },
    userLabelFor: () => 'Testeur',
    isOwnerNumber: () => true,
  };
  const write = (payload) => {
    if (typeof payload === 'string') sent.push(payload);
    else if (payload && typeof payload === 'object') {
      const textPart = payload.text || payload.caption || '';
      const kinds = ['image', 'video', 'audio', 'sticker', 'document', 'contacts', 'button', 'interactive'];
      const kind = kinds.find((k) => k in payload) || 'objet';
      sent.push(textPart ? `[${kind}] ${textPart}` : `[${kind}]`);
    }
    return Promise.resolve({ key: { id: 'SENT' } });
  };
  return {
    bot,
    lib: require(path.join(ROOT, 'src/baileys')).lib,
    sock,
    msg,
    chat,
    isGroup: group,
    sender,
    senderIds: [sender],
    senderNumber: OWNER_JID.split('@')[0],
    isSudo: false,
    content,
    text,
    command: cmd.name,
    commandDef: cmd,
    args,
    quoted: null,
    quotedText: '',
    mentioned: [],
    settings: { prefix: store.prefix, mode: store.mode, botName: store.botName },
    isOwner,
    prefix: store.prefix,
    log: () => {},
    t: (key, vars) => translate(store.lang, key, vars),
    reply: (message, options = {}) => write(String(message)),
    replyCopy: (message, copyText) => write(`[bouton copier : ${copyText}] ${String(message)}`),
    replyWithMentions: (message) => write(String(message)),
    send: (payload) => write(payload),
    getGroupMeta: async () => (group ? sock.groupMetadata(chat) : null),
    download: async () => {
      throw new Error('SMOKE_NO_MEDIA');
    },
    findMedia: async () => null,
  };
}

let ctxStore = new Store(dataDir, { prefix: config.defaultPrefix, botName: config.botName });

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('SMOKE_TIMEOUT')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function classify(error) {
  const msg = String((error && error.message) || error || '');
  if (msg.includes('SMOKE_NO_NETWORK') || msg.includes('SMOKE_TIMEOUT')) return msg.includes('TIMEOUT') ? 'timeout' : 'network';
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|network|socket hang up|certificate|getaddrinfo|HTTP \d+|AbortError|Invalid URL/i.test(msg)) return 'network';
  if (error instanceof TypeError || error instanceof ReferenceError || error instanceof SyntaxError || error instanceof RangeError) return 'bug';
  return 'other';
}

async function runOne(cmd, variant) {
  const group = variant.startsWith('group');
  const sender = OWNER_JID;
  const chat = group ? GROUP_JID : USER_JID;
  const sock = makeSock(chat, sender);
  const sent = [];
  let args = variant.endsWith('+args') ? ['test', '1'] : [];
  if (NETWORK_PASS && NET_ARGS[cmd.name]) args = NET_ARGS[cmd.name];
  const text = `${ctxStore.prefix}${cmd.name}${args.length ? ' ' + args.join(' ') : ''}`;
  const ctx = makeCtx(cmd, { group, args, text, chat, sender, sock, sent, isOwner: true });
  const started = Date.now();
  try {
    await withTimeout(Promise.resolve().then(() => cmd.run(ctx)), PER_CMD_TIMEOUT);
    return { variant, ok: true, ms: Date.now() - started, replies: sent.slice(0, 2) };
  } catch (error) {
    const ms = Date.now() - started;
    return {
      variant,
      ok: false,
      kind: classify(error),
      ms,
      error: String((error && error.message) || error).slice(0, 300),
      stack: error && error.stack ? String(error.stack).split('\n').slice(1, 4).join(' | ').slice(0, 420) : '',
      replies: sent.slice(0, 2),
    };
  }
}

async function main() {
  let cmds = registry.list();
  if (ONLY.length) cmds = cmds.filter((c) => ONLY.includes(c.name));
  const variants = NETWORK_PASS ? ['private'] : ['private', 'private+args', 'group', 'group+args'];
  const results = [];
  for (const cmd of cmds) {
    // Réinitialise le magasin entre les commandes pour éviter qu'une commande
    // (mode self, toggles…) n'influence les suivantes.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-smoke-cmd-'));
    ctxStore = new Store(dir, { prefix: config.defaultPrefix, botName: config.botName });
    const runs = [];
    for (const variant of variants) {
      // Les variantes « groupe » exigent un vrai groupe : on garde le même store.
      const r = await runOne(cmd, variant);
      runs.push(r);
    }
    results.push({ name: cmd.name, category: cmd.category, runs });
    if (NETWORK_PASS) process.stdout.write(`… ${cmd.name} : ${runs.map((x) => (x.ok ? 'ok ' + (x.replies && x.replies[0] ? String(x.replies[0]).replace(/\s+/g, ' ').slice(0, 90) : '(vide)') : x.kind + ' ' + x.error)).join(' | ')}\n`);
  }
  const summary = {};
  const problems = [];
  for (const r of results) {
    for (const run of r.runs) {
      const key = run.ok ? 'ok' : run.kind;
      summary[key] = (summary[key] || 0) + 1;
      if (NETWORK_PASS && run.ok && run.replies && run.replies.length === 0) {
        problems.push({ name: r.name, variant: run.variant, kind: 'silent', error: 'aucune réponse envoyée', stack: '', ms: run.ms });
      }
      if (!run.ok && (run.kind === 'bug' || run.kind === 'other' || run.kind === 'timeout')) {
        problems.push({ name: r.name, variant: run.variant, kind: run.kind, error: run.error, stack: run.stack, ms: run.ms });
      }
    }
  }
  fs.writeFileSync(OUT, JSON.stringify({ summary, total: results.length, problems, results }, null, 2));
  process.stdout.write(JSON.stringify({ summary, total: results.length, problems: problems.length }, null, 2) + '\n');
  for (const p of problems) process.stdout.write(`- [${p.kind}] ${p.name} (${p.variant}) : ${p.error}\n    ${p.stack}\n`);
  process.exit(problems.length ? 1 : 0);
}

main().catch((error) => {
  process.stdout.write('HARNESS_ERROR ' + (error && error.stack ? error.stack : error) + '\n');
  process.exit(1);
});
