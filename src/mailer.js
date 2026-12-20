'use strict';

/*
 * Mob-X-Ultra — envoi d'e-mails du site (bienvenue, vérification, mot de passe
 * oublié). Aucune dépendance : appels HTTPS directs avec fetch.
 *
 * Fournisseurs reconnus (variables d'environnement, jamais dans le dépôt) :
 *   RESEND_API_KEY  → https://api.resend.com/emails   (prioritaire)
 *   BREVO_API_KEY   → https://api.brevo.com/v3/smtp/email
 *   MAIL_FROM       → expéditeur, ex. « Mob-X-Ultra <no-reply@mondomaine.com> »
 *   SITE_URL        → adresse publique du site (liens des e-mails)
 *
 * Sans clé configurée, l'envoi est simplement ignoré (journalisé) : le site
 * continue de fonctionner, aucun e-mail ne part.
 */

function parseFrom(raw) {
  const value = String(raw || '').trim();
  const m = value.match(/^(.*?)<([^<>\s]+@[^<>\s]+)>$/);
  if (m) {
    const name = m[1].trim().replace(/^"|"$/g, '').trim();
    return { name: name || 'Mob-X-Ultra', email: m[2].trim(), raw: value };
  }
  return { name: 'Mob-X-Ultra', email: value, raw: value };
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

function createMailer({ config = {}, logger = null, fetchImpl = null } = {}) {
  const resendKey = String(config.mailResendKey || '').trim();
  const brevoKey = String(config.mailBrevoKey || '').trim();
  const fromRaw = String(config.mailFrom || (resendKey ? 'Mob-X-Ultra <onboarding@resend.dev>' : '')).trim();
  const from = parseFrom(fromRaw);
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const log = logger || { info() {}, warn() {} };

  function provider() {
    if (resendKey && from.email) return 'resend';
    if (brevoKey && from.email) return 'brevo';
    return '';
  }

  function configured() {
    return Boolean(provider());
  }

  function describe() {
    const name = provider();
    return name ? { provider: name, from: from.email } : { provider: null, from: from.email || null };
  }

  async function send({ to, subject, text, html, replyTo } = {}) {
    const dest = String(to || '').trim();
    if (!EMAIL_RE.test(dest)) return { ok: false, error: 'Adresse destinataire invalide.' };
    const name = provider();
    if (!name) {
      log.warn('e-mail non envoyé : aucun fournisseur configuré (RESEND_API_KEY ou BREVO_API_KEY + MAIL_FROM).');
      return { ok: false, skipped: true, error: 'no_provider' };
    }
    if (!doFetch) return { ok: false, skipped: true, error: 'no_fetch' };

    let url;
    let headers;
    let payload;
    if (name === 'resend') {
      url = 'https://api.resend.com/emails';
      headers = { authorization: `Bearer ${resendKey}`, 'content-type': 'application/json' };
      payload = { from: from.raw, to: [dest], subject: String(subject || ''), text: String(text || '') };
      if (html) payload.html = String(html);
      if (replyTo) payload.reply_to = String(replyTo);
    } else {
      url = 'https://api.brevo.com/v3/smtp/email';
      headers = { 'api-key': brevoKey, 'content-type': 'application/json', accept: 'application/json' };
      payload = {
        sender: { name: from.name, email: from.email },
        to: [{ email: dest }],
        subject: String(subject || ''),
        textContent: String(text || ''),
      };
      if (html) payload.htmlContent = String(html);
      if (replyTo) payload.replyTo = { email: String(replyTo) };
    }

    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
      });
      if (res && res.ok) return { ok: true, provider: name };
      let detail = '';
      try {
        detail = String(await res.text()).slice(0, 200);
      } catch {
        detail = '';
      }
      log.warn(`e-mail refusé par ${name} (HTTP ${res ? res.status : '?'})${detail ? ` : ${detail}` : ''}`);
      return { ok: false, provider: name, status: res ? res.status : 0, error: 'provider_error' };
    } catch (error) {
      log.warn(`e-mail non envoyé (${name}) : ${error && error.message ? error.message : 'erreur réseau'}`);
      return { ok: false, provider: name, error: 'network' };
    }
  }

  return { send, configured, describe };
}

/* ── modèles d'e-mails (texte simple, lisible partout) ──────────────────── */

function welcomeEmail() {
  return {
    subject: '🎉 Bienvenue sur Mob-X-Ultra !',
    text: [
      'Félicitations ! 🥳',
      '',
      'Votre compte a été créé avec succès sur notre plateforme de pairing WhatsApp.',
      '',
      'Vous pouvez désormais vous connecter à votre espace personnel et associer votre bot WhatsApp.',
      '',
      'Merci de nous faire confiance !',
      '',
      "L'équipe Mob-X-Ultra.",
      '',
    ].join('\n'),
  };
}

function verifyEmail({ name, url }) {
  return {
    subject: 'Vérifie ton adresse e-mail — Mob-X-Ultra',
    text: [
      `Bonjour ${name || ''},`.replace(' ,', ','),
      '',
      "Confirme ton adresse e-mail pour sécuriser ton compte Mob-X-Ultra. Ouvre ce lien (valable 24 heures) :",
      '',
      String(url || ''),
      '',
      "Si tu n'es pas à l'origine de cette inscription, ignore simplement cet e-mail.",
      '',
      "L'équipe Mob-X-Ultra.",
      '',
    ].join('\n'),
  };
}

function resetEmail({ name, url }) {
  return {
    subject: 'Réinitialiser ton mot de passe — Mob-X-Ultra',
    text: [
      `Bonjour ${name || ''},`.replace(' ,', ','),
      '',
      'Tu as demandé à réinitialiser ton mot de passe Mob-X-Ultra. Ouvre ce lien (valable 1 heure) :',
      '',
      String(url || ''),
      '',
      "Si tu n'es pas à l'origine de cette demande, ignore cet e-mail : ton mot de passe reste inchangé.",
      '',
      "L'équipe Mob-X-Ultra.",
      '',
    ].join('\n'),
  };
}

module.exports = { createMailer, welcomeEmail, verifyEmail, resetEmail, parseFrom };
