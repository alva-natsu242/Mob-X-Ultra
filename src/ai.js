'use strict';

/*
 * Mob-X-Ultra — accès IA (texte et images), sans dépendance.
 *
 * Texte : API compatible OpenAI. Par défaut on passe par le service public
 * sans clé text.pollinations.ai ; si AI_API_KEY est défini, on utilise
 * AI_BASE_URL (défaut https://api.openai.com/v1) et AI_MODEL.
 *
 * Images : image.pollinations.ai (sans clé). AI_IMAGE_MODEL change le modèle
 * (flux par défaut, turbo plus rapide).
 */

const { request } = require('./net');

const TEXT_DEFAULT = 'https://text.pollinations.ai';
const IMAGE_BASE = 'https://image.pollinations.ai/prompt';

function textConfig() {
  const apiKey = (process.env.AI_API_KEY || '').trim();
  if (apiKey) {
    return {
      url: `${(process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`,
      key: apiKey,
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      withKey: true,
    };
  }
  return {
    url: `${(process.env.AI_BASE_URL || TEXT_DEFAULT).replace(/\/+$/, '')}/openai`,
    key: '',
    model: process.env.AI_MODEL || 'openai',
    withKey: false,
  };
}

/* Question → réponse texte. `system` cadre le style de la réponse. */
async function askAI(prompt, { system = 'Tu es Mob-X-Ultra, un assistant WhatsApp utile et bref. Réponds en français, en 5 lignes maximum, sans markdown complexe.', timeout = 45000 } = {}) {
  const conf = textConfig();
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: String(prompt || '').slice(0, 4000) },
  ];
  const res = await request(conf.url, {
    method: 'POST',
    timeout,
    headers: {
      'content-type': 'application/json',
      ...(conf.withKey ? { authorization: `Bearer ${conf.key}` } : {}),
    },
    body: JSON.stringify({ model: conf.model, messages, temperature: 0.8 }),
  });
  if (!res.ok) throw new Error(`service IA HTTP ${res.status}`);
  const data = await res.json().catch(() => null);
  let text = data?.choices?.[0]?.message?.content;
  if (Array.isArray(text)) text = text.map((part) => part?.text || '').join('');
  if (typeof text !== 'string' || !text.trim()) throw new Error('réponse IA vide');
  return text.trim();
}

function imageModel(name) {
  if (name) return name;
  return process.env.AI_IMAGE_MODEL || 'turbo';
}

/* Prompt → image (Buffer JPEG/PNG renvoyé par le service). `imageUrl` (option)
   permet de transformer une image existante (modèle kontext). */
async function generateImage(prompt, { width = 1024, height = 1024, model = '', timeout = 75000, imageUrl = '' } = {}) {
  const seed = Math.floor(Math.random() * 1e9);
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    seed: String(seed),
    nologo: 'true',
    model: imageUrl ? 'kontext' : imageModel(model),
  });
  if (imageUrl) params.set('image', imageUrl);
  const url = `${IMAGE_BASE}/${encodeURIComponent(String(prompt).slice(0, 900))}?${params}`;
  const res = await request(url, { timeout });
  if (!res.ok) throw new Error(`service image HTTP ${res.status}`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('image vide');
  if (!/^image\//.test(type)) throw new Error("le service n'a pas renvoyé d'image");
  return { buffer, type };
}

module.exports = { askAI, generateImage };
