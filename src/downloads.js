'use strict';

/*
 * Mob-X-Ultra — cascade de téléchargement (audio, vidéo, réseaux, paroles).
 *
 * Ordre des sources : la première qui répond gagne.
 *   1. davidcyril  https://apis.davidcyril.name.ng  (clé facultative : DAVIDCYRIL_API_KEY → en-tête X-API-Key)
 *   2. drextrash   https://api.drextrash.online
 *   3. cobalt      COBALT_API_URL (jeton facultatif : COBALT_API_KEY → en-tête Authorization)
 *
 * Chaque source est isolée dans un try/catch avec un délai court : si elle
 * échoue (clé, quota, réseau, lien privé), la suivante prend le relais.
 * Les fonctions renvoient un résultat normalisé ou `null` :
 *   { source, title, author, url, music?, ext? }   ou   { source, title, artist, lyrics }
 */

const { config } = require('./config');
const net = require('./net');

const DAVIDCYRIL_URL = 'https://apis.davidcyril.name.ng';
const DREXTRASH_URL = 'https://api.drextrash.online';
const META_TIMEOUT = 12000;
const FILE_TIMEOUT = 45000;

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const obj = (v) => (v && typeof v === 'object' ? v : {});
const first = (...values) => values.map(str).find(Boolean) || '';

function absolute(url, base) {
  const link = str(url);
  if (!link) return '';
  if (/^https?:\/\//i.test(link)) return link;
  if (link.startsWith('/')) return `${base}${link}`;
  return '';
}

function createDownloads(io = {}) {
  const getJson = io.getJson || ((url, opts) => net.fetchJson(url, { timeout: META_TIMEOUT, ...opts }));
  const getBuffer = io.getBuffer || ((url, opts) => net.fetchBuffer(url, { timeout: FILE_TIMEOUT, ...opts }));
  const env =
    io.env ||
    (() => ({
      davidcyrilKey: config.davidcyrilKey || '',
      cobaltUrl: config.cobaltApiUrl || '',
      cobaltKey: config.cobaltApiKey || '',
    }));

  const json = async (url, opts) => {
    try {
      return await getJson(url, opts);
    } catch {
      return null;
    }
  };

  /* ── 1. davidcyril ─────────────────────────────────────────────────────── */

  const davidHeaders = () => {
    const key = env().davidcyrilKey;
    return key ? { 'x-api-key': key } : {};
  };

  const dc = async (path) => {
    const data = await json(`${DAVIDCYRIL_URL}${path}`, { headers: davidHeaders() });
    if (!data || data.success === false) return null;
    return data;
  };

  async function davidYtAudio(url) {
    const d = await dc(`/download/y2mate/mp3?url=${encodeURIComponent(url)}`);
    const r = obj(d && d.result);
    const link = absolute(first(r.download, r.url, r.link), DAVIDCYRIL_URL);
    if (!link) return null;
    return { source: 'davidcyril', title: first(r.title, r.meta && r.meta.title), author: first(r.author, r.channel, r.meta && r.meta.channel), url: link, ext: 'mp3' };
  }

  async function davidYtVideo(url) {
    const d = await dc(`/download/ytmp4?url=${encodeURIComponent(url)}`);
    const r = obj(d && d.result);
    const link = absolute(first(r.download_url, r.download, r.url, r.link), DAVIDCYRIL_URL);
    if (!link) return null;
    return { source: 'davidcyril', title: first(r.title), author: first(r.author, r.channel), url: link, ext: 'mp4' };
  }

  async function davidTiktok(url) {
    const d = await dc(`/download/tiktok?url=${encodeURIComponent(url)}`);
    const r = obj(d && d.result);
    const link = absolute(first(r.video, r.play, r.hdplay, r.nowm, r.url), DAVIDCYRIL_URL);
    if (!link) return null;
    return {
      source: 'davidcyril',
      title: first(r.desc, r.title),
      author: first(obj(r.author).nickname, r.author),
      url: link,
      music: absolute(first(r.music, r.audio), DAVIDCYRIL_URL),
      ext: 'mp4',
    };
  }

  async function davidInstagram(url) {
    const d = await dc(`/instagram?url=${encodeURIComponent(url)}`);
    const r = obj(obj(d && d.result).result || (d && d.result));
    const list = Array.isArray(r.urls) ? r.urls : Array.isArray(r.media) ? r.media : [];
    const item = list[0];
    const link = absolute(
      first(r.video, r.video_url, r.url, r.media_url, typeof item === 'string' ? item : '', obj(item).url, obj(item).media_url),
      DAVIDCYRIL_URL,
    );
    if (!link) return null;
    return { source: 'davidcyril', title: first(r.title, r.caption), author: first(r.author, r.username), url: link, ext: /\.(jpg|jpeg|png|webp)/i.test(link) ? 'jpg' : 'mp4' };
  }

  async function davidFacebook(url) {
    const d = await dc(`/facebook?url=${encodeURIComponent(url)}`);
    const r = obj(d && d.result);
    const dl = obj(r.downloads);
    const link = absolute(first(obj(dl.hd).url, obj(dl.sd).url, r.hd, r.sd, r.url), DAVIDCYRIL_URL);
    if (!link) return null;
    return { source: 'davidcyril', title: first(r.title), author: '', url: link, ext: 'mp4' };
  }

  async function davidSpotify(url) {
    const d = await dc(`/spotifydl?url=${encodeURIComponent(url)}`);
    if (!d) return null;
    const r = obj(d.result);
    const link = absolute(first(d.DownloadLink, d.downloadLink, r.DownloadLink, r.download), DAVIDCYRIL_URL);
    if (!link) return null;
    return { source: 'davidcyril', title: first(d.title, d.name, r.title, r.name), author: first(d.artist, d.artists, r.artist), url: link, ext: 'mp3' };
  }

  async function davidLyrics(title, artist) {
    const q = `t=${encodeURIComponent(title)}${artist ? `&a=${encodeURIComponent(artist)}` : ''}`;
    const d = await dc(`/lyrics?${q}`);
    const r = obj(d && d.result);
    const text = first(d && d.lyrics, r.lyrics);
    if (!text) return null;
    return { source: 'davidcyril', title: first(d.title, r.title, title), artist: first(d.artist, r.artist, artist), lyrics: text };
  }

  /* ── 2. drextrash ──────────────────────────────────────────────────────── */

  const dx = async (path) => {
    const data = await json(`${DREXTRASH_URL}${path}`);
    if (!data || data.status === false || data.success === false) return null;
    return data;
  };

  /* Certaines réponses drextrash imbriquent `result.result`. */
  const dxResult = (d) => {
    const r = obj(d && d.result);
    return r.result && typeof r.result === 'object' ? r.result : r;
  };

  async function drexYtAudio(url) {
    const d = await dx(`/downloader/ytmp3?url=${encodeURIComponent(url)}`);
    const r = dxResult(d);
    const link = absolute(first(r.download_url, r.downloadUrl, r.url, r.link), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title), author: first(r.channel, r.author), url: link, ext: 'mp3' };
  }

  async function drexPlay(query) {
    const d = await dx(`/downloader/ytplay?q=${encodeURIComponent(query)}`);
    const r = dxResult(d);
    const link = absolute(first(r.download_url, r.downloadUrl, r.url, r.link), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title), author: first(r.channel, r.author), url: link, ext: 'mp3' };
  }

  async function drexYtVideo(url) {
    const d = await dx(`/downloader/ytmp4?url=${encodeURIComponent(url)}`);
    const r = dxResult(d);
    const link = absolute(first(r.download_url, r.downloadUrl, r.url, r.link), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title), author: first(r.channel, r.author), url: link, ext: 'mp4' };
  }

  async function drexYtVideoQuery(query) {
    const d = await dx(`/downloader/ytvideo?q=${encodeURIComponent(query)}`);
    const r = dxResult(d);
    const link = absolute(first(r.download_url, r.downloadUrl, r.url, r.link), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title), author: first(r.channel, r.author), url: link, ext: 'mp4' };
  }

  async function drexTiktok(url) {
    const d = await dx(`/downloader/tiktok?url=${encodeURIComponent(url)}`);
    const r = dxResult(d);
    const link = absolute(first(r.play, r.hdplay, r.nowm, r.video, r.url), DREXTRASH_URL);
    if (!link) return null;
    return {
      source: 'drextrash',
      title: first(r.title, r.desc),
      author: first(obj(r.author).nickname, obj(r.author).unique_id, r.author),
      url: link,
      music: absolute(first(r.music, r.audio), DREXTRASH_URL),
      ext: 'mp4',
    };
  }

  async function drexInstagram(url) {
    const d = await dx(`/downloader/instagram?url=${encodeURIComponent(url)}`);
    const raw = obj(d && d.result);
    const r = raw.result && typeof raw.result === 'object' ? raw.result : raw;
    const list = Array.isArray(r.urls) ? r.urls : Array.isArray(r.media) ? r.media : [];
    const item = list[0];
    const link = absolute(
      first(r.media_url, r.video, r.video_url, r.url, typeof item === 'string' ? item : '', obj(item).url, obj(item).media_url),
      DREXTRASH_URL,
    );
    if (!link) return null;
    const type = first(r.type, obj(item).type).toLowerCase();
    return { source: 'drextrash', title: first(r.title, r.caption), author: first(r.author, r.username), url: link, ext: /image|photo|jpg|jpeg|png|webp/.test(type) || /\.(jpg|jpeg|png|webp)/i.test(link) ? 'jpg' : 'mp4' };
  }

  async function drexFacebook(url) {
    const d = await dx(`/downloader/facebook?url=${encodeURIComponent(url)}`);
    const r = dxResult(d);
    const dl = obj(r.downloads);
    const link = absolute(first(r.hd, r.sd, r.download_url, r.downloadUrl, r.url, r.video, obj(dl.hd).url, obj(dl.sd).url), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title), author: '', url: link, ext: 'mp4' };
  }

  async function drexSpotify(url) {
    const d = await dx(`/downloader/spotify?url=${encodeURIComponent(url)}`);
    const r = dxResult(d);
    const link = absolute(first(r.download_url, r.downloadUrl, r.url, r.link, r.audio), DREXTRASH_URL);
    if (!link) return null;
    return { source: 'drextrash', title: first(r.title, r.name), author: first(r.artist, r.artists), url: link, ext: 'mp3' };
  }

  async function drexLyrics(query) {
    const d = await dx(`/lyrics?q=${encodeURIComponent(query)}`);
    const r = obj(d && d.result);
    const text = first(r.lyrics, obj(r.result).lyrics);
    if (!text) return null;
    return { source: 'drextrash', title: first(r.title, obj(r.result).title, query), artist: first(r.artist, obj(r.result).artist), lyrics: text };
  }

  async function searchYoutube(query, limit = 5) {
    const d = await dx(`/search/youtube?q=${encodeURIComponent(query)}`);
    const r = obj(d && d.result);
    const list = Array.isArray(r.results) ? r.results : Array.isArray(r) ? r : [];
    return list
      .map((v) => {
        const id = first(v.videoId, v.id);
        return {
          id,
          title: first(v.title) || 'Sans titre',
          channel: first(v.channel, v.author),
          duration: first(typeof v.duration === 'number' ? String(v.duration) : v.duration),
          views: first(v.views),
          url: absolute(first(v.url), 'https://www.youtube.com') || (id ? `https://www.youtube.com/watch?v=${id}` : ''),
        };
      })
      .filter((v) => v.url)
      .slice(0, limit);
  }

  /* ── 3. cobalt ─────────────────────────────────────────────────────────── */

  async function cobalt(kind, url, opts = {}) {
    const { cobaltUrl, cobaltKey } = env();
    if (!cobaltUrl) return null;
    const endpoint = /\/$/.test(cobaltUrl) ? cobaltUrl : `${cobaltUrl}/`;
    const body = { url, downloadMode: kind === 'audio' ? 'audio' : 'video' };
    if (kind === 'audio') body.audioFormat = 'mp3';
    else {
      body.videoQuality = String(opts.quality || '720');
      body.youtubeVideoCodec = 'h264';
      body.youtubeVideoContainer = 'mp4';
    }
    const headers = { accept: 'application/json', 'content-type': 'application/json' };
    if (cobaltKey) headers.authorization = `Api-Key ${cobaltKey}`;
    const d = await json(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    const status = first(d && d.status);
    if (!d || (status && !['tunnel', 'redirect', 'stream'].includes(status))) return null;
    const picker = Array.isArray(d.picker) ? d.picker : [];
    const link = absolute(first(d.url, picker[0] && picker[0].url), endpoint);
    if (!link) return null;
    return { source: 'cobalt', title: '', author: '', url: link, ext: kind === 'audio' ? 'mp3' : 'mp4' };
  }

  /* ── cascade ───────────────────────────────────────────────────────────── */

  const run = async (steps) => {
    for (const step of steps) {
      let result = null;
      try {
        result = await step();
      } catch {
        result = null;
      }
      if (result) return result;
    }
    return null;
  };

  async function resolveYoutube(text) {
    const value = str(text);
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;
    if (/^[A-Za-z0-9_-]{11}$/.test(value)) return `https://www.youtube.com/watch?v=${value}`;
    const list = await searchYoutube(value, 1);
    return (list[0] && list[0].url) || '';
  }

  /* Résout un titre en lien YouTube : API (drextrash) puis repli fourni par
     l'appelant (recherche sur la page publique). */
  async function youtubeUrlFor(text, opts = {}) {
    const url = await resolveYoutube(text);
    if (url) return url;
    if (typeof opts.resolve === 'function') {
      try {
        return str(await opts.resolve(str(text)));
      } catch {
        return '';
      }
    }
    return '';
  }

  /* Audio (MP3). `input` = lien YouTube ou titre. */
  async function ytAudio(input, opts = {}) {
    const text = str(input);
    if (!text) return null;
    const isLink = /^https?:\/\//i.test(text);
    const url = await youtubeUrlFor(text, opts);
    if (url) {
      return run([() => davidYtAudio(url), () => drexYtAudio(url), () => cobalt('audio', url)]);
    }
    if (!isLink) return run([() => drexPlay(text)]);
    return run([() => drexYtAudio(text), () => cobalt('audio', text)]);
  }

  /* Vidéo (MP4). `input` = lien YouTube ou titre. */
  async function ytVideo(input, opts = {}) {
    const text = str(input);
    if (!text) return null;
    const isLink = /^https?:\/\//i.test(text);
    const url = await youtubeUrlFor(text, opts);
    if (url) {
      return run([
        () => davidYtVideo(url),
        () => drexYtVideo(url),
        () => cobalt('video', url, { quality: opts.quality }),
      ]);
    }
    if (!isLink) {
      const found = await run([() => drexYtVideoQuery(text)]);
      if (found) return found;
    }
    return run([() => drexYtVideo(text), () => cobalt('video', text, { quality: opts.quality })]);
  }

  async function tiktok(url) {
    return run([() => davidTiktok(url), () => drexTiktok(url), () => cobalt('video', url)]);
  }

  async function instagram(url) {
    return run([() => davidInstagram(url), () => drexInstagram(url), () => cobalt('video', url)]);
  }

  async function facebook(url) {
    return run([() => davidFacebook(url), () => drexFacebook(url), () => cobalt('video', url)]);
  }

  async function spotify(url) {
    return run([() => davidSpotify(url), () => drexSpotify(url)]);
  }

  function splitLyricsQuery(query) {
    const q = str(query);
    const parts = q.split(/\s[-–—|]\s/);
    if (parts.length === 2 && parts[0].trim() && parts[1].trim()) return { artist: parts[0].trim(), title: parts[1].trim() };
    return { title: q, artist: '' };
  }

  async function lyrics(query) {
    const q = str(query);
    if (!q) return null;
    const { title, artist } = splitLyricsQuery(q);
    return run([() => davidLyrics(title, artist), () => drexLyrics(q)]);
  }

  /* Télécharge le fichier d'un résultat (buffer en mémoire, taille limitée). */
  async function downloadBuffer(url, opts = {}) {
    const max = opts.max || 80 * 1024 * 1024;
    const res = await getBuffer(url, { timeout: opts.timeout || FILE_TIMEOUT, headers: opts.headers });
    const buffer = res && res.buffer;
    if (!buffer || !buffer.length) throw new Error('fichier vide');
    if (buffer.length > max) {
      const error = new Error('fichier trop lourd');
      error.tooBig = true;
      throw error;
    }
    return { buffer, type: (res && res.type) || '' };
  }

  return {
    ytAudio,
    ytVideo,
    tiktok,
    instagram,
    facebook,
    spotify,
    lyrics,
    searchYoutube,
    downloadBuffer,
  };
}

const defaultDownloads = createDownloads();

module.exports = {
  createDownloads,
  DAVIDCYRIL_URL,
  DREXTRASH_URL,
  ytAudio: defaultDownloads.ytAudio,
  ytVideo: defaultDownloads.ytVideo,
  tiktok: defaultDownloads.tiktok,
  instagram: defaultDownloads.instagram,
  facebook: defaultDownloads.facebook,
  spotify: defaultDownloads.spotify,
  lyrics: defaultDownloads.lyrics,
  searchYoutube: defaultDownloads.searchYoutube,
  downloadBuffer: defaultDownloads.downloadBuffer,
};
