'use strict';

/* Mob-X-Ultra — 𝗔𝗱𝘃𝗲𝗿 : détente (blagues, animaux, memes, conseils, trivia).
   Les banques locales (texts/fun.js) répondent sans Internet ; les images
   viennent de services publics sans clé (cataas, dog.ceo, meme-api). */

const { fetchJson, fetchBuffer } = require('../net');
const fun = require('../texts/fun');

const CAT_GIF = process.env.CAT_GIF_URL || 'https://cataas.com/cat?width=800';
const DOG_API = 'https://dog.ceo/api/breeds/image/random';
const MEME_API = 'https://meme-api.com/gimme';
const ADVICE_API = 'https://api.adviceslip.com/advice';

function jokeText() {
  return `😄 *Blague*\n${fun.pick(fun.BLAGUES)}`;
}

function command(name, aliases, desc, usage, run) {
  return { name, aliases, category: 'fun', desc, usage, run };
}

module.exports = [
  command('advice', ['conseil'], 'Donne un conseil du jour', 'advice', async (ctx) => {
    let advice = '';
    try {
      const data = await fetchJson(ADVICE_API, { timeout: 12000 });
      advice = data?.slip?.advice || '';
    } catch {
      advice = '';
    }
    if (advice) return ctx.reply(`💡 *Conseil du jour*\n${advice}\n\n_(${fun.pick(fun.ADVICE)})_`);
    return ctx.reply(`💡 *Conseil du jour*\n${fun.pick(fun.ADVICE)}`);
  }),

  command('blague', [], 'Raconte une blague au hasard', 'blague', async (ctx) => ctx.reply(jokeText())),

  command('cat', [], "Envoie la photo d'un chat mignon", 'cat', async (ctx) => {
    await ctx.reply('🐱 Je cherche un chat…');
    try {
      const { buffer, type } = await fetchBuffer(CAT_GIF, { timeout: 25000 });
      await ctx.send({ image: buffer, mimetype: type || 'image/jpeg', caption: '🐱 *Un chat pour toi*' });
    } catch (error) {
      return ctx.reply(`❌ Impossible de récupérer un chat (${error.message}). Réessaie dans un instant.`);
    }
  }),

  command('dare', ['action', 'defi', 'défi'], "Lance un défi à quelqu'un (ou à toi-même)", 'dare [@membre]', async (ctx) => {
    const who = ctx.mentioned?.[0] ? `@${String(ctx.mentioned[0]).split('@')[0].split(':')[0]}` : 'Toi';
    const mentions = ctx.mentioned?.length ? ctx.mentioned : undefined;
    const text = `🔥 *DÉFI* pour ${who}\n${fun.pick(fun.DARES)}`;
    await ctx.sock.sendMessage(ctx.chat, { text, mentions }, { quoted: ctx.msg });
  }),

  command('dog', ['chien'], "Envoie la photo d'un chien mignon", 'dog', async (ctx) => {
    await ctx.reply('🐶 Je cherche un chien…');
    try {
      const data = await fetchJson(DOG_API, { timeout: 15000 });
      if (!data?.message) throw new Error('aucune image');
      const { buffer, type } = await fetchBuffer(data.message, { timeout: 25000 });
      const breed = String(data.message.split('/breeds/')[1]?.split('/')[0] || 'chien').replace(/-/g, ' ');
      await ctx.send({ image: buffer, mimetype: type || 'image/jpeg', caption: `🐶 *Un ${breed} pour toi*` });
    } catch (error) {
      return ctx.reply(`❌ Impossible de récupérer un chien (${error.message}). Réessaie dans un instant.`);
    }
  }),

  command('funfact', ['fait'], 'Partage un fait amusant', 'funfact', async (ctx) => ctx.reply(`🎈 *Le saviez-vous ?*\n${fun.pick(fun.FUNFACTS)}`)),

  command('joke', ['humour'], 'Raconte une blague (alias de blague)', 'joke', async (ctx) => ctx.reply(jokeText())),

  command('meme', ['memes'], 'Envoie un meme aléatoire', 'meme', async (ctx) => {
    await ctx.reply('😂 Je cherche un meme…');
    try {
      const data = await fetchJson(MEME_API, { timeout: 20000 });
      if (!data?.url) throw new Error('aucun meme');
      const { buffer, type } = await fetchBuffer(data.url, { timeout: 25000 });
      const caption = [`😂 *${data.title || 'Meme'}*`, data.subreddit ? `▸ r/${data.subreddit}` : '', data.author ? `▸ u/${data.author}` : ''].filter(Boolean).join('\n');
      await ctx.send({ image: buffer, mimetype: type || 'image/jpeg', caption });
    } catch (error) {
      return ctx.reply(`❌ Impossible de récupérer un meme (${error.message}). Réessaie dans un instant.`);
    }
  }),

  command('trivia', ['quiz'], 'Pose une question de culture générale avec la réponse', 'trivia', async (ctx) => {
    const [question, answer] = fun.pick(fun.TRIVIA);
    return ctx.reply(`🧠 *Question*\n${question}\n\n\n\n🔒 *Réponse* : ${answer}`);
  }),

  command('truth', ['verite', 'vérité'], "Pose une question « Action ou Vérité » à quelqu'un", 'truth [@membre]', async (ctx) => {
    const who = ctx.mentioned?.[0] ? `@${String(ctx.mentioned[0]).split('@')[0].split(':')[0]}` : 'Toi';
    const mentions = ctx.mentioned?.length ? ctx.mentioned : undefined;
    const text = `💬 *VÉRITÉ* pour ${who}\n${fun.pick(fun.TRUTHS)}`;
    await ctx.sock.sendMessage(ctx.chat, { text, mentions }, { quoted: ctx.msg });
  }),
];
