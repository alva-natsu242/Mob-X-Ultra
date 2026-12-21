'use strict';

/* Mob-X-Ultra — 𝗦𝘆𝘀𝘁𝗲𝗺 : commandes de base (menu, ping, infos, pair…). */

const os = require('os');
const { config } = require('../config');
const { buildVCard, formatUptime, formatBytes, cleanNumber, jidUser } = require('../utils');
const { argText } = require('./_helpers');

function registry() {
  // require différé : le registre charge ce module.
  return require('./index');
}

module.exports = [
  {
    name: 'menu',
    emoji: '📜',
    category: 'system',
    desc: 'Affiche le menu complet Mob-X-Ultra (photo + boutons CONNECT et DEV)',
    usage: 'menu',
    aliases: ['start', 'aide'],
    run: async (ctx) => ctx.bot.sendMainMenu(ctx),
  },
  {
    name: 'menu2',
    emoji: '📖',
    category: 'system',
    desc: 'Menu en carrousel : 5 pages de commandes, à faire glisser de gauche à droite',
    usage: 'menu2',
    aliases: ['book', 'livre'],
    run: async (ctx) => ctx.bot.sendBookMenu(ctx, 0),
  },
  {
    name: 'help',
    emoji: '❓',
    category: 'system',
    desc: 'Affiche le menu et l\'aide',
    usage: 'help',
    aliases: ['h'],
    run: async (ctx) => ctx.bot.sendMainMenu(ctx),
  },
  {
    name: 'ping',
    emoji: '🏓',
    category: 'system',
    desc: 'Mesure la latence du bot',
    usage: 'ping',
    aliases: ['latence'],
    run: async (ctx) => {
      const started = Date.now();
      const sent = await ctx.reply(ctx.t('ping.pending'));
      const ms = Date.now() - started;
      const text = ctx.t('ping.result', { ms, uptime: formatUptime(process.uptime()) });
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
  {
    name: 'runtime',
    emoji: '⏱️',
    category: 'system',
    desc: 'Durée de fonctionnement du bot et du serveur',
    usage: 'runtime',
    run: async (ctx) => {
      const mem = process.memoryUsage();
      return ctx.reply(
        ctx.t('runtime.result', {
          bot: formatUptime(process.uptime()),
          server: formatUptime(os.uptime()),
          mem: formatBytes(mem.rss),
          heap: formatBytes(mem.heapUsed),
          node: process.version,
        }),
      );
    },
  },
  {
    name: 'uptime',
    emoji: '🕒',
    category: 'system',
    desc: 'Depuis combien de temps le bot tourne',
    usage: 'uptime',
    run: async (ctx) => {
      const startedAt = ctx.bot.startedAt || new Date(Date.now() - process.uptime() * 1000);
      const locale = ctx.bot?.store?.lang === 'en' ? 'en-GB' : 'fr-FR';
      return ctx.reply(
        ctx.t('uptime.result', {
          up: formatUptime(process.uptime()),
          at: new Date(startedAt).toLocaleString(locale),
        }),
      );
    },
  },
  {
    name: 'botinfo',
    emoji: '🤖',
    category: 'system',
    desc: 'Fiche d\'identité du bot',
    usage: 'botinfo',
    aliases: ['bot'],
    run: async (ctx) => {
      const bot = ctx.bot;
      const user = ctx.sock.user || {};
      return ctx.reply(
        ctx.t('botinfo.result', {
          name: ctx.settings.botName,
          version: config.menuVersion,
          owner: bot.ownerName(),
          prefix: ctx.prefix,
          mode: ctx.settings.mode,
          lang: bot.store.lang,
          count: registry().all.length,
          number: user.id ? `+${jidUser(user.id)}` : '—',
          runtime: formatUptime(bot.connected ? process.uptime() : 0),
          dev: config.dev,
        }),
      );
    },
  },
  {
    name: 'infobot',
    emoji: '📊',
    category: 'system',
    desc: 'Informations techniques du bot (mémoire, serveur, version)',
    usage: 'infobot',
    run: async (ctx) => {
      const mem = process.memoryUsage();
      const status = ctx.bot.status ? ctx.bot.status() : {};
      return ctx.reply(
        [
          '📊 *INFOBOT*',
          `▸ OS : ${os.type()} ${os.release()} (${os.arch()})`,
          `▸ Node : ${process.version}`,
          `▸ CPU : ${(os.cpus() || [])[0]?.model || 'inconnu'} × ${(os.cpus() || []).length}`,
          `▸ RAM bot : ${formatBytes(mem.rss)} · système libre ${formatBytes(os.freemem())}`,
          `▸ Baileys : ${status.baileys || '@whiskeysockets/baileys'}`,
          `▸ Connecté : ${ctx.bot.connected ? 'oui ✅' : 'non ❌'}`,
          `▸ PID : ${process.pid}`,
          `▸ Uptime : ${formatUptime(process.uptime())}`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'enty',
    emoji: '🧬',
    category: 'system',
    desc: 'Identifiants techniques de la conversation (JID, type, expéditeur)',
    usage: 'enty',
    run: async (ctx) => {
      const q = ctx.quoted;
      const lines = [
        '🧬 *ENTY — identité technique*',
        `▸ Chat : ${ctx.chat}`,
        `▸ Type : ${ctx.isGroup ? 'groupe' : ctx.chat.endsWith('@newsletter') ? 'chaîne' : 'privé'}`,
        `▸ Expéditeur : ${ctx.sender || '—'}`,
        `▸ Numéro : ${ctx.senderNumber ? `+${ctx.senderNumber}` : '—'}`,
        `▸ Bot : ${ctx.sock.user?.id || '—'}`,
      ];
      if (ctx.isGroup) {
        const meta = await ctx.getGroupMeta();
        if (meta) lines.push(`▸ Groupe : ${meta.subject || '—'} (${(meta.participants || []).length} membres)`);
      }
      if (q) lines.push(`▸ Message cité : ${q.key?.id || '—'}${q.key?.participant ? ` de ${q.key.participant}` : ''}`);
      const body = lines.join('\n');
      return ctx.replyCopy ? ctx.replyCopy(body, ctx.chat, { label: '📋 Copier le JID' }) : ctx.reply(body);
    },
  },
  {
    name: 'list',
    emoji: '🗂️',
    category: 'system',
    desc: 'Liste compacte de toutes les commandes par catégorie',
    usage: 'list',
    aliases: ['commands'],
    run: async (ctx) => {
      const reg = registry();
      const lines = [`🗂️ *LISTE DES COMMANDES* (${reg.all.length})`, ''];
      for (const key of reg.ORDER) {
        const cmds = reg.list().filter((c) => c.category === key);
        if (!cmds.length) continue;
        lines.push(`▸ *${reg.CATEGORIES[key].title}* (${cmds.length})`);
        lines.push(cmds.map((c) => `${ctx.prefix}${c.menuLabel || c.name}`).join(' · '));
        lines.push('');
      }
      lines.push(`Tape ${ctx.prefix}menu pour le menu complet.`);
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'owner',
    emoji: '👤',
    category: 'system',
    desc: 'Carte de contact du propriétaire du bot',
    usage: 'owner',
    aliases: ['createur'],
    run: async (ctx) => {
      const numbers = ctx.bot.ownerNumbers();
      if (!numbers.length) return ctx.reply('👤 Aucun propriétaire enregistré.');
      const name = ctx.bot.ownerName();
      const vcard = buildVCard(name, numbers[0]);
      await ctx.send({ contacts: { displayName: name, contacts: [{ vcard }] } });
    },
  },
  {
    name: 'pair',
    emoji: '🌐',
    category: 'system',
    desc: 'Bouton de connexion : lien du site de jumelage (Vercel)',
    usage: 'pair',
    aliases: ['site'],
    run: async (ctx) => ctx.bot.sendPairButton(ctx),
  },
  {
    name: 'connect',
    emoji: '🌐',
    category: 'system',
    desc: 'Lien et bouton pour connecter un numéro sur le site de jumelage',
    usage: 'connect',
    run: async (ctx) => ctx.bot.sendPairButton(ctx),
  },
  {
    name: 'public',
    emoji: '🌍',
    category: 'system',
    desc: 'Remet le bot en mode public (commandes publiques + commandes de groupe accessibles à tous)',
    usage: 'public',
    ownerOnly: true,
    run: async (ctx) => {
      ctx.bot.store.mode = 'public';
      return ctx.reply('🌍 Mode *public* activé : les commandes publiques (menu, ping, uptime…) et les commandes de groupe sont accessibles à tous ; le reste répond « Owner Only ».');
    },
  },
  {
    name: 'lang',
    emoji: '🗣️',
    category: 'system',
    desc: 'Affiche ou change la langue du bot (fr | en)',
    usage: 'lang fr|en',
    aliases: ['language'],
    run: async (ctx) => {
      const wanted = (ctx.args[0] || '').toLowerCase();
      if (!['fr', 'en'].includes(wanted)) {
        return ctx.reply(ctx.t('lang.current', { lang: ctx.bot.store.lang, prefix: ctx.prefix }));
      }
      // La langue change tout de suite : la confirmation et les réponses
      // suivantes (ctx.t relit store.lang) sont dans la nouvelle langue.
      ctx.bot.store.lang = wanted;
      return ctx.reply(ctx.t('lang.set', { lang: ctx.t(`lang.names.${wanted}`) }));
    },
  },
  {
    name: 'base64',
    emoji: '🔐',
    category: 'personal',
    desc: 'Encode un texte en base64 (ou décode avec -d)',
    usage: 'base64 <texte> | base64 -d <base64>',
    run: async (ctx) => {
      const args = [...ctx.args];
      const decode = args[0] === '-d' || args[0] === 'decode';
      if (decode) args.shift();
      const text = args.join(' ').trim();
      if (!text) return ctx.reply(`🔐 Usage : ${ctx.prefix}base64 <texte>  ou  ${ctx.prefix}base64 -d <base64>`);
      if (decode) {
        const clean = text.replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/=]+$/.test(clean)) return ctx.reply('❌ Base64 invalide.');
        const out = Buffer.from(clean, 'base64').toString('utf8');
        return ctx.reply(`🔓 Texte décodé :\n${out.slice(0, 3000)}`);
      }
      const out = Buffer.from(text, 'utf8').toString('base64');
      const body = `🔐 Base64 :\n${out.slice(0, 3000)}`;
      return ctx.replyCopy ? ctx.replyCopy(body, out, { label: '📋 Copier le code' }) : ctx.reply(body);
    },
  },
  {
    name: 'addcmd',
    emoji: '➕',
    category: 'system',
    desc: 'Ajoute une commande personnalisée (texte de réponse)',
    usage: 'addcmd <nom> <réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const name = (ctx.args[0] || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const reply = ctx.args.slice(1).join(' ').trim();
      if (!name || !reply) {
        return ctx.reply(
          `➕ Usage : ${ctx.prefix}addcmd <nom> <réponse>\nEx. : ${ctx.prefix}addcmd infos Mob-X-Ultra v${config.menuVersion} — tape ${ctx.prefix}menu`,
        );
      }
      if (registry().get(name)) return ctx.reply(`❌ « ${name} » est déjà une commande du bot. Choisis un autre nom.`);
      const exists = Boolean(ctx.bot.store.customGet(name));
      ctx.bot.store.customSet(name, { reply: reply.slice(0, 1500), enabled: true, by: ctx.senderNumber || '' });
      return ctx.reply(`✅ Commande *${ctx.prefix}${name}* ${exists ? 'mise à jour' : 'ajoutée'}.\nTape ${ctx.prefix}${name} pour la tester.`);
    },
  },
  {
    name: 'delcmd',
    emoji: '🗑️',
    category: 'system',
    desc: 'Supprime une commande personnalisée',
    usage: 'delcmd <nom>',
    ownerOnly: true,
    run: async (ctx) => {
      const name = (ctx.args[0] || '').toLowerCase();
      if (!name) return ctx.reply(`🗑️ Usage : ${ctx.prefix}delcmd <nom>`);
      return ctx.reply(ctx.bot.store.customDel(name) ? `✅ Commande *${ctx.prefix}${name}* supprimée.` : `❌ Aucune commande personnalisée « ${name} ».`);
    },
  },
  {
    name: 'setcmd',
    emoji: '✏️',
    category: 'system',
    desc: 'Modifie une commande personnalisée (ou la crée)',
    usage: 'setcmd <nom> <réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const name = (ctx.args[0] || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const reply = ctx.args.slice(1).join(' ').trim();
      if (!name || !reply) return ctx.reply(`✏️ Usage : ${ctx.prefix}setcmd <nom> <réponse>`);
      if (registry().get(name)) return ctx.reply(`❌ « ${name} » est une commande intégrée, elle ne peut pas être modifiée ici.`);
      ctx.bot.store.customSet(name, { reply: reply.slice(0, 1500), enabled: true, by: ctx.senderNumber || '' });
      return ctx.reply(`✅ Commande *${ctx.prefix}${name}* enregistrée.`);
    },
  },
  {
    name: 'listcmd',
    emoji: '📋',
    category: 'system',
    desc: 'Liste les commandes personnalisées',
    usage: 'listcmd',
    run: async (ctx) => {
      const all = ctx.bot.store.customList();
      const names = Object.keys(all);
      if (!names.length) return ctx.reply(`📋 Aucune commande personnalisée. Ajoute-en avec ${ctx.prefix}addcmd <nom> <réponse>.`);
      const lines = names.map((n) => `• ${ctx.prefix}${n} ${all[n].enabled === false ? '(désactivée)' : ''} → ${String(all[n].reply || '').slice(0, 40)}`);
      return ctx.reply(`📋 *Commandes personnalisées* (${names.length})\n${lines.join('\n')}`);
    },
  },
  {
    name: 'allowcmd',
    emoji: '🔓',
    category: 'system',
    desc: 'Active ou désactive une commande personnalisée',
    usage: 'allowcmd <nom> on|off',
    ownerOnly: true,
    run: async (ctx) => {
      const name = (ctx.args[0] || '').toLowerCase();
      const wanted = (ctx.args[1] || '').toLowerCase();
      const entry = ctx.bot.store.customGet(name);
      if (!entry) return ctx.reply(`🔓 Usage : ${ctx.prefix}allowcmd <nom> on|off (commande personnalisée inconnue)`);
      const on = ['on', '1', 'true', 'oui'].includes(wanted);
      const off = ['off', '0', 'false', 'non'].includes(wanted);
      if (!on && !off) return ctx.reply(`🔓 Usage : ${ctx.prefix}allowcmd ${name} on|off`);
      ctx.bot.store.customSet(name, { ...entry, enabled: on });
      return ctx.reply(`✅ Commande *${ctx.prefix}${name}* ${on ? 'activée' : 'désactivée'}.`);
    },
  },
].map((cmd) => cmd);
