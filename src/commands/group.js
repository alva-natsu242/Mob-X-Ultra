'use strict';

/* Mob-X-Ultra — GROUP MENU : gestion des groupes (admins du groupe). */

const { resolveTargets, jidUser, formatDate, formatPhone } = require('../utils');

const STATUS_LABELS = {
  200: '✅ fait',
  204: '✅ fait',
  403: '⛔ refusé (confidentialité ou droits)',
  404: '❓ introuvable',
  408: '✉️ invitation envoyée',
  409: 'ℹ️ déjà membre',
};

async function applyParticipantAction(ctx, action, verb) {
  const targets = resolveTargets({
    argsText: ctx.text,
    mentioned: ctx.mentioned,
    quotedParticipant: ctx.quoted?.key?.participant || '',
  });
  if (!targets.length) {
    return ctx.reply(
      `👥 Aucune cible.\nMentionne un membre, réponds à son message ou donne un numéro.\nEx. : ${ctx.prefix}${verb} 24206xxxxxxx`,
    );
  }
  if (action === 'remove') {
    const botNumber = jidUser(ctx.sock.user?.id || '');
    if (targets.includes(botNumber)) {
      return ctx.reply('🙃 Je ne peux pas m\'expulser moi-même.');
    }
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

module.exports = [
  {
    name: 'groupmenu',
    emoji: '👥',
    category: 'group',
    desc: 'Affiche le sous-menu GROUP',
    usage: 'groupmenu',
    aliases: ['gmenu'],
    run: async (ctx) => ctx.reply(ctx.bot.categoryMenu(ctx, 'group')),
  },
  {
    name: 'tagall',
    emoji: '📣',
    category: 'group',
    desc: 'Mentionne tous les membres du groupe',
    usage: 'tagall [message]',
    aliases: ['everyone', 'all'],
    groupOnly: true,
    adminOnly: true,
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les informations du groupe.');
      const members = (meta.participants || []).map((p) => p.id).filter(Boolean);
      const note = ctx.args.join(' ').trim() || 'Salut à tous !';
      const mentions = members;
      const lines = members.slice(0, 80).map((jid) => `@${jidUser(jid)}`);
      const text = `📣 *${note}*\n\n${lines.join(' ')}`;
      return ctx.replyWithMentions(text, mentions);
    },
  },
  {
    name: 'kick',
    emoji: '🥾',
    category: 'group',
    desc: 'Expulse un membre (mention, réponse ou numéro)',
    usage: 'kick @membre',
    aliases: ['remove', 'expulser'],
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    run: async (ctx) => applyParticipantAction(ctx, 'remove', 'kick'),
  },
  {
    name: 'add',
    emoji: '➕',
    category: 'group',
    desc: 'Ajoute un numéro dans le groupe',
    usage: 'add <numéro>',
    aliases: ['ajouter'],
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    run: async (ctx) => applyParticipantAction(ctx, 'add', 'add'),
  },
  {
    name: 'promote',
    emoji: '⭐',
    category: 'group',
    desc: 'Promeut un membre administrateur',
    usage: 'promote @membre',
    aliases: ['admin'],
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    run: async (ctx) => applyParticipantAction(ctx, 'promote', 'promote'),
  },
  {
    name: 'demote',
    emoji: '⬇️',
    category: 'group',
    desc: 'Retire les droits d\'administrateur d\'un membre',
    usage: 'demote @membre',
    aliases: ['unadmin'],
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    run: async (ctx) => applyParticipantAction(ctx, 'demote', 'demote'),
  },
  {
    name: 'antilink',
    emoji: '🔗',
    category: 'group',
    desc: 'Supprime les liens des membres non-admins',
    usage: 'antilink on|off',
    aliases: ['nolink'],
    groupOnly: true,
    adminOnly: true,
    run: async (ctx) => {
      const value = (ctx.args[0] || '').toLowerCase();
      if (!['on', 'off'].includes(value)) {
        const state = ctx.bot.store.group(ctx.chat).antilink ? 'ON' : 'OFF';
        return ctx.reply(`🔗 Anti-lien : *${state}*\nUsage : ${ctx.prefix}antilink on | off`);
      }
      ctx.bot.store.setGroup(ctx.chat, { antilink: value === 'on' });
      return ctx.reply(
        `🔗 Anti-lien *${value === 'on' ? 'activé' : 'désactivé'}*.\n${value === 'on' ? 'Les liens des non-admins seront supprimés (le bot doit être admin).' : ''}`,
      );
    },
  },
  {
    name: 'groupinfo',
    emoji: '📊',
    category: 'group',
    desc: 'Affiche les informations du groupe (nom, description, admins, date)',
    usage: 'groupinfo',
    aliases: ['ginfo', 'infogroup'],
    groupOnly: true,
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les informations du groupe.');
      const participants = meta.participants || [];
      const admins = participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      const owner = participants.find((p) => p.admin === 'superadmin');
      const lines = [
        '╭━━━ 📊 *INFOS DU GROUPE* ━━━',
        `┃ ▸ Nom : ${meta.subject || '-'}`,
        `┃ ▸ ID : ${meta.id || ctx.chat}`,
        `┃ ▸ Créé le : ${formatDate(meta.creation)}`,
        `┃ ▸ Créateur : ${owner ? formatPhone(owner.id) : meta.owner ? formatPhone(meta.owner) : '-'}`,
        `┃ ▸ Membres : ${participants.length}`,
        `┃ ▸ Admins : ${admins.length}`,
        `┃ ▸ Écriture : ${meta.announce ? 'admins uniquement' : 'tout le monde'}`,
        `┃ ▸ Infos : ${meta.restrict ? 'admins uniquement' : 'tout le monde'}`,
        '╰━━━━━━━━━━━━━━━━━━━━━',
        '',
        `📝 Description :\n${meta.desc || '_aucune_'}`,
      ];
      return ctx.reply(lines.join('\n'));
    },
  },
];
