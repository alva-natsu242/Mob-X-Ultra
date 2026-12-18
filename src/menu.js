'use strict';

/* Mob-X-Ultra — construction des menus (principal + sous-menus par catégorie). */

const { config } = require('./config');

const CATEGORIES = {
  owner: {
    key: 'owner',
    title: 'OWNER MENU',
    badge: '🅾️',
    command: 'ownermenu',
    hint: 'Contrôle du bot',
  },
  group: {
    key: 'group',
    title: 'GROUP MENU',
    badge: '👥',
    command: 'groupmenu',
    hint: 'Gestion des groupes',
  },
  tool: {
    key: 'tool',
    title: 'TOOL MENU',
    badge: '🧰',
    command: 'toolmenu',
    hint: 'Outils pratiques',
  },
  bug: {
    key: 'bug',
    title: 'BUG MENU',
    badge: '🐞',
    command: 'bugmenu',
    hint: 'Diagnostic & rapports',
  },
};

const ORDER = ['owner', 'group', 'tool', 'bug'];

function header(title) {
  const bar = '━'.repeat(30);
  return `╭${bar}╮\n┃  ✦ ${title}\n╰${bar}╯`;
}

function mainMenu({ prefix, botName, mode, total, counts, ownerLabel }) {
  const lines = [];
  lines.push(`╔══════════════════════════════╗`);
  lines.push(`   ✦  M O B - X - U L T R A  ✦`);
  lines.push(`╚══════════════════════════════╝`);
  lines.push('');
  lines.push(`▸ Bot      : ${botName}`);
  lines.push(`▸ Owner    : ${ownerLabel}`);
  lines.push(`▸ Préfixe  : ${prefix}`);
  lines.push(`▸ Mode     : ${mode}`);
  lines.push(`▸ Commandes: ${total}`);
  lines.push('');
  for (const key of ORDER) {
    const c = CATEGORIES[key];
    lines.push(`┌─ ${c.badge} ${c.title}  (${counts[key] || 0})`);
    lines.push(`└─ ${prefix}${c.command}  ·  ${c.hint}`);
  }
  lines.push('');
  lines.push(`${prefix}menu  ▸  réafficher ce menu`);
  lines.push('━'.repeat(32));
  lines.push(`Dev : ${config.dev}`);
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

function categoryMenu(categoryKey, { prefix, commands, ownerLabel, botName, mode }) {
  const c = CATEGORIES[categoryKey];
  const list = commands.filter((cmd) => cmd.category === categoryKey);
  const lines = [];
  lines.push(header(c.title));
  lines.push('');
  lines.push(`▸ Bot   : ${botName}   ▸ Mode : ${mode}`);
  lines.push(`▸ Owner : ${ownerLabel}`);
  lines.push(`▸ Total : ${list.length} commandes`);
  lines.push('');
  for (const cmd of list) {
    const usage = `${prefix}${cmd.usage || cmd.name}`;
    lines.push(`┌ ▸ ${usage}`);
    lines.push(`│   ${cmd.desc}`);
    lines.push(`└─`);
  }
  lines.push(`Retour : ${prefix}menu`);
  lines.push('━'.repeat(32));
  lines.push(`Dev : ${config.dev}`);
  return lines.join('\n');
}

module.exports = { CATEGORIES, ORDER, mainMenu, categoryMenu, welcomeText };
