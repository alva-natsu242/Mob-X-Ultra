'use strict';

/* Mob-X-Ultra — 𝗠𝗲𝗱𝗶𝗮 · AUDIO : effets sur un audio (réponds à un audio,
   une note vocale ou une vidéo avec .<effet>). Traitement local avec ffmpeg ;
   si ffmpeg manque, la commande le dit simplement. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

/* Effet → filtre ffmpeg (-af). */
const EFFECTS = {
  bass: { emoji: '🔊', desc: 'Renforce les basses', af: 'equalizer=f=100:t=q:w=1:g=12,equalizer=f=60:t=q:w=1:g=10' },
  deep: { emoji: '🌊', desc: 'Voix / son plus grave et profond', af: 'asetrate=44100*0.8,aresample=44100,atempo=1.12' },
  blown: { emoji: '💥', desc: 'Son saturé et compressé', af: 'volume=8,acompressor=threshold=-12dB:ratio=20:attack=1:release=40' },
  earrape: { emoji: '🔇', desc: 'Saturation extrême (baisse le volume avant)', af: 'volume=14,acrusher=level_in=1:level_out=1:bits=5:mode=log:aa=1,alimiter=limit=0.95' },
  fast: { emoji: '⏩', desc: 'Accélère l\'audio', af: 'atempo=1.35' },
  slow: { emoji: '🐢', desc: 'Ralentit l\'audio', af: 'atempo=0.75' },
  fat: { emoji: '🎚️', desc: 'Son plus large et plus gras', af: 'bass=g=10,dynaudnorm,extrastereo=m=1.6' },
  squirrel: { emoji: '🐿️', desc: 'Voix d\'écureuil (aiguë)', af: 'asetrate=44100*1.4,aresample=44100' },
  nightcore: { emoji: '🌙', desc: 'Style nightcore (plus rapide et plus aigu)', af: 'asetrate=44100*1.25,aresample=44100,atempo=1.08' },
  robot: { emoji: '🤖', desc: 'Voix robotique', af: 'asetrate=44100*0.92,aresample=44100,vibrato=f=24:d=0.8,acrusher=bits=10:mix=0.9' },
  areverse: { emoji: '🔄', desc: 'Joue l\'audio à l\'envers', af: 'areverse' },
  '8d': { emoji: '🎧', desc: 'Effet 8D (le son tourne autour de la tête)', af: 'apulsator=hz=0.125,extrastereo=m=2.5' },
  echo: { emoji: '📢', desc: 'Ajoute un écho', af: 'aecho=0.8:0.9:1000:0.3' },
  reverb: { emoji: '🏟️', desc: 'Ajoute une réverbération', af: 'aecho=0.8:0.9:40|60:0.4|0.3' },
  vibrato: { emoji: '〰️', desc: 'Ajoute un vibrato', af: 'vibrato=f=6.5:d=0.6' },
  tremolo: { emoji: '📳', desc: 'Ajoute un trémolo (volume qui ondule)', af: 'tremolo=f=5:d=0.8' },
  radio: { emoji: '📻', desc: 'Effet vieille radio', af: 'highpass=f=500,lowpass=f=2800,acrusher=bits=8,volume=2' },
  alien: { emoji: '👽', desc: 'Voix d\'alien', af: 'asetrate=44100*1.6,aresample=44100,vibrato=f=12' },
};

const MIME = 'audio/mpeg';

async function hasFfmpeg() {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/* Applique un filtre ffmpeg à un buffer audio et renvoie un MP3. */
async function applyFilter(buffer, af, name = 'audio') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-audio-'));
  const input = path.join(dir, 'in.ogg');
  const output = path.join(dir, 'out.mp3');
  try {
    fs.writeFileSync(input, buffer);
    await execFileAsync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, '-af', af, '-b:a', '128k', output], {
      timeout: 45000,
    });
    const out = fs.readFileSync(output);
    if (!out.length) throw new Error('sortie vide');
    return { buffer: out, name };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function audioTarget(ctx, label) {
  return ctx.findMedia ? ctx.findMedia(['audio', 'video']) : null;
}

function makeEffectCommand(key, def) {
  return {
    name: key === '8d' ? '8d' : key,
    emoji: def.emoji,
    category: 'media',
    desc: def.desc,
    usage: `${key} (en réponse à un audio, une note vocale ou une vidéo)`,
    run: async (ctx) => {
      const media = await audioTarget(ctx, key);
      if (!media) return ctx.reply(`${def.emoji} Réponds à un audio, une note vocale ou une vidéo avec *${ctx.prefix}${key}*.`);
      if (!(await hasFfmpeg())) {
        return ctx.reply('❌ ffmpeg n\'est pas installé sur ce serveur : impossible de modifier l\'audio.');
      }
      try {
        const out = await applyFilter(media.buffer, def.af, key);
        await ctx.send({ audio: out.buffer, mimetype: MIME, fileName: `${key}.mp3` });
      } catch (error) {
        await ctx.reply(`❌ Effet *${key}* impossible : ${String(error.message || error).slice(0, 120)}`);
      }
    },
  };
}

const EFFECT_COMMANDS = Object.entries(EFFECTS).map(([key, def]) => makeEffectCommand(key, def));

function numberArg(ctx, fallback, min, max) {
  const raw = String(ctx.args[0] || '').replace(',', '.');
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(max, Math.max(min, value));
}

const EXTRA = [
  {
    name: 'volume',
    emoji: '🔉',
    category: 'media',
    desc: 'Change le volume d\'un audio (0.1 à 10, défaut 2)',
    usage: 'volume [1-10] (en réponse à un audio)',
    run: async (ctx) => {
      const media = await audioTarget(ctx);
      if (!media) return ctx.reply(`🔉 Réponds à un audio avec *${ctx.prefix}volume 2* (volume ×2).`);
      if (!(await hasFfmpeg())) return ctx.reply('❌ ffmpeg n\'est pas installé sur ce serveur : impossible de modifier l\'audio.');
      const factor = numberArg(ctx, 2, 0.1, 10);
      try {
        const out = await applyFilter(media.buffer, `volume=${factor}`, 'volume');
        await ctx.send({ audio: out.buffer, mimetype: MIME, fileName: 'volume.mp3' });
      } catch (error) {
        await ctx.reply(`❌ Volume impossible : ${String(error.message || error).slice(0, 120)}`);
      }
    },
  },
  {
    name: 'tempo',
    emoji: '⏱️',
    category: 'media',
    desc: 'Change la vitesse d\'un audio sans changer la voix (0.5 à 2, défaut 1.5)',
    usage: 'tempo [0.5-2] (en réponse à un audio)',
    run: async (ctx) => {
      const media = await audioTarget(ctx);
      if (!media) return ctx.reply(`⏱️ Réponds à un audio avec *${ctx.prefix}tempo 1.5* (plus rapide) ou *${ctx.prefix}tempo 0.8* (plus lent).`);
      if (!(await hasFfmpeg())) return ctx.reply('❌ ffmpeg n\'est pas installé sur ce serveur : impossible de modifier l\'audio.');
      const factor = numberArg(ctx, 1.5, 0.5, 2);
      try {
        const out = await applyFilter(media.buffer, `atempo=${factor}`, 'tempo');
        await ctx.send({ audio: out.buffer, mimetype: MIME, fileName: 'tempo.mp3' });
      } catch (error) {
        await ctx.reply(`❌ Tempo impossible : ${String(error.message || error).slice(0, 120)}`);
      }
    },
  },
  {
    name: 'audiofx',
    emoji: '🎛️',
    category: 'media',
    desc: 'Liste les effets audio disponibles (.bass, .nightcore, .8d…)',
    usage: 'audiofx',
    run: async (ctx) => {
      const lines = Object.entries(EFFECTS).map(([key, def]) => `▸ ${def.emoji} *${ctx.prefix}${key}* — ${def.desc}`);
      return ctx.reply(
        [
          '🎛️ *EFFETS AUDIO*',
          'Réponds à un audio, une note vocale ou une vidéo avec une commande :',
          '',
          ...lines,
          `▸ 🔉 *${ctx.prefix}volume <1-10>* — change le volume`,
          `▸ ⏱️ *${ctx.prefix}tempo <0.5-2>* — change la vitesse`,
        ].join('\n'),
      );
    },
  },
];

module.exports = [...EFFECT_COMMANDS, ...EXTRA];
