'use strict';

/* Mob-X-Ultra — construction du menu (un seul menu, toutes les commandes) et
   du message de bienvenue. Le dessin reprend le modèle validé :

   ╭────────────────╮
   > ✦  M O B - X - U L T R A  ✦
   > .
   > ▸ User : …
   > ▸ Owner : natsu
   > ▸ Botnam : …
   > ▸ Runtime : …
   > ▸ Version : 2.0
   ╰────────────────╯

   ╭──⫷⫸ 𝗦𝘆𝘀𝘁𝗲𝗺 ⫷⫸──╮
   │
   │☇ .ping
   …
   ╰────────────────╯
*/

const { config } = require('./config');

const CATEGORIES = {
  system: { key: 'system', title: '𝗦𝘆𝘀𝘁𝗲𝗺', hint: 'Commandes de base du bot' },
  privacy: { key: 'privacy', title: '𝗣𝗿𝗶𝘃𝗮𝗰𝘆', hint: 'Réglages, protection et confidentialité' },
  media: { key: 'media', title: '𝗠𝗲𝗱𝗶𝗮', hint: 'Téléchargements et conversions' },
  group: { key: 'group', title: '𝗚𝗿𝗼𝘂𝗽', hint: 'Gestion des groupes' },
  ai: { key: 'ai', title: 'AI', hint: 'Intelligence artificielle et images' },
  personal: { key: 'personal', title: '𝗣𝗲𝗿𝘀𝗼𝗻𝗮𝗹', hint: 'Outils du quotidien' },
  game: { key: 'game', title: '𝗚𝗮𝗺𝗲', hint: 'Petits jeux' },
  fun: { key: 'fun', title: '𝗔𝗱𝘃𝗲𝗿', hint: 'Blagues, défis et découvertes' },
  compliment: { key: 'compliment', title: '𝗖𝗼𝗺𝗽𝗹𝗶𝗺𝗲𝗻𝘁', hint: 'Mots doux et compliments' },
};

const ORDER = ['system', 'privacy', 'media', 'group', 'ai', 'personal', 'game', 'fun', 'compliment'];

const BOX_TOP = '╭────────────────╮';
const BOX_BOTTOM = '╰────────────────╯';

function listBlock(title, items) {
  const lines = [`╭──⫷⫸ ${title} ⫷⫸──╮`, '│'];
  for (const item of items) lines.push(`│☇ ${item}`);
  lines.push(BOX_BOTTOM);
  return lines.join('\n');
}

function mainMenu({ prefix, botName, ownerName, userLabel, runtime, version, sections }) {
  const lines = [
    BOX_TOP,
    '> ✦  M O B - X - U L T R A  ✦',
    `> ${prefix}`,
    `> ▸ User : ${userLabel || '—'}`,
    `> ▸ Owner : ${ownerName || config.ownerName}`,
    `> ▸ Botnam : ${botName}`,
    `> ▸ Runtime : ${runtime || '—'}`,
    `> ▸ Version : ${version || config.menuVersion}`,
    BOX_BOTTOM,
  ];
  for (const section of sections || []) {
    lines.push('');
    lines.push(listBlock(section.title, section.items));
  }
  return lines.join('\n');
}

/* Message de bienvenue envoyé au propriétaire quand la session se connecte. */
function welcomeText({ botName, ownerLabel, prefix, mode, total }) {
  return [
    `✅ *${botName} est en ligne !*`,
    '',
    '╔═════════════════╗',
    '   ✦  M O B - X - U L T R A  ✦',
    '╚═════════════════╝',
    '',
    `▸ Bot      : ${botName}`,
    `▸ Owner    : ${ownerLabel}`,
    `▸ Préfixe  : ${prefix}`,
    `▸ Mode     : ${mode}`,
    `▸ Commandes: ${total}`,
    '━━━━━━━━━━━━━━━━━',
  ].join('\n');
}

module.exports = { CATEGORIES, ORDER, mainMenu, listBlock, welcomeText };
