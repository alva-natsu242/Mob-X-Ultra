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

  /* 2. Registre --------------------------------------------------------- */
  section('Registre des commandes');
  const registry = require('../src/commands');
  const { config } = require('../src/config');
  const utils = require('../src/utils');

  const expected = { owner: 6, group: 8, tool: 9, bug: 6 };
  // 6 + 8 + 9 + 6 = 29 commandes de catégorie, + `menu` = 30 au total.
  const names = registry.list().map((cmd) => cmd.name);
  assert(names.length === 29, `29 commandes de catégorie enregistrées (${names.length})`);
  assert(new Set(names).size === names.length, 'aucun nom en double');
  const counts = registry.counts();
  for (const [key, count] of Object.entries(expected)) {
    assert(counts[key] === count, `${key} : ${count} commandes (${counts[key]})`);
  }
  for (const cmd of registry.list()) {
    if (typeof cmd.run !== 'function' || !cmd.desc || !cmd.usage) {
      fail(`commande incomplète : ${cmd.name}`);
    }
  }
  ok('chaque commande a un nom, une description, un usage et une fonction run');
  assert(registry.all.length === 30, `29 commandes de catégorie + menu = 30 commandes (${registry.all.length})`);
  for (const cat of ['ownermenu', 'groupmenu', 'toolmenu', 'bugmenu', 'menu', 'vv', 'bugreport', 'readmore']) {
    assert(Boolean(registry.get(cat)), `commande accessible : ${cat}`);
  }
  assert(registry.get('owner')?.name === 'ownermenu', 'alias owner → ownermenu');
  assert(registry.get('s')?.name === 'sticker', 'alias s → sticker');

  /* 3. Menus ------------------------------------------------------------ */
  section('Menus');
  const fakeBot = { ownerLabel: () => `Alva Dev 🇨🇬 · +242060000000`, ownerNumbers: () => ['242060000000'] };
  const ctx = {
    prefix: '.',
    settings: { botName: 'Mob-X-Ultra', mode: 'public', prefix: '.' },
    bot: fakeBot,
  };
  const main = registry.getMainMenu(ctx);
  assert(main.includes('Alva Dev'), 'le menu principal signe Alva Dev');
  assert(main.includes('OWNER MENU') && main.includes('GROUP MENU') && main.includes('TOOL MENU') && main.includes('BUG MENU'), 'le menu liste les 4 catégories');
  assert(main.includes('.ownermenu') && main.includes('.groupmenu') && main.includes('.toolmenu') && main.includes('.bugmenu'), 'le menu donne les 4 sous-menus');
  for (const key of ['owner', 'group', 'tool', 'bug']) {
    const sub = registry.getCategoryMenu(ctx, key);
    assert(Boolean(sub && sub.includes('.') && sub.includes('Alva Dev')), `sous-menu ${key} généré`);
  }
  assert(registry.getMainMenu(ctx).includes('Commandes: 30'), 'le menu principal annonce 30 commandes (menu inclus)');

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
    '▸ Commandes: 30',
    '━━━━━━━━━━━━━━━━━',
  ].join('\n');
  assert(welcome === expectedWelcome, 'message de bienvenue au format demandé');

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
    bot.sock.sendMessage = async (jid, content) => {
      const result = { key: { id: `SENT${sent.length + 1}` } };
      sent.push({ jid, content, result });
      return result;
    };
    await bot.handleMessage(
      {
        key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'BAE5CMD' },
        message: { conversation: '.menu' },
      },
      { selfChat: true },
    );
    const menuText = (sent[0]?.content.text || sent[0]?.content.caption) || '';
    assert(
      sent.length === 1 && /OWNER MENU/.test(menuText) && /Commandes: 30/.test(menuText),
      '.menu depuis le chat perso renvoie le menu',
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
    const personal = (sent[0]?.content.text || sent[0]?.content.caption) || '';
    assert(sent.length === 1 && /OWNER MENU/.test(personal), 'onMessagesUpsert : message perso fromMe traité');

    sent.length = 0;
    await bot.onMessagesUpsert({
      type: 'notify',
      messages: [
        { key: { remoteJid: '242060000001@s.whatsapp.net', fromMe: true, id: 'SENT1' }, message: { conversation: '.menu' } },
        { key: { remoteJid: '242069999999@s.whatsapp.net', fromMe: true, id: 'AUTRE' }, message: { conversation: '.menu' } },
        { key: { remoteJid: '242069999999@s.whatsapp.net', fromMe: false, id: 'AUTRE2' }, message: { conversation: '.menu' } },
      ],
    });
    const otherReply = (sent[0]?.content.text || sent[0]?.content.caption) || '';
    assert(
      sent.length === 1 && sent[0].jid === '242069999999@s.whatsapp.net' && /OWNER MENU/.test(otherReply),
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
            total: 30,
          }) &&
        !sent[0].content.image,
      'sendWelcome : texte seul, sans image',
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  /* 6. Fichiers du site et image du menu -------------------------------- */
  section('Site et image');
  for (const rel of ['index.js', 'src/sessions.js', 'src/web/server.js', 'src/web/public/index.html', 'src/web/public/style.css', 'src/web/public/app.js', 'src/web/public/favicon.svg']) {
    assert(fs.existsSync(path.join(ROOT, rel)), `fichier présent : ${rel}`);
  }
  const menuImage = path.join(config.assetsDir, 'menu.jpg');
  assert(fs.existsSync(menuImage) && fs.statSync(menuImage).size > 20000, 'image du menu présente (assets/menu.jpg)');
  const html = fs.readFileSync(path.join(ROOT, 'src/web/public/index.html'), 'utf8');
  assert(html.includes('Alva Dev'), 'le site signe Alva Dev');
  assert(!/https?:\/\/(?!fonts\.)/.test(html.replace(/https:\/\/fonts\.(googleapis|gstatic)\.com/g, '')), 'le site ne charge aucune ressource externe hors polices');
  const appJs = fs.readFileSync(path.join(ROOT, 'src/web/public/app.js'), 'utf8');
  assert(!appJs.includes('intro-cmd'), 'app.js ne référence plus l\'ancien texte d\'intro');
  assert(
    html.includes('id="btn-new-pair"') && html.includes('id="linked-items"') && html.includes('id="btn-back-connected"'),
    'site : bouton « Jumeler un autre numéro », liste des appareils et retour',
  );
  assert(
    !html.includes('class="chips"') && !html.includes('Une fois lié') && !html.includes('intro-text'),
    'site : paragraphe d\'intro, chips et note retirés',
  );
  assert(
    appJs.includes('/api/session/') && appJs.includes('mx-attempt') && appJs.includes('?attempt='),
    'app.js : suit la tentative et cible les actions propriétaire par session',
  );

  console.log(`\n${failures ? '✗' : '✓'} ${checks - failures}/${checks} vérifications réussies.`);
  process.exit(failures ? 1 : 0);
}

main().catch((error) => {
  console.error('\n✗ Vérification interrompue :', error.stack || error.message);
  process.exit(1);
});
