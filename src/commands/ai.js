'use strict';

/* Mob-X-Ultra — AI : questions/réponses et génération ou transformation d'images.
   Texte : API compatible OpenAI (sans clé via text.pollinations.ai, ou AI_API_KEY).
   Images : image.pollinations.ai ; une image citée est hébergée temporairement
   puis transformée (modèle kontext). */

const { config } = require('../config');
const { askAI, generateImage } = require('../ai');
const { uploadMedia } = require('../upload');
const { argText } = require('./_helpers');

function textCommand({ name, aliases = [], desc, system }) {
  return {
    name,
    aliases,
    category: 'ai',
    desc,
    usage: `${name} <question>`,
    run: async (ctx) => {
      const prompt = argText(ctx);
      if (!prompt) return ctx.reply(`🤖 Usage : ${ctx.prefix}${name} <ta question>`);
      try {
        const answer = await askAI(prompt, { system });
        return ctx.reply(`🤖 *${ctx.settings.botName} IA*\n\n${answer.slice(0, 3500)}`);
      } catch (error) {
        return ctx.reply(`❌ IA indisponible pour le moment (${error.message}). Réessaie dans un instant ou configure AI_API_KEY.`);
      }
    },
  };
}

function imageCommand({ name, aliases = [], desc, style = '', model = '', needsImage = false, keepOriginal = 0.75 }) {
  return {
    name,
    aliases,
    category: 'ai',
    desc,
    usage: `${name} <description>${needsImage ? ' (en réponse à une image)' : ''}`,
    run: async (ctx) => {
      const instruction = argText(ctx);
      const media = await ctx.findMedia(['image']).catch(() => null);
      if (needsImage && !media) {
        return ctx.reply(`🖼️ Réponds à une image avec *${ctx.prefix}${name} ${instruction || 'ta consigne'}*.`);
      }
      if (!instruction && !media) {
        return ctx.reply(`🎨 Usage : ${ctx.prefix}${name} <description de l'image>`);
      }
      let imageUrl = '';
      if (media) {
        try {
          imageUrl = await uploadMedia(media.buffer, `mobx-${name}.jpg`, 'image/jpeg');
        } catch {
          imageUrl = '';
        }
      }
      const prompt = [style, instruction || 'garde le même sujet et améliore les détails'].filter(Boolean).join('. ');
      try {
        const { buffer, type } = await generateImage(prompt, {
          model,
          imageUrl,
          width: 1024,
          height: 1024,
        });
        await ctx.send({ image: buffer, mimetype: type, caption: `🎨 *${name}* • ${prompt.slice(0, 160)}` });
      } catch (error) {
        return ctx.reply(`❌ Génération d'image impossible (${error.message}). Le service d'images est peut-être saturé : réessaie dans un instant.`);
      }
    },
  };
}

function videoCommand(name, desc) {
  return {
    name,
    category: 'ai',
    desc,
    usage: `${name} <description>`,
    run: async (ctx) => {
      const prompt = argText(ctx);
      if (!prompt) return ctx.reply(`🎬 Usage : ${ctx.prefix}${name} <description de la vidéo>`);
      return ctx.reply(
        [
          `🎬 *${name}*`,
          'La génération de vidéos par IA n\'est pas disponible sans service payant (Sora, Runway, Veo…).',
          `▸ Astuce : génère d'abord une image avec ${ctx.prefix}imagine ${prompt.slice(0, 80)}`,
          '▸ Ou ajoute une clé de service vidéo sur le serveur (variable AI_VIDEO_KEY) pour l\'activer.',
        ].join('\n'),
      );
    },
  };
}

module.exports = [
  textCommand({
    name: 'ai',
    aliases: ['chat', 'ask'],
    desc: 'Pose une question à l\'assistant IA',
    system: 'Tu es Mob-X-Ultra, un assistant WhatsApp utile, amical et bref. Réponds en français, en 6 lignes maximum, sans markdown complexe.',
  }),
  textCommand({
    name: 'gpt',
    desc: 'Question à GPT (assistant généraliste)',
    system: 'Tu es un assistant de type GPT, précis et concis. Réponds en français en 6 lignes maximum.',
  }),
  textCommand({
    name: 'qwen',
    desc: 'Question à Qwen (assistant généraliste)',
    system: 'Tu es un assistant de type Qwen, clair et direct. Réponds en français en 6 lignes maximum.',
  }),
  textCommand({
    name: 'allam',
    desc: 'Question à Allam (assistant généraliste)',
    system: 'Tu es un assistant de type Allam, cultivé et concis. Réponds dans la langue de la question, en 6 lignes maximum.',
  }),
  imageCommand({ name: 'imagine', aliases: ['genimage'], desc: 'Crée une image à partir d\'une description', style: 'image créative, très détaillée, éclairage soigné' }),
  imageCommand({ name: 'flux', desc: 'Crée une image avec le modèle Flux', model: 'flux', style: 'photographie réaliste, haute définition' }),
  imageCommand({ name: 'dalle', desc: 'Crée une image de style DALL·E', model: 'flux', style: 'illustration numérique créative, rendu 3D soigné' }),
  imageCommand({ name: 'diffusion', desc: 'Crée une image par diffusion (artistique)', model: 'flux', style: 'art numérique onirique, couleurs riches, haute définition' }),
  imageCommand({ name: 'bananagen', desc: 'Crée une image créative (style Nano Banana)', model: 'flux', style: 'photoréaliste, créatif, composition originale' }),
  imageCommand({ name: 'imageedit', desc: 'Retouche l\'image citée selon ta consigne', needsImage: true, style: 'retouche fidèle de l\'image' }),
  imageCommand({ name: 'editai', aliases: ['ai-edit'], desc: 'Modifie l\'image citée avec l\'IA', needsImage: true, style: 'édition intelligente de l\'image, garde le sujet' }),
  imageCommand({ name: 'toanime', desc: 'Transforme une image en style anime', style: 'style anime japonais, couleurs vives, trait net' }),
  imageCommand({ name: 'ghibli', desc: 'Transforme une image en style Studio Ghibli', style: 'style Studio Ghibli, peinture douce, nature lumineuse' }),
  imageCommand({ name: 'tochibi', desc: 'Transforme une image en style chibi mignon', style: 'style chibi, grosse tête, yeux brillants, mignon' }),
  imageCommand({ name: 'tocartoon', desc: 'Transforme une image en dessin animé', style: 'style dessin animé cartoon, contours nets, couleurs vives' }),
  imageCommand({ name: 'topixar', desc: 'Transforme une image en style Pixar 3D', style: 'style Pixar 3D, personnage mignon, rendu cinématographique' }),
  imageCommand({ name: 'todisney', desc: 'Transforme une image en personnage Disney', style: 'style Disney, personnage de dessin animé 3D, grands yeux expressifs' }),
  imageCommand({ name: 'tomanga', desc: 'Transforme une image en planche manga', style: 'style manga noir et blanc, trames, expression intense' }),
  imageCommand({ name: 'tofigure', desc: 'Transforme une image en figurine de collection', style: 'figurine de collection sur socle, éclairage studio, détails réalistes' }),
  imageCommand({ name: 'toroblox', desc: 'Transforme une image en personnage Roblox', style: 'personnage Roblox blocky, style jeu vidéo' }),
  imageCommand({ name: 'topolaroid', desc: 'Transforme une image en photo polaroid vintage', style: 'photo polaroid instantanée vintage, cadre blanc, tons chauds' }),
  imageCommand({ name: 'tobald', desc: 'Rend la personne de l\'image chauve', style: 'personne chauve, sans aucun cheveu, crâne lisse, garde le visage et la tenue' }),
  videoCommand('txt2video', 'Génère une vidéo à partir d\'un texte (service vidéo requis)'),
  videoCommand('sora', 'Génère une vidéo IA de style Sora (service vidéo requis)'),
];
