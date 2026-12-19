'use strict';

/* Mob-X-Ultra — 𝗣𝗿𝗶𝘃𝗮𝗰𝘆 : réglages, protection, confidentialité et outils
   d'administration (block, mode, bio, statuts, archive, pin…). */

const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const { cleanNumber, jidUser, formatUptime } = require('../utils');
const { argText, firstTarget, toggleCommand } = require('./_helpers');
const { openViewOnce } = require('./_viewonce');
const { applyParticipantAction } = require('./_group');
const { fetchJson, fetchText, fetchBuffer, isUrl } = require('../net');

function selfJid(ctx) {
  return ctx.sock.user?.id || '';
}

function toggleStatusText(ctx, key, usage, label) {
  const on = ctx.bot.store.getCfg(key) === true;
  return ctx.reply(`⚙️ *${label}* : ${on ? 'activé ✅' : 'désactivé ❌'}\nUsage : ${ctx.prefix}${usage}`);
}

module.exports = [
  /* ── protection automatique (interrupteurs) ─────────────────────────── */
  toggleCommand({ name: 'antivv', desc: 'Renvoie automatiquement en clair les vues uniques reçues', key: 'antivv', label: 'Anti vue unique' }),
  {
    name: 'vv2',
    aliases: [],
    category: 'privacy',
    desc: 'Ouvre une vue unique en clair (réponds au message « vu une seule fois »)',
    usage: 'vv2 (en réponse à une vue unique)',
    run: async (ctx) => {
      if (!ctx.quoted) return ctx.reply(`👁️ Réponds à une vue unique avec *${ctx.prefix}vv2*.`);
      try {
        const ok = await openViewOnce(ctx, { caption: '👁️ Vue unique (vv2) • Mob-X-Ultra' });
        if (!ok) return ctx.reply('❌ Ce message n\'est pas une vue unique.');
      } catch (error) {
        return ctx.reply(`❌ Impossible de récupérer le média : ${error.message}`);
      }
    },
  },
  toggleCommand({ name: 'autoslike', desc: 'Aime automatiquement les statuts des numéros de la liste (.addstatuts)', key: 'autoslike', label: 'Auto-like statuts' }),
  {
    name: 'addstatuts',
    emoji: '💚',
    category: 'privacy',
    desc: 'Ajoute un numéro à la liste des statuts à liker automatiquement',
    usage: 'addstatuts <numéro>',
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`💚 Usage : ${ctx.prefix}addstatuts 24206xxxxxxx`);
      const list = ctx.bot.store.getCfg('statusList', []);
      if (!list.includes(target)) list.push(target);
      ctx.bot.store.setCfg('statusList', list);
      return ctx.reply(`✅ +${target} ajouté à la liste des statuts (${list.length} numéro(s)).`);
    },
  },
  toggleCommand({ name: 'autotyping', desc: 'Affiche « en train d\'écrire… » avant chaque réponse', key: 'autotyping', label: 'Auto-typing' }),
  toggleCommand({ name: 'autorecording', desc: 'Affiche « en train d\'enregistrer un audio… » avant les réponses audio', key: 'autorecording', label: 'Auto-recording' }),
  toggleCommand({ name: 'autoreact', desc: 'Réagit automatiquement (emoji) aux messages reçus en privé', key: 'autoreact', label: 'Auto-react' }),
  toggleCommand({ name: 'anticall', desc: 'Refuse automatiquement les appels WhatsApp entrants', key: 'anticall', label: 'Anti-appel' }),
  toggleCommand({ name: 'antidelete', desc: 'Récupère les messages supprimés (texte) dans la conversation', key: 'antidelete', label: 'Anti-delete' }),
  toggleCommand({ name: 'antideleteall', desc: 'Récupère tous les messages supprimés, médias compris', key: 'antideleteall', label: 'Anti-delete total' }),
  toggleCommand({ name: 'antiviewonce', aliases: ['antivv2'], desc: 'Ouvre automatiquement les vues uniques reçues', key: 'antiviewonce', label: 'Anti-view-once' }),
  toggleCommand({ name: 'antiedit', desc: 'Affiche le texte d\'origine quand un message est modifié', key: 'antiedit', label: 'Anti-edit' }),
  toggleCommand({ name: 'autobio', desc: 'Met à jour la bio WhatsApp du bot à chaque connexion (.setbotbio)', key: 'autobio', label: 'Auto-bio' }),
  toggleCommand({ name: 'autostatus', desc: 'Publie un statut « bot en ligne » à chaque connexion', key: 'autostatus', label: 'Auto-status' }),
  toggleCommand({ name: 'menutag', desc: 'Mentionne l\'auteur du message dans le menu envoyé', key: 'menutag', label: 'Menu tag' }),
  toggleCommand({ name: 'chatbot', desc: 'Répond avec l\'IA aux messages privés qui ne sont pas des commandes', key: 'chatbot', label: 'Chatbot IA (privé)' }),

  /* ── mode, réglages, préfixe ─────────────────────────────────────────── */
  {
    name: 'mode',
    emoji: '🎛️',
    category: 'privacy',
    desc: 'Passe le bot en mode public ou self (owner uniquement)',
    usage: 'mode self|public',
    aliases: ['self'],
    ownerOnly: true,
    run: async (ctx) => {
      let value = (ctx.args[0] || '').toLowerCase();
      if (['self', 'private', 'prive', 'privé'].includes(value)) value = 'self';
      else if (['public', 'publique', 'pub'].includes(value)) value = 'public';
      else if (ctx.command === 'self') value = 'self';
      if (!value) return ctx.reply(`🎛️ Mode actuel : *${ctx.settings.mode}*\nUsage : ${ctx.prefix}mode self | public`);
      ctx.bot.store.mode = value;
      return ctx.reply(
        `✅ Mode *${value}* activé.\n${value === 'self' ? 'Seul le propriétaire peut utiliser les commandes.' : 'Tout le monde peut utiliser les commandes.'}`,
      );
    },
  },
  {
    name: 'setprefix',
    emoji: '🔣',
    category: 'privacy',
    desc: 'Change le préfixe des commandes',
    usage: 'setprefix <symbole>',
    aliases: ['prefix'],
    ownerOnly: true,
    run: async (ctx) => {
      const value = String(ctx.args[0] || '').trim();
      if (!value || value.length > 2) {
        return ctx.reply(`🔣 Préfixe actuel : *${ctx.prefix}*\nUsage : ${ctx.prefix}setprefix <symbole> (ex. ! ou .)`);
      }
      ctx.bot.store.prefix = value;
      return ctx.reply(`✅ Préfixe changé : *${value}*\nEssaie : ${value}menu`);
    },
  },
  {
    name: 'delprefix',
    emoji: '🔣',
    category: 'privacy',
    desc: 'Remet le préfixe par défaut (.)',
    usage: 'delprefix',
    ownerOnly: true,
    run: async (ctx) => {
      ctx.bot.store.prefix = config.defaultPrefix;
      return ctx.reply(`✅ Préfixe remis à *${config.defaultPrefix}*.`);
    },
  },
  {
    name: 'setting',
    emoji: '⚙️',
    category: 'privacy',
    desc: 'Affiche tous les réglages actifs du bot',
    usage: 'setting',
    aliases: ['settings'],
    run: async (ctx) => {
      const store = ctx.bot.store;
      const toggles = ['autotyping', 'autorecording', 'autoreact', 'anticall', 'antidelete', 'antideleteall', 'antiviewonce', 'antiedit', 'antivv', 'autobio', 'autostatus', 'autoslike', 'menutag', 'chatbot'];
      const lines = [
        '⚙️ *RÉGLAGES DU BOT*',
        `▸ Nom : ${store.botName}`,
        `▸ Préfixe : ${store.prefix}`,
        `▸ Mode : ${store.mode}`,
        `▸ Langue : ${store.lang}`,
        `▸ Mot de passe : ${store.passHash ? 'défini 🔒' : 'aucun'}`,
        `▸ Sudo : ${store.sudoList().length} numéro(s)`,
        `▸ Commandes perso : ${Object.keys(store.customList()).length}`,
        `▸ Bannis : ${(store.getCfg('banned', []) || []).length}`,
        '',
        ...toggles.map((key) => `▸ ${key} : ${store.getCfg(key) === true ? '✅' : '❌'}`),
      ];
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'usagetip',
    emoji: '💡',
    category: 'privacy',
    desc: 'Affiche une astuce d\'utilisation du bot',
    usage: 'usagetip',
    run: async (ctx) => {
      const tips = [
        `Écris ${ctx.prefix}menu pour afficher toutes les commandes avec leurs catégories.`,
        `Réponds à une image avec ${ctx.prefix}sticker pour la transformer en sticker.`,
        `${ctx.prefix}pair ouvre le bouton du site de jumelage (Vercel).`,
        `${ctx.prefix}lang en change la langue du bot ; ${ctx.prefix}setprefix change le préfixe.`,
        `Les commandes ${ctx.prefix}antidelete et ${ctx.prefix}antiedit permettent de retrouver les messages supprimés ou modifiés.`,
        `${ctx.prefix}ai <question> pose une question à l'IA ; ${ctx.prefix}imagine <description> crée une image.`,
        `Ajoute tes propres commandes avec ${ctx.prefix}addcmd <nom> <réponse>.`,
      ];
      return ctx.reply(`💡 *Astuce*\n${tips[Math.floor(Math.random() * tips.length)]}`);
    },
  },
  {
    name: 'password',
    emoji: '🔒',
    category: 'privacy',
    desc: 'Définit ou affiche le mot de passe du bot (protège les commandes owner)',
    usage: 'password <mot de passe>',
    ownerOnly: true,
    run: async (ctx) => {
      const value = argText(ctx);
      if (!value) {
        return ctx.reply(
          `🔒 Mot de passe : ${ctx.bot.store.passHash ? 'défini' : 'aucun'}\nUsage : ${ctx.prefix}password <mot de passe> · ${ctx.prefix}resetpassword`,
        );
      }
      ctx.bot.store.passHash = require('crypto').createHash('sha256').update(value).digest('hex');
      return ctx.reply('✅ Mot de passe enregistré (empreinte SHA-256). Il ne s\'affiche jamais en clair.');
    },
  },
  {
    name: 'resetpassword',
    emoji: '🔓',
    category: 'privacy',
    desc: 'Supprime le mot de passe du bot',
    usage: 'resetpassword',
    ownerOnly: true,
    run: async (ctx) => {
      ctx.bot.store.passHash = '';
      return ctx.reply('✅ Mot de passe supprimé.');
    },
  },

  /* ── profil du bot et du compte ──────────────────────────────────────── */
  {
    name: 'setbotbio',
    emoji: '📝',
    category: 'privacy',
    desc: 'Change la bio WhatsApp du bot',
    usage: 'setbotbio <texte>',
    ownerOnly: true,
    run: async (ctx) => {
      const text = argText(ctx);
      if (!text) return ctx.reply(`📝 Usage : ${ctx.prefix}setbotbio ${ctx.settings.botName} — en ligne 24h/24`);
      await ctx.sock.updateProfileStatus(text.slice(0, 139));
      ctx.bot.store.setCfg('bio', text.slice(0, 139));
      return ctx.reply(`✅ Bio mise à jour : ${text.slice(0, 139)}`);
    },
  },
  {
    name: 'profilename',
    emoji: '🏷️',
    category: 'privacy',
    desc: 'Change le nom du profil WhatsApp du bot',
    usage: 'profilename <nom>',
    ownerOnly: true,
    run: async (ctx) => {
      const name = argText(ctx);
      if (!name || name.length > 25) return ctx.reply(`🏷️ Usage : ${ctx.prefix}profilename <nom> (25 caractères max)`);
      await ctx.sock.updateProfileName(name);
      return ctx.reply(`✅ Nom du profil changé : *${name}*`);
    },
  },
  {
    name: 'setpp',
    emoji: '🖼️',
    category: 'privacy',
    desc: 'Change la photo de profil du bot (réponds à une image)',
    usage: 'setpp (en réponse à une image)',
    ownerOnly: true,
    run: async (ctx) => {
      const media = await ctx.findMedia(['image']);
      if (!media) return ctx.reply(`🖼️ Envoie une image avec *${ctx.prefix}setpp* ou réponds à une image.`);
      await ctx.sock.updateProfilePicture(selfJid(ctx), media.buffer);
      return ctx.reply('✅ Photo de profil mise à jour.');
    },
  },
  {
    name: 'removephoto',
    emoji: '🧽',
    category: 'privacy',
    desc: 'Supprime la photo de profil du bot',
    usage: 'removephoto',
    ownerOnly: true,
    run: async (ctx) => {
      await ctx.sock.removeProfilePicture(selfJid(ctx));
      return ctx.reply('✅ Photo de profil supprimée.');
    },
  },
  {
    name: 'mypp',
    emoji: '🖼️',
    category: 'privacy',
    desc: 'Affiche la photo de profil du bot',
    usage: 'mypp',
    run: async (ctx) => {
      const url = await ctx.sock.profilePictureUrl(selfJid(ctx), 'image');
      if (!url) return ctx.reply('🖼️ Aucune photo de profil.');
      const { buffer } = await fetchBuffer(url, { timeout: 15000 });
      await ctx.send({ image: buffer, caption: '🖼️ Photo de profil du bot' });
    },
  },
  {
    name: 'fullphoto',
    emoji: '🖼️',
    category: 'privacy',
    desc: 'Envoie la photo de profil d\'un membre en pleine résolution',
    usage: 'fullphoto <numéro|mention|réponse>',
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`🖼️ Mentionne un membre, réponds à son message ou donne un numéro : ${ctx.prefix}fullphoto 24206xxxxxxx`);
      const url = await ctx.sock.profilePictureUrl(`${target}@s.whatsapp.net`, 'image').catch(() => null);
      if (!url) return ctx.reply('🖼️ Photo introuvable (ou masquée par la confidentialité).');
      const { buffer } = await fetchBuffer(url, { timeout: 15000 });
      await ctx.send({ image: buffer, caption: `🖼️ Photo de profil de +${target}` });
    },
  },
  {
    name: 'mystatus',
    emoji: '💬',
    category: 'privacy',
    desc: 'Affiche la bio (statut WhatsApp) du bot',
    usage: 'mystatus',
    run: async (ctx) => {
      const res = await ctx.sock.fetchStatus(selfJid(ctx)).catch(() => null);
      const text = res?.status || 'Aucun texte de statut.';
      return ctx.reply(`💬 *Bio du bot*\n${text}`);
    },
  },
  {
    name: 'lastseen',
    emoji: '👁️',
    category: 'privacy',
    desc: 'Affiche la dernière bio / dernière connexion connue d\'un numéro',
    usage: 'lastseen <numéro|mention|réponse>',
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`👁️ Usage : ${ctx.prefix}lastseen 24206xxxxxxx`);
      const res = await ctx.sock.fetchStatus(`${target}@s.whatsapp.net`).catch(() => null);
      if (!res) return ctx.reply('❌ Aucune information (numéro inconnu ou confidentialité activée).');
      const at = res.setAt ? new Date(res.setAt).toLocaleString('fr-FR') : 'inconnue';
      return ctx.reply(`👁️ *+${target}*\n▸ Bio : ${res.status || '—'}\n▸ Mise à jour : ${at}`);
    },
  },
  {
    name: 'getprivacy',
    emoji: '🔏',
    category: 'privacy',
    desc: 'Affiche les réglages de confidentialité du compte WhatsApp du bot',
    usage: 'getprivacy',
    ownerOnly: true,
    run: async (ctx) => {
      const settings = await ctx.sock.fetchPrivacySettings(true).catch(() => null);
      if (!settings) return ctx.reply('❌ Impossible de lire les réglages de confidentialité.');
      const labels = {
        last: 'Vu à la dernière connexion',
        online: 'En ligne',
        profilePicture: 'Photo de profil',
        status: 'Statut',
        readreceipts: 'Confirmations de lecture',
        groupadd: 'Ajout aux groupes',
        calladd: 'Appels',
      };
      const lines = ['🔏 *CONFIDENTIALITÉ*'];
      for (const [key, label] of Object.entries(labels)) {
        if (settings[key] !== undefined) lines.push(`▸ ${label} : ${settings[key]}`);
      }
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'checkidch',
    emoji: '📡',
    category: 'privacy',
    desc: 'Extrait l\'identifiant JID d\'une chaîne WhatsApp à partir de son lien',
    usage: 'checkidch <lien ou identifiant>',
    run: async (ctx) => {
      const raw = argText(ctx);
      if (!raw) return ctx.reply(`📡 Usage : ${ctx.prefix}checkidch https://whatsapp.com/channel/0029Vb…`);
      const match = raw.match(/(?:channel\/)?(\d{10,})/);
      if (!match) return ctx.reply('❌ Identifiant de chaîne introuvable dans ce lien.');
      return ctx.reply(`📡 Identifiant de chaîne :\n\`${match[1]}@newsletter\`\n▸ Pour la suivre : ajoute-le à AUTO_JOIN_CHANNELS ou ${ctx.prefix}connect.`);
    },
  },

  /* ── liste noire locale et blocage WhatsApp ──────────────────────────── */
  {
    name: 'block',
    emoji: '🚫',
    category: 'privacy',
    desc: 'Bloque un numéro sur WhatsApp',
    usage: 'block <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`🚫 Usage : ${ctx.prefix}block 24206xxxxxxx`);
      await ctx.sock.updateBlockStatus(`${target}@s.whatsapp.net`, 'block');
      return ctx.reply(`🚫 +${target} bloqué.`);
    },
  },
  {
    name: 'unblock',
    emoji: '✅',
    category: 'privacy',
    desc: 'Débloque un numéro sur WhatsApp',
    usage: 'unblock <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`✅ Usage : ${ctx.prefix}unblock 24206xxxxxxx`);
      await ctx.sock.updateBlockStatus(`${target}@s.whatsapp.net`, 'unblock');
      return ctx.reply(`✅ +${target} débloqué.`);
    },
  },
  {
    name: 'ban',
    emoji: '⛔',
    category: 'privacy',
    desc: 'Bannit un numéro du bot (ses commandes sont ignorées)',
    usage: 'ban <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`⛔ Usage : ${ctx.prefix}ban 24206xxxxxxx`);
      const list = ctx.bot.store.getCfg('banned', []);
      if (!list.includes(target)) list.push(target);
      ctx.bot.store.setCfg('banned', list);
      return ctx.reply(`⛔ +${target} banni du bot.`);
    },
  },
  {
    name: 'unban',
    emoji: '✅',
    category: 'privacy',
    desc: 'Retire un numéro de la liste des bannis',
    usage: 'unban <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`✅ Usage : ${ctx.prefix}unban 24206xxxxxxx`);
      const list = (ctx.bot.store.getCfg('banned', []) || []).filter((n) => n !== target);
      ctx.bot.store.setCfg('banned', list);
      return ctx.reply(`✅ +${target} n'est plus banni.`);
    },
  },
  {
    name: 'addsudo',
    emoji: '🛡️',
    category: 'privacy',
    desc: 'Donne les droits sudo (commandes owner) à un numéro',
    usage: 'addsudo <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`🛡️ Usage : ${ctx.prefix}addsudo 24206xxxxxxx`);
      return ctx.reply(ctx.bot.store.addSudo(target) ? `🛡️ +${target} est maintenant sudo.` : `ℹ️ +${target} est déjà sudo.`);
    },
  },
  {
    name: 'delsudo',
    emoji: '🛡️',
    category: 'privacy',
    desc: 'Retire les droits sudo à un numéro',
    usage: 'delsudo <numéro|mention|réponse>',
    ownerOnly: true,
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`🛡️ Usage : ${ctx.prefix}delsudo 24206xxxxxxx`);
      return ctx.reply(ctx.bot.store.delSudo(target) ? `🛡️ +${target} n'est plus sudo.` : `ℹ️ +${target} n'était pas sudo.`);
    },
  },
  {
    name: 'sudolist',
    emoji: '🛡️',
    category: 'privacy',
    desc: 'Liste les numéros sudo',
    usage: 'sudolist',
    run: async (ctx) => {
      const list = ctx.bot.store.sudoList();
      if (!list.length) return ctx.reply(`🛡️ Aucun sudo. Ajoute-en avec ${ctx.prefix}addsudo <numéro>.`);
      return ctx.reply(`🛡️ *Sudo* (${list.length})\n${list.map((n) => `• +${n}`).join('\n')}`);
    },
  },

  /* ── messages : suppression, édition, récupération ───────────────────── */
  {
    name: 'deleted',
    emoji: '🗂️',
    category: 'privacy',
    desc: 'Réaffiche le dernier message supprimé récupéré',
    usage: 'deleted',
    run: async (ctx) => ctx.bot.recoverDeleted(ctx, { chat: ctx.chat }),
  },
  {
    name: 'recover',
    emoji: '♻️',
    category: 'privacy',
    desc: 'Récupère le dernier message supprimé de la conversation',
    usage: 'recover',
    run: async (ctx) => ctx.bot.recoverDeleted(ctx, { chat: ctx.chat, media: true }),
  },
  {
    name: 'save',
    emoji: '💾',
    category: 'privacy',
    desc: 'Enregistre sur le serveur le média du message cité',
    usage: 'save (en réponse à un média)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['image', 'video', 'audio', 'document', 'sticker'], { quotedOnly: true });
      if (!media) return ctx.reply(`💾 Réponds à une image, vidéo, audio, document ou sticker avec *${ctx.prefix}save*.`);
      const dir = path.join(config.dataDir, 'saved');
      fs.mkdirSync(dir, { recursive: true });
      const ext = { image: 'jpg', video: 'mp4', audio: 'ogg', sticker: 'webp', document: 'bin' }[media.kind] || 'bin';
      const file = path.join(dir, `${Date.now()}.${ext}`);
      fs.writeFileSync(file, media.buffer);
      return ctx.reply(`💾 Média enregistré (${media.kind}, ${(media.buffer.length / 1024).toFixed(0)} Ko) : data/saved/${path.basename(file)}`);
    },
  },
  {
    name: 'edit',
    emoji: '✏️',
    category: 'privacy',
    desc: 'Modifie un message du bot (réponds à son message)',
    usage: 'edit <nouveau texte>',
    ownerOnly: true,
    run: async (ctx) => {
      const text = argText(ctx);
      if (!ctx.quoted || !ctx.quoted.key) return ctx.reply(`✏️ Réponds à un message du bot avec : ${ctx.prefix}edit <nouveau texte>`);
      if (!text) return ctx.reply(`✏️ Usage : ${ctx.prefix}edit <nouveau texte>`);
      await ctx.sock.sendMessage(ctx.chat, { text, edit: ctx.quoted.key });
    },
  },
  {
    name: 'forward',
    emoji: '➡️',
    category: 'privacy',
    desc: 'Transfère le message cité vers un numéro',
    usage: 'forward <numéro> (en réponse à un message)',
    run: async (ctx) => {
      const target = firstTarget(ctx);
      if (!target) return ctx.reply(`➡️ Usage : ${ctx.prefix}forward 24206xxxxxxx (en réponse à un message)`);
      if (!ctx.quoted) return ctx.reply(`➡️ Réponds au message à transférer avec *${ctx.prefix}forward <numéro>*.`);
      const jid = `${target}@s.whatsapp.net`;
      const text = ctx.quotedText || '';
      const media = await ctx.findMedia(['image', 'video', 'audio', 'document', 'sticker'], { quotedOnly: true }).catch(() => null);
      if (media) {
        const kind = media.kind;
        const content = kind === 'image' ? { image: media.buffer, caption: text || undefined }
          : kind === 'video' ? { video: media.buffer, caption: text || undefined }
            : kind === 'audio' ? { audio: media.buffer, mimetype: 'audio/mpeg' }
              : kind === 'sticker' ? { sticker: media.buffer }
                : { document: media.buffer, mimetype: 'application/octet-stream', caption: text || undefined };
        await ctx.sock.sendMessage(jid, content);
        return ctx.reply(`➡️ ${kind} transféré à +${target}.`);
      }
      if (!text) return ctx.reply('❌ Message cité vide ou non pris en charge.');
      await ctx.sock.sendMessage(jid, { text });
      return ctx.reply(`➡️ Message transféré à +${target}.`);
    },
  },

  /* ── discussion : archive, épingle, lecture, sourdine ────────────────── */
  {
    name: 'archive',
    emoji: '📦',
    category: 'privacy',
    desc: 'Archive la conversation courante',
    usage: 'archive',
    run: async (ctx) => {
      await ctx.sock.chatModify({ archive: true, lastMessages: [] }, ctx.chat);
      return ctx.reply('📦 Conversation archivée.');
    },
  },
  {
    name: 'unarchive',
    emoji: '📦',
    category: 'privacy',
    desc: 'Désarchive la conversation courante',
    usage: 'unarchive',
    run: async (ctx) => {
      await ctx.sock.chatModify({ archive: false, lastMessages: [] }, ctx.chat);
      return ctx.reply('📦 Conversation désarchivée.');
    },
  },
  {
    name: 'chatpin',
    emoji: '📌',
    category: 'privacy',
    desc: 'Épingle la conversation courante',
    usage: 'chatpin',
    run: async (ctx) => {
      await ctx.sock.chatModify({ pin: true }, ctx.chat);
      return ctx.reply('📌 Conversation épinglée.');
    },
  },
  {
    name: 'unpin',
    emoji: '📌',
    category: 'privacy',
    desc: 'Désépingle la conversation courante',
    usage: 'unpin',
    run: async (ctx) => {
      await ctx.sock.chatModify({ pin: false }, ctx.chat);
      return ctx.reply('📌 Conversation désépinglée.');
    },
  },
  {
    name: 'markread',
    emoji: '✅',
    category: 'privacy',
    desc: 'Marque les messages de la conversation comme lus',
    usage: 'markread',
    run: async (ctx) => {
      const key = { remoteJid: ctx.chat, id: ctx.msg.key.id, participant: ctx.msg.key.participant, fromMe: false };
      await ctx.sock.readMessages([key]);
      return ctx.reply('✅ Messages marqués comme lus.');
    },
  },
  {
    name: 'markunread',
    emoji: '📬',
    category: 'privacy',
    desc: 'Marque la conversation comme non lue',
    usage: 'markunread',
    run: async (ctx) => {
      await ctx.sock.chatModify({ markRead: false, lastMessages: [{ key: ctx.msg.key, messageTimestamp: ctx.msg.messageTimestamp }] }, ctx.chat);
      return ctx.reply('📬 Conversation marquée comme non lue.');
    },
  },
  {
    name: 'read',
    emoji: '📖',
    category: 'privacy',
    desc: 'Lit le dernier message reçu dans la conversation',
    usage: 'read',
    run: async (ctx) => {
      await ctx.sock.readMessages([{ remoteJid: ctx.chat, id: ctx.msg.key.id, participant: ctx.msg.key.participant, fromMe: false }]);
      return ctx.reply('📖 Message marqué comme lu.');
    },
  },
  {
    name: 'unmutechat',
    emoji: '🔔',
    category: 'privacy',
    desc: 'Réactive les notifications de la conversation (retire la sourdine)',
    usage: 'unmutechat',
    run: async (ctx) => {
      await ctx.sock.chatModify({ mute: null }, ctx.chat);
      return ctx.reply('🔔 Notifications réactivées pour cette conversation.');
    },
  },
  {
    name: 'info',
    emoji: 'ℹ️',
    category: 'privacy',
    desc: 'Fiche de la conversation (type, participants, réglages appliqués)',
    usage: 'info',
    run: async (ctx) => {
      const lines = [
        'ℹ️ *INFO CONVERSATION*',
        `▸ Type : ${ctx.isGroup ? 'Groupe' : 'Privé'}`,
        `▸ JID : ${ctx.chat}`,
        `▸ Bot : ${ctx.settings.botName} (${ctx.prefix})`,
        `▸ Mode : ${ctx.settings.mode}`,
      ];
      if (ctx.isGroup) {
        const meta = await ctx.getGroupMeta();
        if (meta) {
          const admins = (meta.participants || []).filter((p) => p.admin).length;
          lines.push(`▸ Nom : ${meta.subject || '—'}`);
          lines.push(`▸ Membres : ${(meta.participants || []).length} (${admins} admin(s))`);
          lines.push(`▸ Anti-lien : ${ctx.bot.store.group(ctx.chat).antilink ? 'activé' : 'désactivé'}`);
        }
      }
      return ctx.reply(lines.join('\n'));
    },
  },

  /* ── URL, raccourcis, statuts, musique ───────────────────────────────── */
  {
    name: 'url',
    emoji: '🔗',
    category: 'privacy',
    desc: 'Analyse un lien : statut HTTP, redirection finale et type de contenu',
    usage: 'url <lien>',
    run: async (ctx) => {
      let url = argText(ctx).split(/\s+/)[0] || '';
      if (!url) return ctx.reply(`🔗 Usage : ${ctx.prefix}url https://exemple.com`);
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (!isUrl(url)) return ctx.reply('❌ Lien invalide.');
      const res = await (require('../net')).request(url, { timeout: 15000 });
      return ctx.reply(
        [`🔗 *Analyse du lien*`, `▸ Demandé : ${url}`, `▸ Final : ${res.url}`, `▸ Statut : ${res.status} ${res.statusText || ''}`.trim(), `▸ Type : ${res.headers.get('content-type') || 'inconnu'}`].join('\n'),
      );
    },
  },
  {
    name: 'swgcmusic',
    emoji: '🎵',
    category: 'privacy',
    desc: 'Recherche une chanson (titre, artiste, album, paroles disponibles)',
    usage: 'swgcmusic <titre ou artiste>',
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎵 Usage : ${ctx.prefix}swgcmusic <titre ou artiste>`);
      const list = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, { timeout: 15000 });
      const first = Array.isArray(list) ? list[0] : null;
      if (!first) return ctx.reply(`🎵 Aucun résultat pour « ${query} ».`);
      return ctx.reply(
        [`🎵 *${first.trackName || query}*`, `▸ Artiste : ${first.artistName || '—'}`, `▸ Album : ${first.albumName || '—'}`, `▸ Durée : ${first.duration ? `${Math.floor(first.duration / 60)} min ${first.duration % 60} s` : '—'}`, `▸ Paroles : ${first.plainLyrics ? 'disponibles' : 'non disponibles'}`, '', `▶️ Écouter : ${ctx.prefix}play ${first.trackName} ${first.artistName || ''}`].join('\n'),
      );
    },
  },
  {
    name: 'aza',
    emoji: '🔀',
    category: 'privacy',
    desc: 'Chiffre un texte (ROT13 + base64) ou déchiffre avec -d',
    usage: 'aza <texte> | aza -d <code>',
    run: async (ctx) => {
      const args = [...ctx.args];
      const decode = args[0] === '-d';
      if (decode) args.shift();
      const text = args.join(' ').trim();
      if (!text) return ctx.reply(`🔀 Usage : ${ctx.prefix}aza <texte>  ou  ${ctx.prefix}aza -d <code>`);
      const rot = (s) => s.replace(/[a-z]/gi, (c) => {
        const base = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
      });
      if (decode) {
        try {
          const out = Buffer.from(text.replace(/\s+/g, ''), 'base64').toString('utf8');
          return ctx.reply(`🔓 Texte déchiffré :\n${rot(out).slice(0, 2000)}`);
        } catch {
          return ctx.reply('❌ Code invalide.');
        }
      }
      const out = Buffer.from(rot(text), 'utf8').toString('base64');
      return ctx.reply(`🔀 Code aza :\n${out.slice(0, 2000)}\n\nDéchiffre avec : ${ctx.prefix}aza -d <code>`);
    },
  },
  {
    name: 'postch',
    emoji: '📣',
    category: 'privacy',
    desc: 'Publie un statut WhatsApp (texte, ou image citée en légende)',
    usage: 'postch <texte>',
    ownerOnly: true,
    run: async (ctx) => {
      const text = argText(ctx);
      const media = await ctx.findMedia(['image']).catch(() => null);
      if (!text && !media) return ctx.reply(`📣 Usage : ${ctx.prefix}postch <texte> (ou réponds à une image avec le texte en légende)`);
      if (media) await ctx.sock.sendMessage('status@broadcast', { image: media.buffer, caption: text || '' });
      else await ctx.sock.sendMessage('status@broadcast', { text });
      return ctx.reply('📣 Statut publié.');
    },
  },
  {
    name: 'reshare',
    emoji: '🔁',
    category: 'privacy',
    desc: 'Repartage en statut le média du message cité',
    usage: 'reshare (en réponse à un média)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['image', 'video'], { quotedOnly: true });
      if (!media) return ctx.reply(`🔁 Réponds à une image ou une vidéo avec *${ctx.prefix}reshare*.`);
      const content = media.kind === 'video' ? { video: media.buffer, caption: ctx.quotedText || '' } : { image: media.buffer, caption: ctx.quotedText || '' };
      await ctx.sock.sendMessage('status@broadcast', content);
      return ctx.reply('🔁 Média repartagé en statut.');
    },
  },
  {
    name: 'schedulestatus',
    emoji: '🗓️',
    category: 'privacy',
    desc: 'Programme un statut quotidien à une heure précise (HH:MM)',
    usage: 'schedulestatus HH:MM <texte> | schedulestatus off',
    ownerOnly: true,
    run: async (ctx) => {
      const raw = argText(ctx);
      if (/^off$/i.test(raw) || /^stop$/i.test(raw)) {
        ctx.bot.store.setCfg('statusSchedule', null);
        return ctx.reply('🗓️ Statut programmé supprimé.');
      }
      const match = raw.match(/^(\d{1,2})[:h](\d{2})\s+([\s\S]+)$/);
      if (!match) return ctx.reply(`🗓️ Usage : ${ctx.prefix}schedulestatus 08:00 Bonjour à tous !  (ou ${ctx.prefix}schedulestatus off)`);
      const hh = Number(match[1]);
      const mm = Number(match[2]);
      if (hh > 23 || mm > 59) return ctx.reply('❌ Heure invalide (00:00 à 23:59).');
      ctx.bot.store.setCfg('statusSchedule', { time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, text: match[3].trim().slice(0, 300) });
      return ctx.reply(`🗓️ Statut programmé chaque jour à ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} (heure du serveur).`);
    },
  },

  /* ── session et maintenance ──────────────────────────────────────────── */
  {
    name: 'clearsession',
    emoji: '🧹',
    category: 'privacy',
    desc: 'Redémarre proprement la session WhatsApp (sans se déconnecter)',
    usage: 'clearsession',
    ownerOnly: true,
    run: async (ctx) => {
      await ctx.reply('🧹 Redémarrage propre de la session dans un instant…');
      setTimeout(() => ctx.bot.restart('clearsession').catch(() => {}), 800);
    },
  },
  {
    name: 'cleartmp',
    emoji: '🧹',
    category: 'privacy',
    desc: 'Vide le dossier temporaire du bot (data/tmp)',
    usage: 'cleartmp',
    ownerOnly: true,
    run: async (ctx) => {
      const dir = path.join(config.dataDir, 'tmp');
      let removed = 0;
      if (fs.existsSync(dir)) {
        for (const entry of fs.readdirSync(dir)) {
          fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
          removed += 1;
        }
      }
      return ctx.reply(`🧹 Dossier temporaire vidé (${removed} élément(s)).`);
    },
  },

  /* ── groupes (depuis la conversation privée aussi) ───────────────────── */
  {
    name: 'join',
    emoji: '🔗',
    category: 'privacy',
    desc: 'Rejoint un groupe WhatsApp avec un lien d\'invitation',
    usage: 'join <lien ou code>',
    run: async (ctx) => {
      const raw = argText(ctx);
      const code = (raw.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/) || [])[1] || raw.trim();
      if (!/^[A-Za-z0-9]{6,40}$/.test(code)) return ctx.reply(`🔗 Usage : ${ctx.prefix}join https://chat.whatsapp.com/…`);
      const joined = await ctx.sock.groupAcceptInvite(code);
      return ctx.reply(`✅ Groupe rejoint : ${joined || code}`);
    },
  },
  {
    name: 'groupadd',
    emoji: '➕',
    category: 'privacy',
    desc: 'Ajoute un membre au groupe (groupe uniquement)',
    usage: 'groupadd <numéro|mention|réponse>',
    groupOnly: true,
    adminOnly: true,
    botAdminOnly: true,
    run: async (ctx) => applyParticipantAction(ctx, 'add', 'groupadd'),
  },
  {
    name: 'listgc',
    emoji: '📋',
    category: 'privacy',
    desc: 'Liste les groupes où se trouve le bot',
    usage: 'listgc',
    run: async (ctx) => {
      const all = await ctx.sock.groupFetchAllParticipating();
      const groups = Object.values(all || {});
      if (!groups.length) return ctx.reply('📋 Le bot n\'est dans aucun groupe.');
      const lines = groups.slice(0, 40).map((g, i) => `${i + 1}. ${g.subject || 'Groupe'} — ${(g.participants || []).length} membres`);
      return ctx.reply(`📋 *Groupes du bot* (${groups.length})\n${lines.join('\n')}${groups.length > 40 ? '\n…' : ''}`);
    },
  },
];
