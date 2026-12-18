'use strict';

/* Mob-X-Ultra — OWNER MENU : contrôle du bot (réservé au propriétaire). */

module.exports = [
  {
    name: 'ownermenu',
    emoji: '🅾️',
    category: 'owner',
    desc: 'Affiche le sous-menu OWNER',
    usage: 'ownermenu',
    aliases: ['owner'],
    run: async (ctx) => ctx.reply(ctx.bot.categoryMenu(ctx, 'owner')),
  },
  {
    name: 'mode',
    emoji: '🎛️',
    category: 'owner',
    desc: 'Passe le bot en mode public ou self (owner uniquement)',
    usage: 'mode self|public',
    aliases: ['public', 'self'],
    ownerOnly: true,
    run: async (ctx) => {
      let value = (ctx.args[0] || '').toLowerCase();
      if (['self', 'private', 'prive', 'privé'].includes(value)) value = 'self';
      else if (['public', 'publique', 'pub'].includes(value)) value = 'public';
      else if (ctx.command === 'self') value = 'self';
      else if (ctx.command === 'public') value = 'public';
      if (!value) {
        return ctx.reply(`🎛️ Mode actuel : *${ctx.settings.mode}*\n\nUsage : ${ctx.prefix}mode self | public`);
      }
      ctx.bot.store.mode = value;
      return ctx.reply(
        `✅ Mode *${value}* activé.\n${value === 'self' ? 'Seul le propriétaire peut utiliser les commandes.' : 'Tout le monde peut utiliser les commandes.'}`,
      );
    },
  },
  {
    name: 'prefix',
    emoji: '🔣',
    category: 'owner',
    desc: 'Change le préfixe des commandes',
    usage: 'prefix <symbole>',
    aliases: ['setprefix'],
    ownerOnly: true,
    run: async (ctx) => {
      const value = String(ctx.args[0] || '').trim();
      if (!value || value.length > 2) {
        return ctx.reply(`🔣 Préfixe actuel : *${ctx.prefix}*\nUsage : ${ctx.prefix}prefix <symbole> (ex. ! ou .)`);
      }
      ctx.bot.store.prefix = value;
      return ctx.reply(`✅ Préfixe changé : *${value}*\nEssaie : ${value}menu`);
    },
  },
  {
    name: 'setname',
    emoji: '🏷️',
    category: 'owner',
    desc: 'Change le nom affiché du bot dans le menu',
    usage: 'setname <nom>',
    aliases: ['botname'],
    ownerOnly: true,
    run: async (ctx) => {
      const name = ctx.args.join(' ').trim();
      if (!name || name.length > 28) {
        return ctx.reply(`🏷️ Nom actuel : *${ctx.settings.botName}*\nUsage : ${ctx.prefix}setname <nom> (28 caractères max)`);
      }
      ctx.bot.store.botName = name;
      return ctx.reply(`✅ Le bot s'appelle maintenant *${ctx.settings.botName}*.`);
    },
  },
  {
    name: 'restart',
    emoji: '♻️',
    category: 'owner',
    desc: 'Redémarre la session WhatsApp sans couper le serveur',
    usage: 'restart',
    ownerOnly: true,
    run: async (ctx) => {
      await ctx.reply('♻️ Redémarrage de la session dans un instant…');
      setTimeout(() => ctx.bot.restart('demande owner').catch(() => {}), 900);
    },
  },
  {
    name: 'logout',
    emoji: '🚪',
    category: 'owner',
    desc: 'Déconnecte l\'appareil et supprime la session (nouveau jumelage requis)',
    usage: 'logout',
    ownerOnly: true,
    run: async (ctx) => {
      await ctx.reply('🚪 Déconnexion en cours… La session sera supprimée, il faudra te rejumeler sur le site.');
      setTimeout(() => ctx.bot.logout('demande owner').catch(() => {}), 900);
    },
  },
];
