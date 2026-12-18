'use strict';

/* Mob-X-Ultra — BUG MENU : diagnostic, journaux et rapports de bug. */

const os = require('os');
const { formatBytes, formatUptime, cleanNumber } = require('../utils');

function randomId() {
  return `MX-${Date.now().toString(36).toUpperCase()}`;
}

module.exports = [
  {
    name: 'bugmenu',
    emoji: '🐞',
    category: 'bug',
    desc: 'Affiche le sous-menu BUG',
    usage: 'bugmenu',
    aliases: ['bmenu'],
    run: async (ctx) => ctx.reply(ctx.bot.categoryMenu(ctx, 'bug')),
  },
  {
    name: 'bugreport',
    emoji: '📮',
    category: 'bug',
    desc: 'Envoie un rapport de bug au développeur / propriétaire',
    usage: 'bugreport <description du problème>',
    aliases: ['report', 'bug'],
    run: async (ctx) => {
      const message = ctx.args.join(' ').trim();
      if (message.length < 5) {
        return ctx.reply(`📮 Décris le problème : ${ctx.prefix}bugreport la commande .sticker ne répond pas`);
      }
      const id = randomId();
      const entry = {
        id,
        at: new Date().toISOString(),
        from: ctx.sender,
        chat: ctx.chat,
        bot: ctx.settings.botName,
        text: message.slice(0, 800),
      };
      ctx.bot.store.addReport(entry);

      const owners = ctx.bot.ownerNumbers();
      const targets = new Set(owners.map((n) => `${n}@s.whatsapp.net`));
      if (!ctx.isGroup) targets.add(ctx.chat);
      const notice = [
        '🐞 *NOUVEAU RAPPORT DE BUG*',
        `▸ Ticket : ${id}`,
        `▸ De : +${cleanNumber(ctx.sender)}`,
        `▸ Contexte : ${ctx.isGroup ? 'groupe' : 'privé'}`,
        '',
        message.slice(0, 800),
      ].join('\n');
      let delivered = false;
      for (const jid of targets) {
        try {
          await ctx.sock.sendMessage(jid, { text: notice });
          delivered = true;
        } catch (error) {
          ctx.log(`bugreport: envoi à ${jid} impossible — ${error.message}`);
        }
      }
      return ctx.reply(
        `✅ Rapport enregistré sous le ticket *${id}*${delivered ? ' et transmis au propriétaire.' : '.'}`,
      );
    },
  },
  {
    name: 'debug',
    emoji: '🛠️',
    category: 'bug',
    desc: 'État technique du bot (connexion, session, mémoire, version)',
    usage: 'debug',
    aliases: ['diag'],
    run: async (ctx) => {
      const bot = ctx.bot;
      const mem = process.memoryUsage();
      const creds = bot.credsInfo();
      const lines = [
        '🛠️ *DEBUG MOB-X-ULTRA*',
        `▸ Version : ${bot.version}`,
        `▸ Baileys : baileys-2026@${ctx.lib.packageVersion || '?'}`,
        `▸ Node : ${process.version}`,
        `▸ Connecté : ${bot.connected ? 'oui' : 'non'}`,
        `▸ Jumelage : ${bot.pair.state}${bot.pair.code ? ` (${bot.pair.code})` : ''}`,
        `▸ Numéro bot : ${ctx.sock.user?.id || '-'}`,
        `▸ Session : ${creds.registered ? 'enregistrée' : 'non enregistrée'}${creds.me ? ` (${creds.me})` : ''}`,
        `▸ Mode : ${ctx.settings.mode}   ▸ Préfixe : ${ctx.prefix}`,
        `▸ Propriétaires : ${bot.ownerNumbers().map((n) => `+${n}`).join(', ') || 'aucun'}`,
        `▸ Uptime : ${formatUptime(process.uptime())}`,
        `▸ Mémoire : ${formatBytes(mem.rss)} (heap ${formatBytes(mem.heapUsed)})`,
        `▸ Groupes suivis : ${Object.keys(bot.store.groups.data).length}`,
        `▸ Rapports : ${bot.store.reports.data.items.length}`,
      ];
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'sysinfo',
    emoji: '💻',
    category: 'bug',
    desc: 'Informations système du serveur (CPU, RAM, OS, uptime)',
    usage: 'sysinfo',
    aliases: ['system', 'server'],
    run: async (ctx) => {
      const cpus = os.cpus() || [];
      const lines = [
        '💻 *SYSTÈME*',
        `▸ OS : ${os.type()} ${os.release()} (${os.platform()}/${os.arch()})`,
        `▸ CPU : ${cpus[0]?.model || 'inconnu'} × ${cpus.length}`,
        `▸ Charge : ${(os.loadavg?.() || []).map((n) => n.toFixed(2)).join(' / ') || '-'}`,
        `▸ RAM : ${formatBytes(os.totalmem() - os.freemem())} utilisés / ${formatBytes(os.totalmem())}`,
        `▸ Node : ${process.version}`,
        `▸ PID : ${process.pid}`,
        `▸ Uptime serveur : ${formatUptime(os.uptime())}`,
        `▸ Uptime bot : ${formatUptime(process.uptime())}`,
      ];
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'logs',
    emoji: '📜',
    category: 'bug',
    desc: 'Affiche les derniers journaux du bot',
    usage: 'logs [nombre]',
    aliases: ['log'],
    run: async (ctx) => {
      const count = Number(ctx.args[0]) || 12;
      const lines = ctx.bot.logger.tail(count);
      if (!lines.length) return ctx.reply('📜 Aucun journal pour le moment.');
      return ctx.reply(`📜 *JOURNAUX* (${lines.length})\n\`\`\`\n${lines.join('\n').slice(-3500)}\n\`\`\``);
    },
  },
  {
    name: 'ping',
    emoji: '🏓',
    category: 'bug',
    desc: 'Mesure la latence du bot',
    usage: 'ping',
    aliases: ['latence'],
    run: async (ctx) => {
      const started = Date.now();
      const sent = await ctx.reply('🏓 Pong…');
      const ms = Date.now() - started;
      const text = `🏓 *Pong !*\n▸ Latence : ${ms} ms\n▸ Uptime : ${formatUptime(process.uptime())}`;
      if (sent?.key) {
        try {
          await ctx.sock.sendMessage(ctx.chat, { text, edit: sent.key });
          return;
        } catch {
          /* édition non supportée : on envoie un nouveau message */
        }
      }
      return ctx.reply(text);
    },
  },
];
