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

  const gate = $('gate');
  const app = $('app');
  const loginForm = $('login-form');
  const loginName = $('login-name');
  const loginPassword = $('login-password');
  const loginError = $('login-error');
  const loginSubmit = $('login-submit');
  const loginSubmitLabel = $('login-submit-label');
  const whoName = $('who-name');
  const who = $('who');
  const menuToggle = $('menu-toggle');
  const navPanel = $('nav-panel');
  const logoutBtn = $('logout-btn');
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
  // Compte connecté (nom + mot de passe) ; null tant que la porte est fermée.
  let user = null;
  let authChecked = false;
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

  /* Toute erreur affichée doit être un texte lisible : le serveur ou le proxy
     peut renvoyer une chaîne, un objet { message } ou { error }. Jamais
     « [object Object] » dans la console. */
  function errorText(value, fallback) {
    const text = 'La demande n\'a pas abouti. Réessaie dans un instant.';
    const def = fallback || text;
    if (typeof value === 'string' && value.trim() && value !== '[object Object]') return value;
    if (value && typeof value === 'object') {
      for (const key of ['error', 'message', 'detail']) {
        const nested = errorText(value[key], '');
        if (nested) return nested;
      }
    }
    return def;
  }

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

  /* ── menu ☰ (Accueil, Support, CHN, BUY FILE, Déconnexion) ───────────── */

  function setMenu(open) {
    if (!navPanel || !menuToggle) return;
    navPanel.hidden = !open;
    menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuToggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    menuToggle.classList.toggle('is-open', open);
  }

  if (menuToggle && navPanel) {
    menuToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      setMenu(navPanel.hidden);
    });
    navPanel.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('button, a') : null;
      if (target) setMenu(false);
    });
    document.addEventListener('click', (event) => {
      if (navPanel.hidden) return;
      if (event.target instanceof Node && (navPanel.contains(event.target) || menuToggle.contains(event.target))) return;
      setMenu(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !navPanel.hidden) {
        setMenu(false);
        menuToggle.focus();
      }
    });
  }

  /* ── connexion obligatoire (nom + mot de passe, sans e-mail ni Google) ── */

  function showLoginError(message) {
    const text = message ? errorText(message, '') : '';
    loginError.textContent = text;
    loginError.hidden = !text;
  }

  function showGate(message) {
    clearTimeout(pollTimer);
    clearInterval(cooldownTimer);
    cooldownTimer = null;
    closeDialog();
    setMenu(false);
    if (app) app.hidden = true;
    if (who) who.hidden = true;
    if (menuToggle) menuToggle.hidden = true;
    if (gate) gate.hidden = false;
    currentView = null;
    showLoginError(message || '');
    if (loginPassword) loginPassword.value = '';
    if (loginName && !loginName.value) loginName.focus({ preventScroll: true });
  }

  function showApp(user) {
    const name = user && user.name ? String(user.name) : '';
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
    if (who) who.hidden = !name;
    if (whoName) whoName.textContent = name;
    if (menuToggle) menuToggle.hidden = false;
    showLoginError('');
    currentView = null;
    poll();
  }

  let loginBusy = false;

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (loginBusy) return;
      const name = String(loginName.value || '').trim();
      const password = String(loginPassword.value || '');
      if (name.length < 3) {
        showLoginError('Entre ton nom de compte (3 caractères minimum).');
        loginName.focus();
        return;
      }
      if (password.length < 6) {
        showLoginError('Entre ton mot de passe (6 caractères minimum).');
        loginPassword.focus();
        return;
      }
      loginBusy = true;
      loginSubmit.disabled = true;
      loginSubmitLabel.textContent = 'Connexion…';
      showLoginError('');
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ name, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          showLoginError(
            res.status === 401
              ? 'Nom ou mot de passe incorrect.'
              : errorText(data && data.error, 'Connexion impossible pour le moment.'),
          );
          loginPassword.select();
          return;
        }
        loginPassword.value = '';
        showApp(data.user);
      } catch {
        showLoginError('Serveur injoignable. Vérifie ta connexion puis réessaie.');
      } finally {
        loginBusy = false;
        loginSubmit.disabled = false;
        loginSubmitLabel.textContent = 'Entrer';
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      setMenu(false);
      try {
        await fetch('/api/auth/logout', { method: 'POST', headers: { accept: 'application/json' } });
      } catch {
        /* le cookie est effacé par le serveur ; on revient à la porte quand même */
      }
      linked = false;
      storageSet(sessionStorage, 'mx-linked', '');
      savedError = '';
      user = null;
      showGate();
    });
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
      if (res.status === 401) {
        user = null;
        showGate();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          if (data.user && data.user.name) {
            user = data.user;
            if (whoName) whoName.textContent = String(data.user.name);
          }
          render(data.status);
        }
      } else {
        pill.dataset.state = 'offline';
        pillLabel.textContent = 'Serveur indisponible';
      }
    } catch {
      pill.dataset.state = 'offline';
      pillLabel.textContent = 'Serveur injoignable';
    }
    schedule();
  }

  /* ── demande de code ──────────────────────────────────────────────────── */

  function failPair(message) {
    const text = errorText(message, '');
    if (currentView === 'form') showFormError(text);
    else {
      savedError = text;
      errText.textContent = text;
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
      if (res.status === 401) {
        setBusy(false);
        user = null;
        showGate('Connexion requise : reconnecte-toi pour continuer.');
        return;
      }
      if (!res.ok || !data.ok) {
        failPair(data && data.error);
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

  /* ── démarrage : connexion obligatoire avant tout contenu ─────────────── */

  async function start() {
    numberInput.value = localNumber;
    try {
      const res = await fetch('/api/auth/me', { headers: { accept: 'application/json' }, cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      authChecked = true;
      if (res.ok && data && data.ok && data.user) {
        user = data.user;
        showApp(user);
        return;
      }
    } catch {
      authChecked = true;
    }
    showGate();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !authChecked) return;
    if (user && !app.hidden && currentView !== null) {
      clearTimeout(pollTimer);
      poll();
    }
  });

  start();
})();
