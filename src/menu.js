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
const { t } = require('./i18n');

const CATEGORIES = {
  system: { key: 'system', title: '𝗦𝘆𝘀𝘁𝗲𝗺', hint: 'Commandes de base du bot' },
  privacy: { key: 'privacy', title: '𝗣𝗿𝗶𝘃𝗮𝗰𝘆', hint: 'Réglages, protection et confidentialité' },
  chat: { key: 'chat', title: '𝗖𝗵𝗮𝘁', hint: 'Conversation : archiver, épingler, lire, transférer' },
  media: { key: 'media', title: '𝗠𝗲𝗱𝗶𝗮', hint: 'Téléchargements et conversions' },
  audio: { key: 'audio', title: '𝗔𝘂𝗱𝗶𝗼', hint: 'Effets audio : 8D, bass, nightcore, volume…' },
  converter: { key: 'converter', title: '𝗖𝗼𝗻𝘃𝗲𝗿𝘁𝗲𝗿', hint: 'Stickers, images et conversions' },
  logo: { key: 'logo', title: '𝗟𝗼𝗴𝗼', hint: 'Logos stylés à partir d\'un texte' },
  group: { key: 'group', title: '𝗚𝗿𝗼𝘂𝗽', hint: 'Gestion des groupes' },
  ai: { key: 'ai', title: 'AI', hint: 'Intelligence artificielle et images' },
  personal: { key: 'personal', title: '𝗣𝗲𝗿𝘀𝗼𝗻𝗮𝗹', hint: 'Outils du quotidien' },
  game: { key: 'game', title: '𝗚𝗮𝗺𝗲', hint: 'Petits jeux' },
  fun: { key: 'fun', title: '𝗔𝗱𝘃𝗲𝗿', hint: 'Blagues, défis et découvertes' },
  compliment: { key: 'compliment', title: '𝗖𝗼𝗺𝗽𝗹𝗶𝗺𝗲𝗻𝘁', hint: 'Mots doux et compliments' },
};

const ORDER = ['system', 'privacy', 'chat', 'media', 'audio', 'converter', 'logo', 'group', 'ai', 'personal', 'game', 'fun', 'compliment'];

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

/* Page du menu « livre » (.menu2) : même encadrement que le menu simple —
   l'en-tête Mob-X-Ultra, puis le bloc de la rubrique (une page = un bloc). */
function bookPage({ prefix, botName, ownerName, userLabel, runtime, version, section, sections, page, pages }) {
  const list = ((sections && sections.length ? sections : [section]) || []).filter(Boolean);
  // En-tête très bref (le nom des rubriques est déjà dans chaque cadre) :
  // WhatsApp coupe le corps d'une carte vers ~600 caractères / ~50 lignes
  // avec « Voir plus », et laisse alors un grand espace vide sous la carte.
  const head = [
    '> ✦  M O B - X - U L T R A  ✦',
    `> ▸ Page : ${page}/${pages}`,
  ].join('\n');
  const blocks = list.map((item) => listBlock(item.title, item.items));
  return [head, ...blocks].join('\n\n').trimEnd();
}

/* Complète une page avec des lignes « │ » (avant le dernier ╰───╯) pour
   qu'elle ait exactement `lines` lignes : toutes les cartes du carrousel ont
   alors la même hauteur. WhatsApp supprime les lignes vides en fin de
   message, d'où le caractère « │ » plutôt qu'une ligne vide. */
function padBookPage(text, lines) {
  const rows = String(text || '').split('\n');
  const missing = lines - rows.length;
  if (missing <= 0) return rows.join('\n');
  const last = rows.lastIndexOf(BOX_BOTTOM);
  const at = last >= 0 ? last : rows.length;
  rows.splice(at, 0, ...Array(missing).fill('│'));
  return rows.join('\n');
}

/* Message de bienvenue envoyé au propriétaire quand la session se connecte. */
function welcomeText({ botName, ownerLabel, prefix, mode, total, lang = 'fr' }) {
  return t(lang, 'welcome.body', { botName, ownerLabel, prefix, mode, total });
}

module.exports = { CATEGORIES, ORDER, mainMenu, listBlock, bookPage, padBookPage, welcomeText };
