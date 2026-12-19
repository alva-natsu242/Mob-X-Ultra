'use strict';

/* Mob-X-Ultra — 𝗣𝗲𝗿𝘀𝗼𝗻𝗮𝗹 : outils du quotidien (météo, wiki, bible, météo…). */

const crypto = require('crypto');
const { calc } = require('../utils');
const { fetchJson, fetchText, fetchBuffer } = require('../net');
const { argText, cleanNumber } = require('./_helpers');
const fun = require('../texts/fun');

const WEATHER_CODES = {
  0: 'ciel dégagé ☀️', 1: 'plutôt dégagé 🌤️', 2: 'partiellement nuageux ⛅', 3: 'couvert ☁️',
  45: 'brouillard 🌫️', 48: 'brouillard givrant 🌫️', 51: 'bruine légère 🌦️', 53: 'bruine 🌦️', 55: 'bruine forte 🌧️',
  61: 'pluie légère 🌦️', 63: 'pluie 🌧️', 65: 'pluie forte 🌧️', 66: 'pluie verglaçante 🌧️', 67: 'pluie verglaçante forte 🌧️',
  71: 'neige légère 🌨️', 73: 'neige 🌨️', 75: 'neige forte ❄️', 77: 'grains de neige ❄️',
  80: 'averses légères 🌦️', 81: 'averses 🌧️', 82: 'averses fortes ⛈️', 85: 'averses de neige 🌨️', 86: 'averses de neige fortes ❄️',
  95: 'orage ⛈️', 96: 'orage avec grêle ⛈️', 99: 'orage fort avec grêle ⛈️',
};

/* Styles Unicode pour .fancy (lettres et chiffres). */
function mapChars(text, upperA, lowerA, upperDigits) {
  return [...String(text)].map((ch) => {
    const code = ch.codePointAt(0);
    if (ch >= 'A' && ch <= 'Z') return String.fromCodePoint(upperA + (code - 65));
    if (ch >= 'a' && ch <= 'z') return String.fromCodePoint(lowerA + (code - 97));
    if (upperDigits && ch >= '0' && ch <= '9') return String.fromCodePoint(upperDigits + (code - 48));
    return ch;
  }).join('');
}

const FANCY_STYLES = [
  ['Gras', (t) => mapChars(t, 0x1d400, 0x1d41a, 0x1d7ce)],
  ['Italique', (t) => mapChars(t, 0x1d434, 0x1d44e, null)],
  ['Script', (t) => mapChars(t, 0x1d49c, 0x1d4b6, null)],
  ['Chasse fixe', (t) => mapChars(t, 0x1d670, 0x1d68a, 0x1d7f6)],
  ['Cerclé', (t) => [...String(t)].map((c) => (/[A-Za-z]/.test(c) ? String.fromCodePoint(0x24b6 + ((c.toUpperCase().charCodeAt(0) - 65) % 26)) : c === ' ' ? ' ' : c)).join('')],
  ['Pleine largeur', (t) => [...String(t)].map((c) => (c.charCodeAt(0) > 32 && c.charCodeAt(0) < 127 ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join('')],
];

function phoneNumber(ctx) {
  return ctx.sock.user?.id ? ctx.sock.user.id.split('@')[0].split(':')[0].replace(/\D/g, '') : '';
}

module.exports = [
  {
    name: 'calculate',
    emoji: '🧮',
    category: 'personal',
    desc: 'Calcule une expression (+ - * / % ^ parenthèses)',
    usage: 'calculate <expression>',
    aliases: ['calc', 'math', 'calcul'],
    run: async (ctx) => {
      const expression = argText(ctx);
      if (!expression) return ctx.reply(`🧮 Usage : ${ctx.prefix}calculate (12 + 5) * 3`);
      try {
        return ctx.reply(`🧮 *${expression}* = *${calc(expression)}*`);
      } catch (error) {
        return ctx.reply(`❌ ${error.message}`);
      }
    },
  },
  {
    name: 'genpass',
    emoji: '🔑',
    category: 'personal',
    desc: 'Génère un mot de passe solide',
    usage: 'genpass [longueur]',
    aliases: ['password-gen'],
    run: async (ctx) => {
      const length = Math.min(64, Math.max(8, Number(ctx.args[0]) || 16));
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
      const bytes = crypto.randomBytes(length);
      const pass = [...bytes].map((b) => chars[b % chars.length]).join('');
      const text = `🔑 *Mot de passe (${length} caractères)*\n\`${pass}\`\n\n_Ne le partage avec personne._`;
      return ctx.replyCopy ? ctx.replyCopy(text, pass, { label: '📋 Copier le mot de passe' }) : ctx.reply(text);
    },
  },
  {
    name: 'fancy',
    emoji: '✨',
    category: 'personal',
    desc: 'Réécrit un texte en plusieurs styles Unicode',
    usage: 'fancy <texte>',
    run: async (ctx) => {
      const text = argText(ctx);
      if (!text) return ctx.reply(`✨ Usage : ${ctx.prefix}fancy Mob-X-Ultra`);
      const lines = FANCY_STYLES.map(([label, fn]) => `▸ *${label}* : ${fn(text.slice(0, 60))}`);
      return ctx.reply(`✨ *Styles*\n${lines.join('\n')}`);
    },
  },
  {
    name: 'idch',
    emoji: '📡',
    category: 'personal',
    desc: 'Convertit un lien de chaîne WhatsApp en identifiant newsletter (@newsletter)',
    usage: 'idch <lien ou identifiant de chaîne>',
    aliases: ['checkidch', 'channelid'],
    run: async (ctx) => {
      const raw = argText(ctx);
      if (!raw) return ctx.reply(`📡 Usage : ${ctx.prefix}idch https://whatsapp.com/channel/0029Vb…`);
      const match = raw.match(/(?:channel\/)?(\d{10,})/);
      if (!match) return ctx.reply('❌ Identifiant de chaîne introuvable dans ce lien.');
      const jid = `${match[1]}@newsletter`;
      const text = [
        '📡 *Chaîne WhatsApp → newsletter*',
        `▸ Lien : https://whatsapp.com/channel/${match[1]}`,
        `▸ Identifiant : \`${jid}\``,
        '',
        `▸ Pour la suivre : ajoute-le à AUTO_JOIN_CHANNELS ou utilise ${ctx.prefix}connect.`,
      ].join('\n');
      return ctx.replyCopy ? ctx.replyCopy(text, jid) : ctx.reply(text);
    },
  },
  {
    name: 'onwa',
    emoji: '🪪',
    category: 'personal',
    desc: 'Vérifie si un numéro est inscrit sur WhatsApp',
    usage: 'onwa <numéro>',
    run: async (ctx) => {
      const target = cleanNumber(ctx.args[0] || '');
      if (target.length < 8 || target.length > 15) return ctx.reply(`🪪 Usage : ${ctx.prefix}onwa 24206xxxxxxx`);
      const res = await ctx.sock.onWhatsApp(`${target}@s.whatsapp.net`);
      const found = (res || []).find((item) => item.exists);
      if (!found) return ctx.reply(`🪪 +${target} n'est pas sur WhatsApp ❌`);
      const text = `🪪 +${target} est sur WhatsApp ✅\n▸ JID : \`${found.jid}\``;
      return ctx.replyCopy ? ctx.replyCopy(text, found.jid) : ctx.reply(text);
    },
  },
  {
    name: 'myip',
    emoji: '🌍',
    category: 'personal',
    desc: 'Affiche l\'adresse IP publique et la localisation du serveur',
    usage: 'myip',
    aliases: ['ip'],
    run: async (ctx) => {
      const data = await fetchJson('https://ipwho.is/', { timeout: 15000 });
      if (data?.success === false) return ctx.reply('❌ IP introuvable.');
      return ctx.reply(
        [`🌍 *IP DU SERVEUR*`, `▸ IP : ${data.ip}`, `▸ Ville : ${data.city || '—'}`, `▸ Pays : ${data.country || '—'} ${data.flag?.emoji || ''}`.trim(), `▸ FAI : ${data.connection?.isp || '—'}`, `▸ Fuseau : ${data.timezone?.id || '—'}`].join('\n'),
      );
    },
  },
  {
    name: 'dictionary',
    emoji: '📚',
    category: 'personal',
    desc: 'Donne la définition d\'un mot (anglais puis français)',
    usage: 'dictionary <mot>',
    aliases: ['define', 'definition'],
    run: async (ctx) => {
      const word = argText(ctx).split(/\s+/)[0] || '';
      if (!word) return ctx.reply(`📚 Usage : ${ctx.prefix}dictionary bonjour`);
      try {
        const data = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { timeout: 15000 });
        const entry = Array.isArray(data) ? data[0] : null;
        const meaning = entry?.meanings?.[0];
        const def = meaning?.definitions?.[0];
        if (def) {
          return ctx.reply(`📚 *${entry.word}*${entry.phonetic ? ` ${entry.phonetic}` : ''}\n▸ Classe : ${meaning.partOfSpeech || '—'}\n▸ Définition : ${def.definition}\n${def.example ? `▸ Exemple : ${def.example}` : ''}`.trim());
        }
      } catch {
        /* pas un mot anglais : on tente le Wiktionnaire français */
      }
      try {
        const fr = await fetchJson(`https://fr.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, { timeout: 15000 });
        const defs = fr?.fr?.[0]?.definitions || [];
        if (!defs.length) throw new Error('aucune définition');
        const lines = defs.slice(0, 5).map((d, i) => `${i + 1}. ${String(d.definition || '').replace(/<[^>]+>/g, '').trim()}`);
        return ctx.reply(`📚 *${word}* (français)\n${lines.join('\n')}`);
      } catch {
        return ctx.reply(`📚 Aucune définition trouvée pour « ${word} ».`);
      }
    },
  },
  {
    name: 'bible',
    emoji: '📖',
    category: 'personal',
    desc: 'Affiche un verset de la Bible (référence, version Louis Segond)',
    usage: 'bible <référence>',
    aliases: ['verset'],
    run: async (ctx) => {
      const ref = argText(ctx) || 'jean 3:16';
      let data = null;
      for (const translation of ['lsg', 'web']) {
        try {
          data = await fetchJson(`https://bible-api.com/${encodeURIComponent(ref)}?translation=${translation}`, { timeout: 15000 });
          if (data && data.text) break;
        } catch {
          /* on essaie la version suivante */
        }
      }
      if (!data || !data.text) return ctx.reply(`📖 Référence introuvable : « ${ref} ». Ex. : ${ctx.prefix}bible jean 3:16`);
      return ctx.reply(`📖 *${data.reference}* (${data.translation_name || data.translation_id})\n\n${data.text.trim().slice(0, 2500)}`);
    },
  },
  {
    name: 'sciencefact',
    emoji: '🔬',
    category: 'personal',
    desc: 'Fait scientifique aléatoire',
    usage: 'sciencefact',
    aliases: ['science'],
    run: async (ctx) => ctx.reply(`🔬 *Le saviez-vous ?*\n${fun.pick(fun.SCIENCEFACTS)}`),
  },
  {
    name: 'recipe',
    emoji: '🍲',
    category: 'personal',
    desc: 'Propose une recette de cuisine (au hasard ou selon un plat)',
    usage: 'recipe [plat]',
    aliases: ['recette', 'cuisine'],
    run: async (ctx) => {
      const query = argText(ctx);
      const url = query
        ? `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`
        : 'https://www.themealdb.com/api/json/v1/1/random.php';
      const data = await fetchJson(url, { timeout: 15000 });
      const meal = data?.meals?.[0];
      if (!meal) return ctx.reply(`🍲 Aucune recette trouvée pour « ${query} ».`);
      const ingredients = [];
      for (let i = 1; i <= 20; i += 1) {
        const name = meal[`strIngredient${i}`];
        const measure = meal[`strMeasure${i}`];
        if (name && name.trim()) ingredients.push(`• ${measure ? `${String(measure).trim()} ` : ''}${name.trim()}`);
      }
      const caption = [
        `🍲 *${meal.strMeal}*`,
        `▸ Origine : ${meal.strArea || '—'} · ${meal.strCategory || '—'}`,
        '',
        '*Ingrédients*',
        ...ingredients.slice(0, 12),
        '',
        '*Préparation*',
        String(meal.strInstructions || '').slice(0, 900),
      ].join('\n');
      if (meal.strMealThumb) {
        const image = await fetchBuffer(meal.strMealThumb, { timeout: 15000 }).catch(() => null);
        if (image) return ctx.send({ image: image.buffer, caption });
      }
      return ctx.reply(caption);
    },
  },
  {
    name: 'time',
    emoji: '🕰️',
    category: 'personal',
    desc: 'Heure locale d\'une ville ou d\'un pays',
    usage: 'time <ville ou pays>',
    aliases: ['heure'],
    run: async (ctx) => {
      const place = argText(ctx);
      if (!place) return ctx.reply(`🕰️ Usage : ${ctx.prefix}time Brazzaville`);
      const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=fr`, { timeout: 15000 });
      const found = geo?.results?.[0];
      if (!found) return ctx.reply(`🕰️ Lieu introuvable : « ${place} ».`);
      const now = new Date().toLocaleString('fr-FR', { timeZone: found.timezone, dateStyle: 'full', timeStyle: 'short' });
      return ctx.reply(`🕰️ *${found.name}*, ${found.country || ''}\n▸ Heure locale : ${now}\n▸ Fuseau : ${found.timezone}`);
    },
  },
  {
    name: 'weather',
    emoji: '🌤️',
    category: 'personal',
    desc: 'Météo actuelle et prévisions du jour pour une ville',
    usage: 'weather <ville>',
    aliases: ['meteo', 'météo'],
    run: async (ctx) => {
      const place = argText(ctx);
      if (!place) return ctx.reply(`🌤️ Usage : ${ctx.prefix}weather Brazzaville`);
      const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=fr`, { timeout: 15000 });
      const found = geo?.results?.[0];
      if (!found) return ctx.reply(`🌤️ Ville introuvable : « ${place} ».`);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${found.latitude}&longitude=${found.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`;
      const meteo = await fetchJson(url, { timeout: 15000 });
      const cur = meteo.current || {};
      const daily = meteo.daily || {};
      const label = WEATHER_CODES[cur.weather_code] || 'temps variable';
      return ctx.reply(
        [
          `🌤️ *Météo à ${found.name}* (${found.country || ''})`,
          `▸ Ciel : ${label}`,
          `▸ Température : ${cur.temperature_2m}°C (ressenti ${cur.apparent_temperature}°C)`,
          `▸ Humidité : ${cur.relative_humidity_2m}%`,
          `▸ Vent : ${cur.wind_speed_10m} km/h`,
          `▸ Aujourd'hui : min ${daily.temperature_2m_min?.[0]}°C / max ${daily.temperature_2m_max?.[0]}°C`,
          `▸ Pluie : ${daily.precipitation_probability_max?.[0] ?? 0}%`,
        ].join('\n'),
      );
    },
  },
  {
    name: 'wiki',
    emoji: '📖',
    category: 'personal',
    desc: 'Résumé Wikipédia d\'un sujet',
    usage: 'wiki <sujet>',
    aliases: ['wikipedia'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`📖 Usage : ${ctx.prefix}wiki Brazzaville`);
      const search = await fetchJson(`https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=1&utf8=1`, { timeout: 15000 });
      const hit = search?.query?.search?.[0];
      if (!hit) return ctx.reply(`📖 Aucun article Wikipédia pour « ${query} ».`);
      const sum = await fetchJson(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`, { timeout: 15000 });
      const lines = [`📖 *${sum.title}*`, '', String(sum.extract || '').slice(0, 1200), '', `🔗 ${sum.content_urls?.desktop?.page || `https://fr.wikipedia.org/wiki/${encodeURIComponent(hit.title)}`}`];
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'translate',
    emoji: '🌐',
    category: 'personal',
    desc: 'Traduit un texte (français par défaut, ou vers la langue donnée)',
    usage: 'translate [langue] <texte>',
    aliases: ['trad', 'traduction'],
    run: async (ctx) => {
      const args = [...ctx.args];
      const first = (args[0] || '').toLowerCase();
      const target = /^[a-z]{2}$/.test(first) && args.length > 1 ? args.shift() : 'fr';
      const text = args.join(' ').trim();
      if (!text) return ctx.reply(`🌐 Usage : ${ctx.prefix}translate en Bonjour tout le monde  (ou ${ctx.prefix}translate <texte> pour traduire en français)`);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text.slice(0, 1500))}`;
      const data = await fetchJson(url, { timeout: 20000 });
      const out = Array.isArray(data?.[0]) ? data[0].map((part) => part[0]).join('') : '';
      if (!out) return ctx.reply('❌ Traduction impossible pour le moment.');
      return ctx.reply(`🌐 *Traduction* (${data?.[2] || 'auto'} → ${target})\n${out.slice(0, 2000)}`);
    },
  },
];
