'use strict';

/* Mob-X-Ultra — ouverture d'une vue unique (partagé par .vv, .vv2, .antivv). */

/* Retrouve le média d'un message « vue une seule fois » et le renvoie en clair. */
async function openViewOnce(ctx, { quoted = null, caption = '👁️ Vue unique ouverte • Mob-X-Ultra', only = null, to = null } = {}) {
  const q = quoted || ctx.quoted;
  if (!q) return false;
  const lib = ctx.lib;
  const isVO = (typeof lib.isViewOnceMessage === 'function' && lib.isViewOnceMessage(q.raw)) || false;
  if (!isVO) return false;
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
  if (!buffer) throw new Error(lastError?.message || 'média introuvable');
  const mediaType = info?.type || (info?.contentType || '').replace('Message', '') || 'image';
  if (only && mediaType !== only) return false;
  let content;
  if (mediaType === 'video') content = { video: buffer, caption };
  else if (mediaType === 'audio') content = { audio: buffer, mimetype: 'audio/ogg; codecs=opus' };
  else content = { image: buffer, caption };
  await ctx.sock.sendMessage(to || ctx.chat, content, { quoted: ctx.msg });
  return true;
}

/* Commande prête à l'emploi pour .vv / .vv2. */
function viewOnceCommand(name, aliases, desc) {
  return {
    name,
    aliases,
    category: 'media',
    desc,
    usage: `${name} (en réponse à une vue unique)`,
    run: async (ctx) => {
      if (!ctx.quoted) return ctx.reply(`👁️ Réponds à un message « vue unique » avec *${ctx.prefix}${name}*.`);
      let opened = false;
      try {
        opened = await openViewOnce(ctx);
      } catch (error) {
        return ctx.reply(`❌ Impossible de récupérer le média : ${error.message}`);
      }
      if (!opened) return ctx.reply('❌ Ce message n\'est pas une vue unique.');
    },
  };
}

module.exports = { openViewOnce, viewOnceCommand };
