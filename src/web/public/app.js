(() => {
  'use strict';

  /* Mob-X-Ultra — logique du site de jumelage.
     Interroge /api/status en boucle et affiche la vue correspondant à l'état :
     formulaire → préparation → code → connecté (avec la liste des appareils
     liés et le bouton « Jumeler un autre numéro »). */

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
  const btnBack = $('btn-back-connected');

  const codeDisplay = $('code-display');
  const copyBtn = $('copy-code');
  const newCodeBtn = $('new-code');

  const connectedTitle = $('connected-title');
  const connectedNumber = $('connected-number');
  const factPrefix = $('fact-prefix');
  const factMode = $('fact-mode');
  const factUptime = $('fact-uptime');
  const hintCmd = $('hint-cmd');

  const linkedCount = $('linked-count');
  const linkedItems = $('linked-items');
  const btnNewPair = $('btn-new-pair');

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
  // Jumelage en cours : tentative suivie (conservée dans le navigateur pour
  // retrouver le code après un rechargement de la page).
  let attemptId = storageGet('mx-attempt');
  // Vrai quand l'utilisateur ouvre le formulaire pour ajouter un numéro alors
  // que des appareils sont déjà liés.
  let adding = false;
  // Dernière erreur de jumelage affichée dans le bandeau.
  let savedError = '';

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
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      /* stockage indisponible : l'état reste en mémoire */
    }
  }

  let localNumber = storageGet('mx-number');

  const digitsOf = (value) => String(value || '').replace(/\D/g, '');

  // Même masquage que le serveur : +242065141056 → « +242 •••• 56 ».
  function maskDigits(raw) {
    const digits = digitsOf(raw);
    if (!digits) return '';
    if (digits.length <= 4) return `+${digits}`;
    return `+${digits.slice(0, 3)} •••• ${digits.slice(-2)}`;
  }

  function emptyStatus() {
    return {
      connected: false,
      totals: { sessions: 0, connected: 0, max: 100 },
      sessions: [],
      attempt: null,
      uptimeSeconds: 0,
    };
  }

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

  function setAttempt(id) {
    attemptId = id || '';
    storageSet('mx-attempt', attemptId);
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

  function viewFor(status, attempt) {
    if (attempt) {
      if (attempt.state === 'code' && attempt.code) return 'code';
      return 'pending';
    }
    const linked = Number(status.totals?.sessions) || 0;
    if (linked > 0 && !adding) return 'connected';
    return 'form';
  }

  function showView(next, prev) {
    if (next === currentView) return;
    currentView = next;
    for (const [key, el] of Object.entries(views)) el.hidden = key !== next;

    if (next === 'code') startCooldown();
    if (next === 'connected') {
      if (prev !== 'connected') ownerFeedback('');
      prefillOwner();
    }
    if (next === 'form') {
      disarmLogout();
      const linked = Number(lastStatus?.totals?.sessions) || 0;
      btnBack.hidden = linked === 0;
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

  function primarySession(status) {
    const linked = (status.sessions || []).filter((s) => s.paired);
    return linked.find((s) => s.connected) || linked[0] || null;
  }

  function renderLinked(status) {
    const sessions = status.sessions || [];
    const totals = status.totals || { sessions: 0, max: 100 };
    linkedCount.textContent = `${Number(totals.sessions) || 0} / ${Number(totals.max) || 100}`;
    linkedItems.replaceChildren();

    for (const session of sessions) {
      const li = document.createElement('li');
      const state = session.connected ? 'connected' : session.paired ? 'offline' : 'draft';
      li.className = 'linked-item';
      li.dataset.state = state;

      const dot = document.createElement('i');
      dot.className = 'linked-dot';
      dot.setAttribute('aria-hidden', 'true');

      const info = document.createElement('div');
      info.className = 'linked-info';
      const num = document.createElement('span');
      num.className = 'linked-num';
      num.textContent = session.number || 'Numéro masqué';
      const meta = document.createElement('span');
      meta.className = 'linked-meta';
      meta.textContent = session.paired
        ? `${session.botName || 'Mob-X-Ultra'} · préfixe ${session.prefix || '.'} · mode ${session.mode || 'public'}`
        : 'Jumelage en cours…';
      info.append(num, meta);

      const badge = document.createElement('span');
      badge.className = 'linked-badge';
      badge.textContent = session.connected ? 'Connecté' : session.paired ? 'Hors ligne' : 'Installation';

      li.append(dot, info, badge);
      linkedItems.append(li);
    }
  }

  function updateConnected(status) {
    const primary = primarySession(status);
    const prefix = primary?.prefix || '.';
    connectedTitle.textContent = `${primary?.botName || 'Mob-X-Ultra'} est en ligne`;
    connectedNumber.textContent = primary?.number || 'Appareil lié';
    factPrefix.textContent = prefix;
    factMode.textContent = primary?.mode || 'public';
    factUptime.textContent = formatUptime(status.uptimeSeconds);
    hintCmd.textContent = `${prefix}menu`;
    renderLinked(status);
  }

  function render(status) {
    if (!status) return;
    lastStatus = status;
    const totals = status.totals || { sessions: 0, connected: 0, max: 100 };

    let attempt = null;
    if (attemptId) {
      if (status.attempt && status.attempt.id === attemptId) {
        attempt = status.attempt;
      } else {
        // Tentative perdue (serveur redémarré ou nettoyée).
        setAttempt('');
      }
    }

    if (attempt && attempt.connected) {
      setAttempt('');
      adding = false;
      attempt = null;
      savedError = '';
      toast('Appareil lié ✓');
    } else if (attempt && attempt.state === 'error') {
      savedError = attempt.error || 'Le jumelage a échoué. Réessaie dans un instant.';
      setAttempt('');
      adding = true;
      attempt = null;
    }

    if (savedError) {
      errText.textContent = savedError;
      errBanner.hidden = false;
    } else {
      errBanner.hidden = true;
    }

    let pillState = 'idle';
    if (attempt) {
      pillState = attempt.state === 'code' ? 'code' : 'starting';
    } else if (Number(totals.connected) > 0) {
      pillState = 'connected';
    } else if (Number(totals.sessions) > 0) {
      pillState = 'starting';
    }
    pill.dataset.state = pillState;
    pillLabel.textContent = STATE_LABELS[pillState] || pillState;

    const next = viewFor(status, attempt);
    showView(next, currentView);

    if (next === 'code') updateCode(attempt?.code);
    if (next === 'connected') updateConnected(status);
    if (next === 'form') btnBack.hidden = (Number(totals.sessions) || 0) === 0;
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
        const message = data.error || "La demande n'a pas abouti. Réessaie dans un instant.";
        if (currentView === 'form') {
          showFormError(message);
        } else {
          savedError = message;
        }
        setBusy(false);
        schedule(900);
        return;
      }
      localNumber = number;
      storageSet('mx-number', number);
      adding = true;
      if (data.attempt?.id) {
        setAttempt(data.attempt.id);
        lastCode = null;
        render({ ...(lastStatus || emptyStatus()), attempt: data.attempt });
      }
    } catch {
      const message = 'Impossible de joindre le serveur. Vérifie ta connexion puis réessaie.';
      if (currentView === 'form') showFormError(message);
      else savedError = message;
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
      setAttempt('');
      adding = true;
      render(lastStatus || emptyStatus());
      showFormError('Entre ton numéro pour demander un nouveau code.');
      numberInput.focus();
      return;
    }
    requestPair(localNumber);
  });

  /* ── « Jumeler un autre numéro » / retour ─────────────────────────────── */

  btnNewPair.addEventListener('click', () => {
    adding = true;
    savedError = '';
    showFormError('');
    ownerFeedback('');
    setAttempt('');
    render(lastStatus || emptyStatus());
    numberInput.focus();
  });

  btnBack.addEventListener('click', () => {
    adding = false;
    savedError = '';
    showFormError('');
    render(lastStatus || emptyStatus());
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

  /* ── actions propriétaire (par appareil lié) ──────────────────────────── */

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

  function sessionForNumber(number) {
    const masked = maskDigits(number);
    const list = lastStatus?.sessions || [];
    return list.find((s) => s.paired && s.number === masked) || null;
  }

  async function ownerAction(action) {
    const number = digitsOf(ownerInput.value) || localNumber;
    if (number.length < 8) {
      ownerFeedback('Entre ton numéro de propriétaire pour continuer.', true);
      ownerInput.focus();
      return;
    }
    const session = sessionForNumber(number);
    if (!session) {
      ownerFeedback('Aucun appareil lié ne correspond à ce numéro.', true);
      ownerInput.focus();
      return;
    }
    btnRestart.disabled = true;
    btnLogout.disabled = true;
    ownerFeedback(action === 'restart' ? 'Redémarrage demandé…' : 'Déconnexion demandée…');
    try {
      const body = action === 'logout' ? { number, confirm: true } : { number };
      const res = await fetch(`/api/session/${encodeURIComponent(session.sid)}/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        ownerFeedback(data.error || 'Action refusée.', true);
      } else if (action === 'restart') {
        ownerFeedback(`Redémarrage de ${session.number} demandé. Cette page se met à jour toute seule.`);
      } else {
        ownerFeedback(`Appareil ${session.number} déconnecté.`);
        toast('Appareil déconnecté');
        poll();
      }
    } catch {
      ownerFeedback('Impossible de joindre le serveur.', true);
    } finally {
      btnRestart.disabled = false;
      btnLogout.disabled = false;
    }
    schedule(900);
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
