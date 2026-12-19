'use strict';

/*
 * Mob-X-Ultra — traductions du bot (français | anglais).
 *
 * Le réglage `.lang fr|en` est enregistré dans store.lang. Chaque réponse
 * passe par `t(lang, clé, vars)` au moment de l'envoi : dès que la langue
 * change, les réponses suivantes changent de langue (temps réel).
 *
 * Les textes FR reprennent exactement les messages d'origine ; les textes EN
 * sont la traduction anglaise. Les variables `{nom}` sont remplacées par les
 * valeurs passées dans `vars`.
 */

const DICTS = {
  fr: {
    // ── Commande .lang ──────────────────────────────────────────────────
    'lang.current': '🗣️ Langue actuelle : *{lang}*\nUsage : {prefix}lang fr|en',
    'lang.set': '🗣️ Langue du bot réglée sur *{lang}*.',
    'lang.names.en': 'anglais',
    'lang.names.fr': 'français',

    // ── Bouton PAIR (.pair / .connect) ──────────────────────────────────
    'pair.title': '🌐 *PAIR*\nJumelle ton numéro sur le site {botName}.',
    'pair.fallback': '🌐 *PAIR*\nJumelle ton numéro sur le site {botName} :\n{url}',

    // ── Erreurs et permissions ──────────────────────────────────────────
    'cmd.unknown': '❓ Commande inconnue : *{prefix}{cmd}*\nTape {prefix}menu pour voir la liste.',
    'perm.owner': '❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴',
    'perm.groupOnly': "👥 Cette commande s'utilise uniquement dans un groupe.",
    'perm.groupAdmin': '⛔ Commande réservée aux administrateurs du groupe.',
    'perm.botAdmin': '🤖 Je dois être administrateur du groupe pour faire ça.',
    'group.noMeta': '❌ Impossible de lire les informations du groupe.',
    'err.command': '💥 Erreur dans *{prefix}{cmd}* : {error}',

    // ── Commandes système ───────────────────────────────────────────────
    'ping.pending': '🏓 Pong…',
    'ping.result': '🏓 *Pong !*\n▸ Latence : {ms} ms\n▸ Uptime : {uptime}',
    'runtime.result':
      '⏱️ *RUNTIME*\n▸ Bot : {bot}\n▸ Serveur : {server}\n▸ Mémoire : {mem} (heap {heap})\n▸ Node : {node}',
    'uptime.result': '🕒 *Uptime*\n▸ Processus : {up}\n▸ Démarré le : {at}',
    'botinfo.result':
      '🤖 *BOTINFO*\n▸ Nom : {name}\n▸ Version : {version}\n▸ Owner : {owner}\n▸ Préfixe : {prefix}\n▸ Mode : {mode}\n▸ Langue : {lang}\n▸ Commandes : {count}\n▸ Numéro : {number}\n▸ Runtime : {runtime}\n━━━━━━━━━━━━━━━━━\nDev : {dev}',

    // ── Message de bienvenue à la connexion ─────────────────────────────
    'welcome.body':
      '✅ *{botName} est en ligne !*\n\n╔═════════════════╗\n   ✦  M O B - X - U L T R A  ✦\n╚═════════════════╝\n\n▸ Bot      : {botName}\n▸ Owner    : {ownerLabel}\n▸ Préfixe  : {prefix}\n▸ Mode     : {mode}\n▸ Commandes: {total}\n━━━━━━━━━━━━━━━━━',

    // ── Assistant IA (.chatbot) ─────────────────────────────────────────
    'ai.system': 'Tu es {botName}, un assistant WhatsApp amical et utile. Réponds en français, en 4 lignes maximum, sans markdown.',

    // ── Statut automatique (.autostatus) ────────────────────────────────
    'autostatus.online': '✅ {botName} est en ligne',
  },

  en: {
    'lang.current': '🗣️ Current language: *{lang}*\nUsage: {prefix}lang fr|en',
    'lang.set': '🗣️ Bot language set to *{lang}*.',
    'lang.names.en': 'English',
    'lang.names.fr': 'French',

    'pair.title': '🌐 *PAIR*\nLink your number on the {botName} pairing site.',
    'pair.fallback': '🌐 *PAIR*\nLink your number on the {botName} site:\n{url}',

    'cmd.unknown': '❓ Unknown command: *{prefix}{cmd}*\nType {prefix}menu to see the list.',
    'perm.owner': '❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴',
    'perm.groupOnly': '👥 This command only works in a group.',
    'perm.groupAdmin': '⛔ This command is reserved for group admins.',
    'perm.botAdmin': '🤖 I need to be a group admin to do that.',
    'group.noMeta': '❌ Could not read the group information.',
    'err.command': '💥 Error in *{prefix}{cmd}*: {error}',

    'ping.pending': '🏓 Pong…',
    'ping.result': '🏓 *Pong!*\n▸ Latency: {ms} ms\n▸ Uptime: {uptime}',
    'runtime.result':
      '⏱️ *RUNTIME*\n▸ Bot: {bot}\n▸ Server: {server}\n▸ Memory: {mem} (heap {heap})\n▸ Node: {node}',
    'uptime.result': '🕒 *Uptime*\n▸ Process: {up}\n▸ Started: {at}',
    'botinfo.result':
      '🤖 *BOTINFO*\n▸ Name: {name}\n▸ Version: {version}\n▸ Owner: {owner}\n▸ Prefix: {prefix}\n▸ Mode: {mode}\n▸ Language: {lang}\n▸ Commands: {count}\n▸ Number: {number}\n▸ Runtime: {runtime}\n━━━━━━━━━━━━━━━━━\nDev: {dev}',

    'welcome.body':
      '✅ *{botName} is online!*\n\n╔═════════════════╗\n   ✦  M O B - X - U L T R A  ✦\n╚═════════════════╝\n\n▸ Bot      : {botName}\n▸ Owner    : {ownerLabel}\n▸ Prefix   : {prefix}\n▸ Mode     : {mode}\n▸ Commands : {total}\n━━━━━━━━━━━━━━━━━',

    'ai.system': 'You are {botName}, a friendly and helpful WhatsApp assistant. Reply in English, in 4 lines maximum, without markdown.',

    'autostatus.online': '✅ {botName} is online',
  },
};

const LANGS = ['fr', 'en'];

function normalizeLang(lang) {
  return lang === 'en' ? 'en' : 'fr';
}

/* Traduit `key` dans `lang` et remplace les variables {nom}. Une clé absente
   retombe sur le français puis sur la clé elle-même. */
function t(lang, key, vars = {}) {
  const table = DICTS[normalizeLang(lang)];
  const raw = (table && table[key]) || DICTS.fr[key];
  if (raw === undefined) return String(key);
  return String(raw).replace(/\{(\w+)\}/g, (match, name) => {
    const value = vars[name];
    return value === undefined || value === null ? match : String(value);
  });
}

/* Vrai si la clé existe en français et en anglais. */
function has(key) {
  return Object.prototype.hasOwnProperty.call(DICTS.fr, key) && Object.prototype.hasOwnProperty.call(DICTS.en, key);
}

module.exports = { t, has, normalizeLang, DICTS, LANGS };
