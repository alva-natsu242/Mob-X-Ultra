(() => {
  'use strict';

  /* Mob-X-Ultra — logique du site de jumelage.
     Chaque visiteur relie son propre numéro : formulaire → préparation → code
     → appareil lié. La page n'affiche rien d'autre : ni liste d'appareils, ni
     informations sur les autres appareils. */

  const $ = (id) => document.getElementById(id);

  const views = {
    form: $('view-form'),
    pending: $('view-pending'),
    code: $('view-code'),
    connected: $('view-connected'),
  };

  const pill = $('state-pill');
  const pillLabel = $('state-label');
  const errBanner = $('console-error');
  const errText = $('console-error-text');

  const pairForm = $('pair-form');
  const numberInput = $('number');
  const pairSubmit = $('pair-submit');
  const pairSubmitLabel = $('pair-submit-label');
  const formError = $('form-error');

  const codeDisplay = $('code-display');
  const copyBtn = $('copy-code');
  const newCodeBtn = $('new-code');
  const btnNewPair = $('btn-new-pair');

  const toastEl = $('toast');
  const homeBtn = $('btn-home');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = reduceMotion ? 'auto' : 'smooth';

  const STATE_LABELS = {
    idle: 'Hors ligne',
    starting: 'Préparation…',
    code: 'Code prêt',
    connected: 'Connecté',
    error: 'À réessayer',
  };

  let currentView = null;
  let lastCode = null;
  let pollTimer = null;
  let busy = false;
  let cooldownTimer = null;
  let toastTimer = null;
  // Tentative de jumelage suivie (gardée dans le navigateur pour retrouver le
  // code après un rechargement de la page).
  let attemptId = storageGet(localStorage, 'mx-attempt');
  // Vrai juste après un jumelage réussi (le temps de l'onglet).
  let linked = storageGet(sessionStorage, 'mx-linked') === '1';
  let localNumber = storageGet(localStorage, 'mx-number');
  let savedError = '';

  /* ── stockage local (tolérant aux navigateurs privés) ─────────────────── */

  function storageGet(store, key) {
    try {
      return store.getItem(key) || '';
    } catch {
      return '';
    }
  }

  function storageSet(store, key, value) {
    try {
      if (value) store.setItem(key, value);
      else store.removeItem(key);
    } catch {
      /* stockage indisponible : l'état reste en mémoire */
    }
  }

  const digitsOf = (value) => String(value || '').replace(/\D/g, '');

  /* ── petits utilitaires d'interface ───────────────────────────────────── */

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function showFormError(text) {
    formError.textContent = text || '';
    formError.hidden = !text;
  }

  function setBusy(value) {
    busy = value;
    pairSubmit.disabled = value;
    pairSubmitLabel.textContent = value ? 'Envoi de la demande…' : 'Recevoir le code';
  }

  function setAttempt(id) {
    attemptId = id || '';
    storageSet(localStorage, 'mx-attempt', attemptId);
  }

  /* ── cooldown du bouton « nouveau code » ──────────────────────────────── */

  function startCooldown(seconds = 20) {
    clearInterval(cooldownTimer);
    let left = seconds;
    newCodeBtn.disabled = true;
    newCodeBtn.textContent = `Nouveau code dans ${left} s`;
    cooldownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        newCodeBtn.disabled = false;
        newCodeBtn.textContent = 'Demander un nouveau code';
        return;
      }
      newCodeBtn.textContent = `Nouveau code dans ${left} s`;
    }, 1000);
  }

  /* ── vues ─────────────────────────────────────────────────────────────── */

  function viewFor(attempt) {
    if (attempt) return attempt.state === 'code' && attempt.code ? 'code' : 'pending';
    return linked ? 'connected' : 'form';
  }

  function showView(next, prev) {
    if (next === currentView) return;
    currentView = next;
    for (const [key, el] of Object.entries(views)) el.hidden = key !== next;

    if (next === 'code') startCooldown();
    if (next === 'connected' && prev !== 'connected') {
      savedError = '';
      errBanner.hidden = true;
    }
    if (next !== 'form') showFormError('');

    // Le code (ou la préparation) s'affiche : on remonte en haut de la page
    // pour que le bouton Accueil et la console soient visibles.
    if ((next === 'code' || next === 'pending') && prev !== next) {
      window.scrollTo({ top: 0, behavior: scrollBehavior });
    }
  }

  /* Retour à l'accueil : sur une autre vue, on revient au formulaire (la
     tentative en cours est abandonnée côté navigateur) ; sur l'accueil, on
     remonte simplement en haut de la page. */
  function goHome() {
    savedError = '';
    errBanner.hidden = true;
    showFormError('');
    if (currentView !== 'form') {
      linked = false;
      storageSet(sessionStorage, 'mx-linked', '');
      setAttempt('');
      lastCode = null;
      render({ attempt: null });
      schedule(2500);
    }
    window.scrollTo({ top: 0, behavior: scrollBehavior });
    if (currentView === 'form') numberInput.focus({ preventScroll: true });
  }

  homeBtn.addEventListener('click', goHome);

  function updateCode(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const pretty = clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean || '••••-••••';
    if (pretty === lastCode) return;
    lastCode = pretty;
    codeDisplay.textContent = pretty;
    startCooldown();
  }

  function render(status) {
    if (!status) return;

    let attempt = null;
    if (attemptId) {
      if (status.attempt && status.attempt.id === attemptId) attempt = status.attempt;
      // Tentative perdue (serveur redémarré ou nettoyée).
      else setAttempt('');
    }

    if (attempt && (attempt.connected || attempt.state === 'connected')) {
      setAttempt('');
      linked = true;
      storageSet(sessionStorage, 'mx-linked', '1');
      savedError = '';
      attempt = null;
      toast('Appareil lié ✓');
    } else if (attempt && attempt.state === 'error') {
      savedError = attempt.error || 'Le jumelage a échoué. Réessaie dans un instant.';
      setAttempt('');
      attempt = null;
    }

    if (savedError) {
      errText.textContent = savedError;
      errBanner.hidden = false;
    } else {
      errBanner.hidden = true;
    }

    const pillState = attempt ? (attempt.state === 'code' ? 'code' : 'starting') : linked ? 'connected' : 'idle';
    pill.dataset.state = pillState;
    pillLabel.textContent = STATE_LABELS[pillState] || pillState;

    const next = viewFor(attempt);
    showView(next, currentView);
    if (next === 'code') updateCode(attempt?.code);
  }

  /* ── interrogation de l'état ──────────────────────────────────────────── */

  function schedule(delay) {
    clearTimeout(pollTimer);
    const fast = currentView === 'pending' || currentView === 'code' || busy || Boolean(attemptId);
    pollTimer = setTimeout(poll, typeof delay === 'number' ? delay : fast ? 1500 : 2500);
  }

  async function poll() {
    try {
      const query = attemptId ? `?attempt=${encodeURIComponent(attemptId)}` : '';
      const res = await fetch(`/api/status${query}`, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) render(data.status);
      }
    } catch {
      pill.dataset.state = 'offline';
      pillLabel.textContent = 'Serveur injoignable';
    }
    schedule();
  }

  /* ── demande de code ──────────────────────────────────────────────────── */

  function failPair(message) {
    if (currentView === 'form') showFormError(message);
    else {
      savedError = message;
      errText.textContent = message;
      errBanner.hidden = false;
    }
  }

  async function requestPair(number) {
    if (busy) return;
    setBusy(true);
    showFormError('');
    savedError = '';
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ number }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        failPair(data.error || "La demande n'a pas abouti. Réessaie dans un instant.");
        setBusy(false);
        schedule(900);
        return;
      }
      localNumber = number;
      storageSet(localStorage, 'mx-number', number);
      linked = false;
      storageSet(sessionStorage, 'mx-linked', '');
      if (data.attempt?.id) {
        setAttempt(data.attempt.id);
        lastCode = null;
        render({ attempt: data.attempt });
      }
    } catch {
      failPair('Impossible de joindre le serveur. Vérifie ta connexion puis réessaie.');
    } finally {
      setBusy(false);
      schedule(800);
    }
  }

  pairForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const digits = digitsOf(numberInput.value);
    if (digits.length < 8 || digits.length > 15) {
      showFormError("Entre un numéro complet avec l'indicatif pays (8 à 15 chiffres, sans le +).");
      numberInput.focus();
      return;
    }
    requestPair(digits);
  });

  numberInput.addEventListener('input', () => {
    if (!formError.hidden) showFormError('');
  });

  newCodeBtn.addEventListener('click', () => {
    if (!localNumber) {
      linked = false;
      storageSet(sessionStorage, 'mx-linked', '');
      setAttempt('');
      render({ attempt: null });
      showFormError('Entre ton numéro pour demander un nouveau code.');
      numberInput.focus();
      return;
    }
    requestPair(localNumber);
  });

  btnNewPair.addEventListener('click', () => {
    linked = false;
    storageSet(sessionStorage, 'mx-linked', '');
    savedError = '';
    showFormError('');
    setAttempt('');
    render({ attempt: null });
    numberInput.focus();
  });

  /* ── copie du code ────────────────────────────────────────────────────── */

  async function copyCode() {
    const text = lastCode;
    if (!text || text.includes('•')) {
      toast("Aucun code à copier pour l'instant.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('Code copié');
      return;
    } catch {
      /* repli ci-dessous */
    }
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.className = 'hidden-copy';
    document.body.appendChild(helper);
    helper.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    helper.remove();
    toast(ok ? 'Code copié' : 'Copie impossible — sélectionne le code à la main.');
  }

  copyBtn.addEventListener('click', copyCode);

  /* ── fenêtres BUY FILE et Support ─────────────────────────────────────── */

  const dialog = $('dialog');
  const dialogTitle = $('dialog-title');
  const dialogBuy = $('dialog-buy');
  const dialogSupport = $('dialog-support');
  const dialogClose = $('dialog-close');
  const DIALOG_TITLES = { buy: '🛒 BUY FILE', support: 'Support' };

  function openDialog(kind) {
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const key = kind === 'support' ? 'support' : 'buy';
    dialogTitle.textContent = DIALOG_TITLES[key];
    dialogBuy.hidden = key !== 'buy';
    dialogSupport.hidden = key !== 'support';
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.sheet-body:not([hidden]) a')?.focus({ preventScroll: true });
  }

  function closeDialog() {
    if (dialog && dialog.open) dialog.close();
  }

  for (const trigger of document.querySelectorAll('[data-dialog]')) {
    trigger.addEventListener('click', () => openDialog(trigger.dataset.dialog));
  }

  if (dialog) {
    dialogClose.addEventListener('click', closeDialog);
    // Clic sur le fond assombri (hors de la fiche) : on ferme.
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog();
    });
  }

  /* ── démarrage ────────────────────────────────────────────────────────── */

  numberInput.value = localNumber;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentView !== null) {
      clearTimeout(pollTimer);
      poll();
    }
  });
  poll();
})();
