'use strict';

/* Mob-X-Ultra — TOOL MENU : outils pratiques (médias, calcul, QR, vCard…). */

const { calc, buildVCard, cleanNumber, formatBytes } = require('../utils');

const READMORE = String.fromCharCode(8206).repeat(4001);

async function imageToSticker(buffer, ctx) {
  const sharp = require('sharp');
  return sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

module.exports = [
  {
    name: 'toolmenu',
    emoji: '🧰',
    category: 'tool',
    desc: 'Affiche le sous-menu TOOL',
    usage: 'toolmenu',
    aliases: ['tmenu'],
    run: async (ctx) => ctx.reply(ctx.bot.categoryMenu(ctx, 'tool')),
  },
  {
    name: 'sticker',
    emoji: '🖼️',
    category: 'tool',
    desc: 'Transforme une image (envoyée ou citée) en sticker',
    usage: 'sticker (avec une image ou en réponse à une image)',
    aliases: ['s', 'stiker'],
    run: async (ctx) => {
      const media = await ctx.findMedia(['image', 'sticker']);
      if (!media) {
        return ctx.reply(`🖼️ Envoie une image avec la légende *${ctx.prefix}sticker* ou réponds à une image.`);
      }
      if (media.kind === 'sticker') {
        await ctx.sock.sendMessage(ctx.chat, { sticker: media.buffer }, { quoted: ctx.msg });
        return;
      }
      const webp = await imageToSticker(media.buffer, ctx);
      await ctx.sock.sendMessage(ctx.chat, { sticker: webp }, { quoted: ctx.msg });
    },
  },
  {
    name: 'toimg',
    emoji: '🏞️',
    category: 'tool',
    desc: 'Convertit un sticker (cité) en image PNG',
    usage: 'toimg (en réponse à un sticker)',
    aliases: ['sticker2img'],
    run: async (ctx) => {
      const media = await ctx.findMedia(['sticker'], { quotedOnly: true });
      if (!media) return ctx.reply(`🏞️ Réponds à un sticker avec *${ctx.prefix}toimg*.`);
      const sharp = require('sharp');
      const png = await sharp(media.buffer, { failOn: 'none' }).png().toBuffer();
      await ctx.sock.sendMessage(ctx.chat, { image: png, caption: '🖼️ Sticker converti par Mob-X-Ultra' }, { quoted: ctx.msg });
    },
  },
  {
    name: 'vv',
    emoji: '👁️',
    category: 'tool',
    desc: 'Ouvre une vue unique (réponds au message « vu une seule fois »)',
    usage: 'vv (en réponse à une vue unique)',
    aliases: ['viewonce', 'readviewonce'],
    run: async (ctx) => {
      const q = ctx.quoted;
      if (!q) return ctx.reply(`👁️ Réponds à un message « vue unique » avec *${ctx.prefix}vv*.`);
      const lib = ctx.lib;
      const isVO = (typeof lib.isViewOnceMessage === 'function' && lib.isViewOnceMessage(q.raw)) || false;
      if (!isVO) return ctx.reply('❌ Ce message n\'est pas une vue unique.');
      const info = typeof lib.getViewOnceMedia === 'function' ? lib.getViewOnceMedia(q.raw) : null;
      let buffer = null;
      let lastError = null;
      try {
        buffer = await ctx.download(q.wa);
      } catch (error) {
        lastError = error;
        const inner = info?.messageContent || (typeof lib.unwrapMessageContent === 'function' ? lib.unwrapMessageContent(q.raw) : null);
        if (inner && info?.hasMediaKey !== false) {
          try {
            buffer = await ctx.download({ key: q.wa.key, message: inner });
            lastError = null;
          } catch (error2) {
            lastError = error2;
          }
        }
      }
      if (!buffer) {
        return ctx.reply(`❌ Impossible de récupérer le média : ${lastError?.message || 'erreur inconnue'}`);
      }
      const mediaType = info?.type || (info?.contentType || '').replace('Message', '') || 'image';
      const caption = '👁️ Vue unique ouverte • Mob-X-Ultra';
      if (mediaType === 'video') {
        await ctx.sock.sendMessage(ctx.chat, { video: buffer, caption }, { quoted: ctx.msg });
      } else if (mediaType === 'audio') {
        await ctx.sock.sendMessage(ctx.chat, { audio: buffer, mimetype: 'audio/ogg; codecs=opus' }, { quoted: ctx.msg });
      } else {
        await ctx.sock.sendMessage(ctx.chat, { image: buffer, caption }, { quoted: ctx.msg });
      }
    },
  },
  {
    name: 'calc',
    emoji: '🧮',
    category: 'tool',
    desc: 'Calcule une expression ( + - * / % ^ parenthèses )',
    usage: 'calc <expression>',
    aliases: ['math', 'calcul'],
    run: async (ctx) => {
      const expression = ctx.args.join(' ').trim();
      if (!expression) return ctx.reply(`🧮 Usage : ${ctx.prefix}calc (12 + 5) * 3`);
      try {
        const result = calc(expression);
        return ctx.reply(`🧮 *${expression}* = *${result}*`);
      } catch (error) {
        return ctx.reply(`❌ ${error.message}`);
      }
    },
  },
  {
    name: 'qr',
    emoji: '🔳',
    category: 'tool',
    desc: 'Génère un QR code à partir d\'un texte ou d\'un lien',
    usage: 'qr <texte>',
    aliases: ['qrcode'],
    run: async (ctx) => {
      const text = ctx.args.join(' ').trim();
      if (!text) return ctx.reply(`🔳 Usage : ${ctx.prefix}qr https://exemple.com`);
      if (text.length > 600) return ctx.reply('❌ Texte trop long pour un QR code (600 caractères max).');
      const QRCode = require('qrcode');
      const png = await QRCode.toBuffer(text, {
        type: 'png',
        width: 640,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#06131f', light: '#f4fffb' },
      });
      await ctx.sock.sendMessage(ctx.chat, { image: png, caption: `🔳 QR code • ${text.slice(0, 80)}` }, { quoted: ctx.msg });
    },
  },
  {
    name: 'fetch',
    emoji: '🌐',
    category: 'tool',
    desc: 'Vérifie une URL : statut, type, taille et début du contenu',
    usage: 'fetch <url>',
    aliases: ['get', 'url'],
    run: async (ctx) => {
      let url = ctx.args[0];
      if (!url) return ctx.reply(`🌐 Usage : ${ctx.prefix}fetch https://exemple.com`);
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        return ctx.reply('❌ URL invalide.');
      }
      if (!/^https?:$/.test(parsed.protocol)) return ctx.reply('❌ Seuls http et https sont acceptés.');
      try {
        const response = await fetch(url, {
          redirect: 'follow',
          signal: AbortSignal.timeout(12000),
          headers: { 'user-agent': 'Mob-X-Ultra/1.0 (+WhatsApp bot)' },
        });
        const type = response.headers.get('content-type') || 'inconnu';
        const text = await response.text();
        const preview = text.replace(/\s+/g, ' ').trim().slice(0, 500);
        return ctx.reply(
          [
            '🌐 *RÉSULTAT FETCH*',
            `▸ URL : ${parsed.href}`,
            `▸ Statut : ${response.status} ${response.statusText || ''}`.trim(),
            `▸ Type : ${type}`,
            `▸ Taille : ${formatBytes(Buffer.byteLength(text, 'utf8'))}`,
            '',
            preview ? `📄 Aperçu :\n${preview}` : '_réponse vide_',
          ].join('\n'),
        );
      } catch (error) {
        return ctx.reply(`❌ Échec de la requête : ${error.message}`);
      }
    },
  },
  {
    name: 'vcard',
    emoji: '🪪',
    category: 'tool',
    desc: 'Crée une carte de contact (nom | numéro)',
    usage: 'vcard Nom | numéro',
    aliases: ['contact', 'vg'],
    run: async (ctx) => {
      const raw = ctx.args.join(' ').trim();
      if (!raw) return ctx.reply(`🪪 Usage : ${ctx.prefix}vcard Alva Dev | 24206xxxxxxx`);
      let name = 'Contact';
      let phone = '';
      if (raw.includes('|')) {
        const [left, right] = raw.split('|');
        name = left.trim() || 'Contact';
        phone = cleanNumber(right);
      } else {
        const digits = raw.match(/\+?\d[\d\s]{7,}$/);
        phone = digits ? cleanNumber(digits[0]) : '';
        name = digits ? raw.slice(0, digits.index).trim() || 'Contact' : raw;
      }
      if (phone.length < 8 || phone.length > 15) {
        return ctx.reply(`❌ Numéro invalide. Exemple : ${ctx.prefix}vcard Alva Dev | 24206xxxxxxx`);
      }
      const vcard = buildVCard(name, phone);
      await ctx.sock.sendMessage(
        ctx.chat,
        { contacts: { displayName: name, contacts: [{ vcard }] } },
        { quoted: ctx.msg },
      );
    },
  },
  {
    name: 'readmore',
    emoji: '📖',
    category: 'tool',
    desc: 'Envoie un texte avec « Lire plus » (titre | contenu caché)',
    usage: 'readmore titre | texte long',
    aliases: ['more'],
    run: async (ctx) => {
      const raw = ctx.args.join(' ').trim();
      if (!raw) return ctx.reply(`📖 Usage : ${ctx.prefix}readmore Mon titre | Le texte caché`);
      let title = raw;
      let body = raw;
      if (raw.includes('|')) {
        const [left, right] = raw.split('|');
        title = left.trim() || 'Mob-X-Ultra';
        body = right.trim();
      } else if (raw.length > 40) {
        title = `${raw.slice(0, 40)}…`;
        body = raw;
      } else {
        return ctx.reply(`📖 Ajoute un texte à cacher : ${ctx.prefix}readmore Mon titre | Le texte caché`);
      }
      return ctx.reply(`${title}\n${READMORE}\n${body}`);
    },
  },
];
