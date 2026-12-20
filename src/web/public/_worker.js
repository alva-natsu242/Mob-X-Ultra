/*
 * Mob-X-Ultra — Cloudflare Pages (site de jumelage).
 *
 * Le site (index.html, app.js, style.css) est servi par Cloudflare Pages ;
 * l'API (comptes, e-mails, jumelage) tourne sur Railway. Ce Worker Pages
 * (fichier `_worker.js` placé dans le dossier publié) relaie uniquement
 * /api/* et /healthz vers le backend, cookie de session et en-tête
 * x-forwarded-for compris. Tout le reste est servi par les fichiers statiques.
 *
 * Réglage facultatif (Cloudflare Pages → Settings → Variables) :
 *   API_ORIGIN = https://mob-x-ultra-production.up.railway.app
 * Sans cette variable, l'adresse Railway par défaut du projet est utilisée.
 */

const DEFAULT_API_ORIGIN = 'https://mob-x-ultra-production.up.railway.app';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith('/api/');
    const isHealth = url.pathname === '/healthz';
    if (!isApi && !isHealth) return env.ASSETS.fetch(request);

    const origin = String((env && env.API_ORIGIN) || DEFAULT_API_ORIGIN).replace(/\/+$/, '');
    const target = new URL(url.pathname + url.search, origin);

    const headers = new Headers(request.headers);
    headers.delete('host');
    // Limitation par IP côté backend (connexion, inscription, mot de passe oublié).
    const clientIp = request.headers.get('cf-connecting-ip');
    if (clientIp) headers.set('x-forwarded-for', clientIp);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));

    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = await request.arrayBuffer();
    }

    let upstream;
    try {
      upstream = await fetch(target.toString(), init);
    } catch {
      return Response.json(
        { ok: false, error: 'Serveur du bot injoignable pour le moment. Réessaie dans quelques instants.' },
        { status: 502 },
      );
    }

    const out = new Headers();
    for (const [key, value] of upstream.headers) {
      const name = key.toLowerCase();
      if (name === 'set-cookie' || name === 'transfer-encoding' || name === 'content-encoding' || name === 'content-length') continue;
      out.set(key, value);
    }
    // Le cookie de session (mx_auth) est conservé tel quel ; sans attribut
    // Domain, le navigateur le rattache au domaine Cloudflare Pages.
    const cookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie')]
          : [];
    for (const cookie of cookies) out.append('set-cookie', cookie);

    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};
