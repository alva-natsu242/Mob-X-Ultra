(() => {
  'use strict';

  /* Mob-X-Ultra — logique du site de jumelage.
     Interroge /api/status en boucle et affiche la vue correspondant à l'état
     de la session : formulaire → préparation → code → connecté. */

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

  const connectedTitle = $('connected-title');
  const connectedNumber = $('connected-number');
  const factPrefix = $('fact-prefix');
  const factMode = $('fact-mode');
  const factUptime = $('fact-uptime');
  const hintCmd = $('hint-cmd');
  const introCmd = $('intro-cmd');

  const ownerForm = $('owner-form');
  const ownerInput = $('owner-number');
  const ownerFeedbackEl = $('owner-feedback');
  const btnRestart = $('btn-restart');
  const btnLogout = $('btn-logout');

  const toastEl = $('toast');

  const STATE_LABELS = {
    idle: 'Hors ligne',
    starting: 'Préparation…',
    code: 'Code prêt',
    connected: 'Connecté',
    error: 'À réessayer',
  };

  let currentView = null;
  let lastStatus = null;
  let lastCode = null;
  let pollTimer = null;
  let busy = false;
  let cooldownTimer = null;
  let logoutArmed = false;
  let armTimer = null;
  let toastTimer = null;

  /* ── stockage local (tolérant aux navigateurs privés) ─────────────────── */

  function storageGet(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  function storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* stockage indisponible : le numéro reste en mémoire */
    }
  }

  let localNumber = storageGet('mx-number');

  const digitsOf = (value) => String(value || '').replace(/\D/g, '');

  /* ── petits utilitaires d'interface ───────────────────────────────────── */

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function formatUptime(totalSeconds) {
    let s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    if (s < 60) return `${s} s`;
    const minutes = Math.floor(s / 60);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h ${minutes % 60} min`;
    return `${Math.floor(hours / 24)} j ${hours % 24} h`;
  }

  function showFormError(text) {
    formError.textContent = text || '';
    formError.hidden = !text;
  }

  function ownerFeedback(text, isError = false) {
    ownerFeedbackEl.textContent = text || '';
    ownerFeedbackEl.classList.toggle('is-error', Boolean(isError));
  }

  function setBusy(value) {
    busy = value;
    pairSubmit.disabled = value;
    pairSubmitLabel.textContent = value ? 'Envoi de la demande…' : 'Recevoir le code';
  }

  function prefillOwner() {
    if (!ownerInput.value && localNumber) ownerInput.value = localNumber;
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

  function viewFor(status) {
    if (status.state === 'connected' || status.connected) return 'connected';
    if (status.state === 'code' && status.code) return 'code';
    if (status.state === 'starting') return 'pending';
    return 'form';
  }

  function showView(next) {
    if (next === currentView) return;
    const prev = currentView;
    currentView = next;
    for (const [key, el] of Object.entries(views)) el.hidden = key !== next;

    if (next === 'code') startCooldown();
    if (next === 'connected') {
      if (prev && prev !== 'connected') ownerFeedback('');
      prefillOwner();
    }
    if (next === 'form') {
      disarmLogout();
      if (prev === 'connected') {
        ownerFeedback('');
        toast('Appareil déconnecté. Un nouveau jumelage est nécessaire.');
      }
    }
    if (next !== 'form') showFormError('');
  }

  function updateCode(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    const pretty = clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean || '••••-••••';
    if (pretty === lastCode) return;
    lastCode = pretty;
    codeDisplay.textContent = pretty;
    startCooldown();
  }

  function updateConnected(status) {
    connectedTitle.textContent = `${status.botName || 'Mob-X-Ultra'} est en ligne`;
    connectedNumber.textContent = status.botNumber || 'Appareil lié';
    factPrefix.textContent = status.prefix || '.';
    factMode.textContent = status.mode || 'public';
    factUptime.textContent = formatUptime(status.uptimeSeconds);
    hintCmd.textContent = `${status.prefix || '.'}menu`;
  }

  function render(status) {
    if (!status) return;
    lastStatus = status;

    const state = status.connected ? 'connected' : status.state || 'idle';
    pill.dataset.state = state;
    pillLabel.textContent = STATE_LABELS[state] || state;

    if (status.state === 'error' && status.error) {
      errText.textContent = status.error;
      errBanner.hidden = false;
    } else {
      errBanner.hidden = true;
    }

    introCmd.textContent = `${status.prefix || '.'}menu`;

    const next = viewFor(status);
    if (next !== currentView) showView(next, currentView);

    if (next === 'code') updateCode(status.code);
    if (next === 'connected') updateConnected(status);
  }

  /* ── interrogation de l'état ──────────────────────────────────────────── */

  function schedule(delay) {
    clearTimeout(pollTimer);
    const fast = currentView === 'pending' || currentView === 'code' || busy;
    pollTimer = setTimeout(poll, typeof delay === 'number' ? delay : fast ? 1500 : 2500);
  }

  async function poll() {
    try {
      const res = await fetch('/api/status', {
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

  async function requestPair(number) {
    if (busy) return;
    setBusy(true);
    showFormError('');
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ number }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showFormError(data.error || "La demande n'a pas abouti. Réessaie dans un instant.");
        setBusy(false);
        return;
      }
      localNumber = number;
      storageSet('mx-number', number);
      if (data.status) render(data.status);
    } catch {
      showFormError('Impossible de joindre le serveur. Vérifie ta connexion puis réessaie.');
    } finally {
      setBusy(false);
      schedule(900);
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
      currentView = null;
      render({
        ...(lastStatus || {}),
        state: 'idle',
        connected: false,
        code: null,
        error: null,
      });
      showFormError('Entre ton numéro pour demander un nouveau code.');
      numberInput.focus();
      return;
    }
    requestPair(localNumber);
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

  /* ── actions propriétaire ─────────────────────────────────────────────── */

  function disarmLogout() {
    logoutArmed = false;
    clearTimeout(armTimer);
    btnLogout.dataset.armed = 'false';
    btnLogout.textContent = "Déconnecter l'appareil";
  }

  btnLogout.addEventListener('click', () => {
    if (!logoutArmed) {
      logoutArmed = true;
      btnLogout.dataset.armed = 'true';
      btnLogout.textContent = 'Confirmer la déconnexion';
      armTimer = setTimeout(disarmLogout, 6000);
      return;
    }
    disarmLogout();
    ownerAction('logout');
  });

  btnRestart.addEventListener('click', () => {
    ownerAction('restart');
  });

  ownerForm.addEventListener('submit', (event) => event.preventDefault());

  async function ownerAction(action) {
    const number = digitsOf(ownerInput.value) || localNumber;
    if (number.length < 8) {
      ownerFeedback('Entre ton numéro de propriétaire pour continuer.', true);
      ownerInput.focus();
      return;
    }
    btnRestart.disabled = true;
    btnLogout.disabled = true;
    ownerFeedback(action === 'restart' ? 'Redémarrage demandé…' : 'Déconnexion demandée…');
    try {
      const body = action === 'logout' ? { number, confirm: true } : { number };
      const res = await fetch(`/api/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        ownerFeedback(data.error || 'Action refusée.', true);
      } else {
        if (action === 'restart') ownerFeedback('La session redémarre. Cette page se met à jour toute seule.');
        if (data.status) render(data.status);
        schedule(900);
      }
    } catch {
      ownerFeedback('Impossible de joindre le serveur.', true);
    } finally {
      btnRestart.disabled = false;
      btnLogout.disabled = false;
    }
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
