'use strict';

/* Mob-X-Ultra — petits utilitaires partagés par les modules de commandes. */

const { cleanNumber, resolveTargets, jidUser, formatUptime } = require('../utils');

const SWITCH_ON = new Set(['on', '1', 'true', 'oui', 'yes', 'enable', 'activer', 'actif']);
const SWITCH_OFF = new Set(['off', '0', 'false', 'non', 'no', 'disable', 'desactiver', 'désactiver', 'inactif']);

/* « on »/« off » → true/false ; autre chose → null. */
function parseSwitch(value) {
  const word = String(value || '').trim().toLowerCase();
  if (SWITCH_ON.has(word)) return true;
  if (SWITCH_OFF.has(word)) return false;
  return null;
}

function argText(ctx) {
  return ctx.args.join(' ').trim();
}

/* Numéros ciblés : mention, message cité ou numéro dans le texte. */
function targetsOf(ctx) {
  return resolveTargets({
    argsText: ctx.args.join(' '),
    mentioned: ctx.mentioned,
    quotedParticipant: ctx.quoted?.key?.participant || '',
  });
}

/* Le premier numéro cité (mention, réponse ou texte), ou ''. */
function firstTarget(ctx) {
  const targets = targetsOf(ctx);
  if (targets.length) return targets[0];
  const quoted = jidUser(ctx.quoted?.key?.participant || '');
  if (quoted && !ctx.quoted?.key?.fromMe) return cleanNumber(quoted);
  return '';
}

/* Commande « interrupteur » : .commande (état) ou .commande on|off. */
function toggleCommand({ name, aliases = [], desc, usage, key, label = '', category = 'privacy' }) {
  const title = label || name;
  return {
    name,
    aliases,
    category,
    desc: `${desc} (on/off)`,
    usage: usage || `${name} on|off`,
    run: async (ctx) => {
      const wanted = parseSwitch(ctx.args[0]);
      const store = ctx.bot.store;
      if (wanted === null) {
        const on = store.getCfg(key) === true;
        return ctx.reply(
          `⚙️ *${title}* : ${on ? 'activé ✅' : 'désactivé ❌'}\nUsage : ${ctx.prefix}${usage || `${name} on|off`}`,
        );
      }
      store.setCfg(key, wanted);
      return ctx.reply(`✅ *${title}* ${wanted ? 'activé' : 'désactivé'}.`);
    },
  };
}

function uptimeLabel(seconds = process.uptime()) {
  return formatUptime(seconds);
}

module.exports = { parseSwitch, argText, targetsOf, firstTarget, toggleCommand, uptimeLabel, cleanNumber };
