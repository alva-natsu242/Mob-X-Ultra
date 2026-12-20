'use strict';

/* Mob-X-Ultra — 𝗚𝗿𝗼𝘂𝗽 : gestion des groupes (admins du groupe). */

const { jidUser, formatDate } = require('../utils');
const { argText, parseSwitch } = require('./_helpers');
const { applyParticipantAction } = require('./_group');

/* Interrupteur propre au groupe courant (stocké dans groups.json). */
function groupToggle({ name, aliases = [], desc, key, label, defaultOn = false, emoji = '⚙️' }) {
  const state = (cfg) => (cfg[key] === undefined ? defaultOn : Boolean(cfg[key]));
  return {
    name,
    emoji,
    aliases,
    category: 'group',
    groupOnly: true,
    desc: `${desc} (on/off${defaultOn ? ' — activé par défaut' : ''})`,
    usage: `${name} on|off`,
    run: async (ctx) => {
      const wanted = parseSwitch(ctx.args[0]);
      const cfg = ctx.bot.store.group(ctx.chat);
      if (wanted === null) {
        return ctx.reply(`⚙️ *${label}* : ${state(cfg) ? 'activé ✅' : 'désactivé ❌'}\nUsage : ${ctx.prefix}${name} on|off`);
      }
      ctx.bot.store.setGroup(ctx.chat, { [key]: wanted });
      return ctx.reply(`✅ *${label}* ${wanted ? 'activé' : 'désactivé'} dans ce groupe.`);
    },
  };
}

function adminAction(name, action, verb, desc, aliases = []) {
  return {
    name,
    aliases,
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc,
    usage: `${name} <numéro|mention|réponse>`,
    run: async (ctx) => applyParticipantAction(ctx, action, verb),
  };
}

async function mentionList(ctx, members, text) {
  const mentions = members.map((m) => m.id).filter(Boolean);
  const body = `${text || ''}`.trim();
  const tags = members.map((m) => `@${jidUser(m.id)}`).join(' ');
  await ctx.sock.sendMessage(ctx.chat, { text: `${body ? `${body}\n\n` : ''}${tags}`, mentions }, { quoted: ctx.msg });
}

module.exports = [
  {
    name: 'del',
    emoji: '🗑️',
    aliases: ['delsms'],
    category: 'group',
    desc: 'Supprime le message auquel tu réponds (et la commande)',
    usage: 'del (en réponse à un message)',
    run: async (ctx) => {
      if (!ctx.quoted || !ctx.quoted.key) {
        return ctx.reply(`🗑️ Réponds au message à supprimer avec *${ctx.prefix}del*.`);
      }
      try {
        await ctx.sock.sendMessage(ctx.chat, { delete: ctx.quoted.key });
      } catch (error) {
        return ctx.reply(`❌ Suppression impossible : ${String(error.message || error).slice(0, 120)}`);
      }
      // La commande elle-même est retirée (sans bloquer si ce n'est pas permis).
      await ctx.sock.sendMessage(ctx.chat, { delete: ctx.msg.key }).catch(() => {});
    },
  },
  adminAction('add', 'add', 'add', 'Ajoute un numéro dans le groupe', ['ajouter', 'groupadd']),
  adminAction('kick', 'remove', 'kick', 'Expulse un membre (mention, réponse ou numéro)', ['remove', 'expulser']),
  adminAction('promote', 'promote', 'promote', 'Promeut un membre administrateur', ['admin']),
  adminAction('demote', 'demote', 'demote', 'Retire les droits d\'administrateur d\'un membre', ['unadmin']),

  groupToggle({ name: 'antilink', aliases: ['nolink'], desc: 'Supprime les liens des membres non-admins', key: 'antilink', label: 'Anti-lien' }),
  groupToggle({ name: 'antibot', desc: 'Retire les messages des autres bots du groupe', key: 'antibot', label: 'Anti-bot' }),
  groupToggle({ name: 'antidemote', desc: 'Prévient quand un admin est rétrogradé', key: 'antidemote', label: 'Anti-demote' }),
  groupToggle({ name: 'antispam', desc: 'Signale les messages trop rapides (5 messages en 5 s)', key: 'antispam', label: 'Anti-spam' }),
  groupToggle({ name: 'antitag', desc: 'Prévient quand un non-admin mentionne tout le monde', key: 'antitag', label: 'Anti-tag' }),
  groupToggle({ name: 'welcome', emoji: '👋', desc: 'Carte de bienvenue (photo du bot + bouton CONNECT) aux nouveaux membres', key: 'welcome', label: 'Welcome', defaultOn: true }),
  groupToggle({ name: 'goodbye', emoji: '👋', aliases: ['welcomegoodbye'], desc: 'Carte d\'adieu (photo du bot + bouton CONNECT) quand un membre quitte le groupe', key: 'goodbye', label: 'Goodbye', defaultOn: true }),

  {
    name: 'tagall',
    emoji: '📣',
    category: 'group',
    groupOnly: true,
    desc: 'Mentionne tous les membres (carte photo du bot + liste encadrée des membres)',
    usage: 'tagall [message]',
    aliases: ['everyone', 'all'],
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const text = argText(ctx) || '📣 Attention tout le monde !';
      if (typeof ctx.bot.sendTagAllCard === 'function') {
        try {
          const sent = await ctx.bot.sendTagAllCard(ctx.chat, text, meta.participants || [], meta, ctx.sock);
          if (sent) return sent;
        } catch (error) {
          ctx.bot.logger?.warn?.('tagall (carte) :', error.message);
        }
      }
      await mentionList(ctx, meta.participants || [], text);
    },
  },
  {
    name: 'tag',
    emoji: '🏷️',
    category: 'group',
    groupOnly: true,
    desc: 'Mentionne tous les membres avec ton message',
    usage: 'tag [message]',
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      await mentionList(ctx, meta.participants || [], argText(ctx) || '📣 Message pour tout le monde');
    },
  },
  {
    name: 'tagadmin',
    emoji: '⭐',
    category: 'group',
    groupOnly: true,
    desc: 'Mentionne uniquement les administrateurs du groupe',
    usage: 'tagadmin [message]',
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const admins = (meta.participants || []).filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      await mentionList(ctx, admins, argText(ctx) || '⭐ Message aux administrateurs');
    },
  },
  {
    name: 'hidetag',
    emoji: '🫥',
    category: 'group',
    groupOnly: true,
    desc: 'Mentionne tout le monde discrètement (sans afficher les mentions)',
    usage: 'hidetag [message]',
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const mentions = (meta.participants || []).map((p) => p.id).filter(Boolean);
      const text = argText(ctx) || '📢';
      await ctx.sock.sendMessage(ctx.chat, { text: `\u200e${text}`, mentions }, { quoted: ctx.msg });
    },
  },
  {
    name: 'groupinfo',
    emoji: 'ℹ️',
    category: 'group',
    groupOnly: true,
    desc: 'Affiche les informations du groupe (nom, description, admins, membres, date)',
    usage: 'groupinfo',
    aliases: ['ginfo', 'infogroup'],
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les informations du groupe.');
      const participants = meta.participants || [];
      const admins = participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin').length;
      return ctx.reply(
        [
          'ℹ️ *INFOS DU GROUPE*',
          `▸ Nom : ${meta.subject || '—'}`,
          `▸ Membres : ${participants.length} (${admins} admin(s))`,
          `▸ Créé le : ${formatDate(meta.creation)}`,
          `▸ Description : ${(meta.desc || 'aucune').slice(0, 300)}`,
          `▸ Anti-lien : ${ctx.bot.store.group(ctx.chat).antilink ? 'activé' : 'désactivé'}`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'grouplink',
    emoji: '🔗',
    category: 'group',
    groupOnly: true,
    desc: 'Renvoie le lien d\'invitation du groupe',
    usage: 'grouplink',
    aliases: ['linkgc', 'linkgroup'],
    run: async (ctx) => {
      const code = await ctx.sock.groupInviteCode(ctx.chat);
      const link = `https://chat.whatsapp.com/${code}`;
      const body = `🔗 *Lien du groupe*\n${link}`;
      return ctx.replyCopy ? ctx.replyCopy(body, link, { label: '📋 Copier le lien' }) : ctx.reply(body);
    },
  },
  {
    name: 'resetlink',
    emoji: '♻️',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    desc: 'Réinitialise le lien d\'invitation du groupe',
    usage: 'resetlink',
    run: async (ctx) => {
      await ctx.sock.groupRevokeInvite(ctx.chat);
      const code = await ctx.sock.groupInviteCode(ctx.chat);
      const link = `https://chat.whatsapp.com/${code}`;
      const body = `♻️ Nouveau lien d'invitation :\n${link}`;
      return ctx.replyCopy ? ctx.replyCopy(body, link, { label: '📋 Copier le lien' }) : ctx.reply(body);
    },
  },
  {
    name: 'groupstatus',
    emoji: '📝',
    category: 'group',
    groupOnly: true,
    desc: 'Affiche ou change la description du groupe (admin pour changer)',
    usage: 'groupstatus [nouvelle description]',
    aliases: ['setdesc', 'gdesc'],
    run: async (ctx) => {
      const text = argText(ctx);
      const meta = await ctx.getGroupMeta();
      if (!text) return ctx.reply(`📝 *Description du groupe*\n${meta?.desc || '_aucune_'}\n\nPour la changer (admin) : ${ctx.prefix}groupstatus <texte>`);
      if (!meta) return ctx.reply('❌ Impossible de lire les informations du groupe.');
      const senderIsAdmin = (meta.participants || []).some((p) => {
        const ids = [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).map(jidUser);
        return ids.includes(ctx.senderNumber) && (p.admin === 'admin' || p.admin === 'superadmin');
      });
      if (!senderIsAdmin && !ctx.isOwner) return ctx.reply(ctx.t('perm.groupAdmin'));
      await ctx.sock.groupUpdateDescription(ctx.chat, text.slice(0, 512));
      return ctx.reply('✅ Description du groupe mise à jour.');
    },
  },
  {
    name: 'close',
    emoji: '🔒',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Ferme le groupe (seuls les admins peuvent écrire)',
    usage: 'close',
    run: async (ctx) => {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'announcement');
      return ctx.reply('🔒 Groupe fermé : seuls les administrateurs peuvent écrire.');
    },
  },
  {
    name: 'open',
    emoji: '🔓',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Ouvre le groupe (tout le monde peut écrire)',
    usage: 'open',
    run: async (ctx) => {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'not_announcement');
      return ctx.reply('🔓 Groupe ouvert : tout le monde peut écrire.');
    },
  },
  {
    name: 'mute',
    emoji: '🔇',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Rend le groupe muet (seuls les admins écrivent)',
    usage: 'mute',
    run: async (ctx) => {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'announcement');
      return ctx.reply('🔇 Groupe muet : seuls les administrateurs peuvent écrire.');
    },
  },
  {
    name: 'unmute',
    emoji: '🔔',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Réactive les messages de tous les membres',
    usage: 'unmute',
    run: async (ctx) => {
      await ctx.sock.groupSettingUpdate(ctx.chat, 'not_announcement');
      return ctx.reply('🔔 Groupe réouvert : tout le monde peut écrire.');
    },
  },
  {
    name: 'listadmins',
    emoji: '👑',
    category: 'group',
    groupOnly: true,
    desc: 'Liste les administrateurs du groupe',
    usage: 'listadmins',
    aliases: ['admins'],
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const admins = (meta.participants || []).filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
      if (!admins.length) return ctx.reply('👑 Aucun administrateur.');
      return ctx.reply(`👑 *Administrateurs* (${admins.length})\n${admins.map((p) => `• +${jidUser(p.phoneNumber || p.jid || p.id)}${p.admin === 'superadmin' ? ' (fondateur)' : ''}`).join('\n')}`);
    },
  },
  {
    name: 'members',
    emoji: '🧑‍🤝‍🧑',
    category: 'group',
    groupOnly: true,
    desc: 'Liste les membres du groupe',
    usage: 'members',
    aliases: ['listmembers'],
    run: async (ctx) => {
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const members = meta.participants || [];
      const lines = members.slice(0, 60).map((p, i) => `${i + 1}. +${jidUser(p.phoneNumber || p.jid || p.id)}${p.admin ? ' ⭐' : ''}`);
      return ctx.reply(`🧑‍🤝‍🧑 *Membres* (${members.length})\n${lines.join('\n')}${members.length > 60 ? '\n…' : ''}`);
    },
  },
  {
    name: 'approuveall',
    emoji: '✅',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Approuve toutes les demandes d\'adhésion en attente',
    usage: 'approuveall',
    aliases: ['approveall'],
    run: async (ctx) => {
      const pending = await ctx.sock.groupRequestParticipantsList(ctx.chat);
      const jids = (pending || []).map((p) => p.jid || p.id).filter(Boolean);
      if (!jids.length) return ctx.reply('✅ Aucune demande en attente.');
      const res = await ctx.sock.groupRequestParticipantsUpdate(ctx.chat, jids, 'approve');
      return ctx.reply(`✅ ${Array.isArray(res) ? res.length : jids.length} demande(s) approuvée(s).`);
    },
  },
  {
    name: 'rejecteall',
    emoji: '🚫',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Refuse toutes les demandes d\'adhésion en attente',
    usage: 'rejecteall',
    aliases: ['rejectall'],
    run: async (ctx) => {
      const pending = await ctx.sock.groupRequestParticipantsList(ctx.chat);
      const jids = (pending || []).map((p) => p.jid || p.id).filter(Boolean);
      if (!jids.length) return ctx.reply('🚫 Aucune demande en attente.');
      const res = await ctx.sock.groupRequestParticipantsUpdate(ctx.chat, jids, 'reject');
      return ctx.reply(`🚫 ${Array.isArray(res) ? res.length : jids.length} demande(s) refusée(s).`);
    },
  },
  {
    name: 'creategroup',
    emoji: '🆕',
    category: 'group',
    desc: 'Crée un nouveau groupe avec toi et le bot',
    usage: 'creategroup <nom du groupe>',
    adminOnly: false,
    ownerOnly: true,
    run: async (ctx) => {
      const subject = argText(ctx);
      if (!subject) return ctx.reply(`🆕 Usage : ${ctx.prefix}creategroup Mon super groupe`);
      const botJid = jidUser(ctx.sock.user?.id || '');
      const participants = [ctx.senderNumber, botJid].filter(Boolean).map((n) => `${n}@s.whatsapp.net`);
      const created = await ctx.sock.groupCreate(subject.slice(0, 60), [...new Set(participants)]);
      const code = await ctx.sock.groupInviteCode(created.id).catch(() => '');
      const link = code ? `https://chat.whatsapp.com/${code}` : '';
      const body = `🆕 Groupe créé : *${created.subject || subject}*\n${code ? `Lien : ${link}` : ''}`;
      return link && ctx.replyCopy ? ctx.replyCopy(body, link, { label: '📋 Copier le lien' }) : ctx.reply(body);
    },
  },
  {
    name: 'left',
    emoji: '🚪',
    category: 'group',
    groupOnly: true,
    desc: 'Le bot quitte le groupe',
    usage: 'left',
    aliases: ['leave'],
    run: async (ctx) => {
      await ctx.reply('🚪 Je quitte le groupe. À bientôt !');
      await ctx.sock.groupLeave(ctx.chat);
    },
  },
  {
    name: 'kickall',
    emoji: '🧹',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Expulse les membres non-admins un par un (confirmation « confirm » requise)',
    usage: 'kickall confirm',
    run: async (ctx) => {
      if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
        return ctx.reply(`⚠️ Cette commande expulse tous les membres non-admins, un par un.\nPour confirmer : ${ctx.prefix}kickall confirm`);
      }
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const me = jidUser(ctx.sock.user?.id || '');
      const targets = (meta.participants || [])
        .filter((p) => !p.admin && jidUser(p.phoneNumber || p.jid || p.id) !== me)
        .map((p) => p.id);
      if (!targets.length) return ctx.reply('🧹 Aucun membre à expulser.');
      let done = 0;
      for (const jid of targets) {
        try {
          const res = await ctx.sock.groupParticipantsUpdate(ctx.chat, [jid], 'remove');
          if ((Array.isArray(res) ? res : []).some((r) => String(r.status) === '200')) done += 1;
        } catch {
          /* membre déjà parti ou refusé : on continue avec les suivants */
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      return ctx.reply(`🧹 ${done}/${targets.length} membre(s) expulsé(s) un par un.`);
    },
  },
  {
    name: 'kickall2',
    emoji: '🧹',
    category: 'group',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    desc: 'Expulse tous les membres (admins compris) sauf le bot, en une seule fois (confirmation « confirm » requise)',
    usage: 'kickall2 confirm',
    run: async (ctx) => {
      if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
        return ctx.reply(`⚠️ Cette commande expulse tous les membres (admins compris) sauf le bot, en un seul coup.\nPour confirmer : ${ctx.prefix}kickall2 confirm`);
      }
      const meta = await ctx.getGroupMeta();
      if (!meta) return ctx.reply('❌ Impossible de lire les membres du groupe.');
      const me = jidUser(ctx.sock.user?.id || '');
      const targets = (meta.participants || [])
        .filter((p) => jidUser(p.phoneNumber || p.jid || p.id) !== me)
        .map((p) => p.id);
      if (!targets.length) return ctx.reply('🧹 Aucun membre à expulser.');
      const res = await ctx.sock.groupParticipantsUpdate(ctx.chat, targets, 'remove');
      const done = (Array.isArray(res) ? res : []).filter((r) => String(r.status) === '200').length;
      return ctx.reply(`🧹 ${done}/${targets.length} membre(s) expulsé(s).`);
    },
  },
  {
    name: 'purge',
    emoji: '🧽',
    category: 'group',
    groupOnly: true,
    desc: 'Réinitialise les réglages du bot pour ce groupe',
    usage: 'purge',
    run: async (ctx) => {
      Object.assign(ctx.bot.store.group(ctx.chat), { antilink: false, antibot: false, antidemote: false, antispam: false, antitag: false, welcome: false });
      ctx.bot.store.groups.save();
      return ctx.reply('🧽 Réglages du groupe réinitialisés pour le bot.');
    },
  },
];
