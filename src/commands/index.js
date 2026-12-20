'use strict';

/*
 * Mob-X-Ultra — registre des commandes (version 2.0).
 * Chaque module exporte un tableau de commandes :
 *   { name, emoji, category, desc, usage, aliases, ownerOnly, groupOnly, adminOnly, botAdminOnly, run(ctx) }
 *
 * Un seul menu : getMainMenu(ctx) liste TOUTES les commandes chargées,
 * regroupées par bloc (CATEGORIES / ORDER de src/menu.js).
 */

const system = require('./system');
const privacy = require('./privacy');
const media = require('./media');
const audio = require('./audio');
const converter = require('./converter');
const logo = require('./logo');
const group = require('./group');
const ai = require('./ai');
const personal = require('./personal');
const game = require('./game');
const fun = require('./fun');
const compliment = require('./compliment');
const bug = require('./bug');
const { config } = require('../config');
const { mainMenu, CATEGORIES, ORDER } = require('../menu');
const { formatUptime } = require('../utils');

const modules = [
  ...system,
  ...privacy,
  ...media,
  ...audio,
  ...converter,
  ...logo,
  ...group,
  ...ai,
  ...personal,
  ...game,
  ...fun,
  ...compliment,
  ...bug,
];

const byName = new Map();
const owner = new Map(); // alias ou nom → commande propriétaire

for (const cmd of modules) {
  if (!cmd || !cmd.name || typeof cmd.run !== 'function') {
    throw new Error(`Commande invalide dans le registre : ${cmd && cmd.name ? cmd.name : '?'}`);
  }
  const name = String(cmd.name).toLowerCase();
  if (byName.has(name)) throw new Error(`Commande en double : ${name}`);
  byName.set(name, cmd);
  owner.set(name, cmd);
}

for (const cmd of modules) {
  const name = String(cmd.name).toLowerCase();
  for (const rawAlias of cmd.aliases || []) {
    const alias = String(rawAlias).toLowerCase();
    if (!alias || alias === name) continue;
    const existing = owner.get(alias);
    if (existing && existing !== cmd) {
      throw new Error(`Alias en double : « ${alias} » (${existing.name} et ${name})`);
    }
    owner.set(alias, cmd);
    if (!byName.has(alias)) byName.set(alias, cmd);
  }
}

const all = modules;

/* Commandes accessibles à TOUT LE MONDE (hors commandes « Group », qui
   gardent leurs propres règles adminOnly / botAdminOnly). Toutes les autres
   commandes répondent « Owner Only » à un non-propriétaire. */
const PUBLIC = new Set([
  'menu', 'menu2', 'help', 'ping', 'runtime', 'uptime', 'botinfo', 'infobot', 'list', 'owner', 'pair', 'connect', 'bugreport',
]);

function isPublic(cmd) {
  return Boolean(cmd && PUBLIC.has(String(cmd.name).toLowerCase()));
}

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

/* Liste (nom préfixé) des commandes d'un bloc, dans l'ordre de chargement. */
function itemsOf(categoryKey, prefix = '.') {
  return modules
    .filter((cmd) => cmd.category === categoryKey)
    .map((cmd) => `${prefix}${cmd.menuLabel || cmd.name}`);
}

function sectionsOf(prefix = '.') {
  return ORDER.map((key) => ({
    key,
    title: CATEGORIES[key].title,
    items: itemsOf(key, prefix),
  })).filter((section) => section.items.length);
}

function getMainMenu(ctx = {}) {
  const prefix = ctx.prefix || config.defaultPrefix;
  const bot = ctx.bot || {};
  return mainMenu({
    prefix,
    botName: ctx.settings?.botName || config.botName,
    ownerName: typeof bot.ownerName === 'function' ? bot.ownerName() : config.ownerName,
    userLabel: ctx.userLabel || '—',
    runtime: ctx.runtime || formatUptime(process.uptime()),
    version: config.menuVersion,
    sections: sectionsOf(prefix),
  });
}

module.exports = { all, get, list, counts, itemsOf, sectionsOf, getMainMenu, CATEGORIES, ORDER, PUBLIC, isPublic };
