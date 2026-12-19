'use strict';

/* Mob-X-Ultra — petits utilitaires réseau (fetch + délai maximal). */

const UA = 'Mob-X-Ultra/2.0 (+WhatsApp bot)';

async function request(url, { timeout = 15000, headers = {}, method = 'GET', body = undefined } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      body,
      redirect: 'follow',
      headers: { 'user-agent': UA, ...headers },
      signal: controller.signal,
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, opts = {}) {
  const res = await request(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchJson(url, opts = {}) {
  const res = await request(url, { ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchBuffer(url, opts = {}) {
  const res = await request(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('réponse vide');
  return { buffer, type };
}

function isUrl(text) {
  return /^https?:\/\/\S+$/i.test(String(text || '').trim());
}

module.exports = { request, fetchText, fetchJson, fetchBuffer, isUrl };
