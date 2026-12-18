'use strict';

/*
 * Mob-X-Ultra — registre des commandes.
 * Chaque module exporte un tableau de commandes :
 *   { name, emoji, category, desc, usage, aliases, ownerOnly, groupOnly, adminOnly, botAdminOnly, run(ctx) }
 */

const owner = require('./owner');
const group = require('./group');
const tool = require('./tool');
const bug = require('./bug');
const { mainMenu, categoryMenu, CATEGORIES, ORDER } = require('../menu');

const modules = [...owner, ...group, ...tool, ...bug];

const byName = new Map();
for (const cmd of modules) {
  if (byName.has(cmd.name)) throw new Error(`Commande en double : ${cmd.name}`);
  byName.set(cmd.name, cmd);
  for (const alias of cmd.aliases || []) {
    if (!byName.has(alias)) byName.set(alias, cmd);
  }
}

const menuCommand = {
  name: 'menu',
  emoji: '📜',
  category: null,
  desc: 'Affiche le menu principal Mob-X-Ultra',
  usage: 'menu',
  aliases: ['start', 'aide', 'help'],
  run: async (ctx) => ctx.bot.sendMainMenu(ctx),
};

// `menu` est enregistré comme les autres pour que .menu (et ses alias) soit trouvé.
byName.set(menuCommand.name, menuCommand);
for (const alias of menuCommand.aliases) {
  if (!byName.has(alias)) byName.set(alias, menuCommand);
}

const all = [menuCommand, ...modules];

function get(name) {
  return byName.get(String(name || '').toLowerCase());
}

function list() {
  return modules;
}

function counts() {
  const out = {};
  for (const key of ORDER) out[key] = 0;
  for (const cmd of modules) {
    if (cmd.category in out) out[cmd.category] += 1;
  }
  return out;
}

function getCategoryMenu(ctx, categoryKey) {
  const c = CATEGORIES[categoryKey];
  if (!c) return null;
  return categoryMenu(categoryKey, {
    prefix: ctx.prefix,
    commands: modules,
    ownerLabel: ctx.bot.ownerLabel(),
    botName: ctx.settings.botName,
    mode: ctx.settings.mode,
  });
}

function getMainMenu(ctx) {
  return mainMenu({
    prefix: ctx.prefix,
    botName: ctx.settings.botName,
    mode: ctx.settings.mode,
    ownerLabel: ctx.bot.ownerLabel(),
    total: all.length,
    counts: counts(),
  });
}

module.exports = { all, get, list, counts, getMainMenu, getCategoryMenu, CATEGORIES, ORDER };
