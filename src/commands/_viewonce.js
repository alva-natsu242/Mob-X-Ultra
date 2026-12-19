'use strict';

/* Mob-X-Ultra — ouverture d'une vue unique (partagé par .vv, .vv2, .antivv).
   Trois pistes, dans l'ordre :
     1. le média gardé en cache (dès la réception du message, src/viewonce.js) ;
     2. la citation elle-même (téléchargement direct) ;
     3. une demande de renvoi du média (updateMediaMessage) si la citation a
        perdu sa clé média. */

const viewOnceCache = require('../viewonce');

/* Envoie un média vue unique (image, vidéo ou audio) dans le chat. */
async function sendViewOnce(ctx, media, { caption = '👁️ Vue unique ouverte • Mob-X-Ultra', to = null } = {}) {
  const kind = media.kind === 'video' || media.kind === 'audio' ? media.kind : 'image';
  const payload = kind === 'video' ? { video: media.buffer, caption } : kind === 'audio' ? { audio: media.buffer, mimetype: 'audio/ogg; codecs=opus' } : { image: media.buffer, caption };
  await ctx.sock.sendMessage(to || ctx.chat, payload, { quoted: ctx.msg });
  return true;
}

/* Retrouve le média d'un message « vue une seule fois » et le renvoie en clair.
   Renvoie false si la cible n'est pas (ou plus) une vue unique exploitable. */
async function openViewOnce(ctx, { quoted = null, caption = '👁️ Vue unique ouverte • Mob-X-Ultra', only = null, to = null } = {}) {
  const q = quoted || ctx.quoted;
  const lib = ctx.lib;
  const dataDir = ctx.bot?.dataDir || '';
  const refId = q?.key?.id || ctx.quotedRef?.id || '';
  let lastError = null;
  const wanted = (kind) => !only || kind === only;

  // 1. Cache (le média a été gardé dès sa réception).
  if (refId) {
    const kept = viewOnceCache.recall(refId, { dataDir });
    if (kept && wanted(kept.kind)) {
      await sendViewOnce(ctx, kept, { caption, to });
      return true;
    }
  }

  if (!q?.raw) return false;
  const isVO = (typeof lib.isViewOnceMessage === 'function' && lib.isViewOnceMessage(q.raw)) || false;
  if (!isVO) return false;
  const info = typeof lib.getViewOnceMedia === 'function' ? lib.getViewOnceMedia(q.raw) : null;

  // La citation WhatsApp d'une vue unique perd ses clés (mediaKey, url…) :
  // sans cache, le média n'est plus récupérable — inutile de tenter, le
  // message serait « Cannot derive from empty media key ».
  if (info && info.hasMediaKey === false) {
    throw new Error(
      'vue unique non gardée (message reçu avant le redéploiement, ou bot redémarré). Demande une nouvelle vue unique.',
    );
  }

  // 2. Téléchargement direct depuis la citation.
  try {
    const buffer = await ctx.download(q.wa);
    if (buffer && buffer.length) {
      const media = { kind: viewOnceCache.kindOf(info) || 'image', buffer };
      if (!wanted(media.kind)) return false;
      if (refId) viewOnceCache.remember(refId, media.kind, buffer, { chat: ctx.chat, dataDir });
      await sendViewOnce(ctx, media, { caption, to });
      return true;
    }
  } catch (error) {
    lastError = error;
  }

  // 3. Demande de renvoi (citation sans url / directPath, ou média expiré).
  try {
    const got = await viewOnceCache.downloadViewOnce(lib, ctx.sock, q.wa?.key || q.key, q.raw);
    if (got?.buffer?.length && wanted(got.kind)) {
      if (refId) viewOnceCache.remember(refId, got.kind, got.buffer, { chat: ctx.chat, dataDir });
      await sendViewOnce(ctx, got, { caption, to });
      return true;
    }
    lastError = lastError || new Error('média introuvable');
  } catch (error) {
    lastError = error;
  }
  throw new Error(lastError?.message || 'média introuvable');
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
      const refId = ctx.quoted?.key?.id || ctx.quotedRef?.id || '';
      if (!ctx.quoted && !ctx.quotedRef) {
        return ctx.reply(`👁️ Réponds à un message « vue unique » avec *${ctx.prefix}${name}*.`);
      }
      let opened = false;
      try {
        opened = await openViewOnce(ctx);
      } catch (error) {
        return ctx.reply(`❌ ${String(error.message || error).slice(0, 160)}`);
      }
      if (!opened) {
        // Citation sans contenu et rien en cache : le média n'est plus disponible.
        const expired = !ctx.quoted?.raw && Boolean(refId);
        return ctx.reply(
          expired
            ? '❌ Vue unique non gardée (message reçu avant le redéploiement, ou bot redémarré). Demande une nouvelle vue unique.'
            : '❌ Ce message n\'est pas une vue unique.',
        );
      }
    },
  };
}

module.exports = { openViewOnce, viewOnceCommand, sendViewOnce };
