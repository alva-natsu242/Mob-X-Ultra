'use strict';

/* Mob-X-Ultra — actions sur les participants d'un groupe (partagé group/privacy). */

const { jidUser, formatPhone } = require('../utils');
const { targetsOf } = require('./_helpers');

const STATUS_LABELS = {
  200: '✅ fait',
  204: '✅ fait',
  403: '⛔ refusé (confidentialité ou droits)',
  404: '❓ introuvable',
  408: '✉️ invitation envoyée',
  409: 'ℹ️ déjà membre',
};

async function applyParticipantAction(ctx, action, verb) {
  if (!ctx.isGroup) return ctx.reply('👥 Cette commande s\'utilise uniquement dans un groupe.');
  const targets = targetsOf(ctx);
  if (!targets.length) {
    return ctx.reply(
      `👥 Aucune cible.\nMentionne un membre, réponds à son message ou donne un numéro.\nEx. : ${ctx.prefix}${verb} 24206xxxxxxx`,
    );
  }
  if (action === 'remove') {
    const botNumber = jidUser(ctx.sock.user?.id || '');
    if (targets.includes(botNumber)) return ctx.reply('🙃 Je ne peux pas m\'expulser moi-même.');
  }
  const jids = targets.map((n) => `${n}@s.whatsapp.net`);
  const result = await ctx.sock.groupParticipantsUpdate(ctx.chat, jids, action);
  const rows = (Array.isArray(result) ? result : []).map((item) => {
    const num = formatPhone(item?.jid || '');
    const code = String(item?.status ?? '');
    return `• ${num} → ${STATUS_LABELS[code] || `code ${code || '?'}`}`;
  });
  const emoji = action === 'add' ? '➕' : action === 'remove' ? '🥾' : action === 'promote' ? '⭐' : '⬇️';
  await ctx.reply(`${emoji} *${verb}* — ${targets.length} membre(s)\n\n${rows.join('\n') || '✅ Terminé.'}`);
}

module.exports = { applyParticipantAction };
