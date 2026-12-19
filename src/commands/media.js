'use strict';

/* Mob-X-Ultra — 𝗠𝗲𝗱𝗶𝗮 : téléchargements, conversions et partage de fichiers. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { config } = require('../config');
const { fetchJson, fetchText, fetchBuffer, request } = require('../net');
const { argText } = require('./_helpers');
const { viewOnceCommand } = require('./_viewonce');
const { uploadMedia } = require('../upload');
const downloads = require('../downloads');

const execFileAsync = promisify(execFile);
const READMORE = String.fromCharCode(8206).repeat(4001);

async function imageToSticker(buffer) {
  const sharp = require('sharp');
  return sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

function firstUrl(text) {
  const match = String(text || '').match(/https?:\/\/\S+/i);
  return match ? match[0].replace(/[),.;]+$/, '') : '';
}

/* Synthèse vocale (service TTS public de Google Traduction), sans clé. */
async function tts(text, lang = 'fr') {
  const clean = String(text || '').slice(0, 200);
  if (!clean) throw new Error('texte vide');
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(clean)}`;
  const res = await request(url, { timeout: 20000, headers: { referer: 'https://translate.google.com/' } });
  if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('audio vide');
  return buffer;
}

/* Recherche YouTube (page de résultats publique, sans clé). */
async function ytSearch(query, limit = 5) {
  const viaApi = await downloads.searchYoutube(query, limit);
  if (viaApi.length) return viaApi;
  const html = await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=fr`, {
    timeout: 20000,
    headers: { 'accept-language': 'fr-FR,fr;q=0.9' },
  });
  const marker = 'var ytInitialData = ';
  const start = html.indexOf(marker);
  if (start === -1) throw new Error('page YouTube inattendue');
  let pos = start + marker.length;
  const end = html.indexOf(';</script>', pos);
  let data = null;
  try {
    data = JSON.parse(html.slice(pos, end));
  } catch {
    throw new Error('résultats YouTube illisibles');
  }
  const out = [];
  const walk = (node) => {
    if (!node || out.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node !== 'object') return;
    if (node.videoRenderer && out.length < limit) {
      const v = node.videoRenderer;
      const title = (v.title?.runs || []).map((r) => r.text).join('') || 'Sans titre';
      const channel = (v.ownerText?.runs || [])[0]?.text || '';
      const duration = v.lengthText?.simpleText || '';
      const views = v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || '';
      if (v.videoId) out.push({ id: v.videoId, title, channel, duration, views, url: `https://www.youtube.com/watch?v=${v.videoId}` });
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(data);
  if (!out.length) throw new Error('aucune vidéo trouvée');
  return out;
}

function ytLine(item) {
  return `• ${item.title}${item.duration ? ` (${item.duration})` : ''}\n  ${item.channel ? `${item.channel} · ` : ''}https://youtu.be/${item.id}`;
}

/* Résout un titre en lien YouTube pour la cascade (repli : page publique). */
async function resolveYoutubeUrl(query) {
  try {
    const [video] = await ytSearch(query, 1);
    return video ? video.url || `https://www.youtube.com/watch?v=${video.id}` : '';
  } catch {
    return '';
  }
}

function safeName(text, fallback = 'mobx') {
  return String(text || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 60) || fallback;
}

async function sendLinkCopy(ctx, body, url) {
  return ctx.replyCopy ? ctx.replyCopy(body, url, { label: '📋 Copier le lien' }) : ctx.reply(body);
}

/* Livre un résultat de la cascade : télécharge le fichier et l'envoie
   (audio, vidéo, image ou document). Si le téléchargement échoue ou si le
   fichier dépasse la limite WhatsApp, le lien part avec le bouton « Copier ».
   Renvoie true dès qu'un résultat existait (envoyé ou remplacé par le lien). */
async function deliver(ctx, result, kind, caption, { max = 80 * 1024 * 1024, forceDocument = false } = {}) {
  if (!result || !result.url) return false;
  try {
    const { buffer, type } = await downloads.downloadBuffer(result.url, { max });
    const payload = {};
    if (kind === 'audio') {
      if (forceDocument) Object.assign(payload, { document: buffer, mimetype: 'audio/mpeg', fileName: `${safeName(result.title, 'audio')}.mp3` });
      else Object.assign(payload, { audio: buffer, mimetype: 'audio/mpeg' });
    } else if (kind === 'video') {
      if (forceDocument) Object.assign(payload, { document: buffer, mimetype: 'video/mp4', fileName: `${safeName(result.title, 'video')}.mp4` });
      else Object.assign(payload, { video: buffer, mimetype: 'video/mp4' });
    } else if (kind === 'image') {
      Object.assign(payload, { image: buffer, mimetype: type || 'image/jpeg' });
    } else {
      Object.assign(payload, { document: buffer, mimetype: type || 'application/octet-stream', fileName: safeName(result.title, 'fichier') });
    }
    if (caption) payload.caption = caption;
    await ctx.send(payload);
    return true;
  } catch (error) {
    const body = [
      caption || '📥 Fichier',
      `▸ Lien : ${result.url}`,
      '',
      error.tooBig ? '_Fichier trop lourd pour WhatsApp — télécharge-le depuis le lien._' : '_Envoi direct impossible — télécharge depuis le lien._',
    ].join('\n');
    await sendLinkCopy(ctx, body, result.url);
    return true;
  }
}

const MEDIA_KINDS = ['image', 'video', 'audio', 'document', 'sticker'];

module.exports = [
  {
    name: 'sticker',
    emoji: '🖼️',
    category: 'media',
    desc: 'Transforme une image (envoyée ou citée) en sticker',
    usage: 'sticker (avec une image ou en réponse à une image)',
    aliases: ['s', 'stiker'],
    run: async (ctx) => {
      const media = await ctx.findMedia(['image', 'sticker']);
      if (!media) return ctx.reply(`🖼️ Envoie une image avec la légende *${ctx.prefix}sticker* ou réponds à une image.`);
      if (media.kind === 'sticker') {
        await ctx.send({ sticker: media.buffer });
        return;
      }
      const webp = await imageToSticker(media.buffer);
      await ctx.send({ sticker: webp });
    },
  },
  {
    name: 'toimg',
    emoji: '🏞️',
    category: 'media',
    desc: 'Convertit un sticker (cité) en image PNG',
    usage: 'toimg (en réponse à un sticker)',
    aliases: ['sticker2img'],
    run: async (ctx) => {
      const media = await ctx.findMedia(['sticker'], { quotedOnly: true });
      if (!media) return ctx.reply(`🏞️ Réponds à un sticker avec *${ctx.prefix}toimg*.`);
      const sharp = require('sharp');
      const png = await sharp(media.buffer, { failOn: 'none' }).png().toBuffer();
      await ctx.send({ image: png, caption: '🖼️ Sticker converti par Mob-X-Ultra' });
    },
  },
  viewOnceCommand('vv', ['viewonce', 'readviewonce', 'vv2'], 'Ouvre une vue unique (réponds au message « vu une seule fois »)'),
  {
    name: 'qrcode',
    emoji: '🔳',
    category: 'media',
    desc: 'Génère un QR code à partir d\'un texte ou d\'un lien',
    usage: 'qrcode <texte>',
    aliases: ['qr'],
    run: async (ctx) => {
      const text = argText(ctx);
      if (!text) return ctx.reply(`🔳 Usage : ${ctx.prefix}qrcode https://exemple.com`);
      if (text.length > 600) return ctx.reply('❌ Texte trop long pour un QR code (600 caractères max).');
      const QRCode = require('qrcode');
      const png = await QRCode.toBuffer(text, {
        type: 'png',
        width: 640,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#06131f', light: '#f4fffb' },
      });
      await ctx.send({ image: png, caption: `🔳 QR code • ${text.slice(0, 80)}` });
    },
  },
  {
    name: 'say',
    emoji: '🔊',
    category: 'media',
    desc: 'Transforme un texte en message vocal (synthèse vocale)',
    usage: 'say <texte>',
    aliases: ['tts'],
    run: async (ctx) => {
      const text = argText(ctx);
      if (!text) return ctx.reply(`🔊 Usage : ${ctx.prefix}say Bonjour tout le monde !`);
      try {
        const audio = await tts(text, 'fr');
        await ctx.send({ audio, mimetype: 'audio/mpeg', ptt: true });
      } catch (error) {
        return ctx.reply(`❌ Synthèse vocale impossible : ${error.message}`);
      }
    },
  },
  {
    name: 's-audio',
    emoji: '🎧',
    category: 'media',
    desc: 'Génère un audio dans la langue de ton choix (fr, en, es…)',
    usage: 's-audio <langue> <texte>',
    run: async (ctx) => {
      const first = (ctx.args[0] || '').toLowerCase();
      const hasLang = /^[a-z]{2}$/.test(first) && ctx.args.length > 1;
      const lang = hasLang ? first : 'fr';
      const text = (hasLang ? ctx.args.slice(1) : ctx.args).join(' ').trim();
      if (!text) return ctx.reply(`🎧 Usage : ${ctx.prefix}s-audio fr Bonjour  (langues : fr, en, es, pt, ar, sw…)`);
      try {
        const audio = await tts(text, lang);
        await ctx.send({ audio, mimetype: 'audio/mpeg' });
      } catch (error) {
        return ctx.reply(`❌ Audio impossible : ${error.message}`);
      }
    },
  },
  {
    name: 'tourl',
    emoji: '☁️',
    category: 'media',
    desc: 'Héberge le média cité (ou envoyé) et renvoie son lien',
    usage: 'tourl (en réponse à un média)',
    aliases: ['upload'],
    run: async (ctx) => {
      const media = await ctx.findMedia(MEDIA_KINDS);
      if (!media) return ctx.reply(`☁️ Réponds à une image, vidéo, audio, document ou sticker avec *${ctx.prefix}tourl*.`);
      const ext = { image: 'jpg', video: 'mp4', audio: 'mp3', sticker: 'webp', document: 'bin' }[media.kind] || 'bin';
      const name = `mobx-${Date.now()}.${ext}`;
      const url = await uploadMedia(media.buffer, name, undefined);
      const body = `☁️ *Média hébergé* (${media.kind}, ${(media.buffer.length / 1024).toFixed(0)} Ko)\n${url}\n\n_Lien temporaire._`;
      return ctx.replyCopy ? ctx.replyCopy(body, url, { label: '📋 Copier le lien' }) : ctx.reply(body);
    },
  },
  {
    name: 'shorturl',
    emoji: '✂️',
    category: 'media',
    desc: 'Raccourcit un lien',
    usage: 'shorturl <lien>',
    aliases: ['tiny'],
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url) return ctx.reply(`✂️ Usage : ${ctx.prefix}shorturl https://exemple.com/une-tres-longue-adresse`);
      const short = (await fetchText(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`, { timeout: 15000 })).trim();
      if (!/^https?:\/\//.test(short)) return ctx.reply('❌ Raccourcissement impossible.');
      const body = `✂️ *Lien raccourci*\n▸ Long : ${url}\n▸ Court : ${short}`;
      return ctx.replyCopy ? ctx.replyCopy(body, short, { label: '📋 Copier le lien court' }) : ctx.reply(body);
    },
  },
  {
    name: 'tiktok',
    emoji: '🎬',
    category: 'media',
    desc: 'Télécharge une vidéo TikTok sans filigrane',
    usage: 'tiktok <lien TikTok>',
    aliases: ['tt'],
    menuLabel: 'tiktok/tt',
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url || !/tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com/i.test(url)) return ctx.reply(`🎬 Usage : ${ctx.prefix}tiktok https://vm.tiktok.com/…`);
      const result = await downloads.tiktok(url);
      if (!result) return ctx.reply('❌ Téléchargement TikTok impossible pour le moment. Vérifie que la vidéo est publique et réessaie.');
      const caption = `🎬 ${result.title || 'TikTok'}${result.author ? `\n▸ @${result.author}` : ''}`;
      await deliver(ctx, result, 'video', caption);
    },
  },
  {
    name: 'instagram',
    emoji: '📸',
    category: 'media',
    desc: 'Télécharge une publication ou un reel Instagram public',
    usage: 'instagram <lien>',
    aliases: ['ig', 'insta'],
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url || !/instagram\.com/i.test(url)) return ctx.reply(`📸 Usage : ${ctx.prefix}instagram https://www.instagram.com/p/…`);
      const result = await downloads.instagram(url);
      if (result) {
        await deliver(ctx, result, result.ext === 'jpg' ? 'image' : 'video', `📸 Instagram${result.author ? ` • @${result.author}` : ' • Mob-X-Ultra'}`);
        return;
      }
      const html = await fetchText(`${url.replace(/\/?$/, '/')}embed/captioned/`, { timeout: 20000, headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }).catch(() => '');
      const video = html.match(/class="EmbeddedMediaVideo"[^>]*src="([^"]+)"/) || html.match(/"video_url":"([^"]+)"/);
      const image = html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/);
      const src = (video?.[1] || image?.[1] || '').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
      if (!src || !/^https?:/.test(src)) {
        return ctx.reply('❌ Média introuvable : la publication est privée ou Instagram demande une connexion.');
      }
      const { buffer, type } = await fetchBuffer(src, { timeout: 45000 });
      if (/video/.test(type) || video) await ctx.send({ video: buffer, caption: '📸 Instagram • Mob-X-Ultra' });
      else await ctx.send({ image: buffer, caption: '📸 Instagram • Mob-X-Ultra' });
    },
  },
  {
    name: 'fb',
    emoji: '📘',
    category: 'media',
    desc: 'Télécharge une vidéo Facebook publique',
    usage: 'fb <lien>',
    aliases: ['facebook'],
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url || !/facebook\.com|fb\.watch/i.test(url)) return ctx.reply(`📘 Usage : ${ctx.prefix}fb https://www.facebook.com/watch/?v=…`);
      const result = await downloads.facebook(url);
      if (result) {
        await deliver(ctx, result, 'video', `📘 ${result.title || 'Facebook'} • Mob-X-Ultra`);
        return;
      }
      const html = await fetchText(url.replace('www.', 'm.'), { timeout: 20000, headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }).catch(() => '');
      const match = html.match(/"playable_url_quality_hd":"([^"]+)"/) || html.match(/"playable_url":"([^"]+)"/) || html.match(/src="(https:[^"]+\.mp4[^"]*)"/);
      const src = (match?.[1] || '').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
      if (!src) return ctx.reply('❌ Vidéo introuvable : Facebook exige une connexion pour cette publication.');
      const { buffer } = await fetchBuffer(src, { timeout: 45000 });
      await ctx.send({ video: buffer, caption: '📘 Facebook • Mob-X-Ultra' });
    },
  },
  {
    name: 'mediafire',
    emoji: '📁',
    category: 'media',
    desc: 'Récupère le lien direct d\'un fichier MediaFire',
    usage: 'mediafire <lien>',
    aliases: ['mf'],
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url || !/mediafire\.com/i.test(url)) return ctx.reply(`📁 Usage : ${ctx.prefix}mediafire https://www.mediafire.com/file/…`);
      const html = await fetchText(url, { timeout: 20000 });
      const match = html.match(/href="(https:\/\/download[^"]+mediafire\.com[^"]+)"/) || html.match(/id="downloadButton"[^>]*href="([^"]+)"/);
      if (!match) return ctx.reply('❌ Lien de téléchargement introuvable (fichier supprimé ou page modifiée).');
      const direct = match[1].replace(/&amp;/g, '&');
      const filename = decodeURIComponent((direct.match(/\/([^/?#]+)$/) || [])[1] || 'fichier');
      const { buffer } = await fetchBuffer(direct, { timeout: 60000 });
      if (buffer.length > 80 * 1024 * 1024) return ctx.reply(`📁 Fichier trop lourd (${(buffer.length / 1048576).toFixed(0)} Mo). Lien direct : ${direct}`);
      await ctx.send({ document: buffer, mimetype: 'application/octet-stream', fileName: filename, caption: `📁 ${filename}` });
    },
  },
  {
    name: 'apk',
    emoji: '📱',
    category: 'media',
    desc: 'Télécharge un fichier APK depuis un lien direct',
    usage: 'apk <lien direct .apk>',
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url) return ctx.reply(`📱 Usage : ${ctx.prefix}apk https://exemple.com/application.apk`);
      const res = await request(url, { timeout: 60000 });
      if (!res.ok) return ctx.reply(`❌ Téléchargement impossible (HTTP ${res.status}).`);
      const buffer = Buffer.from(await res.arrayBuffer());
      if (!buffer.length) return ctx.reply('❌ Fichier vide.');
      if (buffer.length > 100 * 1024 * 1024) return ctx.reply(`📱 APK trop lourd (${(buffer.length / 1048576).toFixed(0)} Mo).`);
      const name = decodeURIComponent((new URL(res.url || url).pathname.split('/').pop() || 'application.apk'));
      await ctx.send({ document: buffer, mimetype: 'application/vnd.android.package-archive', fileName: name.endsWith('.apk') ? name : `${name}.apk`, caption: `📱 ${name} (${(buffer.length / 1048576).toFixed(1)} Mo)` });
    },
  },
  {
    name: 'gitclone',
    emoji: '📦',
    category: 'media',
    desc: 'Clone un dépôt Git public et l\'envoie en archive ZIP',
    usage: 'gitclone <lien du dépôt>',
    aliases: ['git'],
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      if (!url || !/github\.com|gitlab\.com|bitbucket\.org/i.test(url)) {
        return ctx.reply(`📦 Usage : ${ctx.prefix}gitclone https://github.com/utilisateur/depot`);
      }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mobx-git-'));
      const name = (url.split('/').pop() || 'repo').replace(/\.git$/, '').replace(/[^A-Za-z0-9._-]/g, '') || 'repo';
      try {
        await execFileAsync('git', ['clone', '--depth', '1', url, path.join(dir, name)], { timeout: 60000 });
        const zip = path.join(dir, `${name}.zip`);
        await execFileAsync('zip', ['-qr', zip, name], { cwd: dir, timeout: 30000 });
        const buffer = fs.readFileSync(zip);
        if (buffer.length > 60 * 1024 * 1024) return ctx.reply('📦 Dépôt trop lourd pour WhatsApp (60 Mo max).');
        await ctx.send({ document: buffer, mimetype: 'application/zip', fileName: `${name}.zip`, caption: `📦 ${name}.zip (${(buffer.length / 1024).toFixed(0)} Ko)` });
      } catch (error) {
        return ctx.reply(`❌ Clonage impossible : ${String(error.message || error).split('\n')[0]}`);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'spotify',
    emoji: '🎧',
    category: 'media',
    desc: 'Télécharge une piste Spotify et l\'envoie en audio',
    usage: 'spotify <lien open.spotify.com/track/…>',
    run: async (ctx) => {
      const url = firstUrl(argText(ctx));
      const id = (url.match(/spotify\.com(?:\/intl-[a-z]+)?\/track\/([A-Za-z0-9]+)/) || [])[1];
      if (!id) return ctx.reply(`🎧 Usage : ${ctx.prefix}spotify https://open.spotify.com/track/…`);
      const trackUrl = `https://open.spotify.com/track/${id}`;
      // Cascade davidcyril → drextrash : la piste complète en MP3.
      const result = await downloads.spotify(trackUrl);
      if (result) {
        const caption = [`🎧 *SPOTIFY*`, result.title ? `▸ Titre : ${result.title}` : null, result.author ? `▸ Artiste : ${result.author}` : null, `▸ Lien : ${trackUrl}`].filter(Boolean).join('\n');
        await deliver(ctx, result, 'audio', caption, { max: 40 * 1024 * 1024 });
        return;
      }
      // Repli : extrait audio public de la page embed Spotify.
      const html = await fetchText(`https://open.spotify.com/embed/track/${id}`, { timeout: 20000 });
      const jsonMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      let name = '';
      let artist = '';
      let preview = '';
      if (jsonMatch) {
        try {
          const data = JSON.parse(jsonMatch[1]);
          const entity = data?.props?.pageProps?.state?.data?.entity || data?.props?.pageProps?.state?.data?.track || {};
          name = entity.name || entity.title || '';
          artist = (entity.artists || []).map((a) => a.name).join(', ');
          preview = entity.audioPreview?.url || (entity.audioPreview?.url ? entity.audioPreview.url : '') || entity.preview_url || '';
        } catch {
          /* structure changée */
        }
      }
      if (!name) {
        const title = html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || '';
        name = title.replace(/^Spotify\s*[-–]\s*/, '') || 'Piste Spotify';
      }
      if (!preview) {
        const m = html.match(/"audioPreview":\{"url":"([^"]+)"/) || html.match(/preview_url\\?":\\?"(https:[^"\\]+)/);
        preview = (m?.[1] || '').replace(/\\u0026/g, '&');
      }
      const lines = ['🎧 *SPOTIFY*', `▸ Titre : ${name}`, artist ? `▸ Artiste : ${artist}` : null, `▸ Lien : https://open.spotify.com/track/${id}`].filter(Boolean);
      if (preview) {
        try {
          const { buffer } = await fetchBuffer(preview, { timeout: 30000 });
          await ctx.send({ audio: buffer, mimetype: 'audio/mpeg' });
        } catch {
          /* extrait indisponible */
        }
      } else {
        lines.push('_Aucun extrait audio disponible pour cette piste._');
      }
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'lyrics',
    emoji: '🎤',
    category: 'media',
    desc: 'Affiche les paroles d\'une chanson',
    usage: 'lyrics <artiste titre>',
    aliases: ['paroles'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎤 Usage : ${ctx.prefix}lyrics Dadju Ma femme`);
      // Cascade davidcyril → drextrash, puis repli lrclib.
      const found = await downloads.lyrics(query);
      if (found) {
        return ctx.reply(`🎤 *${found.title || query}*${found.artist ? ` — ${found.artist}` : ''}\n${READMORE}\n${found.lyrics.slice(0, 3500)}`);
      }
      const list = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, { timeout: 20000 });
      const first = (Array.isArray(list) ? list : []).find((item) => item.plainLyrics) || (Array.isArray(list) ? list[0] : null);
      if (!first) return ctx.reply(`🎤 Aucune chanson trouvée pour « ${query} ».`);
      const lyrics = first.plainLyrics || (first.syncedLyrics || '').replace(/\[[^\]]+\]\n?/g, '').trim();
      if (!lyrics) return ctx.reply(`🎤 « ${first.trackName} » — ${first.artistName}\nParoles non disponibles pour ce titre.`);
      return ctx.reply(`🎤 *${first.trackName}* — ${first.artistName}\n${READMORE}\n${lyrics.slice(0, 3500)}`);
    },
  },
  {
    name: 'song',
    emoji: '🎵',
    category: 'media',
    desc: 'Trouve une chanson (infos, durée, album) et son lien d\'écoute',
    usage: 'song <titre ou artiste>',
    aliases: ['music'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎵 Usage : ${ctx.prefix}song Dadju Ma femme`);
      const list = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, { timeout: 20000 });
      const first = Array.isArray(list) ? list[0] : null;
      if (!first) return ctx.reply(`🎵 Aucun résultat pour « ${query} ».`);
      return ctx.reply(
        [`🎵 *${first.trackName || query}*`, `▸ Artiste : ${first.artistName || '—'}`, `▸ Album : ${first.albumName || '—'}`, `▸ Durée : ${first.duration ? `${Math.floor(first.duration / 60)} min ${first.duration % 60} s` : '—'}`, '', `▶️ ${ctx.prefix}play ${first.trackName} ${first.artistName || ''}`, `🎤 ${ctx.prefix}lyrics ${first.trackName} ${first.artistName || ''}`].join('\n'),
      );
    },
  },
  {
    name: 'play',
    emoji: '▶️',
    category: 'media',
    desc: 'Télécharge la musique correspondant à ta recherche et l\'envoie en audio',
    usage: 'play <titre ou artiste | lien YouTube>',
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`▶️ Usage : ${ctx.prefix}play Dadju Ma femme`);
      const result = await downloads.ytAudio(query, { resolve: resolveYoutubeUrl });
      if (!result) return ctx.reply(`❌ Aucun audio trouvé pour « ${query} ». Réessaie avec un lien YouTube.`);
      const caption = `▶️ *${result.title || query}*${result.author ? `\n▸ ${result.author}` : ''}`;
      await deliver(ctx, result, 'audio', caption, { max: 60 * 1024 * 1024 });
    },
  },
  {
    name: 'yts',
    emoji: '🔎',
    category: 'media',
    desc: 'Recherche des vidéos sur YouTube',
    usage: 'yts <recherche>',
    aliases: ['ytsearch'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🔎 Usage : ${ctx.prefix}yts Dadju Ma femme`);
      const results = await ytSearch(query, 6);
      return ctx.reply(`🔎 *YouTube : ${query}*\n\n${results.map(ytLine).join('\n\n')}`);
    },
  },
  {
    name: 'ytmp3',
    emoji: '🎧',
    category: 'media',
    desc: 'Télécharge une vidéo YouTube en fichier MP3',
    usage: 'ytmp3 <titre ou lien>',
    aliases: ['yta'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎧 Usage : ${ctx.prefix}ytmp3 <titre ou lien YouTube>`);
      const result = await downloads.ytAudio(query, { resolve: resolveYoutubeUrl });
      if (!result) return ctx.reply(`❌ Conversion MP3 impossible pour « ${query} ». Réessaie avec un lien YouTube.`);
      const caption = `🎧 *${result.title || query}*${result.author ? `\n▸ ${result.author}` : ''}`;
      await deliver(ctx, result, 'audio', caption, { max: 60 * 1024 * 1024, forceDocument: true });
    },
  },
  {
    name: 'ytmp4',
    emoji: '🎬',
    category: 'media',
    desc: 'Télécharge une vidéo YouTube en MP4 et l\'envoie',
    usage: 'ytmp4 <titre ou lien>',
    aliases: ['ytv'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎬 Usage : ${ctx.prefix}ytmp4 <titre ou lien YouTube>`);
      const result = await downloads.ytVideo(query, { resolve: resolveYoutubeUrl, quality: '720' });
      if (!result) return ctx.reply(`❌ Téléchargement MP4 impossible pour « ${query} ». Réessaie avec un lien YouTube.`);
      const caption = `🎬 *${result.title || query}*${result.author ? `\n▸ ${result.author}` : ''}`;
      await deliver(ctx, result, 'video', caption);
    },
  },
  {
    name: 'movie',
    emoji: '🎞️',
    category: 'media',
    desc: 'Fiche d\'un film (année, genre, note, résumé)',
    usage: 'movie <titre>',
    aliases: ['film'],
    run: async (ctx) => {
      const query = argText(ctx);
      if (!query) return ctx.reply(`🎞️ Usage : ${ctx.prefix}movie Black Panther`);
      const data = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=movie&limit=1&country=US`, { timeout: 20000 });
      const item = data?.results?.[0];
      if (!item) return ctx.reply(`🎞️ Aucun film trouvé pour « ${query} ».`);
      const lines = [
        `🎞️ *${item.trackName || query}*`,
        `▸ Année : ${(item.releaseDate || '').slice(0, 4) || '—'}`,
        `▸ Genre : ${item.primaryGenreName || '—'}`,
        `▸ Durée : ${item.trackTimeMillis ? `${Math.round(item.trackTimeMillis / 60000)} min` : '—'}`,
        `▸ Note : ${item.averageUserRating ? `${Number(item.averageUserRating).toFixed(1)}/5` : '—'}`,
        item.longDescription ? `\n${String(item.longDescription).slice(0, 600)}` : '',
      ].filter(Boolean);
      if (item.artworkUrl100) {
        const cover = await fetchBuffer(item.artworkUrl100.replace('100x100', '600x600'), { timeout: 20000 }).catch(() => null);
        if (cover) return ctx.send({ image: cover.buffer, caption: lines.join('\n') });
      }
      return ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'photo',
    emoji: '📷',
    category: 'ai',
    desc: 'Crée une image réaliste à partir d\'une description',
    usage: 'photo <description>',
    aliases: ['image'],
    run: async (ctx) => {
      const prompt = argText(ctx);
      if (!prompt) return ctx.reply(`📷 Usage : ${ctx.prefix}photo un coucher de soleil sur le fleuve Congo`);
      const { generateImage } = require('../ai');
      const { buffer, type } = await generateImage(prompt, { width: 1024, height: 1024 });
      await ctx.send({ image: buffer, mimetype: type, caption: `📷 ${prompt}` });
    },
  },
  {
    name: 'tomp3',
    emoji: '🎵',
    category: 'media',
    desc: 'Renvoie un audio cité en fichier audio téléchargeable',
    usage: 'tomp3 (en réponse à un audio ou une vidéo)',
    run: async (ctx) => {
      const media = await ctx.findMedia(['audio', 'video'], { quotedOnly: true });
      if (!media) return ctx.reply(`🎵 Réponds à un audio ou une vidéo avec *${ctx.prefix}tomp3*.`);
      if (media.kind === 'audio') {
        await ctx.send({ document: media.buffer, mimetype: 'audio/mpeg', fileName: 'mobx-audio.mp3', caption: '🎵 Audio récupéré par Mob-X-Ultra' });
        return;
      }
      return ctx.reply('❌ La conversion vidéo → MP3 nécessite ffmpeg, absent de ce serveur. Réponds plutôt à un audio avec ' + ctx.prefix + 'tomp3.');
    },
  },
].filter(Boolean);
