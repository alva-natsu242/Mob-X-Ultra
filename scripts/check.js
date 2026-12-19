'use strict';

/*
 * Mob-X-Ultra — vérification rapide (npm test), sans réseau ni node_modules.
 *
 *   1. syntaxe de tous les fichiers .js (node --check)
 *   2. registre : nombre de commandes et répartition par catégorie
 *   3. menus : texte principal + sous-menus
 *   4. utilitaires : calc, buildVCard, extractText, resolveTargets
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'data', 'assets']);

let failures = 0;
let checks = 0;

function ok(label) {
  checks += 1;
  console.log(`  ✓ ${label}`);
}

function fail(label, detail) {
  checks += 1;
  failures += 1;
  console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
}

function assert(condition, label, detail) {
  if (condition) ok(label);
  else fail(label, detail);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function section(title) {
  console.log(`\n${title}`);
}

async function main() {
  /* 1. Syntaxe ---------------------------------------------------------- */
  section('Syntaxe');
  const files = walk(ROOT).sort();
  for (const file of files) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (error) {
      fail(path.relative(ROOT, file), String(error.stderr || error.message).trim().split('\n')[0]);
      continue;
    }
  }
  if (!failures) ok(`${files.length} fichiers .js valides`);

  /* 1b. Modules requis : chaque require('./…') doit exister (un fichier
     ignoré par .gitignore ferait planter un déploiement neuf). ---------- */
  section('Modules requis');
  const missingRequires = [];
  const requireRe = /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
  for (const file of files) {
    if (path.basename(file) === 'check.js') continue;
    const src = fs.readFileSync(file, 'utf8');
    for (const match of src.matchAll(requireRe)) {
      const base = path.resolve(path.dirname(file), match[1]);
      const exists = fs.existsSync(base) || fs.existsSync(`${base}.js`) || fs.existsSync(path.join(base, 'index.js')) || fs.existsSync(`${base}.json`);
      if (!exists) missingRequires.push(`${path.relative(ROOT, file)} → ${match[1]}`);
    }
  }
  assert(missingRequires.length === 0, 'tous les require() locaux pointent vers un fichier présent', missingRequires.join(' ; '));
  let textsIgnored = false;
  try {
    textsIgnored = execFileSync('git', ['check-ignore', 'src/texts/fun.js'], { cwd: ROOT, stdio: 'pipe' }).toString().trim().length > 0;
  } catch {
    textsIgnored = false; // code 1 = non ignoré
  }
  assert(!textsIgnored, 'src/texts/fun.js n\'est pas ignoré par .gitignore (serait absent d\'un clone neuf)');

  /* 2. Registre --------------------------------------------------------- */
  section('Registre des commandes');
  const registry = require('../src/commands');
  const { config } = require('../src/config');
  const utils = require('../src/utils');

  const names = registry.list().map((cmd) => cmd.name);
  assert(names.length >= 150, `registre complet chargé (${names.length} commandes)`);
  assert(new Set(names).size === names.length, 'aucun nom en double');
  assert(registry.all.length === names.length, 'all = modules (menu compté une seule fois)');
  const counts = registry.counts();
  const expected = { system: 20, privacy: 69, media: 24, group: 31, ai: 24, personal: 14, game: 6, fun: 10, compliment: 6 };
  for (const [key, count] of Object.entries(expected)) {
    assert(counts[key] === count, `${key} : ${count} commandes (${counts[key]})`);
  }
  for (const cmd of registry.list()) {
    if (typeof cmd.run !== 'function' || !cmd.desc || !cmd.usage || !cmd.category || !(cmd.category in registry.CATEGORIES)) {
      fail(`commande incomplète : ${cmd.name}`);
    }
  }
  ok('chaque commande a un nom, une description, un usage, une catégorie et une fonction run');
  for (const name of ['menu', 'help', 'ping', 'pair', 'connect', 'autoreact', 'antidelete', 'vv', 'sticker', 'kick', 'tagall', 'ai', 'imagine', 'weather', 'coin', 'guess', 'blague', 'meme', 'compliment', 'hug', 'bugreport']) {
    assert(Boolean(registry.get(name)), `commande accessible : ${name}`);
  }
  assert(registry.get('owner').name === 'owner', 'commande owner');
  assert(registry.get('s').name === 'sticker', 'alias s → sticker');
  assert(registry.get('tt').name === 'tiktok', 'alias tt → tiktok');
  assert(registry.get('calc').name === 'calculate', 'alias calc → calculate');
  assert(registry.get('self').name === 'mode', 'alias self → mode');
  assert(registry.get('prefix').name === 'setprefix', 'alias prefix → setprefix');

  /* 3. Menus ------------------------------------------------------------ */
  section('Menus');
  const fakeBot = { ownerName: () => 'natsu' };
  const ctx = {
    prefix: '.',
    settings: { botName: 'MobXUltra', mode: 'public', prefix: '.' },
    bot: fakeBot,
  };
  const main = registry.getMainMenu(ctx);
  assert(main.startsWith('╭────────────────╮\n> ✦  M O B - X - U L T R A  ✦\n> .\n> ▸ User : '), 'en-tête du menu conforme au modèle');
  assert(main.includes('> ▸ Owner : natsu') && main.includes('> ▸ Botnam : MobXUltra') && main.includes('> ▸ Runtime : ') && main.includes('> ▸ Version : 2.0'), 'lignes Owner / Botnam / Runtime / Version 2.0');
  for (const title of ['𝗦𝘆𝘀𝘁𝗲𝗺', '𝗣𝗿𝗶𝘃𝗮𝗰𝘆', '𝗠𝗲𝗱𝗶𝗮', '𝗚𝗿𝗼𝘂𝗽', 'AI', '𝗣𝗲𝗿𝘀𝗼𝗻𝗮𝗹', '𝗚𝗮𝗺𝗲', '𝗔𝗱𝘃𝗲𝗿', '𝗖𝗼𝗺𝗽𝗹𝗶𝗺𝗲𝗻𝘁']) {
    assert(main.includes(`╭──⫷⫸ ${title} ⫷⫸──╮`), `bloc ${title} présent`);
  }
  assert(main.includes('│☇ .ping') && main.includes('│☇ .hug') && main.includes('│☇ .tiktok/tt'), 'les commandes sont listées sous la forme « │☇ .nom »');
  let missing = [];
  for (const cmd of registry.list()) {
    if (!main.includes(`│☇ .${cmd.menuLabel || cmd.name}\n`) && !main.includes(`│☇ .${cmd.menuLabel || cmd.name}`)) missing.push(cmd.name);
  }
  assert(missing.length === 0, 'un seul menu contenant TOUTES les commandes', missing.join(', '));
  assert(!/OWNER MENU|GROUP MENU|TOOL MENU|BUG MENU/.test(main), 'plus d\'anciens sous-menus');
  assert(!/Alva Dev/.test(main), 'le menu ne mentionne pas le Dev');
  assert(registry.getMainMenu(ctx).split('│☇ ').length - 1 === registry.all.length, 'chaque commande apparaît une seule fois');

  const { welcomeText } = require('../src/menu');
  const welcome = welcomeText({
    botName: 'Mob-X-Ultra',
    ownerLabel: 'Alva Dev 🇨🇬 · +242065141056',
    prefix: '.',
    mode: 'public',
    total: registry.all.length,
  });
  const expectedWelcome = [
    '✅ *Mob-X-Ultra est en ligne !*',
    '',
    '╔═════════════════╗',
    '   ✦  M O B - X - U L T R A  ✦',
    '╚═════════════════╝',
    '',
    '▸ Bot      : Mob-X-Ultra',
    '▸ Owner    : Alva Dev 🇨🇬 · +242065141056',
    '▸ Préfixe  : .',
    '▸ Mode     : public',
    `▸ Commandes: ${registry.all.length}`,
    '━━━━━━━━━━━━━━━━━',
  ].join('\n');
  assert(welcome === expectedWelcome, 'message de bienvenue au format demandé');

  /* 3b. Langue : .lang fr|en traduit les réponses en temps réel --------- */
  section('Langue (i18n)');
  const i18n = require('../src/i18n');
  const fullVars = {
    prefix: '.', cmd: 'x', error: 'boom', bot: 'b', server: 's', mem: 'm', heap: 'h', node: 'n',
    name: 'n', version: '2', owner: 'o', mode: 'public', lang: 'fr', count: 1, number: '—',
    runtime: '0s', dev: 'd', up: 'u', at: 'a', botName: 'B', ownerLabel: 'O', total: 1, ms: 1, uptime: 'u',
  };
  assert(
    i18n.LANGS.join(',') === 'fr,en' && i18n.normalizeLang('en') === 'en' && i18n.normalizeLang('zz') === 'fr',
    'i18n : langues fr et en (toute autre valeur → fr)',
  );
  const frKeys = Object.keys(i18n.DICTS.fr);
  assert(
    frKeys.length >= 14 && frKeys.every((key) => i18n.has(key)) && Object.keys(i18n.DICTS.en).length === frKeys.length,
    'i18n : chaque clé existe en français et en anglais',
  );
  assert(
    i18n.t('fr', 'cmd.unknown', { prefix: '.', cmd: 'foo' }) === '❓ Commande inconnue : *.foo*\nTape .menu pour voir la liste.' &&
      i18n.t('en', 'cmd.unknown', { prefix: '.', cmd: 'foo' }) === '❓ Unknown command: *.foo*\nType .menu to see the list.' &&
      i18n.t('en', 'ping.result', { ms: 12, uptime: '1s' }) === '🏓 *Pong!*\n▸ Latency: 12 ms\n▸ Uptime: 1s' &&
      i18n.t('fr', 'cle.absente') === 'cle.absente',
    'i18n : t(lang, clé, vars) traduit, remplace les variables et retombe sur la clé',
  );
  assert(
    ['perm.owner', 'perm.groupOnly', 'perm.groupAdmin', 'perm.botAdmin', 'err.command', 'lang.current', 'runtime.result', 'botinfo.result', 'uptime.result', 'welcome.body', 'ai.system', 'autostatus.online'].every((key) => {
        const fr = i18n.t('fr', key, fullVars);
        const en = i18n.t('en', key, fullVars);
        return fr !== en && !/[{}]/.test(fr) && !/[{}]/.test(en);
      }),
    'i18n : les messages clés diffèrent en anglais et toutes les variables sont remplacées',
  );

  // .lang : la confirmation et les réponses suivantes changent tout de suite.
  const langCmd = registry.get('lang');
  const langState = { lang: 'fr' };
  const langSent = [];
  const langCtx = (args) => ({
    prefix: '.',
    args,
    bot: { store: langState },
    t: (key, vars) => i18n.t(langState.lang, key, vars),
    reply: async (text) => {
      langSent.push(text);
      return null;
    },
  });
  const liveT = (key, vars) => i18n.t(langState.lang, key, vars);
  await langCmd.run(langCtx([]));
  assert(langSent.at(-1) === '🗣️ Langue actuelle : *fr*\nUsage : .lang fr|en', 'i18n : .lang sans argument → langue actuelle en français');
  assert(/Commande inconnue/.test(liveT('cmd.unknown', { prefix: '.', cmd: 'zzz' })), 'i18n : commande inconnue en français par défaut');
  await langCmd.run(langCtx(['en']));
  assert(
    langState.lang === 'en' && langSent.at(-1) === '🗣️ Bot language set to *English*.',
    'i18n : .lang en → confirmation immédiate en anglais',
  );
  assert(/Unknown command/.test(liveT('cmd.unknown', { prefix: '.', cmd: 'zzz' })), 'i18n : les messages suivants passent en anglais (temps réel)');
  await langCmd.run(langCtx([]));
  assert(
    langSent.at(-1) === '🗣️ Current language: *en*\nUsage: .lang fr|en',
    'i18n : .lang (sans argument) répond en anglais après .lang en',
  );
  await langCmd.run(langCtx(['fr']));
  assert(
    langState.lang === 'fr' && langSent.at(-1) === '🗣️ Langue du bot réglée sur *français*.' && /Commande inconnue/.test(liveT('cmd.unknown', { prefix: '.', cmd: 'zzz' })),
    'i18n : .lang fr → retour au français immédiat',
  );
  await langCmd.run(langCtx(['de']));
  assert(/Langue actuelle/.test(langSent.at(-1)) && langState.lang === 'fr', 'i18n : langue inconnue refusée (reste en français)');

  // Commandes système : .ping, .runtime, .botinfo suivent la langue.
  langState.lang = 'en';
  const pingOut = [];
  await registry.get('ping').run({
    t: (key, vars) => i18n.t(langState.lang, key, vars),
    reply: async (text) => {
      pingOut.push(text);
      return null;
    },
  });
  assert(
    pingOut.includes('🏓 Pong…') && /🏓 \*Pong!\*\n▸ Latency: \d+ ms\n▸ Uptime: /.test(pingOut.at(-1) || ''),
    'i18n : .ping répond en anglais quand lang=en',
  );
  const runtimeOut = [];
  await registry.get('runtime').run({
    t: (key, vars) => i18n.t(langState.lang, key, vars),
    reply: async (text) => runtimeOut.push(text),
  });
  assert(/▸ Server: /.test(runtimeOut[0]) && /▸ Memory: /.test(runtimeOut[0]) && !/Serveur|Mémoire/.test(runtimeOut[0]), 'i18n : .runtime en anglais');
  const botinfoOut = [];
  await registry.get('botinfo').run({
    prefix: '.',
    settings: { botName: 'Mob-X-Ultra', mode: 'public' },
    bot: { store: { get lang() { return langState.lang; } }, ownerName: () => 'natsu', connected: true },
    sock: { user: { id: '242061234567:1@s.whatsapp.net' } },
    t: (key, vars) => i18n.t(langState.lang, key, vars),
    reply: async (text) => botinfoOut.push(text),
  });
  assert(
    /▸ Language: en/.test(botinfoOut[0]) && /▸ Name: Mob-X-Ultra/.test(botinfoOut[0]) && new RegExp(`▸ Commands: ${registry.all.length}`).test(botinfoOut[0]),
    'i18n : .botinfo en anglais',
  );
  langState.lang = 'fr';
  const pingFr = [];
  await registry.get('ping').run({
    t: (key, vars) => i18n.t(langState.lang, key, vars),
    reply: async (text) => {
      pingFr.push(text);
      return null;
    },
  });
  assert(/▸ Latence : \d+ ms/.test(pingFr.at(-1) || ''), 'i18n : .ping revient en français après .lang fr');

  const welcomeEn = welcomeText({ botName: 'Mob-X-Ultra', ownerLabel: 'Alva', prefix: '.', mode: 'public', total: registry.all.length, lang: 'en' });
  assert(
    welcomeEn.includes('✅ *Mob-X-Ultra is online!*') && welcomeEn.includes(`▸ Commands : ${registry.all.length}`) && welcomeEn.includes('▸ Prefix   : .'),
    'i18n : message de bienvenue en anglais',
  );
  const botSrcI18n = fs.readFileSync(path.join(ROOT, 'src/bot.js'), 'utf8');
  assert(
    ["tr('cmd.unknown'", "tr('perm.owner'", "tr('perm.groupOnly'", "tr('perm.groupAdmin'", "tr('perm.botAdmin'", "tr('err.command'", 'translate(bot.store.lang, key, vars)', 'translate(this.store.lang, key, vars)'].every((snippet) => botSrcI18n.includes(snippet)) &&
      !botSrcI18n.includes('Commande réservée au propriétaire du bot') &&
      !botSrcI18n.includes('Commande inconnue :') &&
      !botSrcI18n.includes('Je dois être administrateur du groupe'),
    'bot.js : erreurs, permissions et boucles relisent store.lang à chaque réponse (tr / ctx.t)',
  );

  /* 4. Utilitaires ------------------------------------------------------ */
  section('Utilitaires');
  assert(utils.calc('(12 + 5) * 3') === 51, 'calc : (12 + 5) * 3 = 51');
  assert(utils.calc('2 ^ 10') === 1024, 'calc : 2 ^ 10 = 1024');
  assert(utils.calc('-4 + 10 / 4') === -1.5, 'calc : -4 + 10 / 4 = -1.5');
  assert(utils.calc('7 % 3') === 1, 'calc : 7 % 3 = 1');
  let calcError = '';
  try {
    utils.calc('2 / 0');
  } catch (error) {
    calcError = error.message;
  }
  assert(/zéro/i.test(calcError), 'calc : division par zéro refusée');
  let calcInjection = '';
  try {
    utils.calc('process.exit(1)');
  } catch (error) {
    calcInjection = error.message;
  }
  assert(Boolean(calcInjection), 'calc : code arbitraire refusé (pas de eval)');

  const vcard = utils.buildVCard('Alva Dev', '+242 06 000 0000');
  assert(vcard.startsWith('BEGIN:VCARD') && vcard.includes('FN:Alva Dev') && vcard.includes('waid=242060000000'), 'buildVCard : carte complète');
  assert(vcard.endsWith('END:VCARD'), 'buildVCard : fermeture correcte');

  assert(utils.extractText({ conversation: 'salut' }) === 'salut', 'extractText : conversation');
  assert(utils.extractText({ imageMessage: { caption: '.sticker' } }) === '.sticker', 'extractText : légende image');
  assert(utils.extractText({ extendedTextMessage: { text: '.menu' } }) === '.menu', 'extractText : extendedText');
  assert(
    utils.extractText({ documentWithCaptionMessage: { message: { documentMessage: { caption: '.vv' } } } }) === '.vv',
    'extractText : document avec légende',
  );

  const targets = utils.resolveTargets({
    argsText: 'kick 242060000001',
    mentioned: ['242060000002@s.whatsapp.net'],
    quotedParticipant: '242060000003@lid',
  });
  assert(targets.length === 3 && targets.includes('242060000001') && targets.includes('242060000003'), 'resolveTargets : mention + réponse + numéro');
  assert(utils.jidUser('242060000000:12@s.whatsapp.net') === '242060000000', 'jidUser : retire l\'appareil');
  assert(utils.cleanNumber('+242 06-000-0000') === '242060000000', 'cleanNumber : chiffres seuls');
  assert(utils.formatBytes(1536) === '1.5 Ko', 'formatBytes : 1536 → 1.5 Ko');
  assert(utils.formatUptime(90061) === '1j 1h 1min 1s', 'formatUptime : 90061 s');
  assert(utils.isLidJid('123456789@lid') && !utils.isLidJid('123456789@s.whatsapp.net'), 'isLidJid : distingue LID et numéro');
  assert(utils.isPnJid('242060000000@s.whatsapp.net') && !utils.isPnJid('123456789@lid'), 'isPnJid : reconnaît un vrai numéro');
  assert(utils.bareJid('242060000000:12@s.whatsapp.net') === '242060000000@s.whatsapp.net', 'bareJid : retire l\'appareil');
  assert(utils.pnFromJids(['999@lid', '242060000000:3@s.whatsapp.net']) === '242060000000', 'pnFromJids : ignore les LID');
  assert(utils.pnFromJids(['999@lid']) === '', 'pnFromJids : aucun numéro parmi des LID');

  /* 5. Sessions multiples (100 numéros) --------------------------------- */
  section('Sessions multiples');
  const { SessionManager, maskNumber } = require('../src/sessions');
  const { MobXBot } = require('../src/bot');
  const { Logger } = require('../src/logger');
  const logger = new Logger();
  logger.info = () => {};
  logger.warn = () => {};
  logger.error = () => {};
  logger.debug = () => {};

  assert(maskNumber('242065141056') === '+242 •••• 56', 'maskNumber : +242 •••• 56');
  assert(maskNumber('+242 06 000 0000') === '+242 •••• 00', 'maskNumber : nettoie le format');
  assert(maskNumber('') === null, 'maskNumber : vide → null');
  if (!process.env.MAX_SESSIONS) {
    assert(config.maxSessions === 100, `limite par défaut : 100 sessions (${config.maxSessions})`);
  } else {
    assert(config.maxSessions >= 1, `limite MAX_SESSIONS prise en compte (${config.maxSessions})`);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mobx-check-'));
  try {
    // Migration d'une ancienne session unique (data/session + JSON racine).
    const legacyRoot = path.join(tmp, 'legacy');
    const legacyManager = new SessionManager({ logger });
    legacyManager.dir = path.join(legacyRoot, 'sessions');
    fs.mkdirSync(path.join(legacyRoot, 'session'), { recursive: true });
    fs.writeFileSync(
      path.join(legacyRoot, 'session', 'creds.json'),
      JSON.stringify({ registered: true, me: { id: '242060000007:1@s.whatsapp.net' } }),
    );
    fs.writeFileSync(path.join(legacyRoot, 'settings.json'), JSON.stringify({ prefix: '!' }));
    fs.writeFileSync(path.join(legacyRoot, 'community.json'), JSON.stringify({ channels: {}, group: 'abc' }));
    const realDataDir = config.dataDir;
    config.dataDir = legacyRoot;
    try {
      legacyManager.migrateLegacy();
    } finally {
      config.dataDir = realDataDir;
    }
    const migrated = path.join(legacyRoot, 'sessions', '242060000007');
    assert(
      fs.existsSync(path.join(migrated, 'session', 'creds.json')) && fs.existsSync(path.join(migrated, 'settings.json')),
      'migration : ancienne session déplacée dans data/sessions/<numéro>/',
    );
    assert(
      fs.existsSync(path.join(migrated, 'community.json')),
      'migration : community.json copié dans la session',
    );

    // Gestionnaire : masquage, limite, actions propriétaire.
    const manager = new SessionManager({ logger });
    manager.dir = path.join(tmp, 'sessions');
    manager.max = 2;
    const dir1 = path.join(manager.dir, '242060000001');
    fs.mkdirSync(path.join(dir1, 'session'), { recursive: true });
    fs.writeFileSync(
      path.join(dir1, 'session', 'creds.json'),
      JSON.stringify({ registered: true, me: { id: '242060000001:1@s.whatsapp.net' } }),
    );
    const s1 = new MobXBot({ logger, dataDir: dir1, ownerNumber: '242060000001' });
    s1.store.addOwner('242060000001');
    manager.attach(s1, { sid: 'aaaa1111', number: '242060000001' });
    const dir2 = path.join(manager.dir, '242060000002');
    const s2 = new MobXBot({ logger, dataDir: dir2, ownerNumber: '242060000002' });
    manager.attach(s2, { sid: 'bbbb2222', number: '242060000002' });

    assert(manager.totals().sessions === 1 && manager.totals().max === 2, 'totals : 1 session liée sur 2');
    const status = manager.status();
    assert(status.sessions.length === 2 && status.sessions[0].sid === 'aaaa1111', 'sessions publiques : liée d\'abord');
    assert(!JSON.stringify(status).includes('242060000001'), 'aucun numéro en clair dans /api/status');

    s1.setPair({ state: 'code', code: 'ABCD1234', number: '242060000001' });
    manager.attempts.set('abcd1234abcd1234', { id: 'abcd1234abcd1234', sid: 'aaaa1111', createdAt: Date.now() });
    const withAttempt = manager.status('abcd1234abcd1234');
    assert(
      withAttempt.attempt?.code === 'ABCD1234' && withAttempt.attempt.number === '+242 •••• 01',
      'tentative de jumelage : code et numéro masqué',
    );
    s1.setPair({ state: 'idle', code: null });

    const rejection = async (promise, pattern) => {
      try {
        await promise;
        return '';
      } catch (error) {
        return pattern.test(error.message) ? `${error.status}:${error.message}` : '';
      }
    };
    assert(Boolean(await rejection(manager.requestPairing('abc'), /invalide/i)), 'jumelage : numéro invalide refusé');
    assert(
      Boolean(await rejection(manager.requestPairing('242060000099'), /Limite atteinte/i)),
      'jumelage : 3e session refusée quand la limite est atteinte',
    );
    assert(
      Boolean(await rejection(manager.ownerAction('zzzz9999', '242060000001', 'restart'), /introuvable/i)),
      'action propriétaire : session inconnue → introuvable',
    );
    assert(
      Boolean(await rejection(manager.ownerAction('aaaa1111', '242060000099', 'restart'), /réservée au propriétaire/i)),
      'action propriétaire : autre numéro refusé',
    );
    assert(
      Boolean(await rejection(manager.ownerAction('aaaa1111', '242060000001', 'inconnue'), /inconnue/i)),
      'action propriétaire : action inconnue refusée',
    );

    // Reconnaissance du chat perso et des identités LID.
    const bot = new MobXBot({ logger, dataDir: path.join(tmp, 'bot'), ownerNumber: '242060000001' });
    bot.store.addOwner('242060000001');
    bot.sock = { user: { id: '242060000001:5@s.whatsapp.net', lid: '99887766@lid' } };
    assert(bot.isSelfChat({ remoteJid: '242060000001@s.whatsapp.net', fromMe: true }), 'isSelfChat : numéro du bot');
    assert(
      bot.isSelfChat({ remoteJid: '99887766@lid', remoteJidAlt: '242060000001@s.whatsapp.net' }),
      'isSelfChat : LID avec numéro alternatif',
    );
    assert(!bot.isSelfChat({ remoteJid: '242069999999@s.whatsapp.net' }), 'isSelfChat : autre numéro → non');
    assert(!bot.isSelfChat({ remoteJid: '120363000000@g.us' }), 'isSelfChat : groupe → non');

    // Commandes : .menu dans le chat perso (fromMe) répond bien le menu.
    const sent = [];
    bot.sock.sendMessage = async (jid, content, options) => {
      const result = { key: { id: `SENT${sent.length + 1}` } };
      sent.push({ jid, content, result, options });
      return result;
    };
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5CMD' },
        message: { conversation: '.menu' },
      },
      { selfChat: true },
    );
    const menuMsg = sent[0]?.content?.interactiveMessage;
    const menuBody = menuMsg?.title || '';
    assert(
      sent.length === 1 &&
        Boolean(menuMsg) &&
        Buffer.isBuffer(menuMsg.image) &&
        /M O B - X - U L T R A/.test(menuBody) &&
        /Version : 2\.0/.test(menuBody) &&
        /│☇ \.menu/.test(menuBody) &&
        menuBody.trimEnd().endsWith('╰────────────────╯'),
      '.menu : UN SEUL message — photo du bot + menu entier collé + bouton',
    );
    assert(
      !/vercel\.app|https?:\/\//i.test(menuBody) && !/https?:\/\//i.test(menuMsg?.footer || ''),
      'aucun lien visible dans le menu ni dans le pied du message',
    );
    assert(
      menuMsg?.buttons?.[0]?.name === 'cta_url' &&
        menuMsg.buttons[0].buttonParamsJson.includes(config.pairUrl) &&
        config.pairUrl === 'https://mob-x-ultra.vercel.app',
      'bouton 🌐 PAIR dans le même message (lien seulement dans le bouton)',
    );

    // Citation : le menu interactif cite le message reçu (« Vous : .menu »).
    // Baileys ne met pas userJid pour les messages interactifs : quand
    // l'utilisateur cite son propre message (fromMe), le participant serait
    // vide et WhatsApp n'afficherait pas la citation. On vérifie le contextInfo.
    const menuQuote = menuMsg?.contextInfo;
    assert(
      menuQuote &&
        menuQuote.stanzaId === 'BAE5CMD' &&
        /^242060000001@s\.whatsapp\.net$/.test(menuQuote.participant) &&
        menuQuote.quotedMessage?.conversation === '.menu' &&
        sent[0].options?.quoted === undefined,
      'menu : citation du message de l\'utilisateur avec le bon participant (fromMe)',
    );

    // Repli : si WhatsApp refuse le message interactif avec photo, la photo
    // part avec tout le menu en légende (un seul message), puis le bouton PAIR.
    sent.length = 0;
    const realSend = bot.sock.sendMessage;
    bot.sock.sendMessage = async (jid, content, options) => {
      if (content.interactiveMessage && content.interactiveMessage.image) throw new Error('interactif refusé');
      return realSend(jid, content, options);
    };
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5CMDFALLBACK' },
        message: { conversation: '.menu' },
      },
      { selfChat: true },
    );
    bot.sock.sendMessage = realSend;
    const photoFallback = sent[0]?.content || {};
    assert(
      sent.length === 2 &&
        Buffer.isBuffer(photoFallback.image) &&
        photoFallback.caption === menuBody &&
        !/vercel\.app/.test(photoFallback.caption) &&
        sent[1].content.interactiveMessage?.buttons?.[0]?.name === 'cta_url',
      'repli .menu : photo + menu entier en légende (un seul message) puis bouton PAIR',
    );

    sent.length = 0;
    await bot.onMessagesUpsert({
      type: 'notify',
      messages: [
        {
          key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5CMD2' },
          message: { conversation: '.menu' },
        },
      ],
    });
    const personal = sent.map((m) => m.content.text || m.content.caption || m.content.interactiveMessage?.title || '').join('\n');
    assert(sent.length === 1 && /M O B - X - U L T R A/.test(personal), 'onMessagesUpsert : message perso fromMe traité (un seul message)');

    sent.length = 0;
    await bot.onMessagesUpsert({
      type: 'notify',
      messages: [
        { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'SENT1' }, message: { conversation: '.menu' } },
        { key: { remoteJid: '242069999999@s.whatsapp.net', fromMe: true, id: 'AUTRE' }, message: { conversation: '.menu' } },
        { key: { remoteJid: '242069999999@s.whatsapp.net', fromMe: false, id: 'AUTRE2' }, message: { conversation: '.menu' } },
      ],
    });
    const otherReply = sent.map((m) => m.content.text || m.content.caption || m.content.interactiveMessage?.title || '').join('\n');
    assert(
      sent.length === 1 && sent.every((m) => m.jid === '242069999999@s.whatsapp.net') && /M O B - X - U L T R A/.test(otherReply),
      'onMessagesUpsert : réponses du bot et fromMe d\'autres chats ignorés, message reçu traité',
    );

    sent.length = 0;
    await bot.sendWelcome(bot.sock);
    assert(
      sent.length === 1 &&
        sent[0].content.text ===
          welcomeText({
            botName: bot.store.botName,
            ownerLabel: bot.ownerLabel(),
            prefix: bot.store.prefix,
            mode: bot.store.mode,
            total: registry.all.length,
          }) &&
        !sent[0].content.image,
      'sendWelcome : texte seul, sans image',
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  /* 6. Fichiers du site et image du menu -------------------------------- */
  section('Site et image');
  for (const rel of ['index.js', 'src/sessions.js', 'src/telegram.js', 'src/web/server.js', 'src/web/public/index.html', 'src/web/public/style.css', 'src/web/public/app.js', 'src/web/public/favicon.svg']) {
    assert(fs.existsSync(path.join(ROOT, rel)), `fichier présent : ${rel}`);
  }
  const menuImage = path.join(config.assetsDir, 'menu.jpg');
  assert(fs.existsSync(menuImage) && fs.statSync(menuImage).size > 20000, 'image du menu présente (assets/menu.jpg)');
  assert(!fs.existsSync(path.join(config.assetsDir, 'menu-bg.jpg')), 'ancienne image d\'arrière-plan supprimée');
  const menuSrc = fs.readFileSync(path.join(ROOT, 'src/bot.js'), 'utf8');
  assert(
    /menu\.jpg/.test(menuSrc) &&
      /fs\.readFileSync\(imagePath\)/.test(menuSrc) &&
      /interactive\.image = image/.test(menuSrc) &&
      /caption: menu/.test(menuSrc) &&
      !/splitText/.test(menuSrc),
    'sendMainMenu : photo + menu entier dans un seul message (repli légende puis texte)',
  );

  const html = fs.readFileSync(path.join(ROOT, 'src/web/public/index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'src/web/public/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/web/public/style.css'), 'utf8');
  assert(!html.includes('Alva Dev') && !/dépôt|github|baileys/i.test(html), 'site : aucune mention du Dev, du dépôt ou de baileys');
  assert(
    !html.includes('linked-items') && !html.includes('owner-') && !html.includes('Appareils liés</h') && !html.includes('session'),
    'site : aucune liste d\'appareils ni bloc propriétaire',
  );
  assert(
    !appJs.includes('/api/session/') && !appJs.includes('linked-items') && !appJs.includes('owner') && !/\bsessions\b/.test(appJs) && !/\btotals\b/.test(appJs),
    'app.js : ne lit plus sessions/totals et ne cible plus /api/session/',
  );
  assert(
    appJs.includes('mx-attempt') && appJs.includes('mx-linked') && appJs.includes('?attempt='),
    'app.js : suit la tentative du visiteur (?attempt=) et mémorise l\'état lié (sessionStorage)',
  );
  assert(
    html.includes('https://whatsapp.com/channel/0029VbCIxciCsU9YqWtYas0g') &&
      html.includes('btn-channel') &&
      html.includes('wa-logo') &&
      html.includes('Suivre la chaîne WhatsApp') &&
      /class="wa-logo"[\s\S]*?<path[\s\S]*?M17\.472/.test(html),
    'site : bouton « Suivre la chaîne WhatsApp » avec le logo WhatsApp et le bon lien',
  );
  assert(css.includes('.btn-channel') && css.includes('.wa-logo'), 'style : styles du bouton chaîne et du logo');
  const htmlNoLink = html.replace(/<a[\s\S]*?<\/a>/g, '').replace(/https:\/\/fonts\.(googleapis|gstatic)\.com/g, '');
  assert(
    !/https?:\/\//.test(htmlNoLink),
    'le site ne charge aucune ressource externe hors polices (le lien chaîne est un <a>)',
  );
  assert(
    html.includes('id="btn-new-pair"') && html.includes('id="view-connected"') && html.includes('id="view-code"'),
    'site : vues formulaire, code et connecté avec « Jumeler un autre numéro »',
  );

  /* Nouveau design : blanc + bleu, barre du haut, BUY FILE / Support, footer. */
  const buyHtml = (html.match(/id="dialog-buy"[\s\S]*?<\/div>/) || [''])[0];
  const supportHtml = (html.match(/id="dialog-support"[\s\S]*?<\/div>/) || [''])[0];
  const navHtml = (html.match(/<nav[\s\S]*?<\/nav>/) || [''])[0];
  assert(
    html.includes('content="#ffffff"') && /--white:\s*#ffffff/i.test(css) && /--blue:\s*#1240d6/i.test(css) && !/#071c24|#0c2a34|#1fa79a/i.test(css),
    'site : thème blanc + bleu (palette claire, plus aucun ancien fond sombre)',
  );
  assert(
    ['Accueil', 'Support', 'CHN', 'BUY FILE'].every((label) => navHtml.includes(`<span>${label}</span>`)) &&
      /class="nav-btn nav-buy"/.test(navHtml) &&
      /href="https:\/\/whatsapp\.com\/channel\//.test(navHtml),
    'site : barre du haut avec Accueil, Support, CHN et 🛒 BUY FILE',
  );
  assert(
    buyHtml.includes('href="https://t.me/Natsu_or_Dentsu"') &&
      buyHtml.includes('t.me/Natsu_or_Dentsu') &&
      buyHtml.includes('href="https://wa.me/242053323191"') &&
      buyHtml.includes('+242 05 332 3191'),
    'site : 🛒 BUY FILE affiche les deux contacts (Telegram t.me/Natsu_or_Dentsu + WhatsApp 242053323191)',
  );
  assert(
    supportHtml.includes('https://wa.me/242053323191') &&
      supportHtml.includes('https://t.me/Natsu_or_Dentsu') &&
      html.includes('data-dialog="support"'),
    'site : fenêtre Support avec WhatsApp, Telegram et le bouton Support',
  );
  assert(
    /class="footer-love"/.test(html) && html.includes('made with') && html.includes("By Alva'sDev") && html.includes('🇨🇬'),
    "site : pied de page « made with ❤️ By Alva'sDev 🇨🇬 »",
  );
  assert(
    html.includes('<dialog') && html.includes('id="dialog"') && html.includes('id="dialog-close"') &&
      appJs.includes("'[data-dialog]'") && appJs.includes('showModal') && appJs.includes("'dialog-buy'") && appJs.includes("'dialog-support'"),
    'app.js : ouvre les fenêtres BUY FILE / Support avec showModal et gère la fermeture',
  );
  assert(
    /\.brand-mark[\s\S]{0,200}?animation:/.test(css) &&
      /\.emblem-mark[\s\S]{0,220}?animation:/.test(css) &&
      /\.emblem-orbit-a[\s\S]{0,80}?animation:/.test(css) &&
      /@keyframes spin/.test(css) &&
      /@keyframes marquee/.test(css) &&
      /prefers-reduced-motion/.test(css),
    'style : logos animés (marque, emblème, orbites, bandeau) et respect de prefers-reduced-motion',
  );
  assert(
    /\.nav\s*\{[\s\S]*?grid-template-columns: repeat\(2/.test(css) && /\.layout\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/.test(css),
    'style : responsive (barre du haut en grille sur mobile, une colonne)',
  );

  /* 7. Communauté : chaînes suivies + groupe rejoint -------------------- */
  section('Chaînes et groupe');
  const { parseChannels, parseInviteCode } = require('../src/config');
  assert(
    parseChannels(undefined, '120363425458450099@newsletter, 42@newsletter').join('|') === '120363425458450099@newsletter|42@newsletter',
    'parseChannels : liste de JID @newsletter (valeur par défaut)',
  );
  assert(parseChannels('', '120363425458450099@newsletter').length === 0, 'parseChannels : chaîne vide → désactivé');
  assert(parseChannels('pas-un-jid, 123@s.whatsapp.net, 55@newsletter').join('|') === '55@newsletter', 'parseChannels : ignore les entrées invalides');
  assert(
    parseInviteCode('https://chat.whatsapp.com/EdSZ4qo8tcw0vb5N5KG6G6?s=cl&p=a&iam=2') === 'EdSZ4qo8tcw0vb5N5KG6G6',
    'parseInviteCode : extrait le code d\'un lien d\'invitation',
  );
  assert(parseInviteCode('EdSZ4qo8tcw0vb5N5KG6G6') === 'EdSZ4qo8tcw0vb5N5KG6G6', 'parseInviteCode : accepte le code seul');
  assert(parseInviteCode('') === '', 'parseInviteCode : vide → désactivé');
  if (!process.env.AUTO_JOIN_CHANNELS) {
    assert(
      (config.autoChannels || []).includes('120363425458450099@newsletter') &&
        (config.autoChannels || []).includes('120363408953987969@newsletter') &&
        (config.autoChannels || []).length === 2,
      'config.autoChannels : les 2 chaînes par défaut',
    );
  }
  if (!process.env.AUTO_JOIN_GROUP) {
    assert(config.autoGroupInvite === 'EdSZ4qo8tcw0vb5N5KG6G6', 'config.autoGroupInvite : groupe par défaut');
  }
  assert(
    config.waChannelUrl === 'https://whatsapp.com/channel/0029VbCIxciCsU9YqWtYas0g',
    'config.waChannelUrl : chaîne officielle',
  );

  const joinTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mobx-join-'));
  const savedChannels = config.autoChannels;
  const savedGroup = config.autoGroupInvite;
  try {
    config.autoChannels = ['120363425458450099@newsletter', '120363408953987969@newsletter'];
    config.autoGroupInvite = 'EdSZ4qo8tcw0vb5N5KG6G6';
    const joinBot = new MobXBot({ logger, dataDir: path.join(joinTmp, 'bot'), ownerNumber: '242060000001' });
    const followed = [];
    const invited = [];
    const fakeSock = {
      user: { id: '242060000001:1@s.whatsapp.net' },
      sendMessage: async () => ({ key: { id: 'W1' } }),
      newsletterFollow: async (jid) => {
        followed.push(jid);
      },
      groupAcceptInvite: async (code) => {
        invited.push(code);
        return '120363000000000000@g.us';
      },
    };
    await joinBot.joinCommunity(fakeSock);
    assert(
      followed.length === 2 && followed[0] === '120363425458450099@newsletter' && followed[1] === '120363408953987969@newsletter',
      'joinCommunity : suit les 2 chaînes',
    );
    assert(invited.length === 1 && invited[0] === 'EdSZ4qo8tcw0vb5N5KG6G6', 'joinCommunity : rejoint le groupe');
    assert(
      joinBot.store.channelJoined('120363425458450099@newsletter') &&
        joinBot.store.channelJoined('120363408953987969@newsletter') &&
        joinBot.store.groupJoined('EdSZ4qo8tcw0vb5N5KG6G6') &&
        fs.existsSync(path.join(joinBot.dataDir, 'community.json')),
      'joinCommunity : état mémorisé dans community.json',
    );

    await joinBot.joinCommunity(fakeSock);
    assert(followed.length === 2 && invited.length === 1, 'joinCommunity : 2e connexion → aucune nouvelle tentative');

    // Échec (hors « déjà membre ») : non mémorisé, retenté plus tard.
    const failBot = new MobXBot({ logger, dataDir: path.join(joinTmp, 'bot-fail'), ownerNumber: '242060000002' });
    let failCalls = 0;
    await failBot.joinCommunity({
      newsletterFollow: async () => {
        failCalls += 1;
        throw new Error('not-authorized');
      },
      groupAcceptInvite: async () => {
        failCalls += 1;
        throw new Error('rate-overlimit');
      },
    });
    assert(
      failCalls === 3 && !failBot.store.channelJoined('120363425458450099@newsletter') && !failBot.store.groupJoined('EdSZ4qo8tcw0vb5N5KG6G6'),
      'joinCommunity : échec non mémorisé (retente à la prochaine connexion)',
    );

    // « conflict » / « already » = déjà membre → mémorisé.
    const alreadyBot = new MobXBot({ logger, dataDir: path.join(joinTmp, 'bot-already'), ownerNumber: '242060000003' });
    config.autoChannels = [];
    config.autoGroupInvite = 'GROUPEGENERIQUE1';
    await alreadyBot.joinCommunity({
      groupAcceptInvite: async () => {
        throw new Error('boom');
      },
    });
    assert(alreadyBot.store.groupJoined('GROUPEGENERIQUE1') === false, 'joinCommunity : échec générique → groupe non marqué');
    config.autoGroupInvite = 'GROUPECONFLIT22';
    await alreadyBot.joinCommunity({
      groupAcceptInvite: async () => {
        throw new Error('conflict');
      },
    });
    assert(alreadyBot.store.groupJoined('GROUPECONFLIT22'), 'joinCommunity : « conflict » (déjà membre) → marqué rejoint');

    // onReady : bienvenue puis communauté.
    const readyBot = new MobXBot({ logger, dataDir: path.join(joinTmp, 'bot-ready'), ownerNumber: '242060000004' });
    let welcomed = 0;
    let community = 0;
    readyBot.sendWelcome = async () => {
      welcomed += 1;
    };
    readyBot.joinCommunity = async () => {
      community += 1;
    };
    await readyBot.onReady(fakeSock);
    assert(welcomed === 1 && community === 1, 'onReady : message de bienvenue puis chaînes/groupe');
  } finally {
    config.autoChannels = savedChannels;
    config.autoGroupInvite = savedGroup;
    fs.rmSync(joinTmp, { recursive: true, force: true });
  }

  /* 8. Bot Telegram (anglais, photo au /start, commandes publiques et admin) */
  section('Telegram');
  const { createTelegram, parseCommand, prettyCode } = require('../src/telegram');
  assert(
    (() => {
      const c = parseCommand('/pair@MobXBot 242 06 123 4567');
      return c && c.name === 'pair' && c.mention === 'mobxbot' && c.args === '242 06 123 4567';
    })(),
    'parseCommand : /pair@bot avec arguments',
  );
  assert(parseCommand('/Help')?.name === 'help', 'parseCommand : insensible à la casse');
  assert(parseCommand('bonjour') === null, 'parseCommand : texte simple → null');
  assert(prettyCode('abcd1234') === 'ABCD-1234', 'prettyCode : ABCD-1234');
  assert(prettyCode('ABCD-1234') === 'ABCD-1234', 'prettyCode : idempotent');

  const tg = createTelegram({ manager: { status: () => ({ attempt: null }) }, logger, token: '' });
  assert((await tg.start()) === false, 'Telegram : sans jeton, start() renvoie false');

  const tgAttempts = new Map();
  const paired = [];
  const adminCalls = [];
  const tgManager = {
    async requestPairing(number) {
      paired.push(number);
      const attempt = { id: `att${paired.length}`, state: 'starting', code: null, connected: false };
      tgAttempts.set(attempt.id, attempt);
      return attempt;
    },
    status(id) {
      if (id === undefined) return { attempt: null, totals: { sessions: 1, connected: 1, max: 5 }, sessions: [] };
      return { attempt: tgAttempts.get(id) || null };
    },
    adminList() {
      return [{ sid: 'aaaa1111', number: '242061234567', connected: true, state: 'connected', botName: 'Mob-X-Ultra' }];
    },
    async adminLogout(number) {
      adminCalls.push(['logout', number]);
      return number === '242061234567' ? { sid: 'aaaa1111', number, removed: true } : null;
    },
    adminStopAll() {
      adminCalls.push(['stop']);
      return 1;
    },
    async adminStartAll() {
      adminCalls.push(['start']);
      return 1;
    },
    async adminBroadcast(text) {
      adminCalls.push(['broadcast', text]);
      return { sent: 1, failed: 0 };
    },
    async adminSendTo(number, text, count) {
      adminCalls.push(['send', number, text, count]);
      return { sent: count, botName: 'Mob-X-Ultra' };
    },
  };
  const tgCalls = [];
  const fakeFetch = async (url, opts) => {
    const method = String(url).split('/').pop();
    let payload = {};
    if (typeof opts.body === 'string') payload = JSON.parse(opts.body);
    else if (opts.body && typeof opts.body.entries === 'function') {
      for (const [key, value] of opts.body.entries()) payload[key] = value instanceof Blob ? `blob:${value.size}` : value;
    }
    tgCalls.push({ method, payload });
    let result = true;
    if (method === 'getMe') result = { id: 1, username: 'MobXTestBot' };
    if (method === 'getUpdates') result = [];
    if (method === 'sendMessage' || method === 'sendPhoto') result = { message_id: tgCalls.length };
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, result }) };
  };
  const tgBot = createTelegram({
    manager: tgManager,
    logger,
    token: '123:TEST',
    apiBase: 'https://tg.test',
    fetchImpl: fakeFetch,
    adminIds: ['90001'],
    usersFile: '',
  });
  const sentTo = (chatId) => tgCalls.filter((c) => c.method === 'sendMessage' && c.payload.chat_id === chatId).map((c) => c.payload.text);
  const photosTo = (chatId) => tgCalls.filter((c) => c.method === 'sendPhoto' && String(c.payload.chat_id) === String(chatId));
  const lastTo = (chatId) => sentTo(chatId).at(-1) || '';
  const tgFrom = (id, extra = {}) => ({ id, is_bot: false, first_name: 'Natsu', ...extra });
  const tgMsg = (chatId, id, text, type = 'private', extra = {}) => ({
    message: { chat: { id: chatId, type }, from: tgFrom(id, extra), text },
  });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    // /start : photo du bot + carte de bienvenue + boutons.
    await tgBot.handleUpdate(tgMsg(10, 10, '/start'));
    const startPhotos = photosTo(10);
    assert(
      startPhotos.length === 1 &&
        /MOB-X-ULTRA/.test(startPhotos[0].payload.caption) &&
        /\/pair/.test(startPhotos[0].payload.caption) &&
        /blob:\d+/.test(String(startPhotos[0].payload.photo)) &&
        /inline_keyboard/.test(String(startPhotos[0].payload.reply_markup)),
      'Telegram : /start → photo du bot + carte de bienvenue avec boutons',
    );

    const startMarkup = String(startPhotos[0]?.payload.reply_markup || '');
    assert(
      /"text":"📢 CHN · @DPLOIEMENT_DUN_BOT2","url":"https:\/\/t\.me\/DPLOIEMENT_DUN_BOT2"/.test(startMarkup),
      'Telegram : bouton « CHN » (@DPLOIEMENT_DUN_BOT2) en bas du menu /start',
    );
    assert(
      /"text":"🛒 BUY FILE","callback_data":"buy"/.test(startMarkup) &&
        startMarkup.indexOf('BUY FILE') < startMarkup.indexOf('DPLOIEMENT_DUN_BOT2'),
      'Telegram : bouton « 🛒 BUY FILE » dans le menu /start (au-dessus de CHN)',
    );

    await tgBot.handleUpdate(tgMsg(10, 10, '/start', 'private', { is_bot: true }));
    assert(photosTo(10).length === 1 && sentTo(10).length === 0 && paired.length === 0, 'Telegram : messages des bots ignorés');

    // D'autres utilisateurs lancent /start : ils recevront /broadcast.
    await tgBot.handleUpdate(tgMsg(20, 20, '/start'));
    await tgBot.handleUpdate(tgMsg(30, 30, '/start'));
    await tgBot.handleUpdate(tgMsg(50, 50, '/start', 'group'));
    assert(
      tgBot.botUsers.join(',') === '10,20,30',
      'Telegram : /start en privé mémorise l\'utilisateur pour /broadcast (pas les groupes)',
    );

    // /help : commandes publiques pour tous, bloc admin seulement pour les admins.
    await tgBot.handleUpdate(tgMsg(10, 10, '/help'));
    assert(
      /\/pair/.test(lastTo(10)) && /\/writedev/.test(lastTo(10)) && /\/runtime/.test(lastTo(10)) && /\/ping/.test(lastTo(10)) && !/\/broadcast/.test(lastTo(10)),
      'Telegram : /help → commandes publiques (sans les commandes admin)',
    );
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/help'));
    assert(
      /\/broadcast/.test(lastTo(90001)) && /\/listpair/.test(lastTo(90001)) && /\/alive/.test(lastTo(90001)) && /\/xbug/.test(lastTo(90001)) && /\/stopbot/.test(lastTo(90001)),
      'Telegram : /help admin → commandes admin listées',
    );

    // /id, /ping, /runtime.
    await tgBot.handleUpdate(tgMsg(10, 10, '/id'));
    assert(/<code>10<\/code>/.test(lastTo(10)), 'Telegram : /id affiche l\'identifiant');
    await tgBot.handleUpdate(tgMsg(10, 10, '/ping'));
    assert(/PONG/.test(lastTo(10)) && /ms/.test(lastTo(10)), 'Telegram : /ping répond Pong');
    await tgBot.handleUpdate(tgMsg(10, 10, '/runtime'));
    assert(/RUNTIME/.test(lastTo(10)) && /Uptime/.test(lastTo(10)) && /1 \/ 5/.test(lastTo(10)), 'Telegram : /runtime → uptime et sessions');

    // /writedev : transmis au développeur (admin) et confirmation.
    await tgBot.handleUpdate(tgMsg(10, 10, '/writedev Bonjour le dev', 'private', { username: 'client' }));
    assert(sentTo(90001).some((t) => /Bonjour le dev/.test(t) && /NEW MESSAGE FOR THE DEVELOPER/.test(t) && /@client/.test(t)), 'Telegram : /writedev transmet au développeur');
    assert(/delivered/i.test(lastTo(10)), 'Telegram : /writedev confirme l\'envoi');
    await tgBot.handleUpdate(tgMsg(10, 10, '/writedev'));
    assert(/Natsu_or_Dentsu/.test(lastTo(10)), 'Telegram : /writedev sans texte donne le lien du développeur');

    // /pair : privé uniquement, numéro validé.
    await tgBot.handleUpdate(tgMsg(20, 10, '/pair 242061234567', 'group'));
    assert(paired.length === 0 && /private/i.test(lastTo(20)), 'Telegram : /pair refusé dans un groupe');
    await tgBot.handleUpdate(tgMsg(10, 10, '/pair 12'));
    assert(paired.length === 0 && /Invalid number/i.test(lastTo(10)), 'Telegram : numéro invalide refusé');
    await tgBot.handleUpdate(tgMsg(10, 10, '/pair +242 06 123 4567'));
    assert(paired.length === 1 && paired[0] === '242061234567' && /Generating a pairing code/i.test(lastTo(10)), 'Telegram : /pair transmet le numéro au gestionnaire');

    tgAttempts.get('att1').state = 'code';
    tgAttempts.get('att1').code = 'wxyz9876';
    await sleep(1500);
    assert(
      sentTo(10).filter((t) => /WXYZ-9876/.test(t)).length === 1 && sentTo(10).some((t) => /PAIRING CODE/.test(t) && /WXYZ-9876/.test(t)),
      'Telegram : code de jumelage envoyé une seule fois (ABCD-1234)',
    );

    tgAttempts.get('att1').connected = true;
    tgAttempts.get('att1').state = 'connected';
    await sleep(1800);
    assert(sentTo(10).some((t) => /Device linked/.test(t)), 'Telegram : confirmation « Device linked »');

    // Annulation : plus aucun message après /cancel.
    await tgBot.handleUpdate(tgMsg(30, 30, '/pair 242069999999'));
    await tgBot.handleUpdate(tgMsg(30, 30, '/cancel'));
    const beforeCancel = sentTo(30).length;
    tgAttempts.get('att2').state = 'code';
    tgAttempts.get('att2').code = 'zzzz1111';
    await sleep(1500);
    assert(sentTo(30).length === beforeCancel && /cancelled/i.test(lastTo(30)), 'Telegram : /cancel arrête le suivi');

    // Commandes admin : refusées aux non-admins, exécutées pour l'admin 90001.
    const callsBefore = adminCalls.length;
    for (const adminCmd of ['/alive', '/listpair', '/delpair 242061234567', '/stopbot', '/startbot', '/xbug bug ici', '/spamnumber 242061234567 2 hi', '/broadcast hello']) {
      await tgBot.handleUpdate(tgMsg(10, 10, adminCmd));
      assert(/Admins only/.test(lastTo(10)), `Telegram : ${adminCmd.split(' ')[0]} refusé à un non-admin`);
    }
    assert(adminCalls.length === callsBefore, 'Telegram : aucune action admin exécutée par un non-admin');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/alive'));
    assert(/BOT ALIVE/.test(lastTo(90001)) && /Operational|Idle|Paused/.test(lastTo(90001)), 'Telegram : /alive → état du bot');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/listpair'));
    assert(/242061234567/.test(lastTo(90001)) && /PAIRED SESSIONS/.test(lastTo(90001)), 'Telegram : /listpair → numéros liés');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/delpair 242061234567'));
    assert(adminCalls.some((c) => c[0] === 'logout' && c[1] === '242061234567') && /UNLINKED/.test(lastTo(90001)), 'Telegram : /delpair déconnecte le numéro');
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/delpair 242069999999'));
    assert(/Not found/.test(lastTo(90001)), 'Telegram : /delpair numéro inconnu → introuvable');
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/delpair all'));
    assert(adminCalls.some((c) => c[0] === 'logout' && c[1] === '242061234567') && /ALL SESSIONS UNLINKED/.test(lastTo(90001)), 'Telegram : /delpair all déconnecte tout');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/stopbot'));
    assert(adminCalls.some((c) => c[0] === 'stop') && /BOT PAUSED/.test(lastTo(90001)), 'Telegram : /stopbot met les sessions en pause');
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/startbot'));
    assert(adminCalls.some((c) => c[0] === 'start') && /RESUMING/.test(lastTo(90001)), 'Telegram : /startbot relance les sessions');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/xbug la commande .sticker ne répond pas'));
    assert(/Bug report sent/.test(lastTo(90001)) && /ticket <code>MX-/.test(lastTo(90001)), 'Telegram : /xbug enregistre un rapport de bug');
    assert(tgBot.bugReports.length === 1 && /\.sticker/.test(tgBot.bugReports[0].text), 'Telegram : /xbug garde le rapport');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/xbug 242069999111 insultes en privé'));
    assert(
      /User report recorded/.test(lastTo(90001)) && /ticket <code>RP-/.test(lastTo(90001)) && /\+242069999111/.test(lastTo(90001)),
      'Telegram : /xbug <numéro> <raison> consigne un signalement',
    );
    assert(
      tgBot.bugReports[0].kind === 'report' &&
        tgBot.bugReports[0].number === '242069999111' &&
        /insultes/.test(tgBot.bugReports[0].reason),
      'Telegram : le signalement garde le numéro et la raison',
    );
    assert(
      !adminCalls.some((c) => c[0] === 'send' && c[1] === '242069999111'),
      'Telegram : /xbug <numéro> ne déclenche aucun envoi WhatsApp automatique',
    );
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/xbug'));
    assert(/BUG REPORT/.test(lastTo(90001)) && /\/xbug 242061234567/.test(lastTo(90001)), 'Telegram : /xbug sans texte → aide (bug ou signalement)');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/spamnumber 242061234567 3 Bonjour 👋'));
    assert(adminCalls.some((c) => c[0] === 'send' && c[1] === '242061234567' && c[2] === 'Bonjour 👋' && c[3] === 3) && /MESSAGE SENT/.test(lastTo(90001)) && /3×/.test(lastTo(90001)), 'Telegram : /spamnumber envoie N fois à un numéro');
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/spamnumber 242061234567 99 trop'));
    assert(/SPAM NUMBER/.test(lastTo(90001)) && /Usage/.test(lastTo(90001)), 'Telegram : /spamnumber refuse plus de 10 envois');

    await tgBot.handleUpdate(tgMsg(90001, 90001, '/broadcast'));
    assert(/Usage/.test(lastTo(90001)) && /\/start/.test(lastTo(90001)), 'Telegram : /broadcast sans texte → aide');
    const beforeBroadcast = Object.fromEntries([10, 20, 30].map((id) => [id, sentTo(id).length]));
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/broadcast Maintenance à 22h'));
    const fresh = (id) => sentTo(id).slice(beforeBroadcast[id]);
    assert(
      [10, 20, 30].every((id) => fresh(id).some((t) => /ANNOUNCEMENT/.test(t) && /Maintenance à 22h/.test(t))),
      'Telegram : /broadcast envoie le message à tous ceux qui ont lancé /start',
    );
    assert(
      /BROADCAST SENT/.test(lastTo(90001)) && /Delivered<\/b> · 3/.test(lastTo(90001)) && /Recipients<\/b> · 3/.test(lastTo(90001)),
      'Telegram : /broadcast confirme le nombre de destinataires',
    );
    assert(!adminCalls.some((c) => c[0] === 'broadcast'), 'Telegram : /broadcast n\'envoie plus sur WhatsApp');

    // Boutons inline : callback_query.
    await tgBot.handleUpdate({ callback_query: { id: 'cb1', data: 'howto', from: { id: 10 }, message: { chat: { id: 10, type: 'private' }, message_id: 5 } } });
    assert(tgCalls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'cb1') && /LINK A WHATSAPP NUMBER/.test(lastTo(10)), 'Telegram : bouton « Link a number » → étapes de jumelage');
    await tgBot.handleUpdate({ callback_query: { id: 'cb3', data: 'buy', from: { id: 10 }, message: { chat: { id: 10, type: 'private' }, message_id: 5 } } });
    const buyMarkup = JSON.stringify(tgCalls.filter((c) => c.method === 'sendMessage' && c.payload.chat_id === 10).at(-1)?.payload.reply_markup || {});
    assert(
      /BUY FILE/.test(lastTo(10)) &&
        /"url":"https:\/\/t\.me\/Natsu_or_Dentsu"/.test(buyMarkup) &&
        /"url":"https:\/\/wa\.me\/242053323191"/.test(buyMarkup),
      'Telegram : bouton BUY FILE → contacts Telegram (t.me/Natsu_or_Dentsu) et WhatsApp (242053323191)',
    );
    await tgBot.handleUpdate({ callback_query: { id: 'cb2', data: 'ping', from: { id: 10 }, message: { chat: { id: 10, type: 'private' }, message_id: 5 } } });
    assert(tgCalls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'cb2' && /Pong/.test(c.payload.text || '')), 'Telegram : bouton « Ping » → popup Pong');
  } finally {
    tgBot.stop();
  }

  // La liste des /start est enregistrée sur disque (survit au redémarrage).
  const tgUsersFile = path.join(os.tmpdir(), `mx-tg-users-${process.pid}.json`);
  fs.rmSync(tgUsersFile, { force: true });
  const tgUsersFetch = async (url) => {
    const method = String(url).split('/').pop();
    const body = method === 'sendPhoto' ? { ok: false, description: 'no photo' } : { ok: true, result: { message_id: 1 } };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const tgUsersOpts = { manager: tgManager, logger, token: '123:TEST', apiBase: 'https://tg.test', fetchImpl: tgUsersFetch, adminIds: ['90001'], usersFile: tgUsersFile };
  const tgStore1 = createTelegram(tgUsersOpts);
  await tgStore1.handleUpdate(tgMsg(77, 77, '/start'));
  assert(
    JSON.parse(fs.readFileSync(tgUsersFile, 'utf8')).users.includes('77'),
    'Telegram : les utilisateurs /start sont enregistrés dans telegram-users.json',
  );
  const tgStore2 = createTelegram(tgUsersOpts);
  assert(tgStore2.botUsers.includes('77'), 'Telegram : la liste des utilisateurs /start survit au redémarrage');
  fs.rmSync(tgUsersFile, { force: true });

  /* 9. API du site : minimale (aucune session exposée) ------------------- */
  section('API du site');
  const http = require('http');
  const { createServer } = require('../src/web/server');
  const apiLogger = { info() {}, warn() {}, error() {}, debug() {} };
  const apiManager = {
    status(attemptId) {
      return { attempt: attemptId === 'abc123' ? { id: 'abc123', state: 'code', code: 'ABCD1234' } : null };
    },
    attemptView(a) {
      return a;
    },
    async requestPairing(number) {
      const error = new Error('Numéro invalide.');
      error.status = 400;
      throw error;
    },
  };
  const api = createServer({ manager: apiManager, logger: apiLogger });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${api.address().port}`;
  try {
    const res = await fetch(`${apiBase}/api/status`);
    const body = await res.json();
    assert(res.status === 200 && body.ok === true && body.status.attempt === null, 'GET /api/status : ok, tentative nulle');
    assert(
      !('sessions' in body.status) && !('totals' in body.status) && !('connected' in body) && !/24206|sid|number/i.test(JSON.stringify(body)),
      'GET /api/status : aucune session, aucun compteur, aucun numéro',
    );
    const res2 = await fetch(`${apiBase}/api/status?attempt=abc123`);
    const body2 = await res2.json();
    assert(body2.status.attempt?.id === 'abc123' && body2.status.attempt.code === 'ABCD1234', 'GET /api/status?attempt= : renvoie la tentative demandée');

    const bad = await fetch(`${apiBase}/api/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ number: 'abc' }),
    });
    assert(bad.status === 400 && (await bad.json()).ok === false, 'POST /api/pair : numéro invalide → 400');

    const owner = await fetch(`${apiBase}/api/session/abcd1234/restart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ number: '242060000001' }),
    });
    assert(owner.status === 404, 'POST /api/session/:sid/restart : route retirée (404)');
    const owner2 = await fetch(`${apiBase}/api/session/abcd1234/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ number: '242060000001', confirm: true }),
    });
    assert(owner2.status === 404, 'POST /api/session/:sid/logout : route retirée (404)');
  } finally {
    await new Promise((resolve) => api.close(resolve));
  }

  console.log(`\n${failures ? '✗' : '✓'} ${checks - failures}/${checks} vérifications réussies.`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error('\n✗ Vérification interrompue :', error.stack || error.message);
  process.exit(1);
});
