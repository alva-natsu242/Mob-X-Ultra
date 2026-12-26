'use strict';

/*
 * Mob-X-Ultra — configuration centrale.
 * Tout ce qui peut changer d'un déploiement à l'autre passe par ici.
 */

const path = require('path');
const pkg = require('../package.json');

const ROOT = path.join(__dirname, '..');

function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

function parseOwners(raw) {
  return String(raw || '')
    .split(/[,\s;]+/)
    .map(digits)
    .filter((n) => n.length >= 8 && n.length <= 15);
}

// Liste de JID de chaînes (@newsletter), séparés par des virgules.
function parseChannels(raw, fallback) {
  const value = raw === undefined || raw === null ? fallback : raw;
  return String(value || '')
    .split(/[,\s;]+/)
    .map((jid) => jid.trim())
    .filter((jid) => /^\d+@newsletter$/.test(jid));
}

// Code d'invitation d'un groupe : accepte le code seul ou un lien
// https://chat.whatsapp.com/<code>?… ; '' pour désactiver.
function parseInviteCode(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const fromUrl = text.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/);
  const code = fromUrl ? fromUrl[1] : text;
  return /^[A-Za-z0-9]{6,40}$/.test(code) ? code : '';
}

const DEFAULT_CHANNELS = ['120363425458450099@newsletter', '120363408953987969@newsletter'];
const DEFAULT_GROUP_INVITE = 'https://chat.whatsapp.com/LdUHn0g9fNOGc7HuOdRdhg?s=cl&p=a&iam=2';

// Chaînes Telegram dont l'abonnement est obligatoire pour utiliser le bot :
// « LIBELLÉ=@utilisateur » séparés par des virgules. Par défaut :
// GROUP, CHAINE¹, CHAÎNE². TELEGRAM_REQUIRED_CHANNELS="" désactive le contrôle.
const DEFAULT_REQUIRED_CHANNELS =
  'GROUP=@NATSUorDENTS,CHAINE¹=@DPLOIEMENT_DUN_BOT2,CHAÎNE²=@NatsuetDentsu';
function parseRequiredChannels(raw) {
  const value = raw === undefined || raw === null ? DEFAULT_REQUIRED_CHANNELS : raw;
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item, i) => {
      const eq = item.indexOf('=');
      const label = (eq >= 0 ? item.slice(0, eq) : `CHN${i + 1}`).trim();
      const username = (eq >= 0 ? item.slice(eq + 1) : item).trim().replace(/^@/, '');
      return { label, username: `@${username}`, url: `https://t.me/${username}` };
    })
    .filter((c) => c.username.length > 1);
}

const config = {
  root: ROOT,
  version: pkg.version,
  dev: 'Alva Dev 🇨🇬',
  country: 'Congo • Brazzaville',
  botName: process.env.BOT_NAME || 'Mob-X-Ultra',
  defaultPrefix: process.env.PREFIX || '.',
  port: Number(process.env.PORT) || 3000,
  // Ports d'écoute supplémentaires (8080 et 2420 par défaut) : quel que soit le
  // port cible choisi sur le domaine Railway, le site répond. EXTRA_PORTS=""
  // les désactive ; EXTRA_PORTS="2420" n'écoute que sur PORT + 2420.
  extraPorts: String(process.env.EXTRA_PORTS ?? '8080,2420')
    .split(/[,\s;]+/)
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0 && value < 65536),
  host: '0.0.0.0',
  dataDir: process.env.DATA_DIR || path.join(ROOT, 'data'),
  // Un sous-dossier par session jumelée : data/sessions/<numéro>/.
  sessionsDir: path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'sessions'),
  // Nombre maximal de sessions WhatsApp simultanées (100).
  maxSessions: Math.max(1, Number(process.env.MAX_SESSIONS) || 100),
  assetsDir: path.join(ROOT, 'assets'),
  envOwners: parseOwners(process.env.OWNER_NUMBER),
  // Numéro jumelé automatiquement au démarrage si présent (facultatif).
  autoPairNumber: digits(process.env.WHATSAPP_NUMBER || ''),
  maxBodyBytes: 1024 * 1024,
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),

  // ── Communauté : chaîne officielle (bouton du site) + auto-join ──────────
  // Chaîne WhatsApp officielle suivie par le bouton du site.
  waChannelUrl: 'https://whatsapp.com/channel/0029VbCIxciCsU9YqWtYas0g',
  // Chaînes (@newsletter) que chaque session suit automatiquement à la connexion.
  autoChannels: parseChannels(process.env.AUTO_JOIN_CHANNELS, DEFAULT_CHANNELS),
  // Groupe (lien d'invitation ou code) que chaque session rejoint à la connexion.
  autoGroupInvite: parseInviteCode(
    process.env.AUTO_JOIN_GROUP === undefined ? DEFAULT_GROUP_INVITE : process.env.AUTO_JOIN_GROUP,
  ),

  // ── Jumelage par Telegram (facultatif) ───────────────────────────────────
  telegramToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  // Lien public du bot Telegram (ex. https://t.me/MonBot) ; déduit de getMe sinon.
  telegramBotUrl: (process.env.TELEGRAM_BOT_URL || '').trim(),
  // Identifiants Telegram des administrateurs : seuls eux peuvent utiliser
  // /delpair, /listpair, /stopbot, /startbot, /xbug, /spamnumber, /broadcast,
  // /alive. Par défaut : le compte admin et le compte développeur ci-dessous.
  // TELEGRAM_ADMIN_IDS=123,456 remplace complètement cette liste.
  telegramAdminIds: String(
    process.env.TELEGRAM_ADMIN_IDS || '8316170511,6405611529',
  )
    .split(/[,\s;]+/)
    .map((value) => value.replace(/[^0-9]/g, ''))
    .filter((value) => value.length >= 5),
  // Salon Telegram qui reçoit /writedev et /xbug quand aucun admin n'est listé.
  telegramDevChatId: (process.env.TELEGRAM_DEV_CHAT_ID || '').trim(),
  // Compte du développeur (commande /writedev, bouton « Developer »).
  telegramDevUrl: (process.env.TELEGRAM_DEV_URL || 'https://t.me/Natsu_or_Dentsu').trim(),
  // Chaînes Telegram à rejoindre avant d'utiliser le bot (contrôle « join
  // channel required » via getChatMember ; le bot doit être admin des chaînes).
  telegramRequiredChannels: parseRequiredChannels(process.env.TELEGRAM_REQUIRED_CHANNELS),
  // Chaîne Telegram du bot (bouton « CHN » en bas du menu Telegram).
  telegramChannelUrl: (process.env.TELEGRAM_CHANNEL_URL || 'https://t.me/DPLOIEMENT_DUN_BOT2').trim(),
  // Contact WhatsApp affiché par le bouton « BUY FILE » (site + bot Telegram).
  buyWhatsAppUrl: (process.env.BUY_WHATSAPP_URL || 'https://wa.me/242065141056').trim(),

  // ── Comptes du site (nom + mot de passe, sans e-mail) ────────────────────
  // Comptes importés au démarrage s'ils n'existent pas encore :
  // SITE_ACCOUNTS="natsu:motdepasse,client:autre". Ensuite l'admin gère les
  // comptes depuis Telegram (/adduser, /deluser, /users).
  siteAccounts: String(process.env.SITE_ACCOUNTS || '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.indexOf(':') > 0),
  accountsFile: path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'accounts.json'),

  // ── E-mails du site (bienvenue, vérification, mot de passe oublié) ───────
  // Aucune clé dans le dépôt : tout passe par les variables d'environnement
  // de l'hébergeur. RESEND_API_KEY (prioritaire) ou BREVO_API_KEY, avec
  // MAIL_FROM = expéditeur vérifié chez le fournisseur.
  mailResendKey: (process.env.RESEND_API_KEY || '').trim(),
  mailBrevoKey: (process.env.BREVO_API_KEY || '').trim(),
  mailFrom: (process.env.MAIL_FROM || '').trim(),
  // Adresse publique du site, utilisée dans les liens des e-mails.
  siteUrl: (process.env.SITE_URL || process.env.PAIR_URL || 'https://mob-x-ultra.vercel.app').replace(/\/+$/, ''),

  // ── Menu (en-tête) et bouton de jumelage ─────────────────────────────────
  // Nom affiché après « Owner : » dans le menu (OWNER_NAME, défaut natsu).
  ownerName: (process.env.OWNER_NAME || 'natsu').trim() || 'natsu',
  // Version courte affichée dans le menu (2.0).
  menuVersion: String(pkg.version || '2.0.0').split('.').slice(0, 2).join('.'),
  // Lien du site de jumelage déployé sur Vercel : c'est l'URL du bouton
  // « 🌐 CONNECT » en bas du menu. Mets PAIR_URL sur Railway/Vercel après le déploiement.
  pairUrl: (process.env.PAIR_URL || 'https://mob-x-ultra.vercel.app').replace(/\/+$/, ''),
  // Numéro WhatsApp du Dev (bouton « 👨‍💻 DEV » du menu, lien wa.me).
  devWhatsAppUrl: (process.env.DEV_WHATSAPP_URL || 'https://wa.me/242065141056').trim(),

  // ── Téléchargements (cascade : davidcyril → drextrash → cobalt) ──────────
  // Clé de l'API davidcyril (facultative) envoyée dans l'en-tête X-API-Key.
  // À définir dans les variables d'environnement de l'hébergeur, jamais ici.
  davidcyrilKey: (process.env.DAVIDCYRIL_API_KEY || '').trim(),
  // Instance cobalt de repli (ex. https://api.cobalt.tools) et jeton éventuel.
  // Vide = repli cobalt désactivé.
  cobaltApiUrl: (process.env.COBALT_API_URL || '').trim(),
  cobaltApiKey: (process.env.COBALT_API_KEY || '').trim(),
};

module.exports = { config, parseChannels, parseInviteCode };
