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
const crypto = require('crypto');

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
  const registryPublic = registry;
  const { config } = require('../src/config');
  const utils = require('../src/utils');

  const names = registry.list().map((cmd) => cmd.name);
  assert(names.length >= 150, `registre complet chargé (${names.length} commandes)`);
  assert(new Set(names).size === names.length, 'aucun nom en double');
  assert(registry.all.length === names.length, 'all = modules (menu compté une seule fois)');
  const counts = registry.counts();
  const expected = { system: 26, privacy: 41, chat: 11, media: 24, audio: 21, converter: 29, logo: 41, group: 35, ai: 25, personal: 20, game: 6, fun: 10, compliment: 6 };
  assert(Object.keys(counts).length === Object.keys(expected).length, 'aucune rubrique hors menu (toutes dans CATEGORIES)');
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
  // Rangement : chaque commande dans la bonne rubrique + alias conservés.
  assert(registry.get('idch').name === 'idch' && registry.get('idch').category === 'personal' && /newsletter/i.test(registry.get('idch').desc), '.idch : conversion d\'un lien de chaîne en identifiant newsletter (catégorie Personal)');
  assert(registry.get('checkidch').name === 'idch' && registry.get('onwa').name === 'onwa', 'alias checkidch → idch et commande onwa (numéro inscrit sur WhatsApp)');
  assert(registry.get('vv2').name === 'vv' && registry.get('vv').category === 'media', 'alias vv2 → vv (Media)');
  assert(registry.get('groupadd').name === 'add' && registry.get('add').category === 'group', 'alias groupadd → add (Group)');
  assert(registry.get('auto-react').name === 'autoreact' && registry.get('autoreact').category === 'privacy', 'alias auto-react → autoreact (Privacy)');
  const placement = {
    system: ['pair', 'clearsession', 'cleartmp', 'lang', 'debug', 'logs'],
    privacy: ['autoreact', 'mode', 'setprefix', 'mypp', 'block', 'addsudo', 'postch', 'schedulestatus'],
    chat: ['archive', 'chatpin', 'info', 'forward', 'edit', 'markread', 'read', 'unmutechat'],
    media: ['sticker', 'qrcode', 'save', 'vv', 'lyrics', 'tiktok', 'shorturl', 'save'],
    audio: ['bass', '8d', 'nightcore', 'robot'],
    converter: ['ttp', 'brat', 'attp', 'emojimix', 'getpp', 'tgsticker'],
    logo: ['logomaker', 'gfx', 'gfx2', 'neon'],
    group: ['add', 'join', 'listgc', 'kick', 'grouplink', 'welcome', 'goodbye', 'del', 'kickall', 'kickall2', 'approuveall'],
    ai: ['photo', 'ai', 'imagine', 'sora'],
    personal: ['calculate', 'genpass', 'base64', 'aza', 'url', 'usagetip', 'swgcmusic', 'lastseen', 'weather', 'translate', 'idch', 'onwa'],
  };
  for (const [category, list] of Object.entries(placement)) {
    for (const name of list) {
      assert(registry.get(name) && registry.get(name).category === category, `rangement : .${name} dans la rubrique ${category}`);
    }
  }
  assert(registry.get('s').name === 'sticker', 'alias s → sticker');
  assert(registry.get('tt').name === 'tiktok', 'alias tt → tiktok');
  assert(registry.get('calc').name === 'calculate', 'alias calc → calculate');
  assert(registry.get('self').name === 'mode', 'alias self → mode');
  assert(registry.get('prefix').name === 'setprefix', 'alias prefix → setprefix');
  assert(
    fs.existsSync(path.join(ROOT, 'scripts/smoke-commands.js')) &&
      JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts['test:commands'] === 'node scripts/smoke-commands.js',
    'smoke test des commandes WhatsApp (npm run test:commands) présent',
  );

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
  for (const title of ['𝗦𝘆𝘀𝘁𝗲𝗺', '𝗣𝗿𝗶𝘃𝗮𝗰𝘆', '𝗖𝗵𝗮𝘁', '𝗠𝗲𝗱𝗶𝗮', '𝗔𝘂𝗱𝗶𝗼', '𝗖𝗼𝗻𝘃𝗲𝗿𝘁𝗲𝗿', '𝗟𝗼𝗴𝗼', '𝗚𝗿𝗼𝘂𝗽', 'AI', '𝗣𝗲𝗿𝘀𝗼𝗻𝗮𝗹', '𝗚𝗮𝗺𝗲', '𝗔𝗱𝘃𝗲𝗿', '𝗖𝗼𝗺𝗽𝗹𝗶𝗺𝗲𝗻𝘁']) {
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
    ['perm.groupOnly', 'perm.groupAdmin', 'perm.botAdmin', 'err.command', 'lang.current', 'runtime.result', 'botinfo.result', 'uptime.result', 'welcome.body', 'ai.system', 'autostatus.online'].every((key) => {
        const fr = i18n.t('fr', key, fullVars);
        const en = i18n.t('en', key, fullVars);
        return fr !== en && !/[{}]/.test(fr) && !/[{}]/.test(en);
      }),
    'i18n : les messages clés diffèrent en anglais et toutes les variables sont remplacées',
  );
  assert(
    i18n.t('fr', 'perm.owner') === '❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴' && i18n.t('en', 'perm.owner') === '❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴',
    'perm.owner : message « ❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴 » (identique en fr et en)',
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

  /* Traduction automatique FR → EN : les commandes qui écrivent leurs
     réponses en français en dur répondent en anglais quand lang=en. */
  section('Traduction anglaise (localize)');
  const { localize } = require('../src/localize');
  assert(
    localize('🎛️ Mode actuel : *public*', 'en') === '🎛️ Current mode : *public*' &&
      localize('🎛️ Mode actuel : *public*', 'fr') === '🎛️ Mode actuel : *public*',
    'localize : « Mode actuel » traduit en anglais, texte français inchangé en mode fr',
  );
  assert(
    localize('✅ Photo de profil mise à jour.', 'en') === '✅ Profile picture updated.' &&
      localize('📖 Glisse ⬅️ ➡️', 'en') === '📖 Swipe ⬅️ ➡️' &&
      localize('🔓 Groupe ouvert : tout le monde peut écrire.', 'en') === '🔓 Group open: everyone can write.' &&
      localize('🔇 Groupe muet : seuls les administrateurs peuvent écrire.', 'en') === '🔇 Group muted: only admins can write.',
    'localize : réponses en dur des commandes (profil, carrousel, groupe) traduites en anglais',
  );
  assert(
    localize('Aucune cible. Réponds à son message, ou mentionne un membre, ou donne un numéro.', 'en') ===
      'No target. Reply to their message, mention a member, or give a number.' &&
      localize('Seul le propriétaire peut utiliser cette commande.', 'en') === 'Only the owner can use this command.' &&
      localize("Tu dois d'abord me répondre à un message.", 'en') === 'You must first reply to a message.',
    'localize : phrases complètes (permissions, cible, réponse à un message) traduites proprement',
  );
  assert(
    localize('This is already in English, a simple message.', 'en') === 'This is already in English, a simple message.' &&
      localize('Active settings', 'en') === 'Active settings' &&
      localize('Bot online ✅', 'en') === 'Bot online ✅',
    'localize : les textes déjà en anglais ne sont pas abîmés (a, on, mode, message, active…)',
  );
  assert(
    localize('Lien : https://mob-x-ultra.vercel.app/pair — e-mail helpingdentsu@gmail.com', 'en') ===
      'Link : https://mob-x-ultra.vercel.app/pair — email helpingdentsu@gmail.com' &&
      localize('```\nconst mode = "public";\n```', 'en') === '```\nconst mode = "public";\n```',
    'localize : URL, adresses e-mail et blocs de code laissés intacts',
  );
  assert(
    localize('🗂️ *LISTE DES COMMANDES* (295)', 'en') === '🗂️ *COMMAND LIST* (295)' &&
      localize('🌐 Langue actuelle : Français', 'en') === '🌐 Current language : French' &&
      localize('Tape .menu pour le menu complet.', 'en') === 'Type .menu for the full menu.',
    'localize : titres en majuscules et noms de langues traduits',
  );
  const locBot = Object.create(Object.getPrototypeOf(new (require('../src/bot').MobXBot)({ store: {} })));
  locBot.store = { lang: 'en' };
  assert(
    locBot.localizePayload({ text: '✅ Activé' }).text === '✅ Enabled' &&
      locBot.localizePayload({ image: Buffer.from('x'), caption: '📋 Copier le lien' }).caption === '📋 Copy the link' &&
      (() => { locBot.store.lang = 'fr'; return locBot.localizePayload({ text: '✅ Activé' }).text === '✅ Activé'; })(),
    'localize : bot.localizePayload traduit text/caption en mode en et ne touche à rien en mode fr',
  );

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
  assert(targets.length === 1 && targets[0] === '242060000001', 'resolveTargets : un numéro tapé dans le texte prime (citation ignorée)');
  const byMention = utils.resolveTargets({
    argsText: 'kick',
    mentioned: ['242060000002@s.whatsapp.net'],
    quotedParticipant: '127823159287961@lid',
  });
  assert(byMention.length === 1 && byMention[0] === '242060000002', 'resolveTargets : mention sans numéro → la mention, pas la citation');
  const byQuote = utils.resolveTargets({ argsText: 'kick', mentioned: [], quotedParticipant: '242060000003@s.whatsapp.net' });
  assert(byQuote.length === 1 && byQuote[0] === '242060000003', 'resolveTargets : sans numéro ni mention → la personne citée');
  // Cas réel signalé : .add 242053323191 tapé en répondant au message du bot
  // (citation = LID du bot) ajoutait +127823159287961 au lieu de 242053323191.
  const addTargets = utils.resolveTargets({ argsText: '242053323191', mentioned: [], quotedParticipant: '127823159287961@lid' });
  assert(addTargets.length === 1 && addTargets[0] === '242053323191', '.add 242… en réponse : seul le numéro tapé est visé (pas le LID cité)');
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
  const { MobXBot, BOOK_LIMITS } = require('../src/bot');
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
    const menuButtons = (menuMsg?.buttons || []).map((b) => ({ name: b.name, ...JSON.parse(b.buttonParamsJson) }));
    assert(
      menuButtons.length === 2 &&
        menuButtons[0].name === 'cta_url' &&
        menuButtons[0].display_text === '🌐 CONNECT' &&
        menuButtons[0].url === config.pairUrl &&
        config.pairUrl === 'https://mob-x-ultra.vercel.app' &&
        menuButtons[1].name === 'cta_url' &&
        menuButtons[1].display_text === '👨‍💻 DEV' &&
        menuButtons[1].url === config.devWhatsAppUrl &&
        config.devWhatsAppUrl === 'https://wa.me/242053323191',
      '.menu : boutons « 🌐 CONNECT » (site de jumelage) et « 👨‍💻 DEV » (WhatsApp 242053323191) dans le même message',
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

    // Bouton « Copier » : .genpass renvoie un message interactif avec un bouton
    // cta_copy dont la valeur copiée est exactement le mot de passe affiché.
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5COPY1' },
        message: { conversation: '.genpass 20' },
      },
      { selfChat: true },
    );
    const copyMsg = sent[0]?.content?.interactiveMessage;
    const copyBtn = copyMsg?.buttons?.find((b) => b?.name === 'cta_copy');
    let copyParams = null;
    try {
      copyParams = JSON.parse(copyBtn?.buttonParamsJson || '{}');
    } catch {
      copyParams = null;
    }
    const shownPass = (String(copyMsg?.title || '').match(/`([^`]+)`/) || [])[1] || '';
    assert(
      sent.length === 1 &&
        Boolean(copyMsg) &&
        shownPass.length === 20 &&
        copyParams &&
        copyParams.copy_code === shownPass &&
        /copier/i.test(String(copyParams.display_text || '')) &&
        copyMsg.title.includes(shownPass) &&
        copyMsg.contextInfo?.stanzaId === 'BAE5COPY1',
      '.genpass : message interactif avec bouton « Copier » (cta_copy = mot de passe affiché)',
    );

    // Repli : si WhatsApp refuse le bouton, le texte part normalement.
    sent.length = 0;
    bot.sock.sendMessage = async (jid, content, options) => {
      if (content.interactiveMessage) throw new Error('bouton refusé');
      return realSend(jid, content, options);
    };
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5COPY2' },
        message: { conversation: '.genpass 20' },
      },
      { selfChat: true },
    );
    bot.sock.sendMessage = realSend;
    assert(
      sent.length === 1 && typeof sent[0].content.text === 'string' && /Mot de passe/.test(sent[0].content.text),
      'bouton « Copier » refusé : repli sur le texte simple',
    );

    // Commandes : hors « Group », seules la petite liste publique (.menu, .ping,
    // .uptime…) répond à un non-propriétaire ; le reste = « Owner Only ».
    const nonOwner = '242069999999@s.whatsapp.net';
    sent.length = 0;
    await bot.handleMessage({
      key: { remoteJid: nonOwner, fromMe: false, id: 'BAE5LOCK1' },
      message: { conversation: '.genpass 12' },
    });
    const lockText = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length === 1 && lockText === '❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴',
      'commande non publique : répond « Owner Only » à un non-propriétaire',
    );
    sent.length = 0;
    await bot.handleMessage({
      key: { remoteJid: nonOwner, fromMe: false, id: 'BAE5LOCK2' },
      message: { conversation: '.ping' },
    });
    const publicText = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length >= 1 && !/Owner Only/.test(publicText) && /Pong/.test(publicText),
      '.ping reste accessible à tout le monde',
    );
    assert(
      ['menu', 'menu2', 'help', 'ping', 'uptime', 'runtime', 'botinfo', 'infobot', 'list', 'owner', 'pair', 'connect', 'bugreport'].every((n) => registryPublic.isPublic(registryPublic.get(n))) &&
        !registryPublic.isPublic(registryPublic.get('genpass')) &&
        !registryPublic.isPublic(registryPublic.get('sticker')) &&
        registryPublic.counts().group === 35,
      'liste publique : menu, ping, uptime… seulement (commandes Group inchangées)',
    );

    // Vue unique : le média reçu est gardé ; .vv répondi à la photo réussit
    // même quand la citation WhatsApp arrive vide (seul le stanzaId) ou que
    // la citation perd sa clé média.
    const { lib: waLib } = require('../src/baileys');
    const realDownload = waLib.downloadMediaMessage;
    const realIsVO = waLib.isViewOnceMessage;
    const viewOnceRaw = { viewOnceMessageV2: { message: { imageMessage: { viewOnce: true, mediaKey: 'k', mimetype: 'image/jpeg', url: 'x' } } } };
    waLib.downloadMediaMessage = async () => Buffer.from('PHOTO-VUE-UNIQUE');
    waLib.isViewOnceMessage = (c) => Boolean(c && (c.viewOnceMessageV2 || c.viewOnceMessage || c.imageMessage?.viewOnce));
    const viewOnceMessage = (id) => ({
      key: { remoteJid: '242061112233@s.whatsapp.net', fromMe: false, id, participant: '242061112233@s.whatsapp.net' },
      message: JSON.parse(JSON.stringify(viewOnceRaw)),
    });
    await bot.onMessagesUpsert({ type: 'notify', messages: [viewOnceMessage('VO-MSG-1')] });
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5VVEMPTY' },
        // citation vide : WhatsApp n'a envoyé que stanzaId (pas de quotedMessage)
        message: { extendedTextMessage: { text: '.vv', contextInfo: { stanzaId: 'VO-MSG-1', participant: '242061112233@s.whatsapp.net' } } },
      },
      { selfChat: true },
    );
    assert(
      sent.length === 1 && Buffer.isBuffer(sent[0].content.image) && sent[0].content.image.toString() === 'PHOTO-VUE-UNIQUE',
      '.vv : citation vide (stanzaId seul) → photo retrouvée dans le cache',
    );
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5VVQUOTE' },
        message: {
          extendedTextMessage: {
            text: '.vv',
            contextInfo: { stanzaId: 'VO-AUTRE', participant: '242061112233@s.whatsapp.net', quotedMessage: JSON.parse(JSON.stringify(viewOnceRaw)) },
          },
        },
      },
      { selfChat: true },
    );
    assert(
      sent.length === 1 && Buffer.isBuffer(sent[0].content.image) && sent[0].content.image.toString() === 'PHOTO-VUE-UNIQUE',
      '.vv : citation avec média → photo envoyée en clair',
    );
    // Citation vidée par WhatsApp (aucune mediaKey) et rien en cache : message
    // clair, sans erreur technique « Cannot derive from empty media key ».
    let reuploadAsked = 0;
    bot.sock.updateMediaMessage = async () => {
      reuploadAsked += 1;
      return { key: { id: 'VO-RETRY' }, message: { imageMessage: { viewOnce: true, mediaKey: 'k', url: 'x' } } };
    };
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5VVSANS' },
        message: {
          extendedTextMessage: {
            text: '.vv',
            contextInfo: {
              stanzaId: 'VO-SANS-CLE',
              participant: '242061112233@s.whatsapp.net',
              quotedMessage: { imageMessage: { viewOnce: true, mimetype: 'image/jpeg' } },
            },
          },
        },
      },
      { selfChat: true },
    );
    const noKeyText = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length === 1 && /vue unique non gardée/i.test(noKeyText) && !/empty media key/i.test(noKeyText) && reuploadAsked === 0,
      '.vv : citation vidée (sans mediaKey) → message clair, pas de renvoi inutile',
    );
    // Citation avec mediaKey mais téléchargement direct impossible (url expirée) :
    // la demande de renvoi (updateMediaMessage) est tentée puis la photo part.
    waLib.downloadMediaMessage = async (wa) => {
      if (wa.message?.imageMessage && !wa.message.imageMessage.url) throw new Error('No valid media URL');
      return Buffer.from('PHOTO-VUE-UNIQUE');
    };
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5VVRETRY' },
        message: {
          extendedTextMessage: {
            text: '.vv',
            contextInfo: {
              stanzaId: 'VO-SANS-URL',
              participant: '242061112233@s.whatsapp.net',
              quotedMessage: { imageMessage: { viewOnce: true, mediaKey: 'k', mimetype: 'image/jpeg' } },
            },
          },
        },
      },
      { selfChat: true },
    );
    assert(
      sent.length === 1 &&
        Buffer.isBuffer(sent[0].content.image) &&
        sent[0].content.image.toString() === 'PHOTO-VUE-UNIQUE' &&
        reuploadAsked === 1,
      '.vv : citation avec mediaKey mais sans url → renvoi demandé puis photo',
    );
    // .pair suit la langue du bot (.lang en → texte anglais).
    sent.length = 0;
    await bot.handleMessage(
      { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5PAIREN' }, message: { conversation: '.lang en' } },
      { selfChat: true },
    );
    sent.length = 0;
    await bot.handleMessage(
      { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5PAIREN2' }, message: { conversation: '.pair' } },
      { selfChat: true },
    );
    const pairTitle = sent[0]?.content?.interactiveMessage?.title || '';
    assert(
      /Link your number/.test(pairTitle) && !/Jumelle/.test(pairTitle),
      '.pair suit la langue du bot (.lang en → « Link your number… »)',
    );
    sent.length = 0;
    await bot.handleMessage(
      { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5PAIRFR' }, message: { conversation: '.lang fr' } },
      { selfChat: true },
    );
    waLib.downloadMediaMessage = realDownload;
    waLib.isViewOnceMessage = realIsVO;
    delete bot.sock.updateMediaMessage;

    // La citation d'un message TEXTE est dans extendedTextMessage.contextInfo :
    // .del doit retrouver le message cité et le supprimer.
    sent.length = 0;
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5DEL1' },
        message: {
          extendedTextMessage: {
            text: '.del',
            contextInfo: { stanzaId: 'MSG-A-SUPPRIMER', participant: '242061112233@s.whatsapp.net', quotedMessage: { conversation: 'message à supprimer' } },
          },
        },
      },
      { selfChat: true },
    );
    assert(
      sent.length >= 1 && sent[0].content.delete?.id === 'MSG-A-SUPPRIMER',
      'citation texte lue dans extendedTextMessage.contextInfo (.del supprime le message cité)',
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

  /* 5f. .menu2 (livre), .tagall, permissions de groupe, stabilité ------ */
  section('Menu livre (.menu2), .tagall, permissions et stabilité');
  {
    bot.sock.sendMessage = realSend;
    assert(fs.existsSync(path.join(config.assetsDir, 'menu.jpg')), 'photo du bot (assets/menu.jpg) présente pour .menu2 et .tagall');

    // ── .menu2 : carrousel de pages (glissement manuel, aucun bouton ◀️/▶️) ──
    const relayed = [];
    const relayTo = async (jid, message, options) => {
      relayed.push({ jid, message, options });
      return options?.messageId || 'RELAYED';
    };
    bot.sock.relayMessage = relayTo;
    bot.sock.waUploadToServer = async () => ({});
    const bLib = require('../src/baileys').lib;
    const realPrepare = bLib.prepareWAMessageMedia;
    bLib.prepareWAMessageMedia = async () => ({ imageMessage: { mimetype: 'image/jpeg', fileLength: 1234 } });
    sent.length = 0;
    await bot.handleMessage(
      { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5BOOK1' }, message: { conversation: '.menu2' } },
      { selfChat: true },
    );
    bLib.prepareWAMessageMedia = realPrepare;
    const carousel = relayed[0]?.message?.interactiveMessage;
    const cards = carousel?.carouselMessage?.cards || [];
    const cardsText = cards.map((c) => c.body?.text || '');
    const firstCard = cards[0] || {};
    const firstText = cardsText[0] || '';
    assert(
      relayed.length === 1 &&
        sent.length === 0 &&
        Boolean(carousel) &&
        cards.length >= 2 && cards.length <= 10 &&
        carousel.carouselMessage?.messageVersion === 1 &&
        carousel.body?.text === '📖 Glisse ⬅️ ➡️' &&
        (relayed[0].options?.additionalNodes || []).some((n) => n.tag === 'biz' && (n.content || []).some((c) => c.tag === 'interactive' && c.attrs?.type === 'native_flow')) &&
        firstCard.header?.hasMediaAttachment === true &&
        firstCard.header?.imageMessage?.mimetype === 'image/jpeg' &&
        cards.every((c) => c.header?.imageMessage?.mimetype === 'image/jpeg') &&
        /M O B - X - U L T R A/.test(firstText) &&
        new RegExp(`Page : 1/${cards.length}`).test(firstText) &&
        /╭──⫷⫸ 𝗦𝘆𝘀𝘁𝗲𝗺 ⫷⫸──╮/.test(firstText) &&
        firstText.trimEnd().endsWith('╰────────────────╯'),
      '.menu2 : carrousel interactif (1 message à faire glisser) — 2 à 10 cartes, photo du bot en en-tête, texte de chaque page',
    );
    const cardButtons = (cards[0]?.nativeFlowMessage?.buttons || []).map((b) => ({ name: b.name, params: JSON.parse(b.buttonParamsJson) }));
    assert(
      cards.every((c) => c.nativeFlowMessage && (c.nativeFlowMessage.buttons || []).length === 2) &&
        cardButtons[0]?.name === 'quick_reply' && cardButtons[0]?.params?.display_text === '📃 MENU' && cardButtons[0]?.params?.id === 'menu2:menu' &&
        cardButtons[1]?.name === 'cta_url' && cardButtons[1]?.params?.display_text === '📣 CHN' && cardButtons[1]?.params?.url === config.waChannelUrl &&
        cards.every((c) => JSON.stringify(c.nativeFlowMessage.buttons) === JSON.stringify(cards[0].nativeFlowMessage.buttons)) &&
        cards.every((c) => !c.footer && Object.keys(c).sort().join(',') === 'body,header,nativeFlowMessage') &&
        cards.every((c) => (c.body?.text || '').length <= BOOK_LIMITS.maxChars && (c.body?.text || '').split('\n').length <= BOOK_LIMITS.maxLines) &&
        new Set(cardsText.map((t) => t.split('\n').length)).size === 1 &&
        !cardsText.join('\n').includes('menu2:') &&
        !/https?:\/\//i.test(cardsText.join('\n')) && !/https?:\/\//i.test(carousel?.footer?.text || '') && !/https?:\/\//i.test(carousel?.body?.text || ''),
      '.menu2 : chaque carte garde nativeFlowMessage avec les boutons 📃 MENU (menu simple) et 📣 CHN (chaîne) ; ni footer ni URL dans le texte ; cartes courtes et de même hauteur (pas d\'espace vide)',
    );
    assert(
      !String(cards[0].footer?.text || '').trim() &&
        !cardsText.join('\n').includes('Mob-X-Ultra · ') &&
        (relayed[0].message?.interactiveMessage ? !JSON.stringify(relayed[0].message.interactiveMessage).includes('Mob-X-Ultra · ') : true),
      '.menu2 : aucune signature « Mob-X-Ultra · 1/5 » sur les cartes ni dans le carrousel',
    );

    // Cartes équilibrées couvrant toutes les rubriques, dans l'ordre.
    const pages = bot.bookPages();
    const sectionOrder = registry.sectionsOf(bot.store.prefix).map((sec) => sec.key);
    const seenOrder = [...new Set(pages.flatMap((pg) => pg.sections.map((sec) => sec.key)))];
    const counts = pages.map((pg) => pg.items.length);
    assert(
      pages.length === cards.length &&
        JSON.stringify(seenOrder) === JSON.stringify(sectionOrder) &&
        counts.slice(0, -1).every((n) => n === counts[0]) && counts[counts.length - 1] <= counts[0] &&
        pages.every((pg, i) => pg.text.includes(`Page : ${i + 1}/${pages.length}`) && pg.text.includes('╭──⫷⫸ ') && pg.text.trimEnd().endsWith('╰────────────────╯')) &&
        pages.every((pg) => pg.sections.every((sec) => sec.items.length > 0 && pg.text.includes('╭──⫷⫸ ' + sec.title + ' ⫷⫸──╮') && sec.items.every((it) => pg.text.includes('│☇ ' + it)))) &&
        JSON.stringify(cardsText) === JSON.stringify(pages.map((pg) => pg.text)),
      '.menu2 : commandes réparties à parts égales sur les cartes, rubriques dans l\'ordre, chaque rubrique encadrée',
    );
    const allCards = cardsText.join('\n');
    const absentBook = registry.list().filter((cmd) => !allCards.includes(`│☇ .${cmd.menuLabel || cmd.name}`)).map((cmd) => cmd.name);
    assert(absentBook.length === 0, '.menu2 : toutes les commandes figurent dans le carrousel', absentBook.slice(0, 8).join(', '));
    const menuBodyNow = registry.getMainMenu(ctx);
    assert(['𝗔𝘂𝗱𝗶𝗼', '𝗖𝗼𝗻𝘃𝗲𝗿𝘁𝗲𝗿', '𝗟𝗼𝗴𝗼'].every((t) => menuBodyNow.includes(`╭──⫷⫸ ${t} ⫷⫸──╮`)), '.menu : les nouveaux modules AUDIO, CONVERTER et LOGO sont visibles');

    // Clic sur 📍 PING : réponse Pong. Les anciens ids ◀️/▶️ ne font plus rien.
    sent.length = 0;
    const clickMsg = (id, label) => ({
      key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: `BTN-${id}`, participant: '242060000001@s.whatsapp.net' },
      message: {
        interactiveResponseMessage: {
          body: { text: label },
          nativeFlowResponseMessage: { name: 'menu_click', paramsJson: JSON.stringify({ id }) },
        },
      },
    });
    await bot.onMessagesUpsert({ type: 'notify', messages: [clickMsg('menu2:ping', '📍 PING')] });
    const pingReply = sent.map((m) => m.content.text || '').join('\n');
    assert(sent.length === 1 && /Pong/.test(pingReply), '.menu2 : clic 📍 PING → réponse Pong');
    sent.length = 0;
    await bot.onMessagesUpsert({ type: 'notify', messages: [clickMsg('menu2:next', '▶️')] });
    assert(
      sent.length === 0 && (await bot.onButtonReply({ key: { remoteJid: '242060000001@s.whatsapp.net' } }, { id: 'menu2:prev' })) === false,
      '.menu2 : plus aucun changement de page par bouton (◀️ ▶️ ignorés)',
    );

    // Clic sur 📃 MENU : le menu simple (même contenu que .menu) est envoyé.
    sent.length = 0;
    await bot.onMessagesUpsert({ type: 'notify', messages: [clickMsg('menu2:menu', '📃 MENU')] });
    const simpleMenuMsg = sent[0]?.content?.interactiveMessage;
    assert(
      sent.length === 1 && Boolean(simpleMenuMsg) && /M O B - X - U L T R A/.test(simpleMenuMsg.title || '') &&
        simpleMenuMsg.buttons?.length === 2 && simpleMenuMsg.buttons.some((b) => /CONNECT/.test(b.buttonParamsJson)) &&
        simpleMenuMsg.buttons.some((b) => /DEV/.test(b.buttonParamsJson)) && /𝗦𝘆𝘀𝘁𝗲𝗺/.test(simpleMenuMsg.title || ''),
      '.menu2 : clic 📃 MENU → envoie le menu simple (photo + boutons CONNECT et DEV)',
    );

    // Repli : si WhatsApp refuse le carrousel, le menu simple part (photo + CONNECT / DEV).
    relayed.length = 0;
    sent.length = 0;
    bot.sock.relayMessage = async () => { throw new Error('carrousel refusé'); };
    await bot.handleMessage(
      { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5BOOK2' }, message: { conversation: '.menu2' } },
      { selfChat: true },
    );
    const fallbackMenu = sent[0]?.content?.interactiveMessage;
    assert(
      sent.length === 1 && Boolean(fallbackMenu) && /M O B - X - U L T R A/.test(fallbackMenu.title || '') && fallbackMenu.buttons?.length === 2,
      '.menu2 : carrousel refusé → repli sur le menu simple (photo + boutons 🌐 CONNECT et 👨‍💻 DEV)',
    );
    bot.sock.relayMessage = relayTo;
    bot.sock.sendMessage = realSend;

    // ── .tagall : photo du bot + légende encadrée (modèle de la capture) ──
    const groupJid = '120363000000222222@g.us';
    const adminJid = '242060000002@s.whatsapp.net';
    const memberJid = '242060000003@s.whatsapp.net';
    const otherJid = '242060000004@s.whatsapp.net';
    const groupMeta = {
      id: groupJid,
      subject: 'Groupe Test',
      desc: 'Groupe de test',
      owner: adminJid,
      participants: [
        { id: adminJid, admin: 'superadmin' },
        { id: memberJid, admin: null },
        { id: otherJid, admin: null },
      ],
    };
    bot.sock.groupMetadata = async () => groupMeta;
    const participantUpdates = [];
    bot.sock.groupParticipantsUpdate = async (jid, targets, action) => {
      participantUpdates.push({ jid, targets, action });
      return targets.map((t) => ({ jid: t, status: '200' }));
    };
    const groupMsg = (id, from, text) => ({
      key: { remoteJid: groupJid, fromMe: from === '242060000001', id, participant: from },
      message: { conversation: text },
    });

    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5TAGALL', memberJid, '.tagall Alerte générale'));
    const tagMsg = sent[0]?.content || {};
    const tagText = tagMsg.caption || '';
    assert(
      sent.length === 1 &&
        Boolean(tagMsg.image) &&
        Buffer.isBuffer(tagMsg.image) &&
        /╭──────────────✿\n│ ✦ TAG ALL ✦\n│\n╰──────────────✿/.test(tagText) &&
        /❖ Alerte générale/.test(tagText) &&
        /❖ 1\. @242060000002/.test(tagText) && /❖ 2\. @242060000003/.test(tagText) && /❖ 3\. @242060000004/.test(tagText) &&
        tagText.trimEnd().endsWith('🍃') &&
        [adminJid, memberJid, otherJid].every((j) => (tagMsg.mentions || []).includes(j)),
      '.tagall : photo du bot + légende (╭──✿ ✦ TAG ALL ✦ ╰──✿ / ❖ 1. @membre / 🍃), tous mentionnés, même par un non-admin',
    );
    assert(sent[0].jid === groupJid, '.tagall : envoyé dans le groupe');

    // ── permissions de groupe ──
    // 1) non-admin sur une commande admin (.kick) → « ✗ First Ask Access Admin » (en) / traduction (fr).
    bot.store.lang = 'en';
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5KICK1', memberJid, '.kick 242060000004'));
    const kickEn = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length === 1 && kickEn.includes('✗ First Ask Access Admin') && participantUpdates.length === 0,
      'permissions : un non-admin reçoit « ✗ First Ask Access Admin » sur .kick (aucune action)',
    );
    bot.store.lang = 'fr';
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5KICK2', memberJid, '.kick 242060000004'));
    const kickFr = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length === 1 && kickFr === i18n.t('fr', 'perm.groupAdmin') && kickFr !== i18n.t('en', 'perm.groupAdmin') && participantUpdates.length === 0,
      'permissions : message traduit en français quand .lang fr (et différent en anglais)',
    );

    // 2) le propriétaire connecté (numéro jumelé) n'est PAS admin du groupe mais peut tout faire.
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5KICK3', '242060000001@s.whatsapp.net', '.kick 242060000004'));
    const kickOwner = sent.map((m) => m.content.text || '').join('\n');
    assert(
      sent.length >= 1 && !/Access Admin|accès admin/.test(kickOwner) && participantUpdates.length === 1 && participantUpdates[0].action === 'remove' && participantUpdates[0].targets.includes(otherJid),
      'permissions : le propriétaire (numéro jumelé) exécute .kick sans être admin du groupe',
    );

    // 3) commandes de groupe sans droits admin : .del, .grouplink, .purge, .tagall marchent pour un simple membre.
    assert(
      !registry.get('del').adminOnly && !registry.get('del').botAdminOnly &&
        !registry.get('grouplink').adminOnly && !registry.get('purge').adminOnly &&
        !registry.get('tagall').adminOnly,
      'permissions : .del, .grouplink, .purge et .tagall ne demandent pas les droits admin',
    );
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5PURGE', memberJid, '.purge'));
    const purgeReply = sent.map((m) => m.content.text || '').join('\n');
    assert(sent.length === 1 && /réinitialisés/i.test(purgeReply) && !/Access Admin|accès admin/.test(purgeReply), 'permissions : .purge accessible à un membre non-admin');

    // 4) .groupstatus : non-admin refusé avec le message demandé ; le propriétaire passe.
    bot.sock.groupUpdateDescription = async (jid, text) => { bot.sock.lastDesc = text; return {}; };
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5DESC1', memberJid, '.groupstatus Nouvelle description'));
    assert(sent.length === 1 && sent[0].content.text === i18n.t('fr', 'perm.groupAdmin') && !bot.sock.lastDesc, '.groupstatus : non-admin → message « Demande d\'abord l\'accès admin »');
    sent.length = 0;
    await bot.handleMessage(groupMsg('BAE5DESC2', '242060000001@s.whatsapp.net', '.groupstatus Nouvelle description'));
    assert(bot.sock.lastDesc === 'Nouvelle description' && sent.length >= 1 && /mise à jour/.test(sent.map((m) => m.content.text || '').join('\n')), '.groupstatus : le propriétaire (jumelé) change la description sans être admin');

    // 5) les commandes qui exigent vraiment l'admin du bot gardent leur vérification.
    assert(
      registry.get('kick').adminOnly && registry.get('kick').botAdminOnly &&
        registry.get('add').adminOnly && registry.get('promote').adminOnly && registry.get('close').adminOnly &&
        registry.get('resetlink').adminOnly && registry.get('kickall').adminOnly,
      'permissions : add / kick / promote / demote / close / resetlink / kickall gardent adminOnly + botAdminOnly',
    );

    // ── stabilité : coupure pendant « starting » avec session jumelée → reconnexion auto ──
    const { MobXBot: BotClass } = require('../src/bot');
    const stab = new BotClass({ logger, dataDir: path.join(tmp, 'bot-stab'), ownerNumber: '242060000001' });
    stab.credsRegistered = () => true;
    let reconnects = 0;
    stab.scheduleReconnect = () => { reconnects += 1; };
    stab.setPair({ state: 'starting', error: null });
    await stab.onConnectionUpdate({ connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } }, stab.sock);
    assert(reconnects === 1 && stab.pair.state !== 'error', 'stabilité : coupure pendant « starting » avec session jumelée → reconnexion (pas d\'état error)');

    reconnects = 0;
    stab.setPair({ state: 'code', code: 'ABCD1234', error: null });
    await stab.onConnectionUpdate({ connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } }, stab.sock);
    assert(reconnects === 1 && stab.pair.state !== 'error', 'stabilité : coupure pendant « code » avec session jumelée → reconnexion');

    reconnects = 0;
    stab.credsRegistered = () => false;
    stab.setPair({ state: 'code', code: 'ABCD1234', error: null });
    await stab.onConnectionUpdate({ connection: 'close', lastDisconnect: { error: { message: 'Connection Failure' } } }, stab.sock);
    assert(reconnects === 0 && stab.pair.state === 'error', 'stabilité : session NON jumelée → message d\'erreur clair (pas de boucle)');

    // loggedOut (401) : session effacée, pas de reconnexion.
    reconnects = 0;
    stab.credsRegistered = () => true;
    stab.clearSession = () => { stab.cleared = true; };
    await stab.onConnectionUpdate({ connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } }, stab.sock);
    assert(reconnects === 0 && stab.cleared === true && stab.pair.state === 'idle', 'stabilité : loggedOut (401) → session effacée, pas de reconnexion');

    // Watchdog : session jumelée non connectée (sans timer, socket ni pause) → relancée.
    let dog = 0;
    stab.scheduleReconnect = () => { dog += 1; };
    stab.clearSession = () => {};
    stab.credsRegistered = () => true;
    stab.paused = false;
    stab.connected = false;
    stab.connecting = false;
    stab.pairBusy = false;
    stab.reconnectTimer = null;
    stab.sock = null;
    stab.setPair({ state: 'connected', error: null });
    assert(stab.watchdogTick() === true && dog === 1 && stab.pair.state === 'starting', 'stabilité : watchdog → session jumelée non connectée relancée automatiquement');
    // Rien à faire si déjà connecté, en pause, ou en cours de reconnexion.
    dog = 0;
    stab.reconnectTimer = {};
    assert(stab.watchdogTick() === false && dog === 0, 'stabilité : watchdog silencieux quand une reconnexion est déjà prévue');
    stab.reconnectTimer = null;
    stab.connected = true;
    assert(stab.watchdogTick() === false && dog === 0, 'stabilité : watchdog silencieux quand la session est connectée');
    stab.connected = false;
    stab.paused = true;
    assert(stab.watchdogTick() === false && dog === 0, 'stabilité : watchdog silencieux quand la session est en pause (/stopbot)');
    stab.paused = false;
    stab.credsRegistered = () => false;
    assert(stab.watchdogTick() === false && dog === 0, 'stabilité : watchdog silencieux sans session jumelée');
    stab.credsRegistered = () => true;

    // startWatchdog / pause() : la surveillance tourne puis s'arrête proprement.
    stab.startWatchdog();
    assert(Boolean(stab.watchdogTimer), 'stabilité : surveillance (watchdog) démarrée');
    stab.sock = { end() {} };
    stab.pause('test');
    assert(stab.watchdogTimer === null && stab.paused === true, 'stabilité : pause() (/stopbot) arrête la surveillance et la reconnexion');

    bot.store.lang = 'fr';
    bot.sock.sendMessage = realSend;
  }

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
  const waFloatHtml = (html.match(/<a\s+class="wa-float"[\s\S]*?<\/a>/) || [''])[0];
  assert(
    waFloatHtml.includes('id="wa-float"') &&
      waFloatHtml.includes('href="https://whatsapp.com/channel/0029VbCIxciCsU9YqWtYas0g"') &&
      waFloatHtml.includes('target="_blank"') &&
      waFloatHtml.includes('rel="noopener noreferrer"') &&
      waFloatHtml.includes('data-i18n-aria="hero.channel"') &&
      waFloatHtml.includes('data-i18n-title="hero.channel"') &&
      /class="wa-logo"[\s\S]*?<path[\s\S]*?M17\.472/.test(waFloatHtml) &&
      !html.includes('btn-channel') &&
      !html.includes('intro-actions') &&
      html.indexOf('id="wa-float"') > html.indexOf('<footer'),
    'site : chaîne WhatsApp en bouton rond flottant (#wa-float, vrai logo WhatsApp, lien dans un nouvel onglet) et plus de bouton dans l\'accueil',
  );
  assert(
    /\.wa-float\s*\{[\s\S]{0,600}?position:\s*fixed/.test(css) &&
      /\.wa-float\s*\{[\s\S]{0,900}?border-radius:\s*50%/.test(css) &&
      /\.wa-float\s*\{[\s\S]{0,900}?background:\s*#25d366/.test(css) &&
      /\.wa-float\s*\{[\s\S]{0,900}?right:/.test(css) &&
      /\.wa-float\s*\{[\s\S]{0,900}?bottom:/.test(css) &&
      !css.includes('.btn-channel'),
    'style : bouton rond flottant vert WhatsApp en bas à droite (fixed, border-radius 50%, #25d366)',
  );
  const buyBottomHtml = (html.match(/<button[^>]*id="buy-bottom"[\s\S]*?<\/button>/) || [''])[0];
  assert(
    buyBottomHtml.includes('data-dialog="buy"') &&
      buyBottomHtml.includes('BUY FILE') &&
      buyBottomHtml.includes('class="cart-ico"') &&
      html.indexOf('id="view-connected"') < html.indexOf('id="buy-bottom"') &&
      html.indexOf('class="ribbon"') < html.indexOf('id="buy-bottom"') &&
      html.indexOf('id="buy-bottom"') < html.indexOf('<footer') &&
      /\.buy-bottom\s*\{[\s\S]{0,300}?border:\s*1\.5px solid var\(--blue\)/.test(css) &&
      /\.cart-ico\s*\{/.test(css),
    'site : BUY FILE (#buy-bottom) en bas juste après la zone de jumelage (sous le ruban) et ouvre la fenêtre BUY FILE',
  );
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
    html.includes('content="#e3e6ed"') && /--white:\s*#ffffff/i.test(css) && /--blue:\s*#1240d6/i.test(css) && !/#071c24|#0c2a34|#1fa79a/i.test(css),
    'site : thème blanc + bleu (palette claire, plus aucun ancien fond sombre)',
  );
  assert(
    ['nav.home|Accueil', 'nav.support|Support', 'nav.chn|CHN', 'nav.buy|BUY FILE'].every((pair) => {
      const [key, label] = pair.split('|');
      return navHtml.includes(`data-i18n="${key}">${label}</span>`);
    }) &&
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
    /\.menu-toggle\s*\{/.test(css) &&
      /\.nav\s*\{[\s\S]*?position:\s*absolute/.test(css) &&
      /\.nav\s*\{[\s\S]*?flex-direction:\s*column/.test(css) &&
      !/grid-template-columns: repeat\(2/.test(css) &&
      /\.layout\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/.test(css),
    'style : menu ☰ déroulant (panneau absolu en colonne) et mise en page une colonne sur mobile',
  );

  /* Demande utilisateur : boutons cachés derrière ☰, fond moins blanc, connexion obligatoire. */
  assert(
    /<button[^>]*id="menu-toggle"[\s\S]{0,400}?aria-controls="nav-panel"/.test(html) &&
      /<nav class="nav" id="nav-panel"[^>]*\bhidden\b/.test(html) &&
      html.indexOf('id="menu-toggle"') < html.indexOf('id="nav-panel"'),
    'site : les boutons (Support, CHN, BUY FILE) sont cachés derrière le bouton ☰ (menu replié au départ)',
  );
  assert(
    appJs.includes("menuToggle.addEventListener('click'") &&
      appJs.includes('navPanel.hidden = !open') &&
      appJs.includes("setAttribute('aria-expanded'") &&
      appJs.includes("event.key === 'Escape'"),
    'app.js : ☰ ouvre/ferme le panneau (aria-expanded, clic extérieur, Échap)',
  );
  // Site « blanc assombri » : fond gris clair (#e3e6ed = blanc + un peu de noir),
  // lignes noires floutées plus marquées, cartes restées blanches (#ffffff).
  const bgHex = (css.match(/--bg:\s*#([0-9a-f]{6})/i) || [])[1] || '';
  const bgRgb = bgHex ? [0, 2, 4].map((i) => parseInt(bgHex.slice(i, i + 2), 16)) : [0, 0, 0];
  assert(
    bgHex &&
      bgRgb.every((c) => c >= 214 && c <= 240) &&
      bgRgb[0] >= bgRgb[2] - 12 &&
      /--white:\s*#ffffff/i.test(css) &&
      /body\s*\{[\s\S]*?background-color:\s*var\(--bg\)/.test(css) &&
      /body::before\s*\{[\s\S]*?opacity:\s*0\.(3[5-9]|4\d?)/.test(css) &&
      /body::before\s*\{[\s\S]*?pointer-events:\s*none/.test(css) &&
      /\.page\s*\{[\s\S]*?z-index:\s*1/.test(css) &&
      /\.console\s*\{[\s\S]*?background:\s*var\(--white\)/.test(css) &&
      /\.topbar\s*\{[\s\S]*?background:\s*rgba\(226,\s*229,\s*236/.test(css),
    'style : fond gris clair (--bg #e3e6ed, blanc + un peu de noir), lignes noires floutées plus marquées, cartes blanches conservées',
  );
  assert(
    /\.code\s*\{[\s\S]*?background:\s*linear-gradient\(180deg,\s*#10172b,\s*#05070f\)/.test(css) &&
      /\.code\s*\{[\s\S]*?color:\s*#ffffff/.test(css) &&
      /\.code\s*\{[\s\S]*?border:\s*1\.5px dashed rgba\(255,\s*255,\s*255/.test(css) &&
      !/\.code\s*\{[^}]*color:\s*var\(--blue\)/.test(css),
    'site : tableau du code de jumelage en noir (#10172b → #05070f) avec le code en blanc',
  );
  assert(
    /<span class="brand-word"><span class="bw-mob">Mob<\/span><span class="bw-x">-X-<\/span><span class="bw-ultra">Ultra<\/span><\/span>/.test(html) &&
      /\.bw-mob,\s*\n?\.bw-ultra\s*\{[\s\S]{0,80}?color:\s*#070b1a/.test(css) &&
      /\.bw-x\s*\{[\s\S]{0,220}?background:\s*linear-gradient\(135deg, #2f7bff/.test(css) &&
      /\.bw-x\s*\{[\s\S]{0,300}?background-clip:\s*text/.test(css),
    'site : logo « Mob-X-Ultra » en bleu et noir (Mob / Ultra noirs, -X- bleu dégradé)',
  );
  assert(
    /<span class="pill" id="state-pill" data-state="idle">/.test(html) &&
      /<span id="state-label" data-i18n="state.idle">En ligne<\/span>/.test(html) &&
      appJs.includes("'state.idle': 'En ligne',") &&
      appJs.includes("'state.idle': 'Online',") &&
      /\.pill\[data-state='idle'\] i\s*\{[\s\S]{0,40}?background:\s*#16a34a/.test(css),
    'site : pastille « En ligne » / « Online » (verte) quand le serveur répond',
  );
  assert(
    appJs.includes("for (const el of document.querySelectorAll('[data-i18n-title]')) el.setAttribute('title', t(el.dataset.i18nTitle));") &&
      appJs.includes("'hero.channel': 'Suivre la chaîne WhatsApp',") &&
      appJs.includes("'hero.channel': 'Follow the WhatsApp channel',") &&
      appJs.includes("t(pillState === 'offline' ? 'status.offline' : `state.${pillState}`)"),
    'app.js : titre/aria du bouton flottant traduits en FR/EN et pastille hors ligne lisible après changement de langue',
  );
  const gateHtml = (html.match(/<section class="gate" id="gate"[\s\S]*?<\/section>/) || [''])[0];
  const appHtmlIndex = html.indexOf('<div id="app"');
  assert(
    html.includes('id="gate"') && html.includes('id="login-form"') && html.includes('id="login-name"') &&
      html.includes('id="login-password"') && html.includes('id="login-error"') && html.includes('id="logout-btn"') &&
      /<div id="app"[^>]*\bhidden\b/.test(html) && html.indexOf('id="gate"') < appHtmlIndex,
    'site : porte de connexion (#gate) avant le contenu (#app masqué au départ) + bouton Déconnexion',
  );
  assert(
    /id="login-name"[\s\S]{0,420}?autocomplete="username"/.test(gateHtml) &&
      /id="login-name"[\s\S]{0,420}?maxlength="254"/.test(gateHtml) &&
      /id="login-password"[\s\S]{0,120}?type="password"/.test(gateHtml) &&
      gateHtml.includes('id="gate-forgot-link"') && gateHtml.includes('data-i18n="gate.forgot">Mot de passe oublié ?') &&
      gateHtml.includes('id="forgot-form"') && /id="forgot-email"[\s\S]{0,240}?type="email"/.test(gateHtml) &&
      !/accounts\.google|google\.com\/|sign in with google/i.test(html),
    'site : connexion par nom ou e-mail + mot de passe, lien « Mot de passe oublié ? » et panneau e-mail (aucun compte Google)',
  );
  assert(
    gateHtml.includes('id="gate-reset"') && /id="gate-reset"[^>]*\bhidden\b/.test(gateHtml) &&
      gateHtml.includes('id="reset-form"') && /id="reset-password"[\s\S]{0,200}?type="password"/.test(gateHtml) &&
      /id="reset-confirm"[\s\S]{0,200}?type="password"/.test(gateHtml) && gateHtml.includes('id="reset-submit"') &&
      /id="gate-forgot"[^>]*\bhidden\b/.test(gateHtml) && gateHtml.includes('id="forgot-ok"') && gateHtml.includes('id="forgot-submit"'),
    'site : panneaux « Mot de passe oublié » et « Nouveau mot de passe » (lien ?reset=) masqués par défaut dans la carte',
  );
  assert(
    /<div class="verify-bar" id="verify-bar"[^>]*\bhidden\b/.test(html) && html.includes('id="verify-resend"') &&
      html.indexOf('id="verify-bar"') < html.indexOf('<main class="layout"'),
    'site : bandeau discret de vérification d’e-mail (#verify-bar, masqué par défaut) avec bouton « Renvoyer l’e-mail »',
  );
  assert(
    appJs.includes("fetch('/api/auth/me'") && appJs.includes("fetch('/api/auth/login'") &&
      appJs.includes("fetch('/api/auth/logout'") && appJs.includes('res.status === 401'),
    'app.js : vérifie la connexion au démarrage, se connecte, se déconnecte, et retourne à la porte sur 401',
  );
  assert(
    appJs.includes('function errorText') && appJs.includes("'[object Object]'") && appJs.includes('errorText(data.error,'),
    'app.js : les erreurs objet sont converties en texte lisible (plus de « [object Object] »)',
  );

  /* Inscription libre : bouton « Créer un compte » et carte qui se retourne. */
  assert(
    /id="gate-flip"/.test(gateHtml) && /id="gate-register"[^>]*\binert\b/.test(gateHtml) &&
      gateHtml.includes('id="gate-show-register"') && gateHtml.includes('data-i18n="gate.create">Créer un compte') &&
      gateHtml.includes('id="gate-show-login"') && gateHtml.includes('id="register-form"') &&
      /id="register-name"[\s\S]{0,300}?autocomplete="username"/.test(gateHtml) &&
      /id="register-email"[\s\S]{0,240}?type="email"[\s\S]{0,260}?autocomplete="email"/.test(gateHtml) &&
      gateHtml.indexOf('id="register-name"') < gateHtml.indexOf('id="register-email"') &&
      gateHtml.indexOf('id="register-email"') < gateHtml.indexOf('id="register-password"') &&
      /id="register-password"[\s\S]{0,160}?type="password"[\s\S]{0,240}?autocomplete="new-password"/.test(gateHtml) &&
      /id="register-confirm"[\s\S]{0,160}?type="password"/.test(gateHtml) && gateHtml.includes('id="register-submit"') &&
      gateHtml.indexOf('id="gate-show-register"') < gateHtml.indexOf('id="gate-register"') &&
      html.indexOf('id="gate-register"') < html.indexOf('<div id="app"'),
    'site : bouton « Créer un compte » + face d’inscription (nom, e-mail, mot de passe, confirmation)',
  );
  assert(
    appJs.includes("fetch('/api/auth/register'") && appJs.includes('function setGateMode') &&
      appJs.includes("body: JSON.stringify({ name, email, password })") &&
      appJs.includes("fetch('/api/auth/forgot'") && appJs.includes("fetch('/api/auth/reset'") &&
      appJs.includes("fetch('/api/auth/verify'") && appJs.includes("fetch('/api/auth/resend-verification'") &&
      appJs.includes('function showLoginPane') && appJs.includes("'forgot.sent'") && appJs.includes("'reset.badLink'") &&
      appJs.includes("'verify.pending'") && appJs.includes("'reg.emailTaken'") && appJs.includes("'/api/auth/verify'"),
      appJs.includes("classList.toggle('is-flipped'") && appJs.includes('function syncGateHeight') &&
      appJs.includes("'reg.taken': \"Ce nom est déjà pris.") && appJs.includes("'reg.taken': 'This name is already taken.") &&
      appJs.includes("'gate.create': 'Créer un compte'") && appJs.includes("'gate.create': 'Create account'") &&
      appJs.includes("'reg.mismatch': 'Les deux mots de passe ne sont pas identiques.'") &&
      appJs.includes("'reg.mismatch': 'The two passwords do not match.'") && appJs.includes("'reg.welcome'") &&
      appJs.includes("showApp(data.user);\n        toast(t('reg.welcome'"),
    'app.js : la carte se retourne (Connexion ⇄ Créer un compte), inscription FR/EN puis entrée directe dans l’application',
  );
  assert(
    /\.gate-link\s*\{/.test(css) && /\.gate \.form-note\s*\{/.test(css) && /\.verify-bar\s*\{/.test(css) && /\.verify-bar-btn\s*\{/.test(css),
    'style.css : lien « Mot de passe oublié », message de confirmation et bandeau de vérification stylés comme le reste de la carte',
  );
  /* Proxy Cloudflare Pages : _worker.js relaie /api/* et /healthz vers Railway. */
  const pagesWorker = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'public', '_worker.js'), 'utf8');
  assert(
    pagesWorker.includes("const DEFAULT_API_ORIGIN = 'https://mob-x-ultra-production.up.railway.app'") &&
      pagesWorker.includes("url.pathname.startsWith('/api/')") && pagesWorker.includes("url.pathname === '/healthz'") &&
      pagesWorker.includes('env.ASSETS.fetch(request)') && pagesWorker.includes('API_ORIGIN') &&
      pagesWorker.includes('set-cookie') && pagesWorker.includes('getSetCookie') && pagesWorker.includes('cf-connecting-ip') &&
      !/sk_live|re_[A-Za-z0-9]{10,}|xkeysib-/.test(pagesWorker),
    'Cloudflare Pages : _worker.js relaie /api/* et /healthz vers Railway (cookie, IP) et sert les fichiers statiques, sans secret',
  );
  assert(
    /\.gate-flip\s*\{[\s\S]*?perspective:/.test(css) && /\.gate-face\s*\{[\s\S]*?backface-visibility:\s*hidden/.test(css) &&
      /\.gate-face-back\s*\{[\s\S]*?rotateY\(180deg\)/.test(css) &&
      /\.gate-flip\.is-flipped\s+\.gate-face-back\s*\{[\s\S]*?rotateY\(0deg\)/.test(css) &&
      /\.gate-flip\.is-flipped\s+\.gate-face-front\s*\{[\s\S]*?rotateY\(-180deg\)/.test(css) && /\.gate-switch\s*\{/.test(css),
    'style.css : retournement 3D de la carte (rotateY) et bouton « Créer un compte »',
  );

  /* Proxy Vercel : pointe directement sur le bot Railway actif (pas de BACKEND_URL). */
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  const routes = vercel.routes || [];
  const apiRoute = routes.find((r) => r.src === '/api/(.*)') || {};
  const healthRoute = routes.find((r) => r.src === '/healthz') || {};
  assert(
    apiRoute.dest === 'https://mob-x-ultra-production.up.railway.app/api/$1' &&
      healthRoute.dest === 'https://mob-x-ultra-production.up.railway.app/healthz' &&
      !JSON.stringify(vercel).includes('${BACKEND_URL}') &&
      vercel.outputDirectory === 'src/web/public' &&
      routes.some((r) => r.handle === 'filesystem'),
    'vercel.json : /api/* et /healthz relayés vers le bot Railway actif (sans variable BACKEND_URL)',
  );

  /* Bouton FR / EN en haut du site + textes traduits. */
  assert(
    /<div class="topbar-right">[\s\S]{0,400}?class="lang-switch"[\s\S]{0,300}?data-lang="fr"[\s\S]{0,200}?data-lang="en"/.test(html) &&
      html.indexOf('class="lang-switch"') < html.indexOf('id="gate"') &&
      html.indexOf('class="lang-switch"') < html.indexOf('id="app"'),
    'site : bouton FR / EN en haut de la page, visible aussi sur l’écran de connexion',
  );
  assert(
    appJs.includes('const I18N = {') && /\bfr:\s*{/.test(appJs) && /\ben:\s*{/.test(appJs) &&
      appJs.includes('function applyLang') && appJs.includes("'mx-lang'") &&
      appJs.includes("'login.bad': 'Nom ou mot de passe incorrect.'") &&
      appJs.includes("'login.bad': 'Incorrect name or password.'") &&
      appJs.includes("'gate.submit': 'Entrer'") && appJs.includes("'gate.submit': 'Log in'") &&
      appJs.includes("querySelectorAll('.lang-btn')"),
    'app.js : site bilingue FR / EN (dictionnaire complet, choix mémorisé dans le navigateur)',
  );
  assert(
    /\.lang-switch\s*{/.test(css) && /\.lang-btn\s*{/.test(css) && /\.lang-btn\[aria-pressed="true"\]/.test(css) &&
      /\.topbar-right\s*{/.test(css),
    'style.css : sélecteur de langue stylé (FR / EN) dans la barre du haut',
  );
  assert(
    appJs.includes('async function readJson(res)') && appJs.includes("type.includes('json')") &&
      appJs.includes("'err.server'") && appJs.includes('res.status === 404') &&
      (appJs.match(/await readJson\(res\)/g) || []).length >= 2,
    'app.js : réponse non JSON du proxy (404 texte, 502…) → message serveur lisible au lieu de « failed »',
  );
  // Toutes les entrées du dictionnaire français existent aussi en anglais.
  const siteFrBlock = (appJs.match(/\n    fr: \{([\s\S]*?)\n    \},\n    en: \{/) || ['', ''])[1];
  const siteEnBlock = (appJs.match(/\n    en: \{([\s\S]*?)\n    \},\n  \};/) || ['', ''])[1];
  const siteKeys = (block) => (block.match(/^      '[a-zA-Z.]+':/gm) || []).map((k) => k.trim().replace(/:$/, ''));
  const siteFrKeys = siteKeys(siteFrBlock);
  const siteEnKeys = siteKeys(siteEnBlock);
  assert(
    siteFrKeys.length > 50 && siteFrKeys.length === siteEnKeys.length && siteFrKeys.every((k) => siteEnKeys.includes(k)),
    `app.js : clés I18N fr/en identiques (${siteFrKeys.length} clés)`,
  );

  /* 6 bis. Téléchargements en cascade : davidcyril → drextrash → cobalt --- */
  section('Téléchargements');
  {
    const { createDownloads, DAVIDCYRIL_URL, DREXTRASH_URL } = require('../src/downloads');
    const make = (handlers, env = {}) => {
      const calls = [];
      const dl = createDownloads({
        env: () => ({ davidcyrilKey: '', cobaltUrl: '', cobaltKey: '', ...env }),
        getJson: async (url, opts = {}) => {
          calls.push({ url, opts });
          for (const [pattern, handler] of handlers) {
            if (pattern.test(url)) {
              const value = typeof handler === 'function' ? handler(url, opts) : handler;
              if (value instanceof Error) throw value;
              return value;
            }
          }
          throw new Error('HTTP 404');
        },
        getBuffer: async () => ({ buffer: Buffer.from('abc'), type: 'audio/mpeg' }),
      });
      return { dl, calls };
    };
    const yt = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

    // Audio : davidcyril en premier (drextrash n'est pas appelé).
    const firstTry = make([[new RegExp(`^${DAVIDCYRIL_URL}`), { success: true, result: { title: 'Titre', download: 'https://dl.test/a.mp3' } }]]);
    const a = await firstTry.dl.ytAudio(yt);
    assert(
      a && a.source === 'davidcyril' && a.url === 'https://dl.test/a.mp3' && a.title === 'Titre' &&
        firstTry.calls.length === 1 && firstTry.calls[0].url.startsWith(`${DAVIDCYRIL_URL}/download/y2mate/mp3`),
      'cascade : audio → davidcyril en premier (une seule source appelée)',
    );

    // Clé davidcyril : en-tête X-API-Key (jamais dans le code).
    const keyed = make([[/davidcyril/, { success: true, result: { download: 'https://dl.test/k.mp3' } }]], { davidcyrilKey: 'dc-secret' });
    await keyed.dl.ytAudio(yt);
    const plain = make([[/davidcyril/, { success: true, result: { download: 'https://dl.test/k.mp3' } }]]);
    await plain.dl.ytAudio(yt);
    assert(
      keyed.calls[0].opts.headers['x-api-key'] === 'dc-secret' && !('x-api-key' in (plain.calls[0].opts.headers || {})) &&
        config.davidcyrilKey === String(process.env.DAVIDCYRIL_API_KEY || '').trim(),
      'cascade : DAVIDCYRIL_API_KEY envoyée dans l\'en-tête X-API-Key (absente si non configurée)',
    );

    // davidcyril en échec → drextrash.
    const second = make([
      [/davidcyril/, { success: false, message: 'no' }],
      [/drextrash/, { status: true, result: { title: 'T2', channel: 'Ch', download_url: 'https://dl.test/b.mp3' } }],
    ]);
    const b = await second.dl.ytAudio(yt);
    assert(
      b && b.source === 'drextrash' && b.url === 'https://dl.test/b.mp3' && b.author === 'Ch' &&
        second.calls.length === 2 && second.calls[0].url.includes('davidcyril') && second.calls[1].url.includes(`${DREXTRASH_URL}/downloader/ytmp3?url=`),
      'cascade : davidcyril en échec → drextrash /downloader/ytmp3',
    );

    // davidcyril + drextrash en échec → cobalt (POST audio MP3 avec jeton).
    const third = make(
      [
        [/davidcyril/, new Error('HTTP 500')],
        [/drextrash/, new Error('HTTP 503')],
        [/cobalt\.test/, { status: 'tunnel', url: 'https://dl.test/c.mp3' }],
      ],
      { cobaltUrl: 'https://cobalt.test', cobaltKey: 'ck-123' },
    );
    const c = await third.dl.ytAudio(yt);
    const cobaltCall = third.calls[2] || { opts: {} };
    let cbody = {};
    try {
      cbody = JSON.parse(cobaltCall.opts.body || '{}');
    } catch {
      cbody = {};
    }
    assert(
      c && c.source === 'cobalt' && c.url === 'https://dl.test/c.mp3' && cobaltCall.opts.method === 'POST' &&
        cobaltCall.opts.headers.authorization === 'Api-Key ck-123' && cbody.url === yt && cbody.downloadMode === 'audio' && cbody.audioFormat === 'mp3' &&
        cobaltCall.url === 'https://cobalt.test/',
      'cascade : davidcyril + drextrash en échec → cobalt (POST audio MP3, jeton Api-Key)',
    );

    // Tout en échec, cobalt non configuré → null, sans exception.
    const fourth = make([[/davidcyril/, new Error('x')], [/drextrash/, new Error('y')]]);
    const d = await fourth.dl.ytAudio(yt);
    assert(d === null && fourth.calls.length === 2, 'cascade : tout en échec (cobalt non configuré) → null sans exception');

    // Titre → recherche YouTube (drextrash) puis davidcyril avec le lien trouvé.
    const byName = make([
      [/search\/youtube/, { status: true, result: { results: [{ videoId: 'abc12345678', title: 'Faded', channel: 'Alan Walker', duration: '3:32', url: 'https://www.youtube.com/watch?v=abc12345678' }] } }],
      [/davidcyril/, { success: true, result: { title: 'Faded', download: 'https://dl.test/faded.mp3' } }],
    ]);
    const e = await byName.dl.ytAudio('faded alan walker');
    assert(
      e && e.source === 'davidcyril' && e.url === 'https://dl.test/faded.mp3' &&
        byName.calls[0].url === `${DREXTRASH_URL}/search/youtube?q=faded%20alan%20walker` &&
        byName.calls[1].url.includes(encodeURIComponent('https://www.youtube.com/watch?v=abc12345678')),
      'cascade : recherche par titre → lien vidéo trouvé → audio davidcyril',
    );
    const searched = await byName.dl.searchYoutube('faded alan walker', 3);
    assert(searched.length === 1 && searched[0].id === 'abc12345678' && searched[0].channel === 'Alan Walker', 'cascade : recherche YouTube normalisée (id, titre, chaîne, lien)');

    // Vidéo : davidcyril en échec → drextrash /downloader/ytmp4 ; puis cobalt (video 720).
    const vd = make([[/davidcyril/, { success: false }], [/drextrash/, { status: true, result: { title: 'V', download_url: 'https://dl.test/v.mp4' } }]]);
    const v1 = await vd.dl.ytVideo(yt);
    assert(
      v1 && v1.source === 'drextrash' && v1.url === 'https://dl.test/v.mp4' && vd.calls[1].url.includes(`${DREXTRASH_URL}/downloader/ytmp4?url=`),
      'cascade : vidéo → drextrash /downloader/ytmp4 après échec davidcyril',
    );
    const vc = make(
      [
        [/davidcyril/, new Error('x')],
        [/drextrash/, new Error('y')],
        [/cobalt\.test/, { status: 'redirect', url: 'https://dl.test/cv.mp4' }],
      ],
      { cobaltUrl: 'https://cobalt.test/' },
    );
    const v2 = await vc.dl.ytVideo(yt, { quality: '720' });
    let vbody = {};
    try {
      vbody = JSON.parse(vc.calls[2].opts.body || '{}');
    } catch {
      vbody = {};
    }
    assert(
      v2 && v2.source === 'cobalt' && v2.url === 'https://dl.test/cv.mp4' && vbody.downloadMode === 'video' && vbody.videoQuality === '720' && vbody.youtubeVideoContainer === 'mp4',
      'cascade : vidéo → cobalt (downloadMode video, qualité 720)',
    );

    // TikTok : formes de réponses davidcyril et drextrash (imbriquée).
    const tk = make([[/davidcyril/, { success: true, result: { video: 'https://cdn.test/v.mp4', music: 'https://cdn.test/m.mp3', author: { nickname: 'chee' }, desc: 'demo' } }]]);
    const t = await tk.dl.tiktok('https://vm.tiktok.com/ZMkMuEmmd');
    assert(
      t && t.source === 'davidcyril' && t.url === 'https://cdn.test/v.mp4' && t.author === 'chee' && t.music === 'https://cdn.test/m.mp3' && t.title === 'demo',
      'cascade : tiktok → davidcyril (vidéo, musique, auteur)',
    );
    const tk2 = make([[/davidcyril/, { success: false }], [/drextrash/, { status: true, result: { result: { play: 'https://cdn.test/play.mp4', title: 'tt', author: 'bob' } } }]]);
    const t2 = await tk2.dl.tiktok('https://vm.tiktok.com/x');
    assert(t2 && t2.source === 'drextrash' && t2.url === 'https://cdn.test/play.mp4' && t2.author === 'bob', 'cascade : tiktok → drextrash (résultat imbriqué result.result.play)');

    // Facebook (downloads.hd / sd) et Spotify (DownloadLink à la racine).
    const fb = make([[/davidcyril/, { success: true, result: { title: 'Facebook Video', downloads: { sd: { url: 'https://cdn.test/sd.mp4' }, hd: { url: 'https://cdn.test/hd.mp4' } } } }]]);
    const f = await fb.dl.facebook('https://www.facebook.com/watch/?v=1');
    assert(f && f.source === 'davidcyril' && f.url === 'https://cdn.test/hd.mp4', 'cascade : facebook → davidcyril (downloads.hd)');
    const sp = make([[/davidcyril/, { success: true, title: 'Track', artist: 'Artist', DownloadLink: 'https://cdn.test/s.mp3' }]]);
    const s1 = await sp.dl.spotify('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
    assert(s1 && s1.source === 'davidcyril' && s1.url === 'https://cdn.test/s.mp3' && s1.title === 'Track' && s1.author === 'Artist', 'cascade : spotify → davidcyril (DownloadLink à la racine)');
    const sp2 = make([[/davidcyril/, { success: false }], [/drextrash/, { status: true, result: { download_url: 'https://cdn.test/s2.mp3', title: 'Track2' } }]]);
    const s2 = await sp2.dl.spotify('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
    assert(s2 && s2.source === 'drextrash' && s2.url === 'https://cdn.test/s2.mp3', 'cascade : spotify → drextrash si davidcyril échoue');

    // Paroles : « Artiste - Titre » découpé en t= et a= pour davidcyril, repli drextrash.
    const ly = make([[/davidcyril/, { title: 'Faded', artist: 'Alan Walker', lyrics: 'You were the shadow' }]]);
    const l = await ly.dl.lyrics('Alan Walker - Faded');
    assert(
      l && l.source === 'davidcyril' && l.lyrics === 'You were the shadow' && ly.calls[0].url === `${DAVIDCYRIL_URL}/lyrics?t=Faded&a=Alan%20Walker`,
      'cascade : paroles → davidcyril (artiste - titre découpé en t= et a=)',
    );
    const ly2 = make([[/davidcyril/, { success: false, status: 500 }], [/drextrash/, { status: true, result: { title: 'Faded', artist: 'Alan Walker', lyrics: 'Where are you now' } }]]);
    const l2 = await ly2.dl.lyrics('faded alan walker');
    assert(l2 && l2.source === 'drextrash' && l2.lyrics === 'Where are you now' && ly2.calls.length === 2 && ly2.calls[1].url.includes('/lyrics?q='), 'cascade : paroles → drextrash si davidcyril échoue');
    assert((await make([[/davidcyril/, new Error('x')], [/drextrash/, new Error('y')]]).dl.lyrics('inconnu')) === null, 'cascade : paroles introuvables → null (repli lrclib dans la commande)');

    // Fichier trop lourd : erreur tooBig (la commande renvoie le lien à copier).
    const big = createDownloads({ getBuffer: async () => ({ buffer: Buffer.alloc(11), type: 'audio/mpeg' }) });
    let tooBig = false;
    try {
      await big.downloadBuffer('https://dl.test/x', { max: 10 });
    } catch (error) {
      tooBig = Boolean(error.tooBig);
    }
    assert(tooBig, 'downloadBuffer : fichier au-delà de la limite → erreur tooBig (lien de repli)');

    // Commandes branchées sur la cascade.
    const mediaSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'commands', 'media.js'), 'utf8');
    assert(
      ['downloads.tiktok(', 'downloads.instagram(', 'downloads.facebook(', 'downloads.spotify(', 'downloads.lyrics(', 'downloads.ytAudio(', 'downloads.ytVideo('].every((call) => mediaSrc.includes(call)) &&
        !mediaSrc.includes('tikwm.com'),
      'media : tiktok, instagram, fb, spotify, lyrics, play/ytmp3 et ytmp4 passent par la cascade (plus de tikwm)',
    );
    assert(
      registry.get('play').category === 'media' && /audio/i.test(registry.get('play').desc) &&
        registry.get('ytmp3').category === 'media' && /MP3/.test(registry.get('ytmp3').desc) &&
        registry.get('ytmp4').category === 'media' && /MP4/.test(registry.get('ytmp4').desc),
      'play / ytmp3 / ytmp4 : téléchargent réellement l\'audio ou la vidéo',
    );
    // Aucune clé en dur dans le code source.
    assert(!/x-api-key['"]?\s*[:=]\s*['"][A-Za-z0-9_-]{12,}/i.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'downloads.js'), 'utf8')), 'downloads.js : aucune clé d\'API en dur');
  }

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
    assert(config.autoGroupInvite === 'JNRFEP20OM48oxhxaBumH1', 'config.autoGroupInvite : groupe par défaut');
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
    config.autoChannels = ['120363000000000001@newsletter'];
    config.autoGroupInvite = '';
    await alreadyBot.joinCommunity({
      newsletterFollow: async () => {
        throw new Error('conflict');
      },
    });
    assert(
      alreadyBot.store.channelJoined('120363000000000001@newsletter'),
      'joinCommunity : chaîne déjà suivie (« conflict ») → marquée suivie',
    );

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
  const sentTo = (chatId) =>
    tgCalls
      .filter(
        (c) =>
          (c.method === 'sendMessage' && c.payload.chat_id === chatId && String(c.payload.text)) ||
          (c.method === 'editMessageText' && c.payload.chat_id === chatId && String(c.payload.text)) ||
          (c.method === 'editMessageCaption' && c.payload.chat_id === chatId && String(c.payload.caption)),
      )
      .map((c) => String(c.payload.text || c.payload.caption));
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
    const panelRows = JSON.parse(startMarkup || '{}').inline_keyboard || [];
    const panelButtons = panelRows.flat();
    assert(
      panelRows.length === 4 &&
        panelRows[0].map((b) => b.text).join('|') === '👥 GROUP|📣 CHAINE¹|📣 CHAÎNE²' &&
        panelRows[0].map((b) => b.url).join('|') === 'https://t.me/NATSUorDENTS|https://t.me/DPLOIEMENT_DUN_BOT2|https://t.me/NatsuetDentsu' &&
        panelRows[1].map((b) => b.text).join('|') === '🔗 PAIR|🛒 BUY' &&
        panelRows[2].map((b) => b.text).join('|') === '⚡ PING|⏱ RUN' &&
        panelRows[3].map((b) => b.text).join('|') === '👨‍💻 DEV|📢 CHN' &&
        panelButtons.every((b) => String(b.text || '').length <= 14),
      'Telegram : menu /start → chaînes GROUP, CHAINE¹, CHAÎNE² en tête puis raccourcis PAIR/BUY, PING/RUN, DEV/CHN',
    );
    assert(
      /"text":"📢 CHN","url":"https:\/\/t\.me\/DPLOIEMENT_DUN_BOT2"/.test(startMarkup),
      'Telegram : bouton « 📢 CHN » (lien de la chaîne) en bas du menu /start',
    );
    assert(
      /"text":"🛒 BUY","callback_data":"buy"/.test(startMarkup) &&
        panelRows[1][0].callback_data === 'howto' &&
        startMarkup.indexOf('🛒 BUY') < startMarkup.indexOf('📢 CHN'),
      'Telegram : bouton « 🛒 BUY » à côté de PAIR, au-dessus de CHN',
    );
    assert(
      sentTo(10).length === 0 && photosTo(10).length === 1,
      'Telegram : /start → un seul message (pas de second menu envoyé)',
    );

    await tgBot.handleUpdate(tgMsg(10, 10, '/start', 'private', { is_bot: true }));
    assert(photosTo(10).length === 1 && sentTo(10).length === 0 && paired.length === 0, 'Telegram : messages des bots ignorés');

    // Un seul écran : cliquer PAIR remplace la carte d'accueil (édition de la
    // légende de la photo), sans envoyer de nouveau message ; HOME revient.
    await tgBot.handleUpdate(tgMsg(40, 40, '/start'));
    const start40Idx = tgCalls.findIndex((c) => c.method === 'sendPhoto' && String(c.payload.chat_id) === '40');
    const screen40 = { chat: { id: 40, type: 'private' }, message_id: start40Idx + 1, photo: [{ file_id: 'x' }] };
    const count40 = tgCalls.length;
    await tgBot.handleUpdate({ callback_query: { id: 'cb40', data: 'howto', from: tgFrom(40), message: screen40 } });
    {
      const edit = tgCalls
        .slice(count40)
        .find((c) => c.method === 'editMessageCaption' && c.payload.chat_id === 40 && c.payload.message_id === screen40.message_id);
      const fresh = tgCalls.slice(count40).filter((c) => c.method === 'sendMessage' && c.payload.chat_id === 40);
      assert(
        Boolean(edit) && /LINK A WHATSAPP NUMBER/.test(edit.payload.caption) && fresh.length === 0 &&
          (edit.payload.reply_markup?.inline_keyboard || []).flat().some((b) => b.callback_data === 'home'),
        'Telegram : clic sur PAIR → l\'écran d\'accueil devient « LINK A WHATSAPP NUMBER » (même message édité, aucun nouvel envoi, bouton retour)',
      );
    }
    await tgBot.handleUpdate({ callback_query: { id: 'cb41', data: 'home', from: tgFrom(40), message: screen40 } });
    {
      const edit = tgCalls
        .slice(count40)
        .filter((c) => c.method === 'editMessageCaption' && c.payload.chat_id === 40 && c.payload.message_id === screen40.message_id)
        .at(-1);
      assert(
        Boolean(edit) && /MOB-X-ULTRA/.test(edit.payload.caption) && /inline_keyboard/.test(JSON.stringify(edit.payload.reply_markup || {})) &&
          tgCalls.slice(count40).filter((c) => c.method === 'sendMessage' && c.payload.chat_id === 40).length === 0,
        'Telegram : bouton HOME → l\'écran revient à l\'accueil avec ses 6 boutons (toujours le même message)',
      );
    }
    await tgBot.handleUpdate({ callback_query: { id: 'cb42', data: 'buy', from: tgFrom(40), message: screen40 } });
    {
      const edit = tgCalls
        .slice(count40)
        .filter((c) => c.method === 'editMessageCaption' && c.payload.chat_id === 40 && c.payload.message_id === screen40.message_id)
        .at(-1);
      const buttons = (edit?.payload?.reply_markup?.inline_keyboard || []).flat().map((b) => b.callback_data || b.url);
      assert(
        /BUY FILE/.test(edit?.payload?.caption || '') && buttons.includes('home') &&
          tgCalls.slice(count40).filter((c) => c.method === 'sendMessage' && c.payload.chat_id === 40).length === 0,
        'Telegram : bouton BUY → l\'écran devient BUY FILE (même message), avec retour à l\'accueil',
      );
    }

    // D'autres utilisateurs lancent /start : ils recevront /broadcast.
    await tgBot.handleUpdate(tgMsg(20, 20, '/start'));
    await tgBot.handleUpdate(tgMsg(30, 30, '/start'));
    await tgBot.handleUpdate(tgMsg(50, 50, '/start', 'group'));
    assert(
      [...tgBot.botUsers].sort().join(',') === '10,20,30,40',
      'Telegram : /start en privé mémorise l\'utilisateur pour /broadcast (pas les groupes)',
    );

    // /help : commandes publiques pour tous, bloc admin seulement pour les admins.
    await tgBot.handleUpdate(tgMsg(10, 10, '/help'));
    const publicHelp = lastTo(10);
    const connectOrder = ['pair', 'delpair', 'listpair', 'deluser', 'runtime', 'getmyid', 'info', 'help'];
    assert(
      /『 CONNECT MENU 』/.test(publicHelp) &&
        connectOrder.every((c) => publicHelp.includes('» /' + c)) &&
        connectOrder.map((c) => publicHelp.indexOf('» /' + c)).every((pos, k, arr) => pos > -1 && (k === 0 || pos > arr[k - 1])) &&
        publicHelp.includes('» /pair 242xxx') && publicHelp.includes('» /delpair 242xxx') &&
        !publicHelp.includes('/broadcast') && !/『 ADMIN MENU 』/.test(publicHelp),
      'Telegram : /help → CONNECT MENU avec les commandes listées dans l’ordre (/pair, /delpair, /listpair, /deluser, /runtime, /getmyid, /info, /help), sans les commandes admin',
    );
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/help'));
    assert(
      /\/broadcast/.test(lastTo(90001)) && /\/listpair/.test(lastTo(90001)) && /\/alive/.test(lastTo(90001)) && /\/xbug/.test(lastTo(90001)) && /\/stopbot/.test(lastTo(90001)),
      'Telegram : /help admin → commandes admin listées',
    );
    const helpCard = lastTo(90001);
    assert(
      /『 CONNECT MENU 』/.test(helpCard) && /『 ADMIN MENU 』/.test(helpCard) && helpCard.indexOf('CONNECT MENU') < helpCard.indexOf('ADMIN MENU') &&
        ['pair', 'delpair', 'listpair', 'deluser', 'runtime', 'getmyid', 'info', 'help', 'alive', 'stopbot', 'startbot', 'xbug', 'spamnumber', 'broadcast', 'adduser', 'users', 'linkuser'].every((c) => helpCard.includes('» /' + c)) &&
        helpCard.includes('» /pair 242xxx') && helpCard.includes('» /delpair 242xxx') &&
        /◈ Name : /.test(helpCard) && /◈ Owner : /.test(helpCard) && /◈ Version : /.test(helpCard) && /◈ Status : /.test(helpCard) && /◈ Prefix : \[ \. \]/.test(helpCard) &&
        /╭─+ ⋄ ─+╮/.test(helpCard) && /╰─+ ⋄ ─+╯/.test(helpCard) && /『 ADMIN MENU 』/.test(lastTo(10)) === false,
      'Telegram : /help → carte façon capture 1 (en-tête + CONNECT MENU, puis ADMIN MENU pour un admin)',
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
    {
      const codeMsg = tgCalls.find(
        (c) =>
          (c.method === 'sendMessage' && c.payload.chat_id === 10 && /PAIRING CODE/.test(String(c.payload.text))) ||
          (c.method === 'editMessageCaption' && c.payload.chat_id === 10 && /PAIRING CODE/.test(String(c.payload.caption))) ||
          (c.method === 'editMessageText' && c.payload.chat_id === 10 && /PAIRING CODE/.test(String(c.payload.text))),
      );
      const rows = codeMsg?.payload?.reply_markup?.inline_keyboard || [];
      const copyBtn = rows.flat().find((b) => b && b.copy_text);
      const cancelBtn = rows.flat().find((b) => b && b.callback_data === 'cancel');
      assert(
        Boolean(codeMsg) && copyBtn && copyBtn.copy_text.text === 'WXYZ-9876' && /copy/i.test(copyBtn.text) && Boolean(cancelBtn),
        'Telegram : bouton « Copy code » (copy_text = WXYZ-9876) sur le message du code de jumelage, avec Cancel',
      );
    }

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
    const beforeBroadcast = Object.fromEntries([10, 20, 30, 40].map((id) => [id, sentTo(id).length]));
    await tgBot.handleUpdate(tgMsg(90001, 90001, '/broadcast Maintenance à 22h'));
    const fresh = (id) => sentTo(id).slice(beforeBroadcast[id]);
    assert(
      [10, 20, 30, 40].every((id) => fresh(id).some((t) => /ANNOUNCEMENT/.test(t) && /Maintenance à 22h/.test(t))),
      'Telegram : /broadcast envoie le message à tous ceux qui ont lancé /start',
    );
    assert(
      /BROADCAST SENT/.test(lastTo(90001)) && /Delivered<\/b> · 4/.test(lastTo(90001)) && /Recipients<\/b> · 4/.test(lastTo(90001)),
      'Telegram : /broadcast confirme le nombre de destinataires',
    );
    assert(!adminCalls.some((c) => c[0] === 'broadcast'), 'Telegram : /broadcast n\'envoie plus sur WhatsApp');

    // Boutons inline : callback_query.
    await tgBot.handleUpdate({ callback_query: { id: 'cb1', data: 'howto', from: { id: 10 }, message: { chat: { id: 10, type: 'private' }, message_id: 5 } } });
    assert(tgCalls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'cb1') && /LINK A WHATSAPP NUMBER/.test(lastTo(10)), 'Telegram : bouton « Link a number » → étapes de jumelage');
    await tgBot.handleUpdate({ callback_query: { id: 'cb3', data: 'buy', from: { id: 10 }, message: { chat: { id: 10, type: 'private' }, message_id: 5 } } });
    const buyMarkup = JSON.stringify(
      tgCalls
        .filter(
          (c) =>
            ((c.method === 'sendMessage' || c.method === 'editMessageText') && c.payload.chat_id === 10) ||
            (c.method === 'editMessageCaption' && c.payload.chat_id === 10),
        )
        .at(-1)?.payload.reply_markup || {},
    );
    assert(
      /BUY FILE/.test(lastTo(10)) &&
        /@Natsu_or_Dentsu/.test(lastTo(10)) &&
        /242 05 332 3191/.test(lastTo(10)) &&
        /"url":"https:\/\/t\.me\/Natsu_or_Dentsu"/.test(buyMarkup) &&
        /"url":"https:\/\/wa\.me\/242053323191"/.test(buyMarkup) &&
        /"text":"✈️ TG"/.test(buyMarkup) &&
        /"text":"💬 WA"/.test(buyMarkup),
      'Telegram : bouton BUY → contacts dans le texte, boutons courts TG (t.me/Natsu_or_Dentsu) et WA (242053323191)',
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

  /* 8 ter. Telegram : contrôle d'abonnement aux chaînes (« join channel required ») */
  section('Telegram · abonnement aux chaînes');
  {
    const joinState = { '@NATSUorDENTS': 'member', '@DPLOIEMENT_DUN_BOT2': 'member', '@NatsuetDentsu': 'left' };
    const gateCalls = [];
    const gateFetch = async (url, opts) => {
      const method = String(url).split('/').pop();
      let payload = {};
      if (typeof opts.body === 'string') payload = JSON.parse(opts.body);
      else if (opts.body && typeof opts.body.entries === 'function') {
        for (const [key, value] of opts.body.entries()) payload[key] = value instanceof Blob ? 'blob:' + value.size : value;
      }
      gateCalls.push({ method, payload });
      let result = true;
      if (method === 'getMe') result = { id: 2, username: 'GateBot' };
      if (method === 'getUpdates') result = [];
      if (method === 'sendMessage' || method === 'sendPhoto') result = { message_id: gateCalls.length };
      if (method === 'getChatMember') {
        const st = joinState[payload.chat_id] || 'left';
        if (st === 'absent') {
          return { ok: true, status: 200, text: async () => JSON.stringify({ ok: false, description: 'Bad Request: user not found' }) };
        }
        result = { status: st, user: { id: payload.user_id } };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, result }) };
    };
    const gateBot = createTelegram({
      manager: tgManager,
      logger,
      token: '123:TEST',
      apiBase: 'https://tg.test',
      fetchImpl: gateFetch,
      adminIds: ['90001'],
      usersFile: '',
    });
    const gateTexts = (chatId) =>
      gateCalls
        .filter(
          (c) =>
            (c.method === 'sendMessage' && String(c.payload.chat_id) === String(chatId) && String(c.payload.text)) ||
            (c.method === 'editMessageText' && String(c.payload.chat_id) === String(chatId) && String(c.payload.text)) ||
            (c.method === 'editMessageCaption' && String(c.payload.chat_id) === String(chatId) && String(c.payload.caption)),
        )
        .map((c) => String(c.payload.text || c.payload.caption));
    const gateLast = (chatId) => gateTexts(chatId).at(-1) || '';
    const gateLastMarkup = (chatId) => {
      const hit = gateCalls
        .filter(
          (c) =>
            (c.method === 'sendMessage' || c.method === 'editMessageText' || c.method === 'editMessageCaption') &&
            String(c.payload.chat_id) === String(chatId) &&
            c.payload.reply_markup,
        )
        .at(-1);
      const markup = hit ? hit.payload.reply_markup : null;
      return typeof markup === 'string' ? JSON.parse(markup) : markup || { inline_keyboard: [] };
    };
    const gateCb = (id, data) => ({
      callback_query: { id, data, from: tgFrom(50), message: { chat: { id: 50, type: 'private' }, message_id: 1 } },
    });

    // 1. /start sans avoir rejoint CHAÎNE² → écran « JOIN CHANNEL REQUIRED ».
    await gateBot.handleUpdate(tgMsg(50, 50, '/start'));
    const gateScreen = gateLast(50);
    const gateRows = (gateLastMarkup(50).inline_keyboard || []).flat();
    assert(
      gateScreen.includes('JOIN CHANNEL REQUIRED') &&
        gateScreen.includes('@NATSUorDENTS') &&
        gateScreen.includes('@DPLOIEMENT_DUN_BOT2') &&
        gateScreen.includes('@NatsuetDentsu') &&
        gateCalls.some((c) => c.method === 'getChatMember' && c.payload.chat_id === '@NatsuetDentsu') &&
        gateRows.map((b) => b.text).join('|') === '👥 GROUP|📣 CHAINE¹|📣 CHAÎNE²|✅ VERIFY' &&
        gateRows[0].url === 'https://t.me/NATSUorDENTS' &&
        gateRows[3].callback_data === 'checkjoin' &&
        /❌/.test(gateScreen) && /✅/.test(gateScreen),
      'Telegram : /start sans abonnement → écran « JOIN CHANNEL REQUIRED » + boutons GROUP, CHAINE¹, CHAÎNE² et ✅ VERIFY',
    );

    // 2. Clic sur 🔗 PAIR (callback howto) : ouvre le jumelage, PAS l'écran d'abonnement.
    const beforePair = gateCalls.length;
    await gateBot.handleUpdate(gateCb('g1', 'howto'));
    const pairScreen = gateLast(50);
    assert(
      pairScreen.includes('LINK A WHATSAPP NUMBER') && !pairScreen.includes('JOIN CHANNEL REQUIRED') && /\/pair 24206/.test(pairScreen) &&
        !gateCalls.slice(beforePair).some((c) => c.method === 'getChatMember'),
      'Telegram : clic sur 🔗 PAIR → écran de jumelage, jamais l’écran « join channel required »',
    );

    // 3. ✅ VERIFY toujours refusé tant que CHAÎNE² n'est pas rejointe.
    await gateBot.handleUpdate(gateCb('g2', 'checkjoin'));
    assert(
      gateLast(50).includes('JOIN CHANNEL REQUIRED') &&
        gateCalls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'g2' && /Join all channels/i.test(c.payload.text || '')),
      'Telegram : ✅ VERIFY → refusé tant qu’une chaîne n’est pas rejointe',
    );

    // 4. Chaîne rejointe (statut member pour les 3) + ✅ VERIFY → carte CONNECT MENU.
    joinState['@NatsuetDentsu'] = 'member';
    await gateBot.handleUpdate(gateCb('g3', 'checkjoin'));
    const afterVerify = gateLast(50);
    assert(
      afterVerify.includes('CONNECT MENU') && afterVerify.includes('» /pair 242xxx') && afterVerify.includes('» /getmyid') && afterVerify.includes('» /info') && afterVerify.includes('» /help') &&
        gateCalls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'g3' && /Verified/i.test(c.payload.text || '')),
      'Telegram : ✅ VERIFY (abonné aux 3 chaînes) → carte CONNECT MENU',
    );

    // 5. Commandes /getmyid et /info d'un abonné.
    await gateBot.handleUpdate(tgMsg(50, 50, '/getmyid'));
    assert(gateLast(50).includes('50') && /your telegram id/i.test(gateLast(50)), 'Telegram : /getmyid → identifiant Telegram');
    await gateBot.handleUpdate(tgMsg(50, 50, '/info'));
    assert(gateLast(50).includes('CONNECT MENU') && gateLast(50).includes('» /help'), 'Telegram : /info → carte CONNECT MENU (alias de /help)');

    // 6. La réponse « user not found » de getChatMember est traitée comme non abonné.
    joinState['@NATSUorDENTS'] = 'absent';
    joinState['@DPLOIEMENT_DUN_BOT2'] = 'absent';
    joinState['@NatsuetDentsu'] = 'absent';
    await gateBot.handleUpdate(tgMsg(51, 51, '/start'));
    assert(gateLast(51).includes('JOIN CHANNEL REQUIRED') && gateLast(51).includes('@NatsuetDentsu'), 'Telegram : réponse « user not found » de getChatMember → traité comme non abonné');
  }

  /* 8 bis. Comptes du site (nom + mot de passe) -------------------------- */
  section('Comptes du site');
  const { Accounts, normalizeName, SESSION_TTL_MS } = require('../src/accounts');
  const accFile = path.join(os.tmpdir(), `mx-accounts-${process.pid}.json`);
  fs.rmSync(accFile, { force: true });
  const acc = new Accounts({ file: accFile, bootstrap: ['zoe:motdepasse1', 'invalide'] });
  assert(acc.has('zoe') && normalizeName('  ZoE ') === 'zoe' && !acc.has('invalide'), 'Accounts : comptes de secours SITE_ACCOUNTS (nom:pass) importés');
  assert(acc.has('zoe') && typeof acc.login === 'function' && SESSION_TTL_MS === 7 * 24 * 3600 * 1000, 'Accounts : session valable 7 jours');
  assert(acc.create('Natsu', 'secret123').ok && acc.get('natsu').name === 'natsu', 'Accounts : création (nom normalisé en minuscules)');
  assert(acc.create('natsu', 'autre123').error === 'Ce nom est déjà pris.', 'Accounts : doublon refusé');
  assert(!acc.create('ab', 'secret123').ok && !acc.create('bob', '123').ok, 'Accounts : nom trop court ou mot de passe < 6 refusés');
  assert(!JSON.stringify(acc.list()).includes('hash') && !JSON.stringify(acc.list()).includes('salt'), "Accounts : la fiche publique n'expose ni sel ni hachage");
  assert(acc.verify('natsu', 'secret123') && acc.verify('natsu', 'mauvais') === null && acc.verify('inconnu', 'x') === null, 'Accounts : verify (bon mot de passe, mauvais, compte inconnu)');
  assert(acc.login('natsu', 'mauvais') === null, 'Accounts : login refusé avec un mauvais mot de passe');
  const accLogin = acc.login('natsu', 'secret123');
  const rawAccFile = fs.readFileSync(accFile, 'utf8');
  assert(
    accLogin && /^[0-9a-f]{64}$/.test(accLogin.token) && accLogin.maxAgeSeconds === 7 * 24 * 3600 && accLogin.user.name === 'natsu',
    'Accounts : login → jeton aléatoire + cookie 7 jours',
  );
  assert(!rawAccFile.includes('secret123') && !rawAccFile.includes(accLogin.token), 'Accounts : ni mot de passe ni jeton en clair dans accounts.json');
  assert(acc.session(accLogin.token)?.name === 'natsu' && acc.session('inconnu') === null, 'Accounts : session(token) retrouve le compte');
  assert(acc.isLoggedInRecently('natsu') === true && acc.isLoggedInRecently('zoe') === false, 'Accounts : isLoggedInRecently (connexion site récente)');
  const accReload = new Accounts({ file: accFile });
  assert(accReload.verify('natsu', 'secret123') && accReload.session(accLogin.token)?.name === 'natsu', 'Accounts : comptes et sessions survivent au redémarrage');
  assert(acc.setPassword('natsu', 'nouveau123').ok && acc.session(accLogin.token) === null && !acc.login('natsu', 'secret123') && Boolean(acc.login('natsu', 'nouveau123')), "Accounts : setPassword invalide les sessions et l'ancien mot de passe");
  const accLink = acc.login('natsu', 'nouveau123');
  assert(acc.linkTelegram('natsu', '100').ok && acc.userByTelegram('100')?.name === 'natsu' && acc.linkTelegram('zoe', '100').ok === false, 'Accounts : un compte par discussion Telegram (linkTelegram)');
  assert(acc.linkTelegram('natsu', 'abc').ok === false && acc.unlinkTelegram('100') === true && acc.userByTelegram('100') === null, 'Accounts : lien Telegram validé et retirable');
  assert(acc.remove('zoe') === true && acc.remove('zoe') === false && !acc.has('zoe'), 'Accounts : suppression de compte');
  assert(acc.logout(accLink.token) === true && acc.session(accLink.token) === null && acc.logout(accLink.token) === false, 'Accounts : logout retire la session');
  acc.create('tempo', 'secret123');
  const accLogout = acc.login('tempo', 'secret123');
  const recentBefore = acc.isLoggedInRecently('tempo');
  acc.logout(accLogout.token);
  assert(recentBefore === true && acc.isLoggedInRecently('tempo') === false, 'Accounts : plus de connexion récente après logout');

  /* E-mail : inscription, unicité, connexion par e-mail, vérification, réinitialisation. */
  const accMail = acc.register('MailUser', 'secret123', ' Mail.User@Example.com ');
  assert(
    accMail.ok && accMail.user.name === 'mailuser' && accMail.user.email === 'mail.user@example.com' && accMail.user.emailVerified === false &&
      /^[0-9a-f]{64}$/.test(accMail.verifyToken || '') && /^[0-9a-f]{64}$/.test(accMail.token || ''),
    'Accounts : register avec e-mail (adresse normalisée, compte non vérifié, jetons de session et de vérification)',
  );
  assert(
    acc.register('mail2', 'secret123', 'mail.user@example.com').code === 'emailTaken' &&
      acc.register('mail2', 'secret123', 'pas-un-email').code === 'emailInvalid' &&
      acc.register('mail2', 'secret123', '').code === 'emailInvalid' &&
      acc.register('mail2', 'secret123').code === 'emailInvalid' &&
      !acc.has('mail2'),
    'Accounts : e-mail obligatoire, valide et unique à l’inscription (emailInvalid / emailTaken, aucun compte créé)',
  );
  assert(
    acc.login('mail.user@example.com', 'secret123')?.user?.name === 'mailuser' &&
      acc.login('MAIL.USER@EXAMPLE.COM', 'secret123')?.user?.name === 'mailuser' &&
      acc.verify('mail.user@example.com', 'secret123')?.name === 'mailuser',
    'Accounts : connexion par adresse e-mail (casse et espaces ignorés)',
  );
  const accRaw = fs.readFileSync(accFile, 'utf8');
  assert(
    accRaw.includes('mail.user@example.com') && !accRaw.includes(accMail.verifyToken) && !accRaw.includes(accMail.token) &&
      !JSON.stringify(acc.list()).includes('"verify"') && !JSON.stringify(acc.list()).includes('"reset"') &&
      acc.list().find((u) => u.name === 'mailuser').email === 'mail.user@example.com' && acc.list().find((u) => u.name === 'mailuser').emailVerified === false,
    'Accounts : e-mail enregistré et exposé, jetons (session, vérification, réinitialisation) jamais en clair ni dans la fiche publique',
  );
  const accVerify = acc.issueVerify('mailuser');
  assert(
    accVerify.ok && /^[0-9a-f]{64}$/.test(accVerify.token) && accVerify.exp - Date.now() > 23 * 3600 * 1000 &&
      acc.get('mailuser').verify.h !== accVerify.token && acc.get('mailuser').verify.h === crypto.createHash('sha256').update(accVerify.token).digest('hex'),
    'Accounts : jeton de vérification haché (SHA-256), valable 24 h',
  );
  assert(
    acc.verifyEmail('mauvais').ok === false && acc.verifyEmail('0'.repeat(64)).ok === false && acc.get('mailuser').emailVerified === false,
    'Accounts : vérification refusée avec un jeton invalide (compte inchangé)',
  );
  const accVerified = acc.verifyEmail(accVerify.token);
  assert(
    accVerified.ok && accVerified.user.emailVerified === true && acc.verifyEmail(accVerify.token).ok === false &&
      acc.issueVerify('mailuser').code === 'verified',
    'Accounts : verifyEmail confirme l’adresse, le jeton est à usage unique',
  );
  assert(acc.issueVerify('inconnu').code === 'noAccount', 'Accounts : issueVerify sur un compte inconnu → noAccount');
  acc.create('sanemail', 'secret123');
  assert(acc.issueVerify('sanemail').code === 'noEmail', 'Accounts : compte sans e-mail (SITE_ACCOUNTS / Telegram) → pas de vérification possible');
  assert(acc.issueReset('inconnu@example.com').ok === false && acc.issueReset('sanemail').ok === false, 'Accounts : issueReset sans compte ou sans e-mail → ok:false');
  const accReset = acc.issueReset('mail.user@example.com');
  const accResetSession = acc.login('mailuser', 'secret123');
  assert(
    accReset.ok && accReset.email === 'mail.user@example.com' && accReset.name === 'mailuser' &&
      /^[0-9a-f]{64}$/.test(accReset.token) && acc.get('mailuser').reset.h !== accReset.token &&
      accReset.exp - Date.now() > 59 * 60 * 1000 && !fs.readFileSync(accFile, 'utf8').includes(accReset.token),
    'Accounts : jeton de réinitialisation haché (SHA-256), valable 1 h',
  );
  assert(
    acc.resetPassword(accReset.token, '123').ok === false && acc.resetPassword('mauvais', 'nouveau123').ok === false &&
      acc.resetPassword('0'.repeat(64), 'nouveau123').ok === false && Boolean(acc.login('mailuser', 'secret123')),
    'Accounts : resetPassword refuse un mot de passe court ou un jeton invalide (ancien mot de passe intact)',
  );
  const accResetDone = acc.resetPassword(accReset.token, 'nouveau123');
  assert(
    accResetDone.ok && accResetDone.user.email === 'mail.user@example.com' && acc.session(accResetSession.token) === null &&
      acc.session(accMail.token) === null && acc.login('mailuser', 'secret123') === null &&
      acc.login('mail.user@example.com', 'nouveau123')?.user?.name === 'mailuser' &&
      acc.resetPassword(accReset.token, 'encore123').ok === false,
    'Accounts : resetPassword change le mot de passe, déconnecte toutes les sessions et consomme le jeton',
  );
  fs.rmSync(accFile, { force: true });

  /* 8 ter. Telegram : jumelage OUVERT (aucune connexion site exigée) ------ */
  section('Telegram · jumelage ouvert (sans connexion site)');
  {
    const tgAccFile = path.join(os.tmpdir(), `mx-tg-accounts-${process.pid}.json`);
    fs.rmSync(tgAccFile, { force: true });
    const tgAccounts = new Accounts({ file: tgAccFile });
    const lockPaired = [];
    const lockCalls = [];
    const lockManager = {
      async requestPairing(number) {
        lockPaired.push(number);
        return { id: 'lock1', state: 'starting', code: null, connected: false };
      },
      status(id) {
        if (id === undefined) return { attempt: null };
        return { attempt: { id, state: 'pending', code: null, connected: false } };
      },
    };
    const lockFetch = async (url, opts) => {
      const method = String(url).split('/').pop();
      let payload = {};
      if (typeof opts.body === 'string') payload = JSON.parse(opts.body);
      else if (opts.body && typeof opts.body.entries === 'function') {
        for (const [key, value] of opts.body.entries()) payload[key] = value instanceof Blob ? `blob:${value.size}` : value;
      }
      lockCalls.push({ method, payload });
      let result = true;
      if (method === 'getMe') result = { id: 1, username: 'MobXTestBot' };
      if (method === 'getUpdates') result = [];
      if (method === 'sendMessage' || method === 'sendPhoto') result = { message_id: lockCalls.length };
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, result }) };
    };
    const lockBot = createTelegram({
      manager: lockManager,
      logger,
      token: '123:TEST',
      apiBase: 'https://tg.test',
      fetchImpl: lockFetch,
      adminIds: ['90001'],
      usersFile: '',
      accounts: tgAccounts,
    });
    const lockTexts = (chatId) =>
      lockCalls
        .filter(
          (c) =>
            c.method === 'sendMessage' && c.payload.chat_id === chatId && c.payload.text !== undefined,
        )
        .map((c) => c.payload.text)
        .concat(
          lockCalls
            .filter(
              (c) =>
                (c.method === 'editMessageText' && c.payload.chat_id === chatId && String(c.payload.text)) ||
                (c.method === 'editMessageCaption' && c.payload.chat_id === chatId && String(c.payload.caption)),
            )
            .map((c) => String(c.payload.text || c.payload.caption)),
        );
    const lockLast = (chatId) => lockTexts(chatId).at(-1) || '';
    const lockMsg = (chatId, text) => ({ message: { chat: { id: chatId, type: 'private' }, from: tgFrom(chatId), text } });
    const siteHost = config.pairUrl.replace(/^https?:\/\//, '');
    try {
      await lockBot.handleUpdate(lockMsg(100, '/start'));
      const lockStartPhotos = lockCalls.filter((c) => c.method === 'sendPhoto' && String(c.payload.chat_id) === '100');
      const lockCaption = String(lockStartPhotos[0]?.payload?.caption || '');
      assert(
        lockStartPhotos.length === 1 &&
          lockTexts(100).length === 0 &&
          /MOB-X-ULTRA/.test(lockCaption) &&
          /『 CONNECT MENU 』/.test(lockCaption) &&
          lockCaption.includes('» /pair 242xxx') && lockCaption.includes('» /getmyid') && lockCaption.includes('» /info') && lockCaption.includes('» /help') &&
          !/Login first/.test(lockCaption) &&
          !lockCaption.includes(siteHost) &&
          !/log in on (the )?site|website/i.test(lockCaption),
        'Telegram : /start → un seul message (photo + carte CONNECT MENU), menu direct, aucun rappel de connexion / lien du site',
      );
      // PAIR sans aucune connexion : le jumelage démarre tout de suite.
      await lockBot.handleUpdate(lockMsg(100, '/pair 242061234567'));
      assert(
        lockPaired.length === 1 && lockPaired[0] === '242061234567' && /Generating a pairing code/.test(lockLast(100)) &&
          !/Login required/i.test(lockLast(100)) && !lockLast(100).includes(siteHost),
        'Telegram : /pair fonctionne sans connexion site (aucun frein, code demandé directement)',
      );
      await lockBot.handleUpdate({ callback_query: { id: 'lcb1', data: 'howto', from: { id: 100 }, message: { chat: { id: 100, type: 'private' }, message_id: 5 } } });
      assert(
        /LINK A WHATSAPP NUMBER/.test(lockLast(100)) &&
          /\/pair 242061234567/.test(lockLast(100)) &&
          !/Login required/i.test(lockLast(100)) &&
          !lockLast(100).includes(siteHost) &&
          !/log in/i.test(lockLast(100)),
        'Telegram : bouton « 🔗 PAIR » → étapes de jumelage directement (aucune connexion demandée, pas de lien du site)',
      );

      // Comptes : création par l'admin uniquement.
      await lockBot.handleUpdate(lockMsg(100, '/adduser client secret123'));
      assert(/Admins only/.test(lockLast(100)) && !tgAccounts.has('client'), 'Telegram : /adduser réservé aux admins');
      await lockBot.handleUpdate(lockMsg(90001, '/adduser client secret123'));
      assert(tgAccounts.has('client') && /Account created/.test(lockLast(90001)), 'Telegram : admin /adduser crée un compte site');
      await lockBot.handleUpdate(lockMsg(90001, '/adduser client autre123'));
      assert(/déjà pris/.test(lockLast(90001)), 'Telegram : /adduser refuse un nom déjà pris');
      await lockBot.handleUpdate(lockMsg(90001, '/adduser x 123'));
      assert(/not created/i.test(lockLast(90001)), 'Telegram : /adduser refuse nom court / mot de passe court');
      await lockBot.handleUpdate(lockMsg(90001, '/users'));
      assert(/client/.test(lockLast(90001)) && /offline/.test(lockLast(90001)), 'Telegram : /users liste les comptes et leur statut');

      // Le bot relie la discussion au compte, puis détecte la connexion sur le site.
      await lockBot.handleUpdate(lockMsg(100, '/login inconnu'));
      assert(/Account not found/.test(lockLast(100)), 'Telegram : /login refuse un compte inconnu');
      await lockBot.handleUpdate(lockMsg(100, '/login client'));
      assert(/Waiting for your login/.test(lockLast(100)) && tgAccounts.get('client').telegramId === null, 'Telegram : /login met en attente de la connexion sur le site');
      tgAccounts.login('client', 'secret123');
      await sleep(3400);
      assert(
        tgAccounts.get('client').telegramId === '100' && lockTexts(100).some((t) => /Login detected/.test(t) && /\/pair/.test(t)),
        'Telegram : le bot détecte la connexion sur le site et débloque le jumelage',
      );
      await lockBot.handleUpdate(lockMsg(100, '/pair 242061234567'));
      assert(lockPaired.length === 2 && lockPaired[1] === '242061234567' && /Generating a pairing code/.test(lockLast(100)), 'Telegram : /pair toujours disponible après connexion détectée');

      // Connexion directe dans Telegram : /login <nom> <mot de passe> (mêmes identifiants que le site).
      await lockBot.handleUpdate(lockMsg(90001, '/adduser direct secret123'));
      const directMsg = (text, id) => ({ message: { message_id: id, chat: { id: 150, type: 'private' }, from: tgFrom(150), text } });
      await lockBot.handleUpdate(directMsg('/login direct mauvais123', 777));
      assert(
        /Wrong name or password/.test(lockLast(150)) && !tgAccounts.get('direct').telegramId && !tgAccounts.isLoggedInRecently('direct'),
        'Telegram : /login <nom> <mauvais mot de passe> → refusé, discussion non liée',
      );
      assert(
        lockCalls.some((c) => c.method === 'deleteMessage' && c.payload.message_id === 777),
        'Telegram : le message contenant le mot de passe est supprimé',
      );
      await lockBot.handleUpdate(directMsg('/login direct secret123', 778));
      const directTexts = lockTexts(150);
      const directCard = directTexts.at(-1) || '';
      assert(
        directTexts.some((t) => /Logged in!/.test(t)) && tgAccounts.get('direct').telegramId === '150' && tgAccounts.isLoggedInRecently('direct') &&
          lockCalls.some((c) => c.method === 'deleteMessage' && c.payload.message_id === 778),
        'Telegram : /login <nom> <mot de passe> → connexion directe, discussion liée, jumelage débloqué',
      );
      assert(
        /『 CONNECT MENU 』/.test(directCard) && !/『 ADMIN MENU 』/.test(directCard) &&
          /◈ Name : /.test(directCard) && /◈ Status : Ready/.test(directCard) && /◈ Chat : direct · online/.test(directCard) &&
          directCard.includes('» /pair 242xxx') && directCard.includes('» /runtime') && directCard.includes('» /getmyid') && directCard.includes('» /info') && directCard.includes('» /help'),
        'Telegram : la carte du menu (CONNECT MENU) est envoyée juste après la connexion : statut Ready, compte en ligne',
      );
      await lockBot.handleUpdate(lockMsg(150, '/pair 242061111111'));
      assert(lockPaired.length === 3 && lockPaired[2] === '242061111111' && /Generating a pairing code/.test(lockLast(150)), 'Telegram : /pair disponible après /login direct');
      // Le mot de passe n'est jamais renvoyé dans une réponse.
      assert(!lockTexts(150).some((t) => t.includes('secret123')), 'Telegram : aucun message du bot ne répète le mot de passe');

      // Trop d'essais : 10 échecs sur 10 minutes → pause (même avec le bon mot de passe).
      await lockBot.handleUpdate(lockMsg(90001, '/adduser essais secret123'));
      const tryMsg = (text) => ({ message: { chat: { id: 160, type: 'private' }, from: tgFrom(160), text } });
      for (let i = 0; i < 10; i += 1) await lockBot.handleUpdate(tryMsg(`/login essais faux${i}`));
      assert(/Wrong name or password/.test(lockLast(160)) && !tgAccounts.get('essais').telegramId, 'Telegram : 10 échecs de /login → refusés');
      // Sans compte, /pair reste possible (aucun frein) même après un blocage de /login.
      await lockBot.handleUpdate(tryMsg('/pair 242062222222'));
      assert(lockPaired.length === 4 && lockPaired[3] === '242062222222' && /Generating a pairing code/.test(lockLast(160)), 'Telegram : /pair fonctionne toujours, même sans compte et après blocage de /login');
      // /login sans argument : la méthode directe est rappelée, sans renvoi au site.
      await lockBot.handleUpdate(tryMsg('/login'));
      assert(/\/login &lt;name&gt; &lt;password&gt;/.test(lockLast(160)) && /\/pair 24206…/.test(lockLast(160)) && !lockLast(160).includes(siteHost) && !/website/i.test(lockLast(160)), 'Telegram : /login seul rappelle la connexion directe (sans lien du site) et que /pair marche sans compte');

      // Un autre compte ne peut pas prendre la discussion déjà reliée.
      await lockBot.handleUpdate(lockMsg(90001, '/adduser autre secret123'));
      await lockBot.handleUpdate(lockMsg(100, '/login autre'));
      assert(/already linked/.test(lockLast(100)) && tgAccounts.get('autre').telegramId === null, 'Telegram : une discussion déjà reliée ne peut pas être prise par un autre compte');
      await lockBot.handleUpdate(lockMsg(90001, '/linkuser autre 200'));
      assert(tgAccounts.get('autre').telegramId === '200' && /is linked to Telegram/.test(lockLast(90001)), 'Telegram : admin /linkuser relie un compte à une discussion');
      await lockBot.handleUpdate(lockMsg(90001, '/users'));
      assert(/client[\s\S]*logged in on site[\s\S]*TG <code>100<\/code>/.test(lockLast(90001)), 'Telegram : /users montre la connexion site et la discussion reliée');
      await lockBot.handleUpdate(lockMsg(90001, '/deluser autre'));
      assert(!tgAccounts.has('autre') && /deleted/.test(lockLast(90001)), 'Telegram : admin /deluser supprime un compte');
    } finally {
      lockBot.stop();
      fs.rmSync(tgAccFile, { force: true });
    }
  }

  /* 9. API du site : connexion obligatoire, puis vue minimale (aucune session exposée) --- */
  section('API du site');
  const http = require('http');
  const { createServer } = require('../src/web/server');
  const apiLogger = { info() {}, warn() {}, error() {}, debug() {} };

  /* Module d'e-mail : bienvenue (texte exact demandé), envoi HTTPS via fetch
     (Resend prioritaire, Brevo en repli) ; sans clé, envoi ignoré proprement. */
  const { createMailer, welcomeEmail, verifyEmail, resetEmail } = require('../src/mailer');
  const welcomeModel = welcomeEmail();
  assert(
    welcomeModel.subject === '🎉 Bienvenue sur Mob-X-Ultra !' &&
      welcomeModel.text.startsWith('Félicitations ! 🥳') &&
      welcomeModel.text.includes('Votre compte a été créé avec succès sur notre plateforme de pairing WhatsApp.') &&
      welcomeModel.text.includes('Vous pouvez désormais vous connecter à votre espace personnel et associer votre bot WhatsApp.') &&
      welcomeModel.text.includes('Merci de nous faire confiance !') &&
      welcomeModel.text.includes("L'équipe Mob-X-Ultra."),
    'mailer : e-mail de bienvenue (objet et texte exacts demandés)',
  );
  const mailCalls = [];
  const resendMailer = createMailer({
    config: { mailResendKey: 're_test_key', mailFrom: 'Mob-X-Ultra <no-reply@mob-x-ultra.test>' },
    fetchImpl: async (url, opts) => {
      mailCalls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, text: async () => '{}' };
    },
  });
  const resendSent = await resendMailer.send({ to: 'u@example.com', subject: 'Sujet', text: 'Texte' });
  const noKeyMailer = createMailer({ config: {}, logger: apiLogger });
  const noKeySent = await noKeyMailer.send({ to: 'u@example.com', subject: 'Sujet', text: 'Texte' });
  assert(
    resendSent.ok && resendMailer.configured() && mailCalls.length === 1 && mailCalls[0].url === 'https://api.resend.com/emails' &&
      mailCalls[0].headers.authorization === 'Bearer re_test_key' &&
      mailCalls[0].body.from === 'Mob-X-Ultra <no-reply@mob-x-ultra.test>' &&
      JSON.stringify(mailCalls[0].body.to) === JSON.stringify(['u@example.com']) && mailCalls[0].body.subject === 'Sujet' &&
      noKeySent.ok === false && noKeySent.skipped === true && !noKeyMailer.configured() && noKeyMailer.describe().provider === null &&
      (await noKeyMailer.send({ to: 'pas-un-email', subject: 'S', text: 'T' })).ok === false,
    'mailer : envoi via l’API Resend (fetch, clé dans l’en-tête Authorization) ; sans clé, envoi ignoré proprement',
  );
  const brevoCalls = [];
  const brevoMailer = createMailer({
    config: { mailBrevoKey: 'xkeysib-test', mailFrom: 'no-reply@mob-x-ultra.test' },
    fetchImpl: async (url, opts) => {
      brevoCalls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
      return { ok: true, status: 201, text: async () => '{}' };
    },
  });
  assert(
    brevoMailer.describe().provider === 'brevo' && (await brevoMailer.send({ to: 'v@example.com', subject: 'S', text: 'T' })).ok &&
      brevoCalls[0].url === 'https://api.brevo.com/v3/smtp/email' && brevoCalls[0].headers['api-key'] === 'xkeysib-test' &&
      brevoCalls[0].body.textContent === 'T' && brevoCalls[0].body.sender.email === 'no-reply@mob-x-ultra.test',
    'mailer : repli Brevo (api.brevo.com, clé dans l’en-tête api-key)',
  );
  const mailLinkToken = (text, kind) => {
    const m = String(text || '').match(new RegExp(`\\?${kind}=([0-9a-f]{64})`));
    return m ? m[1] : '';
  };
  const verifyModel = verifyEmail({ name: 'bob', url: 'https://site.test/?verify=abc' });
  const resetModel = resetEmail({ name: 'bob', url: 'https://site.test/?reset=abc' });
  assert(
    verifyModel.text.includes('Bonjour bob,') && verifyModel.text.includes('24 heures') && verifyModel.text.includes('https://site.test/?verify=abc') &&
      resetModel.text.includes('1 heure') && resetModel.text.includes('https://site.test/?reset=abc') &&
      !/token|secret/i.test(verifyModel.subject + resetModel.subject),
    'mailer : modèles de vérification (lien 24 h) et de réinitialisation (lien 1 h)',
  );

  /* Gestionnaire simulé : suit le propriétaire de chaque tentative. */
  const apiAttempts = new Map([['abc123', { id: 'abc123', state: 'code', code: 'ABCD1234', owner: 'alice' }]]);
  const apiPairingCalls = [];
  const apiManager = {
    status(attemptId) {
      const known = apiAttempts.get(String(attemptId));
      return { attempt: known ? { id: known.id, state: known.state, code: known.code } : null };
    },
    attemptView(a) {
      return a ? { id: a.id, state: a.state, code: a.code || null } : null;
    },
    attemptOwner(attemptId) {
      return apiAttempts.get(String(attemptId))?.owner || null;
    },
    async requestPairing(number, opts = {}) {
      apiPairingCalls.push({ number, owner: opts.owner || null });
      if (number === '242060000099') {
        const attempt = { id: 'pair999', state: 'code', code: 'ZZZZ9999', owner: opts.owner || null };
        apiAttempts.set(attempt.id, attempt);
        return attempt;
      }
      const error = new Error('Numéro invalide.');
      error.status = 400;
      throw error;
    },
  };
  const apiAccountsFile = path.join(os.tmpdir(), `mx-api-accounts-${process.pid}.json`);
  fs.rmSync(apiAccountsFile, { force: true });
  const apiAccounts = new Accounts({ file: apiAccountsFile });
  apiAccounts.create('alice', 'secret123');
  const apiMail = [];
  const apiMailer = {
    async send(message) {
      apiMail.push(message);
      return { ok: true };
    },
  };
  const api = createServer({ manager: apiManager, logger: apiLogger, accounts: apiAccounts, mailer: apiMailer });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  const apiBase = `http://127.0.0.1:${api.address().port}`;
  const jsonPost = (route, payload, cookie = '') =>
    fetch(`${apiBase}${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(payload),
    });
  try {
    // Sans connexion : tout le contenu répond 401.
    const me0 = await fetch(`${apiBase}/api/auth/me`);
    const me0Body = await me0.json();
    assert(me0.status === 200 && me0Body.ok === true && me0Body.user === null, 'GET /api/auth/me sans cookie : aucun compte connecté');

    const noAuth = await fetch(`${apiBase}/api/status`);
    const noAuthBody = await noAuth.json();
    assert(noAuth.status === 401 && noAuthBody.ok === false && noAuthBody.code === 'auth' && typeof noAuthBody.error === 'string', 'GET /api/status sans connexion : 401 « Connexion requise. »');
    const noAuthPair = await jsonPost('/api/pair', { number: '242060000001' });
    assert(noAuthPair.status === 401 && (await noAuthPair.json()).code === 'auth', 'POST /api/pair sans connexion : 401');
    const noAuthResend = await jsonPost('/api/auth/resend-verification', {});
    assert(noAuthResend.status === 401, 'POST /api/auth/resend-verification sans connexion : 401');

    const wrong = await jsonPost('/api/auth/login', { name: 'alice', password: 'mauvais' });
    const wrongBody = await wrong.json();
    assert(wrong.status === 401 && wrongBody.ok === false && wrongBody.error === 'Nom ou mot de passe incorrect.', 'POST /api/auth/login mauvais mot de passe : 401, message lisible');
    const ghost = await jsonPost('/api/auth/login', { name: 'inconnu', password: 'secret123' });
    assert(ghost.status === 401, 'POST /api/auth/login compte inconnu : 401');

    const login = await jsonPost('/api/auth/login', { name: 'Alice', password: 'secret123' });
    const loginBody = await login.json();
    const setCookie = login.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0];
    assert(
      login.status === 200 && loginBody.ok === true && loginBody.user?.name === 'alice' && /^mx_auth=[0-9a-f]{64}$/.test(cookie) &&
        /HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie) && /Max-Age=604800/.test(setCookie),
      'POST /api/auth/login : 200 + cookie HttpOnly SameSite=Lax (7 jours)',
    );

    const me1 = await fetch(`${apiBase}/api/auth/me`, { headers: { cookie } });
    const me1Body = await me1.json();
    assert(me1.status === 200 && me1Body.user?.name === 'alice', 'GET /api/auth/me avec cookie : nom du compte connecté');

    const res = await fetch(`${apiBase}/api/status`, { headers: { cookie } });
    const body = await res.json();
    assert(res.status === 200 && body.ok === true && body.status.attempt === null && body.user?.name === 'alice', 'GET /api/status connecté : ok, tentative nulle');
    assert(
      !('sessions' in body.status) && !('totals' in body.status) && !('connected' in body) && !/24206|sid|number/i.test(JSON.stringify(body)),
      'GET /api/status : aucune session, aucun compteur, aucun numéro',
    );
    const res2 = await fetch(`${apiBase}/api/status?attempt=abc123`, { headers: { cookie } });
    const body2 = await res2.json();
    assert(body2.status.attempt?.id === 'abc123' && body2.status.attempt.code === 'ABCD1234', 'GET /api/status?attempt= : renvoie la tentative du compte qui l’a demandée');

    const bad = await jsonPost('/api/pair', { number: 'abc' }, cookie);
    const badBody = await bad.json();
    assert(bad.status === 400 && badBody.ok === false && badBody.error === 'Numéro invalide.', 'POST /api/pair : numéro invalide → 400');

    const owner = await jsonPost('/api/session/abcd1234/restart', { number: '242060000001' }, cookie);
    assert(owner.status === 404, 'POST /api/session/:sid/restart : route retirée (404)');
    const owner2 = await jsonPost('/api/session/abcd1234/logout', { number: '242060000001', confirm: true }, cookie);
    assert(owner2.status === 404, 'POST /api/session/:sid/logout : route retirée (404)');

    const logout = await jsonPost('/api/auth/logout', {}, cookie);
    const cleared = logout.headers.get('set-cookie') || '';
    assert(logout.status === 200 && /mx_auth=;/.test(cleared) && /Max-Age=0/.test(cleared), 'POST /api/auth/logout : cookie effacé');
    const afterLogout = await fetch(`${apiBase}/api/status`, { headers: { cookie } });
    assert(afterLogout.status === 401, 'GET /api/status après déconnexion : 401');

    // ── Inscription libre : nom + e-mail + mot de passe ──────────────────────
    apiMail.length = 0;
    const regNoMail = await jsonPost('/api/auth/register', { name: 'Bob', password: 'secret123' });
    const regNoMailBody = await regNoMail.json();
    const regBadMail = await jsonPost('/api/auth/register', { name: 'Bob', email: 'pas-un-email', password: 'secret123' });
    const regBadMailBody = await regBadMail.json();
    assert(
      regNoMail.status === 400 && regNoMailBody.code === 'emailInvalid' && /^Adresse e-mail invalide/.test(regNoMailBody.error) &&
        regBadMail.status === 400 && regBadMailBody.code === 'emailInvalid' && !apiAccounts.has('bob') && apiMail.length === 0,
      'POST /api/auth/register : e-mail obligatoire et valide (sinon 400 « Adresse e-mail invalide… », aucun compte, aucun e-mail)',
    );

    const reg = await jsonPost('/api/auth/register', { name: 'Bob', email: 'Bob@Example.com', password: 'secret123' });
    const regBody = await reg.json();
    const regSetCookie = reg.headers.get('set-cookie') || '';
    const regCookie = regSetCookie.split(';')[0];
    assert(
      reg.status === 201 && regBody.ok === true && regBody.user?.name === 'bob' && regBody.user?.email === 'bob@example.com' &&
        regBody.user?.emailVerified === false && regBody.mail?.welcome === true && regBody.mail?.verify === true &&
        /^mx_auth=[0-9a-f]{64}$/.test(regCookie) && /HttpOnly/i.test(regSetCookie) && /SameSite=Lax/i.test(regSetCookie) && apiAccounts.has('bob') &&
        apiAccounts.get('bob').hash !== 'secret123' && regBody.user.hash === undefined && regBody.user.salt === undefined,
      'POST /api/auth/register : 201 + cookie de session (compte avec e-mail, mot de passe haché, entrée directe)',
    );
    const welcomeMail = apiMail[0] || {};
    const verifyMail = apiMail[1] || {};
    const verifyToken = mailLinkToken(verifyMail.text, 'verify');
    const rawApiAccounts = fs.readFileSync(apiAccountsFile, 'utf8');
    assert(
      apiMail.length === 2 && welcomeMail.to === 'bob@example.com' && welcomeMail.subject === '🎉 Bienvenue sur Mob-X-Ultra !' &&
        welcomeMail.text.startsWith('Félicitations ! 🥳') && welcomeMail.text.includes("L'équipe Mob-X-Ultra."),
      'POST /api/auth/register : e-mail de bienvenue automatique envoyé (objet et texte demandés)',
    );
    assert(
      verifyMail.to === 'bob@example.com' && /Vérifie ton adresse e-mail/.test(verifyMail.subject) && Boolean(verifyToken) &&
        verifyMail.text.includes(`https://mob-x-ultra.vercel.app/?verify=${verifyToken}`) && !rawApiAccounts.includes(verifyToken) &&
        !rawApiAccounts.includes('secret123'),
      'POST /api/auth/register : e-mail de vérification envoyé (lien avec jeton haché en base, jamais en clair)',
    );
    const regMe = await (await fetch(`${apiBase}/api/auth/me`, { headers: { cookie: regCookie } })).json();
    const regStatus = await fetch(`${apiBase}/api/status`, { headers: { cookie: regCookie } });
    assert(
      regMe.user?.name === 'bob' && regMe.user?.email === 'bob@example.com' && regMe.user?.emailVerified === false &&
        regStatus.status === 200 && apiAccounts.isLoggedInRecently('bob'),
      'POST /api/auth/register : compte connecté (session active, /api/status 200, e-mail non vérifié signalé)',
    );
    const regLogin = await jsonPost('/api/auth/login', { name: 'bob', password: 'secret123' });
    const regLoginMail = await jsonPost('/api/auth/login', { name: 'bob@example.com', password: 'secret123' });
    const regLoginMailBody = await regLoginMail.json();
    assert(
      regLogin.status === 200 && regLoginMail.status === 200 && regLoginMailBody.user?.name === 'bob',
      'POST /api/auth/login : connexion avec le nom OU l’adresse e-mail',
    );
    const regDup = await jsonPost('/api/auth/register', { name: 'bob', email: 'autre@example.com', password: 'autre1234' });
    const regDupBody = await regDup.json();
    assert(
      regDup.status === 409 && regDupBody.ok === false && regDupBody.code === 'taken' && regDupBody.error === 'Ce nom est déjà pris.',
      'POST /api/auth/register nom déjà pris : 409 « Ce nom est déjà pris. » (compte inchangé)',
    );
    const regDupMail = await jsonPost('/api/auth/register', { name: 'bob2', email: 'bob@example.com', password: 'autre1234' });
    const regDupMailBody = await regDupMail.json();
    assert(
      regDupMail.status === 409 && regDupMailBody.code === 'emailTaken' && regDupMailBody.error === 'Cette adresse e-mail est déjà utilisée.' && !apiAccounts.has('bob2'),
      'POST /api/auth/register e-mail déjà utilisé : 409 code emailTaken (aucun compte créé)',
    );
    const regBad = await jsonPost('/api/auth/register', { name: 'x', email: 'x@example.com', password: 'secret123' });
    const regBadBody = await regBad.json();
    const regShort = await jsonPost('/api/auth/register', { name: 'charlie', email: 'charlie@example.com', password: '123' });
    const regShortBody = await regShort.json();
    assert(
      regBad.status === 400 && regBadBody.ok === false && /^Nom invalide/.test(regBadBody.error) &&
        regShort.status === 400 && regShortBody.ok === false && /^Mot de passe trop court/.test(regShortBody.error) &&
        !apiAccounts.has('charlie'),
      'POST /api/auth/register : nom invalide ou mot de passe trop court → 400, message lisible',
    );

    // ── Vérification de l'adresse e-mail ─────────────────────────────────────
    const verifyBad = await jsonPost('/api/auth/verify', { token: 'mauvais' });
    const verifyBadBody = await verifyBad.json();
    assert(verifyBad.status === 400 && verifyBadBody.code === 'invalid' && /Lien de vérification invalide/.test(verifyBadBody.error), 'POST /api/auth/verify jeton invalide : 400, message lisible');
    const verifyOk = await jsonPost('/api/auth/verify', { token: verifyToken });
    const verifyOkBody = await verifyOk.json();
    assert(verifyOk.status === 200 && verifyOkBody.ok === true && verifyOkBody.user?.emailVerified === true && verifyOkBody.user?.name === 'bob', 'POST /api/auth/verify : l’adresse e-mail est confirmée');
    const me2 = await (await fetch(`${apiBase}/api/auth/me`, { headers: { cookie: regCookie } })).json();
    assert(me2.user?.emailVerified === true, 'GET /api/auth/me : emailVerified passe à true après vérification');
    const verifyAgain = await jsonPost('/api/auth/verify', { token: verifyToken });
    const resendDone = await jsonPost('/api/auth/resend-verification', {}, regCookie);
    const resendDoneBody = await resendDone.json();
    assert(
      verifyAgain.status === 400 && resendDone.status === 400 && resendDoneBody.code === 'verified',
      'POST /api/auth/verify : jeton à usage unique ; resend-verification refuse une adresse déjà vérifiée',
    );

    // ── Renvoi de l'e-mail de vérification (compte non vérifié) ──────────────
    apiMail.length = 0;
    const reg2 = await jsonPost('/api/auth/register', { name: 'charlie', email: 'charlie@example.com', password: 'secret123' });
    const reg2Body = await reg2.json();
    const reg2Cookie = (reg2.headers.get('set-cookie') || '').split(';')[0];
    const charlieVerifyToken = mailLinkToken(apiMail[1]?.text, 'verify');
    apiMail.length = 0;
    const resend1 = await jsonPost('/api/auth/resend-verification', {}, reg2Cookie);
    const resend1Body = await resend1.json();
    const resendToken2 = mailLinkToken(apiMail[0]?.text, 'verify');
    assert(
      reg2.status === 201 && reg2Body.mail?.verify === true && resend1.status === 200 && resend1Body.ok === true && resend1Body.sent === true &&
        apiMail.length === 1 && apiMail[0].to === 'charlie@example.com' && Boolean(resendToken2) && resendToken2 !== charlieVerifyToken &&
        (await jsonPost('/api/auth/verify', { token: charlieVerifyToken })).status === 400 &&
        (await jsonPost('/api/auth/verify', { token: resendToken2 })).status === 200,
      'POST /api/auth/resend-verification : nouvel e-mail de vérification (ancien lien invalidé, nouveau valide)',
    );
    const aliceResend = await jsonPost('/api/auth/resend-verification', {}, (await jsonPost('/api/auth/login', { name: 'alice', password: 'secret123' })).headers.get('set-cookie').split(';')[0]);
    assert(aliceResend.status === 400 && (await aliceResend.json()).code === 'noEmail', 'POST /api/auth/resend-verification : compte sans e-mail (existant) → 400 code noEmail, sans casser le compte');

    // ── Mot de passe oublié + nouveau mot de passe ───────────────────────────
    apiMail.length = 0;
    const forgotUnknown = await jsonPost('/api/auth/forgot', { email: 'personne@example.com' });
    const forgotUnknownBody = await forgotUnknown.json();
    const forgotInvalid = await jsonPost('/api/auth/forgot', { email: 'pas-un-email' });
    assert(
      forgotUnknown.status === 200 && forgotUnknownBody.ok === true && apiMail.length === 0 && forgotInvalid.status === 400,
      'POST /api/auth/forgot : réponse identique (200) pour une adresse inconnue, aucun e-mail ; adresse invalide → 400',
    );
    const forgot = await jsonPost('/api/auth/forgot', { email: 'BOB@example.com' });
    const forgotBody = await forgot.json();
    const resetMail = apiMail[0] || {};
    const resetToken = mailLinkToken(resetMail.text, 'reset');
    assert(
      forgot.status === 200 && forgotBody.ok === true && apiMail.length === 1 && resetMail.to === 'bob@example.com' &&
        /Réinitialiser ton mot de passe/.test(resetMail.subject) && Boolean(resetToken) &&
        resetMail.text.includes(`https://mob-x-ultra.vercel.app/?reset=${resetToken}`) && !fs.readFileSync(apiAccountsFile, 'utf8').includes(resetToken),
      'POST /api/auth/forgot : lien de réinitialisation envoyé par e-mail (jeton haché en base, 1 h)',
    );
    const resetShort = await jsonPost('/api/auth/reset', { token: resetToken, password: '123' });
    const resetBad = await jsonPost('/api/auth/reset', { token: 'mauvais', password: 'nouveau123' });
    const resetShortBody = await resetShort.json();
    assert(
      resetShort.status === 400 && /^Mot de passe trop court/.test(resetShortBody.error) && resetBad.status === 400 &&
        (await jsonPost('/api/auth/login', { name: 'bob', password: 'secret123' })).status === 200,
      'POST /api/auth/reset : mot de passe court ou jeton invalide refusés (ancien mot de passe intact)',
    );
    const resetOk = await jsonPost('/api/auth/reset', { token: resetToken, password: 'nouveau123' });
    const resetOkBody = await resetOk.json();
    const resetClear = resetOk.headers.get('set-cookie') || '';
    assert(
      resetOk.status === 200 && resetOkBody.ok === true && resetOkBody.user?.name === 'bob' && /mx_auth=;/.test(resetClear) && /Max-Age=0/.test(resetClear),
      'POST /api/auth/reset : nouveau mot de passe accepté, cookie de session effacé',
    );
    const oldSession = await fetch(`${apiBase}/api/status`, { headers: { cookie: regCookie } });
    const loginOld = await jsonPost('/api/auth/login', { name: 'bob', password: 'secret123' });
    const loginNew = await jsonPost('/api/auth/login', { name: 'bob@example.com', password: 'nouveau123' });
    const resetReuse = await jsonPost('/api/auth/reset', { token: resetToken, password: 'encore123' });
    assert(
      oldSession.status === 401 && loginOld.status === 401 && loginNew.status === 200 && resetReuse.status === 400,
      'POST /api/auth/reset : anciennes sessions déconnectées, ancien mot de passe refusé, connexion par e-mail avec le nouveau, jeton à usage unique',
    );

    // ── Espace utilisateur séparé : une tentative n'appartient qu'à son compte ─
    const bobLogin = await jsonPost('/api/auth/login', { name: 'bob', password: 'nouveau123' });
    const bobCookie = (bobLogin.headers.get('set-cookie') || '').split(';')[0];
    const bobPair = await jsonPost('/api/pair', { number: '242060000099' }, bobCookie);
    const bobPairBody = await bobPair.json();
    const bobAttempt = await (await fetch(`${apiBase}/api/status?attempt=pair999`, { headers: { cookie: bobCookie } })).json();
    const aliceCookie = ((await jsonPost('/api/auth/login', { name: 'alice', password: 'secret123' })).headers.get('set-cookie') || '').split(';')[0];
    const aliceAttempt = await (await fetch(`${apiBase}/api/status?attempt=pair999`, { headers: { cookie: aliceCookie } })).json();
    const charlieAttempt = await (await fetch(`${apiBase}/api/status?attempt=pair999`, { headers: { cookie: reg2Cookie } })).json();
    const bobAliceAttempt = await (await fetch(`${apiBase}/api/status?attempt=abc123`, { headers: { cookie: bobCookie } })).json();
    assert(
      bobPair.status === 202 && bobPairBody.ok === true && bobPairBody.attempt?.id === 'pair999' &&
        apiPairingCalls.some((c) => c.number === '242060000099' && c.owner === 'bob') &&
        bobAttempt.status?.attempt?.id === 'pair999' && aliceAttempt.status?.attempt === null && charlieAttempt.status?.attempt === null &&
        bobAliceAttempt.status?.attempt === null && !JSON.stringify(bobAttempt).includes('"owner"') && !JSON.stringify(bobAttempt).includes('24206'),
      'POST /api/pair + GET /api/status : chaque tentative n’est visible que par le compte qui l’a demandée (aucun numéro, aucun propriétaire exposé)',
    );
    const bobToAlice = await jsonPost('/api/pair', { number: 'abc' }, bobCookie);
    assert(bobToAlice.status === 400 && !/24206/.test(await bobToAlice.text()), 'POST /api/pair : erreur sans numéro ni détail interne');

    const regAgain = await jsonPost('/api/auth/login', { name: 'alice', password: 'secret123' });
    assert(regAgain.status === 200, 'POST /api/auth/register : les comptes existants restent intacts');

    // Limitation : 10 échecs par IP puis 429 (même avec le bon mot de passe).
    for (let i = 0; i < 10; i += 1) await jsonPost('/api/auth/login', { name: 'alice', password: `faux${i}` });
    const limited = await jsonPost('/api/auth/login', { name: 'alice', password: 'secret123' });
    const limitedBody = await limited.json();
    assert(limited.status === 429 && limitedBody.ok === false && typeof limitedBody.error === 'string' && /tentatives/i.test(limitedBody.error), 'POST /api/auth/login : 429 après 10 échecs (message lisible)');
    for (let i = 0; i < 4; i += 1) await jsonPost('/api/auth/forgot', { email: 'bob@example.com' });
    const forgotLimited = await jsonPost('/api/auth/forgot', { email: 'bob@example.com' });
    assert(forgotLimited.status === 429, 'POST /api/auth/forgot : 429 après 5 demandes par IP (anti-abus)');
  } finally {
    await new Promise((resolve) => api.close(resolve));
    fs.rmSync(apiAccountsFile, { force: true });
  }

  console.log(`\n${failures ? '✗' : '✓'} ${checks - failures}/${checks} vérifications réussies.`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error('\n✗ Vérification interrompue :', error.stack || error.message);
  process.exit(1);
});
