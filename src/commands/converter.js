'use strict';

/* Mob-X-Ultra — 𝗠𝗲𝗱𝗶𝗮 · CONVERTER : stickers, images, textes et vidéos.
   Transformations locales (sharp + ffmpeg), aucune clé nécessaire. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { request, fetchBuffer } = require('../net');
const { argText, firstTarget } = require('./_helpers');

const execFileAsync = promisify(execFile);

async function sharpLib() {
  try {
    return require('sharp');
  } catch {
    return null;
  }
}

function xml(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}

/* Exécute ffmpeg (fichier temporaire → fichier temporaire) et rend le buffer. */
async function ffmpegRun(buffer, inputExt, outputExt, args = [], timeout = 30000) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-conv-'));
  const input = path.join(dir, `in.${inputExt}`);
  const output = path.join(dir, `out.${outputExt}`);
  try {
    fs.writeFileSync(input, buffer);
    await execFileAsync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, ...args, output], { timeout });
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function imageOf(ctx, kinds = ['image', 'sticker']) {
  const media = await ctx.findMedia(kinds);
  if (!media) return null;
  if (media.kind !== 'sticker') return { buffer: media.buffer, kind: media.kind };
  const sharp = await sharpLib();
  if (!sharp) return { buffer: media.buffer, kind: 'sticker' };
  const png = await sharp(media.buffer, { failOn: 'none' }).png().toBuffer();
  return { buffer: png, kind: 'image' };
}

function stickerOpts(caption) {
  return caption === undefined ? undefined : { caption };
}

/* Sticker texte (image carrée → webp) ; `frames` > 1 → sticker animé. */
async function textSticker(sharp, { text, width = 512, height = 512, bg = '#ffffff', color = '#000000', fontSize = 56, weight = 'bold', blur = 0, frames = 1, font = 'DejaVu Sans, Arial, sans-serif' }) {
  const words = String(text).split(/\s+/).slice(0, 12);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 16) {
      lines.push(line.trim());
      line = w;
    } else line = `${line} ${w}`;
  }
  if (line.trim()) lines.push(line.trim());
  const span = Math.min(fontSize, Math.floor((width - 60) / Math.max(6, ...lines.map((l) => l.length))));
  const body = lines.map((l, i) => `<text x="${width / 2}" y="${height / 2 + (i - (lines.length - 1) / 2) * (span * 1.15) + span * 0.35}" font-family="${font}" font-size="${span}" font-weight="${weight}" text-anchor="middle" fill="${color}">${xml(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${bg}"/>${blur ? `<defs><filter id="b"><feGaussianBlur stdDeviation="${blur}"/></filter></defs>` : ''}<g${blur ? ' filter="url(#b)"' : ''}>${body}</g></svg>`;
  if (frames <= 1) {
    return sharp(Buffer.from(svg)).resize(512, 512, { fit: 'contain', background: bg }).webp({ quality: 85 }).toBuffer();
  }
  const rawFrames = [];
  for (let i = 0; i < frames; i += 1) {
    const t = i / frames;
    const scale = 0.92 + 0.08 * Math.abs(Math.sin(Math.PI * t));
    const size = Math.round(512 * scale);
    const frame = await sharp(Buffer.from(svg)).resize(size, size, { fit: 'contain', background: bg }).png().toBuffer();
    rawFrames.push(await sharp({ create: { width: 512, height: 512, channels: 3, background: bg } }).composite([{ input: frame, gravity: 'center' }]).raw().toBuffer({ resolveWithObject: true }));
  }
  const pageHeight = 512;
  const joined = Buffer.concat(rawFrames.map((f) => f.data));
  return sharp(joined, { raw: { width: 512, height: pageHeight * rawFrames.length, channels: 3 } }).webp({ quality: 80, loop: 0, delay: Array(frames).fill(90), pageHeight }).toBuffer();
}

function textCommands() {
  return [
    {
      name: 'ttp',
      emoji: '🔤',
      category: 'converter',
      desc: 'Transforme un texte en sticker image',
      usage: 'ttp <texte>',
      run: async (ctx) => {
        const text = argText(ctx);
        if (!text) return ctx.reply(`🔤 Usage : *${ctx.prefix}ttp ton texte*`);
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const webp = await textSticker(sharp, { text });
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'brat',
      emoji: '🟩',
      category: 'converter',
      desc: 'Sticker « brat » (fond blanc, texte noir flouté)',
      usage: 'brat <texte>',
      run: async (ctx) => {
        const text = (argText(ctx) || 'brat').toLowerCase();
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const webp = await textSticker(sharp, { text, fontSize: 92, blur: 1.1, weight: 'normal' });
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'bratpink',
      emoji: '🩷',
      category: 'converter',
      desc: 'Sticker « brat » version rose',
      usage: 'bratpink <texte>',
      run: async (ctx) => {
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const webp = await textSticker(sharp, { text: (argText(ctx) || 'brat').toLowerCase(), bg: '#f7c7d9', fontSize: 92, blur: 1.1, weight: 'normal' });
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'bratvid',
      emoji: '🎞️',
      category: 'converter',
      desc: 'Sticker « brat » animé',
      usage: 'bratvid <texte>',
      run: async (ctx) => {
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const webp = await textSticker(sharp, { text: (argText(ctx) || 'brat').toLowerCase(), fontSize: 92, blur: 1.1, weight: 'normal', frames: 6 });
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'bratclassic',
      emoji: '🟢',
      category: 'converter',
      desc: 'Sticker « brat » classique (vert pomme)',
      usage: 'bratclassic <texte>',
      run: async (ctx) => {
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const webp = await textSticker(sharp, { text: (argText(ctx) || 'brat').toLowerCase(), bg: '#8ace00', fontSize: 88, blur: 1.4, weight: 'normal' });
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'attp',
      emoji: '✨',
      category: 'converter',
      desc: 'Sticker animé avec ton texte qui pulse',
      usage: 'attp <texte>',
      run: async (ctx) => {
        const text = argText(ctx);
        if (!text) return ctx.reply(`✨ Usage : *${ctx.prefix}attp ton texte*`);
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        let webp;
        try {
          webp = await textSticker(sharp, { text, bg: '#000000', color: '#00e5ff', fontSize: 64, frames: 8 });
        } catch {
          webp = await textSticker(sharp, { text, bg: '#000000', color: '#00e5ff', fontSize: 64 });
        }
        await ctx.send({ sticker: webp });
      },
    },
    {
      name: 'qc',
      emoji: '💬',
      category: 'converter',
      desc: 'Crée une carte citation d\'un message (réponds au message)',
      usage: 'qc (en réponse à un message)',
      run: async (ctx) => {
        const text = (ctx.quotedText || '').trim() || argText(ctx);
        if (!text) return ctx.reply(`💬 Réponds à un message avec *${ctx.prefix}qc* pour créer une carte citation.`);
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const who = xml((ctx.msg.pushName || 'WhatsApp').slice(0, 30));
        const lines = [];
        let line = '';
        for (const w of text.split(/\s+/).slice(0, 60)) {
          if ((line + ' ' + w).length > 42) {
            lines.push(line);
            line = w;
          } else line = `${line} ${w}`;
        }
        if (line.trim()) lines.push(line);
        const height = 170 + lines.length * 34;
        const body = lines.slice(0, 14).map((l, i) => `<text x="44" y="${130 + i * 34}" font-family="DejaVu Sans, Arial" font-size="24" fill="#1b1b1b">${xml(l)}</text>`).join('');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${height}"><rect width="100%" height="100%" rx="24" fill="#ffffff"/><rect x="0" y="0" width="12" height="100%" fill="#25d366"/><text x="44" y="62" font-family="DejaVu Sans, Arial" font-weight="bold" font-size="26" fill="#128c7e">${who}</text>${body}<text x="44" y="${height - 26}" font-family="DejaVu Sans, Arial" font-size="18" fill="#888">Mob-X-Ultra</text></svg>`;
        const png = await sharp(Buffer.from(svg)).png().toBuffer();
        await ctx.send({ image: png, mimetype: 'image/png', caption: '💬 Citation' });
      },
    },
    {
      name: 'emojimix',
      emoji: '😀',
      category: 'converter',
      desc: 'Mélange deux emojis en un sticker',
      usage: 'emojimix 😀 😎',
      run: async (ctx) => {
        const emojis = ctx.args.join(' ').match(/\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic})*/gu) || [];
        if (emojis.length < 2) return ctx.reply(`😀 Usage : *${ctx.prefix}emojimix 😀 😎* (deux emojis).`);
        const sharp = await sharpLib();
        if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
        const [a, b] = emojis.slice(0, 2).map(xml);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="#ffffff"/><text x="250" y="340" font-size="270" text-anchor="middle">${a}</text><text x="300" y="420" font-size="220" text-anchor="middle" opacity="0.92">${b}</text></svg>`;
        const webp = await sharp(Buffer.from(svg)).webp({ quality: 88 }).toBuffer();
        await ctx.send({ sticker: webp });
      },
    },
  ];
}

const IMAGE_COMMANDS = [
  {
    name: 'simage',
    emoji: '🖼️',
    category: 'converter',
    desc: 'Convertit un sticker en image (PNG)',
    usage: 'simage (en réponse à un sticker)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['sticker', 'image']);
      if (!media) return ctx.reply(`🖼️ Réponds à un sticker avec *${ctx.prefix}simage*.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const png = await sharp(media.buffer, { failOn: 'none' }).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
  {
    name: 'take',
    emoji: '🫳',
    category: 'converter',
    desc: 'Récupère le sticker d\'un message cité et le renvoie',
    usage: 'take (en réponse à un sticker)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['sticker'], { quotedOnly: true });
      if (!media) return ctx.reply(`🫳 Réponds à un sticker avec *${ctx.prefix}take*.`);
      await ctx.send({ sticker: media.buffer });
    },
  },
  {
    name: 'tgsticker',
    emoji: '📥',
    category: 'converter',
    desc: 'Envoie un sticker depuis un lien (image .webp/.png ou URL)',
    usage: 'tgsticker <lien>',
    run: async (ctx) => {
      const url = (ctx.args.find((a) => /^https?:\/\//i.test(a)) || '').trim();
      if (!url) return ctx.reply(`📥 Usage : *${ctx.prefix}tgsticker <lien d'une image ou d'un sticker>*.`);
      if (/\.tgs(\?|$)/i.test(url)) return ctx.reply('❌ Les stickers animés Telegram (.tgs) ne sont pas pris en charge : utilise un lien .webp.');
      const { buffer } = await fetchBuffer(url, { timeout: 30000 });
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const webp = await sharp(buffer, { failOn: 'none' }).resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      await ctx.send({ sticker: webp });
    },
  },
  {
    name: 'getpp',
    emoji: '📸',
    category: 'converter',
    desc: 'Affiche la photo de profil (d\'un membre, ou la tienne)',
    usage: 'getpp [mention | numéro | réponse]',
    run: async (ctx) => {
      const target = firstTarget(ctx) || ctx.senderNumber || '';
      if (!target) return ctx.reply(`📸 Mentionne un membre ou réponds à son message avec *${ctx.prefix}getpp*.`);
      const jid = `${target}@s.whatsapp.net`;
      let url = null;
      try {
        url = await ctx.sock.profilePictureUrl(jid, 'image');
      } catch {
        url = await ctx.sock.profilePictureUrl(ctx.chat, 'image').catch(() => null);
      }
      if (!url) return ctx.reply('📸 Aucune photo de profil trouvée pour ce membre.');
      const { buffer } = await fetchBuffer(url, { timeout: 20000 });
      await ctx.send({ image: buffer, caption: `📸 Photo de profil de +${target}`, mimetype: 'image/jpeg' });
    },
  },
  {
    name: 'wasted',
    emoji: '💀',
    category: 'converter',
    desc: 'Ajoute « WASTED » en rouge sur une image',
    usage: 'wasted (avec une image ou en réponse)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image']);
      if (!img) return ctx.reply(`💀 Envoie une image avec *${ctx.prefix}wasted* ou réponds à une image.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const { data, info } = await sharp(img.buffer, { failOn: 'none' }).resize(640, 640, { fit: 'cover' }).modulate({ brightness: 0.72, saturation: 0.6 }).png().toBuffer({ resolveWithObject: true });
      const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><text x="50%" y="56%" font-family="DejaVu Sans, Arial" font-weight="bold" font-size="${Math.round(info.width / 7)}" text-anchor="middle" fill="#c80000" stroke="#000000" stroke-width="4" paint-order="stroke">WASTED</text></svg>`;
      const png = await sharp(data).composite([{ input: Buffer.from(overlay), gravity: 'center' }]).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
  {
    name: 'character',
    emoji: '🎭',
    category: 'converter',
    desc: 'Écrit un nom de personnage sur une image',
    usage: 'character <nom> (avec une image ou en réponse)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image']);
      if (!img) return ctx.reply(`🎭 Envoie une image avec *${ctx.prefix}character <nom>* ou réponds à une image.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const name = xml((argText(ctx) || 'Personnage').slice(0, 24));
      const { data, info } = await sharp(img.buffer, { failOn: 'none' }).resize(512, 512, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
      const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><rect y="${info.height - 70}" width="100%" height="70" fill="#000000" opacity="0.65"/><text x="50%" y="${info.height - 24}" font-family="DejaVu Sans, Arial" font-weight="bold" font-size="34" text-anchor="middle" fill="#ffffff">${name}</text></svg>`;
      const png = await sharp(data).composite([{ input: Buffer.from(overlay) }]).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
  {
    name: 'memegen',
    emoji: '😂',
    category: 'converter',
    desc: 'Écrit un texte haut / bas sur une image (séparés par « | »)',
    usage: 'memegen <texte haut> | <texte bas> (avec une image)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image']);
      if (!img) return ctx.reply(`😂 Envoie une image avec *${ctx.prefix}memegen haut | bas*.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const [top, bottom] = argText(ctx).split('|').map((x) => (x || '').trim());
      const { data, info } = await sharp(img.buffer, { failOn: 'none' }).resize(600, 600, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
      const fs = Math.round(info.width / 11);
      const t = (txt, y) => `<text x="50%" y="${y}" font-family="DejaVu Sans, Arial" font-weight="bold" font-size="${fs}" text-anchor="middle" fill="#ffffff" stroke="#000000" stroke-width="5" paint-order="stroke">${xml(txt)}</text>`;
      const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}">${top ? t(top, fs + 12) : ''}${bottom ? t(bottom, info.height - 16) : ''}</svg>`;
      const png = await sharp(data).composite([{ input: Buffer.from(overlay) }]).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
];

/* Transformations simples : une recette sharp par commande. */
const RECIPES = [
  { name: 'upscale', emoji: '🔍', desc: 'Agrandit une image (×2, qualité préservée)', usage: 'upscale (avec une image)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).resize({ width: 1280, kernel: 'lanczos3' }).png().toBuffer(), out: 'image' },
  { name: 'remini', emoji: '✨', desc: 'Améliore la netteté et les couleurs d\'une image', usage: 'remini (avec une image)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).modulate({ saturation: 1.12, brightness: 1.04 }).sharpen({ sigma: 1.4 }).normalise().png().toBuffer(), out: 'image' },
  { name: 'blur', emoji: '🌫️', desc: 'Floute une image (ou un sticker)', usage: 'blur (avec une image ou en réponse)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).blur(8).png().toBuffer(), out: 'image' },
  { name: 'crop', emoji: '✂️', desc: 'Recadre une image au carré', usage: 'crop (avec une image)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).resize(512, 512, { fit: 'cover' }).png().toBuffer(), out: 'image' },
  { name: 'grayscale', emoji: '⬛', desc: 'Met une image en noir et blanc', usage: 'grayscale (avec une image)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).grayscale().png().toBuffer(), out: 'image' },
  { name: 'invert', emoji: '🔄', desc: 'Inverse les couleurs d\'une image', usage: 'invert (avec une image)', recipe: (sharp, buf) => sharp(buf, { failOn: 'none' }).negate({ alpha: false }).png().toBuffer(), out: 'image', aliases: ['negate'] },
];

const SHAPE_COMMANDS = [
  {
    name: 'circle',
    emoji: '⭕',
    category: 'converter',
    desc: 'Découpe une image en cercle (PNG transparent)',
    usage: 'circle (avec une image ou en réponse)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image', 'sticker']);
      if (!img) return ctx.reply(`⭕ Envoie une image avec *${ctx.prefix}circle* ou réponds à une image.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><circle cx="256" cy="256" r="256" fill="#ffffff"/></svg>');
      const png = await sharp(img.buffer, { failOn: 'none' }).resize(512, 512, { fit: 'cover' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
  {
    name: 'round',
    emoji: '🔘',
    category: 'converter',
    desc: 'Arrondit les coins d\'une image',
    usage: 'round (avec une image ou en réponse)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image', 'sticker']);
      if (!img) return ctx.reply(`🔘 Envoie une image avec *${ctx.prefix}round* ou réponds à une image.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="90" ry="90" fill="#ffffff"/></svg>');
      const png = await sharp(img.buffer, { failOn: 'none' }).resize(512, 512, { fit: 'cover' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png' });
    },
  },
  {
    name: 'removebg',
    emoji: '🪄',
    category: 'converter',
    desc: 'Retire le fond uni d\'une image (traitement local)',
    usage: 'removebg (avec une image ou en réponse)',
    run: async (ctx) => {
      const img = await imageOf(ctx, ['image']);
      if (!img) return ctx.reply(`🪄 Envoie une image avec *${ctx.prefix}removebg* ou réponds à une image.`);
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      const { data, info } = await sharp(img.buffer, { failOn: 'none' }).resize(512, 512, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const corner = [0, (info.width - 1) * 4, (info.height - 1) * info.width * 4].map((i) => [data[i], data[i + 1], data[i + 2]]);
      const tolerance = 38;
      for (let i = 0; i < data.length; i += 4) {
        if (corner.some((c) => Math.abs(data[i] - c[0]) + Math.abs(data[i + 1] - c[1]) + Math.abs(data[i + 2] - c[2]) < tolerance * 3)) data[i + 3] = 0;
      }
      const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png', caption: '🪄 Fond retiré (couleur unie)' });
    },
  },
  {
    name: 'spotifycard',
    emoji: '🎵',
    category: 'converter',
    desc: 'Carte de morceau style Spotify (titre de la chanson)',
    usage: 'spotifycard <titre>',
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎵 Usage : *${ctx.prefix}spotifycard <titre de la chanson>*.`);
      const data = await request(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=1`, { timeout: 15000 }).then((r) => r.json());
      const track = data?.data?.[0];
      if (!track) return ctx.reply('🎵 Aucun morceau trouvé pour cette recherche.');
      const sharp = await sharpLib();
      if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
      let cover = null;
      try {
        cover = (await fetchBuffer(track.album?.cover_medium || track.album?.cover, { timeout: 15000 })).buffer;
      } catch {
        cover = null;
      }
      const secs = Number(track.duration) || 0;
      const dur = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      const title = xml(String(track.title || '').slice(0, 34));
      const artist = xml(String(track.artist?.name || '').slice(0, 34));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="260"><rect width="100%" height="100%" rx="22" fill="#121212"/><rect x="0" y="0" width="230" height="260" fill="#1db954"/><text x="262" y="120" font-family="DejaVu Sans, Arial" font-weight="bold" font-size="30" fill="#ffffff">${title}</text><text x="262" y="162" font-family="DejaVu Sans, Arial" font-size="24" fill="#b3b3b3">${artist}</text><text x="262" y="218" font-family="DejaVu Sans, Arial" font-size="20" fill="#1db954">▶ ${dur} · Deezer</text></svg>`;
      const layers = [{ input: Buffer.from(svg) }];
      if (cover) {
        try {
          const thumb = await sharp(cover, { failOn: 'none' }).resize(230, 230, { fit: 'cover' }).png().toBuffer();
          layers.unshift({ input: thumb, left: 0, top: 15 });
        } catch {
          /* sans pochette */
        }
      }
      const png = await sharp({ create: { width: 700, height: 260, channels: 4, background: '#121212' } }).composite(layers).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png', caption: `🎵 ${track.title} — ${track.artist?.name}` });
    },
  },
];

/* Vidéo / audio (ffmpeg). */
const VIDEO_COMMANDS = [
  {
    name: 'tovideo',
    emoji: '🎬',
    aliases: ['tomp4'],
    category: 'converter',
    desc: 'Convertit un sticker animé (ou une image) en vidéo MP4',
    usage: 'tovideo (en réponse à un sticker animé)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['sticker', 'image']);
      if (!media) return ctx.reply(`🎬 Réponds à un sticker animé avec *${ctx.prefix}tovideo*.`);
      try {
        const mp4 = await ffmpegRun(media.buffer, media.kind === 'sticker' ? 'webp' : 'png', 'mp4', ['-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=512:-2'], 45000);
        await ctx.send({ video: mp4, mimetype: 'video/mp4', gifPlayback: true, caption: '🎬 Vidéo générée' });
      } catch {
        await ctx.reply('❌ Conversion impossible (ffmpeg a refusé le fichier).');
      }
    },
  },
  {
    name: 'tovn',
    emoji: '🎥',
    category: 'converter',
    desc: 'Transforme une vidéo en note vocale vidéo (rond, 5 s max)',
    usage: 'tovn (en réponse à une vidéo)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['video']);
      if (!media) return ctx.reply(`🎥 Réponds à une vidéo avec *${ctx.prefix}tovn*.`);
      try {
        const mp4 = await ffmpegRun(media.buffer, 'mp4', 'mp4', ['-t', '5', '-vf', 'crop=min(iw\\,ih):min(iw\\,ih),scale=240:240', '-an', '-pix_fmt', 'yuv420p'], 45000);
        await ctx.send({ video: mp4, mimetype: 'video/mp4', ptv: true });
      } catch {
        await ctx.reply('❌ Conversion en note vidéo impossible (ffmpeg).');
      }
    },
  },
  {
    name: 'saudio',
    emoji: '🔊',
    category: 'converter',
    desc: 'Extrait l\'audio d\'une vidéo ou d\'un sticker animé (MP3)',
    usage: 'saudio (en réponse à une vidéo)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['video', 'audio']);
      if (!media) return ctx.reply(`🔊 Réponds à une vidéo ou un sticker animé avec *${ctx.prefix}saudio*.`);
      try {
        const mp3 = await ffmpegRun(media.buffer, media.kind === 'video' ? 'mp4' : 'ogg', 'mp3', ['-vn', '-b:a', '128k'], 45000);
        await ctx.send({ audio: mp3, mimetype: 'audio/mpeg', fileName: 'saudio.mp3' });
      } catch {
        await ctx.reply('❌ Aucune piste audio trouvée ou conversion impossible.');
      }
    },
  },
  {
    name: 'saudioformat',
    emoji: '🎧',
    category: 'converter',
    desc: 'Convertit un audio dans un autre format (mp3, ogg, wav)',
    usage: 'saudioformat mp3|ogg|wav (en réponse à un audio)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['audio']);
      if (!media) return ctx.reply(`🎧 Réponds à un audio avec *${ctx.prefix}saudioformat mp3* (ou ogg, wav).`);
      const format = ['mp3', 'ogg', 'wav'].includes(String(ctx.args[0] || '').toLowerCase()) ? String(ctx.args[0]).toLowerCase() : 'mp3';
      const codec = format === 'ogg' ? ['-c:a', 'libopus', '-b:a', '64k'] : format === 'wav' ? [] : ['-b:a', '128k'];
      try {
        const out = await ffmpegRun(media.buffer, 'ogg', format, codec, 30000);
        const mimetype = { mp3: 'audio/mpeg', ogg: 'audio/ogg; codecs=opus', wav: 'audio/wav' }[format];
        await ctx.send({ audio: out, mimetype, fileName: `audio.${format}` });
      } catch {
        await ctx.reply('❌ Conversion impossible.');
      }
    },
  },
];

const simpleImageCommands = RECIPES.map((r) => ({
  name: r.name,
  emoji: r.emoji,
  aliases: r.aliases || [],
  category: 'converter',
  desc: r.desc,
  usage: r.usage,
  run: async (ctx) => {
    const img = await imageOf(ctx, ['image', 'sticker']);
    if (!img) return ctx.reply(`${r.emoji} Envoie une image avec *${ctx.prefix}${r.name}* ou réponds à une image.`);
    const sharp = await sharpLib();
    if (!sharp) return ctx.reply('❌ Moteur d\'image absent.');
    const out = await r.recipe(sharp, img.buffer);
    await ctx.send({ image: out, mimetype: 'image/png', caption: `${r.emoji} ${r.desc}` });
  },
}));

module.exports = [
  ...textCommands(),
  ...IMAGE_COMMANDS,
  ...simpleImageCommands,
  ...SHAPE_COMMANDS,
  ...VIDEO_COMMANDS,
];
