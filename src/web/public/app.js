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
  const gateFlip = $('gate-flip');
  const gateLogin = $('gate-login');
  const gateRegister = $('gate-register');
  const showRegisterBtn = $('gate-show-register');
  const showLoginBtn = $('gate-show-login');
  const registerForm = $('register-form');
  const registerName = $('register-name');
  const registerPassword = $('register-password');
  const registerConfirm = $('register-confirm');
  const registerError = $('register-error');
  const registerSubmit = $('register-submit');
  const registerSubmitLabel = $('register-submit-label');
  const registerEmail = $('register-email');
  const loginPane = $('login-pane');
  const gateForgot = $('gate-forgot');
  const gateReset = $('gate-reset');
  const forgotLink = $('gate-forgot-link');
  const forgotForm = $('forgot-form');
  const forgotEmail = $('forgot-email');
  const forgotError = $('forgot-error');
  const forgotOk = $('forgot-ok');
  const forgotSubmit = $('forgot-submit');
  const forgotSubmitLabel = $('forgot-submit-label');
  const forgotBack = $('forgot-back');
  const resetForm = $('reset-form');
  const resetPassword = $('reset-password');
  const resetConfirm = $('reset-confirm');
  const resetError = $('reset-error');
  const resetSubmit = $('reset-submit');
  const resetSubmitLabel = $('reset-submit-label');
  const resetBack = $('reset-back');
  const verifyBar = $('verify-bar');
  const verifyResend = $('verify-resend');
  const whoName = $('who-name');
  const who = $('who');
  const menuToggle = $('menu-toggle');
  const navPanel = $('nav-panel');
  const logoutBtn = $('logout-btn');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = reduceMotion ? 'auto' : 'smooth';

  /* ── langue du site (FR / EN), choisie avec le bouton en haut à droite ── */

  const I18N = {
    fr: {
      'doc.title': 'Mob-X-Ultra — Jumelage WhatsApp',
      'doc.desc': 'Lie ton WhatsApp à Mob-X-Ultra avec un code à 8 caractères.',
      'lang.label': 'Langue',
      'nav.menuOpen': 'Ouvrir le menu',
      'nav.menuClose': 'Fermer le menu',
      'nav.home': 'Accueil',
      'nav.support': 'Support',
      'nav.chn': 'CHN',
      'nav.buy': 'BUY FILE',
      'nav.logout': 'Déconnexion',
      'gate.kicker': 'Accès réservé',
      'gate.title': 'Connexion',
      'gate.lede': 'Entre le nom de ton compte (ou ton adresse e-mail) et ton mot de passe.',
      'gate.name': 'Nom du compte ou e-mail',
      'gate.name2': 'Nom du compte',
      'gate.namePh': 'ton nom ou nom@exemple.com',
      'gate.email': 'Adresse e-mail',
      'gate.emailPh': 'nom@exemple.com',
      'gate.forgot': 'Mot de passe oublié ?',
      'gate.password': 'Mot de passe',
      'gate.submit': 'Entrer',
      'gate.submitting': 'Connexion…',
      'gate.fine': "Pas encore de compte ? Appuie sur « Créer un compte » : un e-mail et un mot de passe suffisent.",
      'gate.create': 'Créer un compte',
      'reg.kicker': 'Nouveau compte',
      'reg.title': 'Créer un compte',
      'reg.lede': "Choisis un nom, une adresse e-mail et un mot de passe (6 caractères minimum). Un e-mail de bienvenue et un lien de vérification te sont envoyés.",
      'reg.confirm': 'Confirmer le mot de passe',
      'reg.submit': 'Créer mon compte et entrer',
      'reg.submitting': 'Création du compte…',
      'reg.back': "J'ai déjà un compte — Se connecter",
      'reg.fine': 'Ton mot de passe est enregistré chiffré (haché), jamais en clair.',
      'reg.mismatch': 'Les deux mots de passe ne sont pas identiques.',
      'reg.badName': 'Nom invalide : 3 à 24 caractères (lettres, chiffres, _ . -).',
      'reg.shortPass': 'Mot de passe trop court : 6 caractères minimum.',
      'reg.taken': "Ce nom est déjà pris. Choisis-en un autre ou connecte-toi.",
      'reg.failed': "Création du compte impossible pour le moment.",
      'reg.badEmail': 'Entre une adresse e-mail valide (ex. nom@exemple.com).',
      'reg.emailTaken': 'Cette adresse e-mail est déjà utilisée. Connecte-toi ou utilise « Mot de passe oublié ».',
      'reg.welcome': 'Compte créé ! Bienvenue {name}',
      'forgot.kicker': 'Mot de passe oublié',
      'forgot.title': 'Recevoir un lien',
      'forgot.lede': "Entre l'adresse e-mail de ton compte : tu recevras un lien pour choisir un nouveau mot de passe (valable 1 heure).",
      'forgot.submit': 'Envoyer le lien',
      'forgot.submitting': 'Envoi…',
      'forgot.sent': "Si un compte correspond à cette adresse, un e-mail avec le lien vient d'être envoyé. Pense à vérifier les spams.",
      'forgot.badEmail': 'Entre une adresse e-mail valide (ex. nom@exemple.com).',
      'forgot.back': 'Retour à la connexion',
      'reset.kicker': 'Nouveau mot de passe',
      'reset.title': 'Choisir un mot de passe',
      'reset.lede': 'Entre un nouveau mot de passe (6 caractères minimum) pour ton compte. Tes autres appareils seront déconnectés.',
      'reset.password': 'Nouveau mot de passe',
      'reset.submit': 'Changer le mot de passe',
      'reset.submitting': 'Enregistrement…',
      'reset.done': 'Mot de passe changé ! Connecte-toi avec le nouveau.',
      'reset.badLink': 'Lien invalide ou expiré. Demande un nouveau lien avec « Mot de passe oublié ».',
      'verify.ok': 'Adresse e-mail vérifiée ✓',
      'verify.bad': 'Lien de vérification invalide ou expiré.',
      'verify.pending': "Ton adresse e-mail n'est pas encore vérifiée. Ouvre le lien reçu par e-mail.",
      'verify.resend': "Renvoyer l'e-mail",
      'verify.resent': 'E-mail de vérification renvoyé.',
      'verify.sendFail': "Envoi impossible pour le moment (service e-mail non configuré ou indisponible).",
      'login.shortName': 'Entre ton nom de compte (3 caractères minimum).',
      'login.shortPass': 'Entre ton mot de passe (6 caractères minimum).',
      'login.bad': 'Nom ou mot de passe incorrect.',
      'login.failed': 'Connexion impossible pour le moment.',
      'login.offline': 'Serveur injoignable. Vérifie ta connexion puis réessaie.',
      'login.required': 'Connexion requise : reconnecte-toi pour continuer.',
      'err.generic': "La demande n'a pas abouti. Réessaie dans un instant.",
      'err.server': 'Le serveur du bot ne répond pas pour le moment. Réessaie dans quelques instants.',
      'err.network': 'Impossible de joindre le serveur. Vérifie ta connexion puis réessaie.',
      'err.badNumber': 'Numéro invalide : 8 à 15 chiffres, indicatif pays inclus (ex. 24206…).',
      'err.limit': "Limite atteinte : le bot gère déjà le nombre maximal d'appareils. Déconnecte un appareil avant d'en jumeler un autre.",
      'err.tooMany': 'Trop de tentatives. Réessaie dans quelques minutes.',
      'status.offline': 'Serveur injoignable',
      'status.unavailable': 'Serveur indisponible',
      'hero.kicker': 'Jumelage WhatsApp · Mob-X-Ultra',
      'hero.title': 'Ton WhatsApp en ligne, <span class="hl">en moins d\'une minute.</span>',
      'hero.lede': "Entre ton numéro, reçois un code à 8 caractères, saisis-le dans WhatsApp : le bot prend le relais et répond à toutes tes commandes.",
      'hero.channel': 'Suivre la chaîne WhatsApp',
      'hero.point1': "commandes prêtes à l'emploi",
      'hero.point2': 'catégories : média, IA, groupes…',
      'hero.point3': 'ton bot reste en ligne',
      'console.step': 'Étape 1 sur 3',
      'console.title': "Jumeler l'appareil",
      'state.idle': 'En ligne',
      'state.starting': 'Préparation…',
      'state.code': 'Code prêt',
      'state.connected': 'Connecté',
      'state.error': 'À réessayer',
      'form.label': 'Numéro WhatsApp à relier',
      'form.help': 'Indicatif pays inclus, sans « + ». Exemple : 242 06 123 4567 pour le Congo.',
      'form.submit': 'Recevoir le code',
      'form.busy': 'Envoi de la demande…',
      'form.fine': "Le code s'affiche ici. Tu le saisis dans WhatsApp, puis cet appareil est lié à Mob-X-Ultra.",
      'form.badNumber': "Entre un numéro complet avec l'indicatif pays (8 à 15 chiffres, sans le +).",
      'form.noNumber': 'Entre ton numéro pour demander un nouveau code.',
      'pending.title': 'WhatsApp prépare ton code…',
      'pending.help': "Ça prend quelques secondes. Reste sur cette page : le code s'affiche dès qu'il est prêt.",
      'code.label': 'Ton code de jumelage',
      'code.copy': 'Copier le code',
      'code.copied': 'Code copié',
      'code.none': "Aucun code à copier pour l'instant.",
      'code.copyFail': 'Copie impossible — sélectionne le code à la main.',
      'code.steps': '<li>Ouvre WhatsApp sur le téléphone à relier.</li><li>Va dans <b>Appareils liés</b>, puis <b>Lier un appareil</b>.</li><li>Choisis <b>Lier avec un numéro de téléphone</b> et saisis le code.</li>',
      'code.waiting': 'En attente de la validation sur le téléphone…',
      'code.new': 'Demander un nouveau code',
      'code.newIn': 'Nouveau code dans {n} s',
      'linked.toast': 'Appareil lié ✓',
      'linked.failed': 'Le jumelage a échoué. Réessaie dans un instant.',
      'linked.label': 'Appareil lié',
      'linked.title': 'Mob-X-Ultra est en ligne',
      'linked.hint': 'Tape <code>.menu</code> dans une discussion WhatsApp pour afficher le menu.',
      'linked.again': 'Jumeler un autre numéro',
      'ribbon.instant': 'Jumelage instantané',
      'ribbon.commands': '204 commandes',
      'footer.channel': 'Chaîne WhatsApp',
      'dialog.buy': '🛒 BUY FILE',
      'dialog.support': 'Support',
      'dialog.close': 'Fermer la fenêtre',
      'buy.text': 'Deux moyens simples pour nous contacter et recevoir ton fichier ou ton bot.',
      'buy.note': 'Réponse rapide, 7 jours sur 7.',
      'support.text': 'Une question, un souci de jumelage ou une commande qui bloque ? Écris-nous, on répond vite.',
      'chn.name': 'Chaîne WhatsApp',
      'chn.sub': 'Nouveautés et annonces',
    },
    en: {
      'doc.title': 'Mob-X-Ultra — WhatsApp pairing',
      'doc.desc': 'Link your WhatsApp to Mob-X-Ultra with an 8-character code.',
      'lang.label': 'Language',
      'nav.menuOpen': 'Open menu',
      'nav.menuClose': 'Close menu',
      'nav.home': 'Home',
      'nav.support': 'Support',
      'nav.chn': 'CHN',
      'nav.buy': 'BUY FILE',
      'nav.logout': 'Log out',
      'gate.kicker': 'Restricted access',
      'gate.title': 'Login',
      'gate.lede': 'Enter your account name (or email address) and password.',
      'gate.name': 'Account name or email',
      'gate.name2': 'Account name',
      'gate.namePh': 'your name or name@example.com',
      'gate.email': 'Email address',
      'gate.emailPh': 'name@example.com',
      'gate.forgot': 'Forgot password?',
      'gate.password': 'Password',
      'gate.submit': 'Log in',
      'gate.submitting': 'Logging in…',
      'gate.fine': 'No account yet? Tap “Create account”: an email and a password are all it takes.',
      'gate.create': 'Create account',
      'reg.kicker': 'New account',
      'reg.title': 'Create account',
      'reg.lede': 'Pick a name, an email address and a password (at least 6 characters). A welcome email and a verification link are sent to you.',
      'reg.confirm': 'Confirm password',
      'reg.submit': 'Create my account and enter',
      'reg.submitting': 'Creating account…',
      'reg.back': 'I already have an account — Log in',
      'reg.fine': 'Your password is stored hashed, never in plain text.',
      'reg.mismatch': 'The two passwords do not match.',
      'reg.badName': 'Invalid name: 3 to 24 characters (letters, digits, _ . -).',
      'reg.shortPass': 'Password too short: 6 characters minimum.',
      'reg.taken': 'This name is already taken. Pick another one or log in.',
      'reg.failed': 'Account creation is not possible right now.',
      'reg.badEmail': 'Enter a valid email address (e.g. name@example.com).',
      'reg.emailTaken': 'This email address is already in use. Log in or use “Forgot password”.',
      'reg.welcome': 'Account created! Welcome {name}',
      'forgot.kicker': 'Forgot password',
      'forgot.title': 'Get a link',
      'forgot.lede': "Enter your account's email address: you will receive a link to choose a new password (valid for 1 hour).",
      'forgot.submit': 'Send the link',
      'forgot.submitting': 'Sending…',
      'forgot.sent': 'If an account matches this address, an email with the link has just been sent. Check your spam folder.',
      'forgot.badEmail': 'Enter a valid email address (e.g. name@example.com).',
      'forgot.back': 'Back to login',
      'reset.kicker': 'New password',
      'reset.title': 'Choose a password',
      'reset.lede': 'Enter a new password (at least 6 characters) for your account. Your other devices will be logged out.',
      'reset.password': 'New password',
      'reset.submit': 'Change password',
      'reset.submitting': 'Saving…',
      'reset.done': 'Password changed! Log in with the new one.',
      'reset.badLink': 'Invalid or expired link. Request a new link with “Forgot password”.',
      'verify.ok': 'Email address verified ✓',
      'verify.bad': 'Invalid or expired verification link.',
      'verify.pending': 'Your email address is not verified yet. Open the link received by email.',
      'verify.resend': 'Resend email',
      'verify.resent': 'Verification email sent.',
      'verify.sendFail': 'Sending is not possible right now (email service not configured or unavailable).',
      'login.shortName': 'Enter your account name (at least 3 characters).',
      'login.shortPass': 'Enter your password (at least 6 characters).',
      'login.bad': 'Incorrect name or password.',
      'login.failed': 'Login is not possible right now.',
      'login.offline': 'Server unreachable. Check your connection and try again.',
      'login.required': 'Login required: log in again to continue.',
      'err.generic': 'The request did not go through. Try again in a moment.',
      'err.server': 'The bot server is not responding right now. Try again in a few moments.',
      'err.network': 'Cannot reach the server. Check your connection and try again.',
      'err.badNumber': 'Invalid number: 8 to 15 digits, country code included (e.g. 24206…).',
      'err.limit': 'Limit reached: the bot already handles the maximum number of devices. Unlink a device before linking another one.',
      'err.tooMany': 'Too many attempts. Try again in a few minutes.',
      'status.offline': 'Server unreachable',
      'status.unavailable': 'Server unavailable',
      'hero.kicker': 'WhatsApp pairing · Mob-X-Ultra',
      'hero.title': 'Your WhatsApp online, <span class="hl">in under a minute.</span>',
      'hero.lede': 'Enter your number, get an 8-character code, type it in WhatsApp: the bot takes over and answers all your commands.',
      'hero.channel': 'Follow the WhatsApp channel',
      'hero.point1': 'ready-to-use commands',
      'hero.point2': 'categories: media, AI, groups…',
      'hero.point3': 'your bot stays online',
      'console.step': 'Step 1 of 3',
      'console.title': 'Link your device',
      'state.idle': 'Online',
      'state.starting': 'Preparing…',
      'state.code': 'Code ready',
      'state.connected': 'Connected',
      'state.error': 'Try again',
      'form.label': 'WhatsApp number to link',
      'form.help': 'Country code included, no “+”. Example: 242 06 123 4567 for Congo.',
      'form.submit': 'Get the code',
      'form.busy': 'Sending request…',
      'form.fine': 'The code appears here. Type it in WhatsApp, then this device is linked to Mob-X-Ultra.',
      'form.badNumber': 'Enter the full number with the country code (8 to 15 digits, no +).',
      'form.noNumber': 'Enter your number to request a new code.',
      'pending.title': 'WhatsApp is preparing your code…',
      'pending.help': 'This takes a few seconds. Stay on this page: the code appears as soon as it is ready.',
      'code.label': 'Your pairing code',
      'code.copy': 'Copy code',
      'code.copied': 'Code copied',
      'code.none': 'No code to copy right now.',
      'code.copyFail': 'Copy failed — select the code by hand.',
      'code.steps': '<li>Open WhatsApp on the phone you want to link.</li><li>Go to <b>Linked devices</b>, then <b>Link a device</b>.</li><li>Choose <b>Link with phone number</b> and enter the code.</li>',
      'code.waiting': 'Waiting for confirmation on the phone…',
      'code.new': 'Request a new code',
      'code.newIn': 'New code in {n} s',
      'linked.toast': 'Device linked ✓',
      'linked.failed': 'Pairing failed. Try again in a moment.',
      'linked.label': 'Device linked',
      'linked.title': 'Mob-X-Ultra is online',
      'linked.hint': 'Type <code>.menu</code> in any WhatsApp chat to open the menu.',
      'linked.again': 'Link another number',
      'ribbon.instant': 'Instant pairing',
      'ribbon.commands': '204 commands',
      'footer.channel': 'WhatsApp channel',
      'dialog.buy': '🛒 BUY FILE',
      'dialog.support': 'Support',
      'dialog.close': 'Close window',
      'buy.text': 'Two simple ways to reach us and get your file or your bot.',
      'buy.note': 'Fast reply, 7 days a week.',
      'support.text': 'A question, a pairing issue or a command that fails? Write to us, we reply fast.',
      'chn.name': 'WhatsApp channel',
      'chn.sub': 'News and announcements',
    },
  };

  function normalizeLang(value) {
    return String(value || '').trim().toLowerCase().indexOf('en') === 0 ? 'en' : 'fr';
  }

  // Choix mémorisé (bouton FR/EN) ; sinon langue du navigateur (français par défaut).
  const initialLang = storageGet(localStorage, 'mx-lang');
  let lang = normalizeLang(initialLang || (navigator.language || 'fr'));

  function t(key, vars) {
    const dict = I18N[lang] || I18N.fr;
    let text = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : I18N.fr[key];
    if (text === undefined) text = key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
    }
    return text;
  }

  // Messages d'erreur du serveur (en français) traduits quand le site est en anglais.
  const SERVER_MESSAGES = [
    [/^Numéro invalide/i, 'err.badNumber'],
    [/^Limite atteinte/i, 'err.limit'],
    [/^Connexion requise/i, 'login.required'],
    [/^Trop de tentatives/i, 'err.tooMany'],
    [/^Ce nom est déjà pris/i, 'reg.taken'],
    [/^Nom invalide/i, 'reg.badName'],
    [/^Mot de passe trop court/i, 'reg.shortPass'],
    [/^Adresse e-mail invalide/i, 'reg.badEmail'],
    [/^Cette adresse e-mail est déjà utilisée/i, 'reg.emailTaken'],
    [/^Lien de vérification invalide/i, 'verify.bad'],
    [/^Lien de réinitialisation invalide/i, 'reset.badLink'],
  ];

  function serverError(text) {
    const message = errorText(text, '');
    if (lang === 'fr' || !message) return message || t('err.generic');
    for (const [pattern, key] of SERVER_MESSAGES) if (pattern.test(message)) return t(key);
    return message;
  }

  /* Applique la langue à toute la page (textes, placeholders, libellés, titre). */
  function applyLang(next, save) {
    lang = normalizeLang(next);
    if (save !== false) storageSet(localStorage, 'mx-lang', lang);
    document.documentElement.setAttribute('lang', lang);
    document.title = t('doc.title');
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('doc.desc'));
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
    for (const el of document.querySelectorAll('[data-i18n-ph]')) el.setAttribute('placeholder', t(el.dataset.i18nPh));
    for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
    for (const el of document.querySelectorAll('[data-i18n-title]')) el.setAttribute('title', t(el.dataset.i18nTitle));
    for (const btn of document.querySelectorAll('.lang-btn')) {
      btn.setAttribute('aria-pressed', btn.dataset.lang === lang ? 'true' : 'false');
    }
    // Libellés mis à jour par le script : on les réaffiche dans la nouvelle langue.
    if (navPanel && menuToggle) setMenu(!navPanel.hidden);
    if (pill && pillLabel) {
      const pillState = pill.dataset.state || 'idle';
      pillLabel.textContent = t(pillState === 'offline' ? 'status.offline' : `state.${pillState}`);
    }
    if (!busy && pairSubmitLabel) pairSubmitLabel.textContent = t('form.submit');
    if (!loginBusy && loginSubmitLabel) loginSubmitLabel.textContent = t('gate.submit');
    if (!registerBusy && registerSubmitLabel) registerSubmitLabel.textContent = t('reg.submit');
    if (!forgotBusy && forgotSubmitLabel) forgotSubmitLabel.textContent = t('forgot.submit');
    if (!resetBusy && resetSubmitLabel) resetSubmitLabel.textContent = t('reset.submit');
    if (gate && !gate.hidden) syncGateHeight();
    if (!newCodeBtn.disabled) newCodeBtn.textContent = t('code.new');
    if (dialog && dialog.open && dialogTitle) dialogTitle.textContent = t(dialogBuy.hidden ? 'dialog.support' : 'dialog.buy');
  }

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
  const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || '').trim());

  /* Retire un paramètre de l'adresse (ex. ?verify=… ou ?reset=…) sans recharger. */
  function clearUrlParam(key) {
    try {
      const u = new URL(window.location.href);
      if (!u.searchParams.has(key)) return;
      u.searchParams.delete(key);
      const query = u.searchParams.toString();
      window.history.replaceState({}, '', u.pathname + (query ? `?${query}` : '') + u.hash);
    } catch {
      /* navigateur sans history API : l'adresse reste telle quelle */
    }
  }

  /* Toute erreur affichée doit être un texte lisible : le serveur ou le proxy
     peut renvoyer une chaîne, un objet { message } ou { error }. Jamais
     « [object Object] » dans la console. */
  function errorText(value, fallback) {
    const text = t('err.generic');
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

  /* Lit un corps JSON ; renvoie null si la réponse n'est pas du JSON (page
     d'erreur du proxy, 404 texte de Vercel, 502…). */
  async function readJson(res) {
    try {
      const type = String(res.headers.get('content-type') || '');
      if (!type.includes('json')) return null;
      const data = await res.json();
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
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
    pairSubmitLabel.textContent = value ? t('form.busy') : t('form.submit');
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
    newCodeBtn.textContent = t('code.newIn', { n: left });
    cooldownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        newCodeBtn.disabled = false;
        newCodeBtn.textContent = t('code.new');
        return;
      }
      newCodeBtn.textContent = t('code.newIn', { n: left });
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
      toast(t('linked.toast'));
    } else if (attempt && attempt.state === 'error') {
      savedError = attempt.error ? serverError(attempt.error) : t('linked.failed');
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
    pillLabel.textContent = t(`state.${pillState}`);

    const next = viewFor(attempt);
    showView(next, currentView);
    if (next === 'code') updateCode(attempt?.code);
  }

  /* ── menu ☰ (Accueil, Support, CHN, BUY FILE, Déconnexion) ───────────── */

  function setMenu(open) {
    if (!navPanel || !menuToggle) return;
    navPanel.hidden = !open;
    menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuToggle.setAttribute('aria-label', open ? t('nav.menuClose') : t('nav.menuOpen'));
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

  function showForgotError(message) {
    if (!forgotError) return;
    const text = message ? errorText(message, '') : '';
    forgotError.textContent = text;
    forgotError.hidden = !text;
  }

  function showForgotOk(message) {
    if (!forgotOk) return;
    const text = String(message || '');
    forgotOk.textContent = text;
    forgotOk.hidden = !text;
  }

  function showResetError(message) {
    if (!resetError) return;
    const text = message ? errorText(message, '') : '';
    resetError.textContent = text;
    resetError.hidden = !text;
  }

  /* Face « Connexion » : trois panneaux — connexion, mot de passe oublié,
     nouveau mot de passe (lien ?reset=). Un seul visible à la fois. */
  function showLoginPane(which) {
    const mode = which === 'forgot' || which === 'reset' ? which : 'login';
    loginPaneMode = mode;
    if (loginPane) loginPane.hidden = mode !== 'login';
    if (gateForgot) gateForgot.hidden = mode !== 'forgot';
    if (gateReset) gateReset.hidden = mode !== 'reset';
    showLoginError('');
    showForgotError('');
    showResetError('');
    if (mode !== 'forgot') showForgotOk('');
    syncGateHeight();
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
    if (verifyBar) verifyBar.hidden = true;
    if (gate) gate.hidden = false;
    setGateMode('login');
    if (loginPaneMode !== 'login') showLoginPane('login');
    currentView = null;
    showLoginError(message || '');
    if (loginPassword) loginPassword.value = '';
    if (loginName && !loginName.value) loginName.focus({ preventScroll: true });
  }

  /* ── carte qui se retourne : « Connexion » ⇄ « Créer un compte » ──────── */

  function showRegisterError(message) {
    if (!registerError) return;
    const text = message ? errorText(message, '') : '';
    registerError.textContent = text;
    registerError.hidden = !text;
  }

  // La carte a deux faces de hauteurs différentes : on cale la hauteur du
  // conteneur sur la face visible pour que la page ne saute pas.
  function syncGateHeight() {
    if (!gateFlip) return;
    const face = gateMode === 'register' ? gateRegister : gateLogin;
    if (face) gateFlip.style.height = `${face.offsetHeight}px`;
  }

  function setGateMode(mode) {
    if (!gateFlip || !gateLogin || !gateRegister) return;
    gateMode = mode === 'register' ? 'register' : 'login';
    const flipped = gateMode === 'register';
    gateFlip.classList.toggle('is-flipped', flipped);
    gateLogin.classList.toggle('is-back', flipped);
    gateRegister.classList.toggle('is-back', !flipped);
    gateLogin.setAttribute('aria-hidden', flipped ? 'true' : 'false');
    gateRegister.setAttribute('aria-hidden', flipped ? 'false' : 'true');
    if (flipped) gateRegister.removeAttribute('inert');
    else gateRegister.setAttribute('inert', '');
    showLoginError('');
    showRegisterError('');
    syncGateHeight();
  }

  /* Bandeau « e-mail pas encore vérifié » : visible seulement pour un compte
     qui a une adresse e-mail et ne l'a pas encore confirmée. */
  function refreshVerifyBar() {
    if (!verifyBar) return;
    verifyBar.hidden = !(user && user.email && !user.emailVerified);
  }

  function showApp(nextUser) {
    const info = nextUser || {};
    const name = info.name ? String(info.name) : '';
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
    if (who) who.hidden = !name;
    if (whoName) whoName.textContent = name;
    if (menuToggle) menuToggle.hidden = false;
    refreshVerifyBar();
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
        showLoginError(t('login.shortName'));
        loginName.focus();
        return;
      }
      if (password.length < 6) {
        showLoginError(t('login.shortPass'));
        loginPassword.focus();
        return;
      }
      loginBusy = true;
      loginSubmit.disabled = true;
      loginSubmitLabel.textContent = t('gate.submitting');
      showLoginError('');
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ name, password }),
        });
        // Réponse non JSON (proxy absent, passerelle en panne…) : data vaut null.
        const data = await readJson(res);
        if (!res.ok || !data || !data.ok) {
          showLoginError(
            res.status === 401
              ? t('login.bad')
              : data
                ? errorText(data.error, t('login.failed'))
                : res.status >= 500 || res.status === 404
                  ? t('err.server')
                  : t('login.failed'),
          );
          loginPassword.select();
          return;
        }
        loginPassword.value = '';
        showApp(data.user);
      } catch {
        showLoginError(t('login.offline'));
      } finally {
        loginBusy = false;
        loginSubmit.disabled = false;
        loginSubmitLabel.textContent = t('gate.submit');
      }
    });
  }

  let gateMode = 'login';
  let loginPaneMode = 'login';
  let registerBusy = false;
  let forgotBusy = false;
  let resetBusy = false;
  let resetToken = '';

  if (showRegisterBtn) {
    showRegisterBtn.addEventListener('click', () => {
      if (gateMode === 'register') return;
      registerPassword.value = '';
      registerConfirm.value = '';
      if (loginPaneMode !== 'login') showLoginPane('login');
      setGateMode('register');
      if (registerName) {
        registerName.value = String(loginName.value || '').trim() || registerName.value;
        registerName.focus({ preventScroll: true });
      }
    });
  }

  if (showLoginBtn) {
    showLoginBtn.addEventListener('click', () => {
      if (gateMode === 'login') return;
      setGateMode('login');
      if (loginName) loginName.focus({ preventScroll: true });
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (registerBusy) return;
      const name = String(registerName.value || '').trim();
      const email = String((registerEmail && registerEmail.value) || '').trim();
      const password = String(registerPassword.value || '');
      const confirm = String(registerConfirm.value || '');
      if (name.length < 3) {
        showRegisterError(t('login.shortName'));
        registerName.focus();
        return;
      }
      if (!isEmail(email)) {
        showRegisterError(t('reg.badEmail'));
        if (registerEmail) registerEmail.focus();
        return;
      }
      if (password.length < 6) {
        showRegisterError(t('login.shortPass'));
        registerPassword.focus();
        return;
      }
      if (password !== confirm) {
        showRegisterError(t('reg.mismatch'));
        registerConfirm.focus();
        registerConfirm.select();
        return;
      }
      registerBusy = true;
      registerSubmit.disabled = true;
      registerSubmitLabel.textContent = t('reg.submitting');
      showRegisterError('');
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ name, email, password }),
        });
        const data = await readJson(res);
        if (!res.ok || !data || !data.ok) {
          const emailTaken = res.status === 409 && data && data.code === 'emailTaken';
          showRegisterError(
            res.status === 409
              ? emailTaken
                ? t('reg.emailTaken')
                : t('reg.taken')
              : res.status === 401
                ? t('reg.failed')
                : data && data.error
                  ? serverError(data.error)
                  : res.status >= 500 || res.status === 404
                    ? t('err.server')
                    : t('reg.failed'),
          );
          if (res.status === 409 && emailTaken && registerEmail) {
            registerEmail.focus();
            registerEmail.select();
          } else if (res.status === 409) {
            registerName.focus();
            registerName.select();
          }
          return;
        }
        // Compte créé et connecté : on entre directement dans l'application
        // (jumelage WhatsApp, chaîne, BUY FILE, menu ☰…).
        registerPassword.value = '';
        registerConfirm.value = '';
        if (registerEmail) registerEmail.value = '';
        loginPassword.value = '';
        showApp(data.user);
        toast(t('reg.welcome', { name: (data.user && data.user.name) || name }));
      } catch {
        showRegisterError(t('login.offline'));
      } finally {
        registerBusy = false;
        registerSubmit.disabled = false;
        registerSubmitLabel.textContent = t('reg.submit');
      }
    });
  }

  /* ── mot de passe oublié + nouveau mot de passe (liens e-mail) ────────── */

  if (forgotLink) {
    forgotLink.addEventListener('click', () => {
      if (forgotEmail) {
        const typed = String(loginName.value || '').trim();
        forgotEmail.value = typed.includes('@') ? typed : '';
      }
      showLoginPane('forgot');
      if (forgotEmail) forgotEmail.focus({ preventScroll: true });
    });
  }

  if (forgotBack) {
    forgotBack.addEventListener('click', () => {
      showLoginPane('login');
      if (loginName) loginName.focus({ preventScroll: true });
    });
  }

  if (resetBack) {
    resetBack.addEventListener('click', () => {
      resetToken = '';
      clearUrlParam('reset');
      showLoginPane('login');
      if (loginName) loginName.focus({ preventScroll: true });
    });
  }

  if (forgotForm) {
    forgotForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (forgotBusy) return;
      const email = String(forgotEmail.value || '').trim();
      if (!isEmail(email)) {
        showForgotError(t('forgot.badEmail'));
        forgotEmail.focus();
        return;
      }
      forgotBusy = true;
      forgotSubmit.disabled = true;
      forgotSubmitLabel.textContent = t('forgot.submitting');
      showForgotError('');
      showForgotOk('');
      try {
        const res = await fetch('/api/auth/forgot', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await readJson(res);
        if (res.status === 429) {
          showForgotError(t('err.tooMany'));
          return;
        }
        if (res.status === 400 && data && data.code === 'emailInvalid') {
          showForgotError(t('forgot.badEmail'));
          forgotEmail.focus();
          return;
        }
        if (!res.ok || !data || !data.ok) {
          showForgotError(
            data && data.error
              ? serverError(data.error)
              : res.status >= 500 || res.status === 404
                ? t('err.server')
                : t('err.generic'),
          );
          return;
        }
        // Même réponse que le compte existe ou non.
        showForgotOk(t('forgot.sent'));
      } catch {
        showForgotError(t('login.offline'));
      } finally {
        forgotBusy = false;
        forgotSubmit.disabled = false;
        forgotSubmitLabel.textContent = t('forgot.submit');
      }
    });
  }

  if (resetForm) {
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (resetBusy) return;
      const password = String(resetPassword.value || '');
      const confirm = String(resetConfirm.value || '');
      if (password.length < 6) {
        showResetError(t('login.shortPass'));
        resetPassword.focus();
        return;
      }
      if (password !== confirm) {
        showResetError(t('reg.mismatch'));
        resetConfirm.focus();
        resetConfirm.select();
        return;
      }
      if (!resetToken) {
        showResetError(t('reset.badLink'));
        return;
      }
      resetBusy = true;
      resetSubmit.disabled = true;
      resetSubmitLabel.textContent = t('reset.submitting');
      showResetError('');
      try {
        const res = await fetch('/api/auth/reset', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ token: resetToken, password }),
        });
        const data = await readJson(res);
        if (!res.ok || !data || !data.ok) {
          const badLink = res.status === 400 && data && data.code === 'invalid';
          showResetError(
            badLink
              ? t('reset.badLink')
              : data && data.error
                ? serverError(data.error)
                : res.status >= 500 || res.status === 404
                  ? t('err.server')
                  : t('err.generic'),
          );
          return;
        }
        resetPassword.value = '';
        resetConfirm.value = '';
        resetToken = '';
        clearUrlParam('reset');
        user = null;
        showGate();
        if (data.user && data.user.name && loginName && !loginName.value) loginName.value = data.user.name;
        toast(t('reset.done'));
      } catch {
        showResetError(t('login.offline'));
      } finally {
        resetBusy = false;
        resetSubmit.disabled = false;
        resetSubmitLabel.textContent = t('reset.submit');
      }
    });
  }

  if (verifyResend) {
    verifyResend.addEventListener('click', async () => {
      verifyResend.disabled = true;
      try {
        const res = await fetch('/api/auth/resend-verification', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: '{}',
        });
        const data = await readJson(res);
        if (res.status === 401) {
          user = null;
          showGate(t('login.required'));
          return;
        }
        if (res.ok && data && data.ok) {
          toast(data.sent ? t('verify.resent') : t('verify.sendFail'));
        } else if (data && data.code === 'verified') {
          if (user) user.emailVerified = true;
          refreshVerifyBar();
          toast(t('verify.ok'));
        } else {
          toast(data && data.error ? serverError(data.error) : t('verify.sendFail'));
        }
      } catch {
        toast(t('err.network'));
      } finally {
        verifyResend.disabled = false;
      }
    });
  }

  window.addEventListener('resize', syncGateHeight);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncGateHeight).catch(() => {});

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
      if (verifyBar) verifyBar.hidden = true;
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
            refreshVerifyBar();
          }
          render(data.status);
        }
      } else {
        pill.dataset.state = 'offline';
        pillLabel.textContent = t('status.unavailable');
      }
    } catch {
      pill.dataset.state = 'offline';
      pillLabel.textContent = t('status.offline');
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
      const data = await readJson(res);
      if (res.status === 401) {
        setBusy(false);
        user = null;
        showGate(t('login.required'));
        return;
      }
      if (!res.ok || !data || !data.ok) {
        failPair(data ? serverError(data.error) : res.status >= 500 || res.status === 404 ? t('err.server') : '');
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
      failPair(t('err.network'));
    } finally {
      setBusy(false);
      schedule(800);
    }
  }

  pairForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const digits = digitsOf(numberInput.value);
    if (digits.length < 8 || digits.length > 15) {
      showFormError(t('form.badNumber'));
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
      showFormError(t('form.noNumber'));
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
      toast(t('code.none'));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast(t('code.copied'));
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
    toast(ok ? t('code.copied') : t('code.copyFail'));
  }

  copyBtn.addEventListener('click', copyCode);

  /* ── fenêtres BUY FILE et Support ─────────────────────────────────────── */

  const dialog = $('dialog');
  const dialogTitle = $('dialog-title');
  const dialogBuy = $('dialog-buy');
  const dialogSupport = $('dialog-support');
  const dialogClose = $('dialog-close');
  function openDialog(kind) {
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const key = kind === 'support' ? 'support' : 'buy';
    dialogTitle.textContent = t(`dialog.${key}`);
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

  /* ── bouton FR / EN : le choix est mémorisé dans le navigateur ────────── */

  for (const btn of document.querySelectorAll('.lang-btn')) {
    btn.addEventListener('click', () => {
      const next = normalizeLang(btn.dataset.lang);
      if (next === lang) return;
      // Les messages affichés étaient dans l'ancienne langue : on les efface.
      savedError = '';
      if (errBanner) errBanner.hidden = true;
      showFormError('');
      showLoginError('');
      showRegisterError('');
      showForgotError('');
      showForgotOk('');
      showResetError('');
      applyLang(next);
    });
  }

  /* ── démarrage : connexion obligatoire avant tout contenu ─────────────── */

  async function start() {
    numberInput.value = localNumber;
    let verifyParam = '';
    let resetParam = '';
    try {
      const params = new URLSearchParams(window.location.search);
      verifyParam = String(params.get('verify') || '');
      resetParam = String(params.get('reset') || '');
    } catch {
      /* adresse illisible : démarrage normal */
    }

    // Lien « vérifier mon adresse e-mail » reçu par e-mail.
    let verifyMessage = '';
    let verifyOk = false;
    if (verifyParam && !resetParam) {
      clearUrlParam('verify');
      try {
        const res = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ token: verifyParam }),
        });
        const data = await readJson(res);
        verifyOk = Boolean(res.ok && data && data.ok);
        verifyMessage = verifyOk ? t('verify.ok') : t('verify.bad');
      } catch {
        verifyMessage = t('err.network');
      }
    }

    if (resetParam) resetToken = resetParam;

    try {
      const res = await fetch('/api/auth/me', { headers: { accept: 'application/json' }, cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      authChecked = true;
      if (res.ok && data && data.ok && data.user && !resetParam) {
        user = data.user;
        if (verifyParam) {
          if (verifyOk) user.emailVerified = true;
          showApp(user);
          if (verifyMessage) toast(verifyMessage);
          return;
        }
        showApp(user);
        return;
      }
    } catch {
      authChecked = true;
    }
    showGate();
    if (resetParam) {
      // Lien « choisir un nouveau mot de passe » : panneau dédié de la carte.
      showLoginPane('reset');
      if (resetPassword) resetPassword.focus({ preventScroll: true });
      return;
    }
    if (verifyMessage) toast(verifyMessage);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !authChecked) return;
    if (user && !app.hidden && currentView !== null) {
      clearTimeout(pollTimer);
      poll();
    }
  });

  applyLang(lang, false);
  start();
})();
