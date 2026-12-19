'use strict';

/* Mob-X-Ultra — 𝗖𝗼𝗺𝗽𝗹𝗶𝗺𝗲𝗻𝘁 : mots doux, compliments, citations d'amour et câlins.
   Tout vient de banques locales (texts/fun.js) : aucune connexion nécessaire. */

const fun = require('../texts/fun');

function mentionOf(ctx) {
  const first = ctx.mentioned?.[0];
  return first ? `@${String(first).split('@')[0].split(':')[0]}` : '';
}

/* Construit un message : « @membre + phrase » si un membre est mentionné. */
function sweet(ctx, emoji, title, line) {
  const who = mentionOf(ctx);
  const mentions = ctx.mentioned?.length ? ctx.mentioned : undefined;
  const text = `${emoji} *${title}*${who ? ` pour ${who}` : ''}\n${line}`;
  return ctx.sock.sendMessage(ctx.chat, { text, mentions }, { quoted: ctx.msg });
}

function command(name, aliases, desc, title, emoji, bank, usage) {
  return {
    name,
    aliases,
    category: 'compliment',
    desc,
    usage: usage || `${name} [@membre]`,
    run: async (ctx) => sweet(ctx, emoji, title, fun.pick(bank)),
  };
}

module.exports = [
  command('compliment', ['complimente'], 'Envoie un compliment sincère', 'Compliment', '💖', fun.COMPLIMENT),
  command('praise', ['bravo', 'felicitation', 'félicitation'], 'Félicite quelqu\'un pour une réussite', 'Bravo', '👏', fun.PRAISE),
  command('flirt', ['charme'], 'Envoie une phrase de charme', 'Flirt', '😍', fun.FLIRT),
  command('pickupline', ['pickup', 'pickuplines', 'drague'], 'Envoie une phrase de drague', 'Pick-up line', '😘', fun.PICKUPLINES, 'pickupline [@membre]'),
  command('lovequote', ['lovequotes', 'citation'], 'Envoie une citation sur l\'amour', 'Citation d\'amour', '💌', fun.LOVEQUOTES, 'lovequote'),
  {
    name: 'hug',
    emoji: '🤗',
    category: 'compliment',
    desc: 'Envoie un câlin à quelqu\'un (ou à tout le groupe)',
    usage: 'hug [@membre]',
    aliases: ['calin', 'câlin'],
    run: async (ctx) => {
      const who = mentionOf(ctx);
      const mentions = ctx.mentioned?.length ? ctx.mentioned : undefined;
      const text = who
        ? `🤗 *Câlin !*\n${who} reçoit un énorme câlin plein de douceur. 🤗💕`
        : '🤗 *Câlin général !*\nTout le monde reçoit un câlin plein de douceur. 🤗💕';
      return ctx.sock.sendMessage(ctx.chat, { text, mentions }, { quoted: ctx.msg });
    },
  },
];
