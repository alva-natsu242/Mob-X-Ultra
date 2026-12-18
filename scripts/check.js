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

function main() {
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

  /* 5. Fichiers du site et image du menu -------------------------------- */
  section('Site et image');
  for (const rel of ['index.js', 'src/web/server.js', 'src/web/public/index.html', 'src/web/public/style.css', 'src/web/public/app.js', 'src/web/public/favicon.svg']) {
    assert(fs.existsSync(path.join(ROOT, rel)), `fichier présent : ${rel}`);
  }
  const menuImage = path.join(config.assetsDir, 'menu.jpg');
  assert(fs.existsSync(menuImage) && fs.statSync(menuImage).size > 20000, 'image du menu présente (assets/menu.jpg)');
  const html = fs.readFileSync(path.join(ROOT, 'src/web/public/index.html'), 'utf8');
  assert(html.includes('Alva Dev'), 'le site signe Alva Dev');
  assert(!/https?:\/\/(?!fonts\.)/.test(html.replace(/https:\/\/fonts\.(googleapis|gstatic)\.com/g, '')), 'le site ne charge aucune ressource externe hors polices');

  console.log(`\n${failures ? '✗' : '✓'} ${checks - failures}/${checks} vérifications réussies.`);
  process.exit(failures ? 1 : 0);
}

try {
  main();
} catch (error) {
  console.error('\n✗ Vérification interrompue :', error.stack || error.message);
  process.exit(1);
}
