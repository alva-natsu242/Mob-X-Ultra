'use strict';

/* Mob-X-Ultra — hébergement temporaire d'un média (lien public), sans clé.
   Essaie uguu.se puis catbox.moe. Utilisé par .tourl et par les commandes IA
   qui transforment une image (elles ont besoin d'une URL publique). */

const { request } = require('./net');

async function uploadMedia(buffer, filename, mimetype) {
  const attempts = [
    async () => {
      const form = new FormData();
      form.append('files[]', new Blob([buffer], { type: mimetype || 'application/octet-stream' }), filename);
      const res = await request('https://uguu.se/upload?output=text', { method: 'POST', body: form, timeout: 45000 });
      const text = (await res.text()).trim();
      if (!res.ok || !/^https?:\/\//.test(text)) throw new Error(`uguu HTTP ${res.status}`);
      return text.split('\n')[0].trim();
    },
    async () => {
      const form = new FormData();
      form.append('reqtype', 'fileupload');
      form.append('fileToUpload', new Blob([buffer], { type: mimetype || 'application/octet-stream' }), filename);
      const res = await request('https://catbox.moe/user/api.php', { method: 'POST', body: form, timeout: 45000 });
      const text = (await res.text()).trim();
      if (!res.ok || !/^https?:\/\//.test(text)) throw new Error(`catbox HTTP ${res.status}`);
      return text;
    },
  ];
  let lastError = null;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('hébergement impossible');
}

module.exports = { uploadMedia };
