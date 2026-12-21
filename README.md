# Mob-X-Ultra

Bot WhatsApp **Mob-X-Ultra v2.0** : **un seul menu** (`.menu`) qui liste **294 commandes** en
13 blocs (Système, Privacy, Chat, Media, Audio, Converter, Logo, Groupe, AI, Personal, Game,
Adver, Compliment), une photo de menu puis les boutons **🌐 CONNECT** (site de jumelage Vercel)
et **👨‍💻 DEV** (WhatsApp 242053323191), avec jusqu'à **100 numéros liés** sur le même serveur.
Le menu s'adapte : `> ▸ Owner : natsu`, `Runtime`, `Version : 2.0`.

**Dev : Alva Dev 🇨🇬** · Congo • Brazzaville

---

## Ce que contient le bot

- **294 commandes** rangées en 13 blocs (dont **Audio** : 21 effets ffmpeg, **Converter** : 29
  conversions stickers/images, **Logo** : 41 logos à partir d'un texte) — toutes visibles dans `.menu`.
- **Menu photo** : `.menu` envoie l'image `assets/menu.jpg` avec le menu en légende ; `.menu2`
  (alias `book`, `livre`) envoie le même menu en **carrousel** (jusqu'à 10 cartes courtes de
  même hauteur, photo du bot + commandes) que l'on fait glisser de gauche à droite avec le
  doigt. Chaque carte reste sous la limite de WhatsApp pour ne jamais afficher « Voir plus »
  ni d'espace vide. Chaque carte ne contient ni bouton ni signature ; le champ
  `nativeFlowMessage` vide doit rester présent (sans lui WhatsApp ignore le carrousel).
- **`.tagall`** : photo du bot + légende encadrée (`╭──✿` / `│ ✦ TAG ALL ✦` / `╰──✿`, puis
  `❖ message`, `❖ 1. @numéro`, … et `🍃`), tous les membres mentionnés — accessible à tous.
- **Jumelage par code** : un site web intégré (`/`) permet de saisir un numéro, de recevoir un
  code à 8 caractères et de suivre l'état de sa propre tentative en direct. Le site est
  volontairement minimal : il n'affiche ni liste d'appareils, ni numéro, ni informations sur
  les autres sessions ; chacun connecte son numéro et c'est tout.
- **Jumelage par Telegram (facultatif)** : avec `TELEGRAM_BOT_TOKEN`, on peut aussi écrire
  `/pair <numéro>` en privé au bot Telegram pour recevoir le code et suivre la connexion.
- **Jusqu'à 100 sessions** : chaque numéro lié a sa propre session (réglages, groupes,
  propriétaires, rapports) et son dossier `data/sessions/<numéro>/`. Sur le site, le bouton
  « Jumeler un autre numéro » relance simplement le formulaire.
- **Site blanc à lignes floutées** : fond blanc avec de fines lignes noires légères et floutées
  (`body::before`, fixes derrière le contenu), logo « **Mob-X-Ultra** » en bleu et noir
  (« Mob » et « Ultra » noirs, « -X- » bleu dégradé), barre du haut avec ☰ (Accueil, Support,
  CHN, 🛒 BUY FILE, Déconnexion), pastille verte « En ligne », BUY FILE tout en bas juste après
  la zone de jumelage (fenêtre avec les deux contacts : Telegram `t.me/Natsu_or_Dentsu` et
  WhatsApp `+242 05 332 3191`) et pied de page « made with ❤️ By Alva'sDev 🇨🇬 ».
- **Chaîne et groupe** : la chaîne Mob-X-Ultra s'ouvre par un **bouton rond flottant vert**
  en bas à droite (vrai logo WhatsApp, lien dans un nouvel onglet, visible une fois connecté) ;
  à chaque connexion, le bot suit automatiquement les 2 chaînes officielles et rejoint le
  groupe officiel (une seule fois par session, voir plus bas).
- **Message de bienvenue** envoyé au propriétaire à la connexion (texte seul : état, bot,
  propriétaire, préfixe, mode, nombre de commandes).
- **Accès aux commandes** : hors commandes `Group`, tout est réservé au propriétaire et répond
  « ❌  𝗢𝘄𝗻𝗲𝗿 𝗢𝗻𝗹𝘆  𝗕𝗴 » ; seules les commandes publiques restent ouvertes à tous : `.menu`,
  `.menu2`, `.help`, `.ping`, `.runtime`, `.uptime`, `.botinfo`, `.infobot`, `.list`, `.owner`,
  `.pair`/`.connect`, `.bugreport`.
- **Permissions de groupe** : la plupart des commandes de groupe (`.tagall`, `.del`, `.grouplink`,
  `.purge`, `.groupstatus`, interrupteurs…) marchent sans être admin. Celles qui exigent vraiment
  l'admin (`.add`, `.kick`, `.promote`, `.demote`, `.close`, `.open`, `.mute`, `.unmute`,
  `.resetlink`, `.approuveall`, `.rejecteall`, `.kickall`, `.kickall2`) répondent
  « ✗ First Ask Access Admin » (traduit : « ✗ Demande d'abord l'accès admin » avec `.lang fr`).
  **Le propriétaire (numéro jumelé) peut tout faire** dans le groupe sans y être admin.
- **Stabilité** : une session jumelée se reconnecte toujours seule (même si la coupure arrive
  pendant `starting`/`code`) ; un chien de garde (watchdog, 30 s) relance la session si elle
  n'est plus connectée. Seuls `/stopbot` (pause) et une déconnexion `loggedOut` (401) arrêtent
  la reconnexion.
- **Anti-lien** par groupe (`.antilink on`), mode `public` ou `self` (owner uniquement),
  préfixe et nom du bot modifiables.
- **Rapports de bug** enregistrés (`.bugreport`) et transmis au propriétaire.
- **Journaux** accessibles avec `.logs`, diagnostic avec `.debug`, `.sysinfo`, `.ping`.
- Données rangées dans `data/` (réglages, groupes, propriétaires, rapports, session WhatsApp).

## Les commandes (v2.0 — 294 commandes, un seul menu)

### 📜 Menu général

| Commande | Rôle |
| --- | --- |
| `.menu` | Affiche le menu principal (photo + légende + boutons `🌐 CONNECT` et `👨‍💻 DEV`). Alias : `start`, `aide` |
| `.menu2` | Menu en carrousel : jusqu'à 10 cartes courtes de même hauteur à faire glisser manuellement de gauche à droite (photo du bot + commandes encadrées, sans « Voir plus » ni espace vide), sans bouton ni signature sur les cartes. Alias : `book`, `livre` |

### 🅾️ OWNER MENU — 6 commandes (propriétaire)

| Commande | Rôle |
| --- | --- |
| `.ownermenu` | Affiche le sous-menu OWNER |
| `.mode self\|public` | Réserve le bot au propriétaire (`self`) ou l'ouvre à tous (`public`) |
| `.prefix <symbole>` | Change le préfixe des commandes |
| `.setname <nom>` | Change le nom du bot dans le menu |
| `.restart` | Redémarre la session WhatsApp sans couper le serveur |
| `.logout` | Déconnecte l'appareil et supprime la session (nouveau jumelage requis) |

### 👥 GROUP MENU — 8 commandes (groupe)

| Commande | Rôle | Qui ? |
| --- | --- | --- |
| `.groupmenu` | Affiche le sous-menu GROUP | tous |
| `.tagall [message]` | Photo du bot + légende `✦ TAG ALL ✦`, `❖ 1. @membre`… `🍃`, tous mentionnés | tous |
| `.kick @membre` | Expulse un membre (mention, réponse ou numéro) | admin + bot admin |
| `.add <numéro>` | Ajoute un numéro au groupe | admin + bot admin |
| `.promote @membre` | Promeut administrateur | admin + bot admin |
| `.demote @membre` | Retire les droits d'administrateur | admin + bot admin |
| `.antilink on\|off` | Supprime les liens des non-admins | admin + bot admin |
| `.groupinfo` | Nom, description, admins, membres, date de création | tous |

### 🧰 TOOL MENU — 9 commandes (outils)

| Commande | Rôle |
| --- | --- |
| `.toolmenu` | Affiche le sous-menu TOOL |
| `.sticker` | Transforme une image (envoyée ou citée) en sticker WebP |
| `.toimg` | Convertit un sticker cité en image PNG |
| `.vv` | Ouvre une vue unique (répondre au message « vu une seule fois ») |
| `.calc <expression>` | Calculatrice (`+ - * / % ^` et parenthèses), sans `eval` |
| `.qr <texte>` | Génère un QR code en image |
| `.fetch <url>` | Vérifie une URL : statut, type, taille, début du contenu |
| `.vcard Nom \| numéro` | Crée une carte de contact |
| `.readmore titre \| texte` | Envoie un texte avec « Lire plus » |

### 🐞 BUG MENU — 6 commandes (diagnostic)

| Commande | Rôle |
| --- | --- |
| `.bugmenu` | Affiche le sous-menu BUG |
| `.bugreport <description>` | Enregistre un ticket et prévient le propriétaire |
| `.debug` | État technique : connexion, session, mémoire, version, mode |
| `.sysinfo` | Informations système du serveur (OS, CPU, RAM, uptime) |
| `.logs [nombre]` | Derniers journaux du bot |
| `.ping` | Mesure la latence |

> Les alias courants fonctionnent : `owner`, `gmenu`, `tmenu`, `bmenu`, `s` (sticker), `math`,
> `qrcode`, `viewonce`, `contact`, `more`, `report`, `diag`, `log`, `latence`…

## Déployer sur Railway

1. Sur Railway : **New Project → Deploy from GitHub repo** → choisis `alva-natsu242/Mob-X-Ultra`.
   Railway lit `railway.json` (commande `node index.js`, santé `/healthz`).
2. **Variables** (onglet *Variables*) — toutes facultatives :

   | Variable | Exemple | Utilité |
   | --- | --- | --- |
   | `OWNER_NUMBER` | `242060000000` | Ton numéro (indicatif inclus). Si vide, le numéro qui jumelle devient propriétaire. |
   | `BOT_NAME` | `Mob-X-Ultra` | Nom affiché dans le menu |
   | `PREFIX` | `.` | Préfixe par défaut |
   | `WHATSAPP_NUMBER` | `242060000000` | Jumelage automatique au démarrage (sinon via le site) |
   | `PUBLIC_URL` | `https://…up.railway.app` | Adresse affichée dans les journaux |
   | `EXTRA_PORTS` | `8080,2420` | Ports d'écoute en plus de `PORT` (8080 et 2420 par défaut) |
   | `MAX_SESSIONS` | `100` | Nombre maximal de numéros liés simultanément (100 par défaut) |
   | `TELEGRAM_BOT_TOKEN` | `123456:ABC…` | Jeton BotFather : active le jumelage par Telegram (`/pair`) |
   | `TELEGRAM_BOT_URL` | `https://t.me/MonBot` | Lien du bot Telegram affiché dans les journaux (déduit de `getMe` sinon) |
   | `TELEGRAM_ADMIN_IDS` | `8316170511,6405611529` | Ids Telegram admins (défaut : les deux comptes propriétaires) |
   | `TELEGRAM_DEV_URL` | `https://t.me/Natsu_or_Dentsu` | Compte développeur (`/writedev`, bouton BUY FILE) |
   | `TELEGRAM_DEV_CHAT_ID` | `123456789` | Salon qui reçoit `/writedev` et `/xbug` si aucun admin n'est listé |
   | `TELEGRAM_CHANNEL_URL` | `https://t.me/DPLOIEMENT_DUN_BOT2` | Chaîne Telegram (bouton « CHN » en bas du menu `/start`) |
   | `TELEGRAM_REQUIRED_CHANNELS` | `GROUP=@NATSUorDENTS,CHAINE¹=@DPLOIEMENT_DUN_BOT2,CHAÎNE²=@NatsuetDentsu` | Chaînes à rejoindre avant d'utiliser le bot (contrôle `getChatMember` ; le bot doit être admin ; vide = désactivé) |
   | `BUY_WHATSAPP_URL` | `https://wa.me/242053323191` | Contact WhatsApp du bouton « 🛒 BUY FILE » (site et bot Telegram) |
   | `SITE_ACCOUNTS` | `natsu:motdepasse,client:autre` | Comptes du site créés au démarrage s'ils n'existent pas (nom + mot de passe, sans e-mail) |
   | `PAIR_URL` | `https://mob-x-ultra.vercel.app` | Adresse du site de jumelage, utilisée par le bouton « 🌐 CONNECT » du bot WhatsApp |
   | `DEV_WHATSAPP_URL` | `https://wa.me/242053323191` | Lien du bouton « 👨‍💻 DEV » du menu WhatsApp |
   | `AUTO_JOIN_CHANNELS` | `120363…@newsletter,…` | Chaînes suivies à la connexion (vide = désactivé ; défaut : les 2 chaînes officielles) |
   | `AUTO_JOIN_GROUP` | `https://chat.whatsapp.com/…` | Groupe rejoint à la connexion, lien ou code (vide = désactivé ; défaut : groupe officiel) |
   | `DAVIDCYRIL_API_KEY` | `ta-clé` | Clé de l'API davidcyril pour les téléchargements (en-tête `X-API-Key`). À mettre seulement dans les variables de l'hébergeur, jamais dans le code |
   | `COBALT_API_URL` | `https://api.cobalt.tools` | Instance cobalt de repli quand davidcyril et drextrash échouent (vide = repli désactivé) |
   | `COBALT_API_KEY` | `jeton` | Jeton de l'instance cobalt (en-tête `Authorization: Api-Key …`), si elle en demande un |

   > **Port** : idéalement, ne fixe pas `PORT` toi-même sur Railway. Railway fournit
   > `PORT` et y fait pointer ton domaine. Par défaut, le bot écoute sur `PORT`, sur 8080
   > et sur 2420 : le site répond donc aussi quand le domaine public est réglé sur 8080
   > (*Settings → Networking → Public Networking*, port cible) ou sur 2420. Une erreur
   > **502 « Application failed to respond »** signifie que le domaine pointe vers un port
   > où rien n'écoute : mets ce port cible dans `EXTRA_PORTS` (séparés par des virgules)
   > ou remets le port cible sur la valeur de `PORT`.

3. **Volume (recommandé)** : ajoute un volume monté sur `/app/data`. Sans volume, la session
   WhatsApp est perdue à chaque redéploiement et il faut se rejumeler.
4. **Settings → Networking → Generate Domain** : ouvre l'adresse obtenue, saisis le numéro du
   bot, puis recopie le code à 8 caractères dans WhatsApp
   (*Appareils liés → Lier un appareil → Lier avec un numéro de téléphone*).

`/healthz` répond `{ "ok": true, "connected": true, "sessions": { "sessions": 1, "connected": 1, "max": 100 }, … }`.

> **404 `Application not found`** sur `https://…up.railway.app` (réponse JSON de Railway) :
> le domaine n'est rattaché à aucun service actif (service supprimé, domaine d'un ancien
> service, ou aucun domaine généré). Ouvre le projet → le service → *Settings → Networking →
> Public Networking* et clique sur **Generate Domain** (ou copie le domaine existant), puis
> teste `https://<domaine>/healthz`. Si le déploiement est en échec, regarde ses logs
> (*Deployments → View Logs*) avant de générer le domaine.

## Site sur Cloudflare Pages (ou Vercel)

Le bot doit tourner sur Railway (connexion WhatsApp permanente, comptes, envoi des e-mails) ;
Cloudflare Pages (ou Vercel) ne sert que la page de jumelage et relaie les appels à Railway.

### Cloudflare Pages — site + API

Le dossier publié est `src/web/public` et il contient `_worker.js` : ce fichier Cloudflare
sert les pages (`index.html`, `app.js`, `style.css`) et relaie uniquement `/api/*` et
`/healthz` vers Railway (adresse par défaut `https://mob-x-ultra-production.up.railway.app`,
modifiable avec la variable **`API_ORIGIN`** dans *Settings → Variables and Secrets* du
projet Pages). Le cookie de session (`mx_auth`) et l'adresse du visiteur (limitation par IP)
sont transmis au backend, et les liens des e-mails (`/?verify=…`, `/?reset=…`) retombent sur
le site Pages.

Sur Cloudflare Pages : **Create a project → Connect to Git** → dépôt `alva-natsu242/Mob-X-Ultra`,
branche `main`, **Build output directory** = `src/web/public`, **Build command** vide →
chaque push sur `main` redéploie le site. Renseigne ensuite sur **Railway** (pas sur Pages)
les variables d'e-mails ci-dessous, puis **Redeploy** le service Railway.
Vérification rapide : `https://<projet>.pages.dev/api/auth/me` doit répondre
`{"ok":true,"user":null}`. Si le bot Railway change de domaine, mets à jour `API_ORIGIN`
sur Pages (et `vercel.json` pour Vercel).

### E-mails automatiques (bienvenue, vérification, mot de passe oublié)

Les e-mails partent du serveur **Railway** (`src/mailer.js`, appels HTTPS avec `fetch`,
aucune dépendance). Variables à mettre dans **Railway → Variables** (jamais dans le dépôt) :

| Variable | Rôle |
| --- | --- |
| `RESEND_API_KEY` | clé API Resend (prioritaire) — [resend.com](https://resend.com) → API Keys |
| `BREVO_API_KEY` | clé API Brevo (repli si Resend absent) — brevo.com → SMTP & API → API Keys |
| `MAIL_FROM` | expéditeur vérifié chez le fournisseur, ex. `Mob-X-Ultra <no-reply@mondomaine.com>` |
| `SITE_URL` | adresse publique du site (Pages), utilisée dans les liens des e-mails |

- À la création d'un compte, deux e-mails partent automatiquement : le **bienvenue**
  (objet `🎉 Bienvenue sur Mob-X-Ultra !`, texte « Félicitations ! 🥳 … L'équipe
  Mob-X-Ultra. ») puis la **vérification de l'adresse** (lien valable 24 h).
- **Mot de passe oublié** : lien de réinitialisation valable 1 h, qui déconnecte toutes les
  sessions du compte.
- Sans clé configurée, aucun e-mail n'est envoyé (journal : « e-mail non envoyé : aucun
  fournisseur configuré ») ; le site reste pleinement utilisable et l'inscription répond
  `mail: { welcome: false, verify: false }`.
- Avec Resend en mode test (sans domaine vérifié), seul l'envoi vers ta propre adresse
  fonctionne : utilise `onboarding@resend.dev` comme `MAIL_FROM` pour les essais, puis
  vérifie ton domaine pour écrire à n'importe quelle adresse. Brevo demande aussi un
  expéditeur validé.

### Vercel (optionnel)

`vercel.json` (à la racine du dépôt) fait cela :

- il publie `src/web/public` (la page du site) ;
- il relaie `/api/*` et `/healthz` vers l'adresse Railway du bot, écrite **en dur** dans
  `vercel.json` : `https://mob-x-ultra-production.up.railway.app` (aucune variable
  d'environnement à créer sur Vercel — l'ancienne `${BACKEND_URL}` n'était pas remplacée et
  Vercel répondait 404 sur `/api/*`).

Sur Vercel : **Add New → Project** → importe `alva-natsu242/Mob-X-Ultra` (ou **Redeploy** si le
projet existe déjà) → `https://<projet>.vercel.app` affiche le site et se connecte au bot.
Si le bot Railway change de domaine, remplace l'adresse dans `vercel.json` puis redéploie.
Vérification rapide : `https://<projet>.vercel.app/api/auth/me` doit répondre
`{"ok":true,"user":null}` (et non un texte `NOT_FOUND`).

Le site existe en **français et en anglais** : le bouton **FR / EN** en haut à droite change
tous les textes (y compris les messages d'erreur) et mémorise le choix dans le navigateur ;
par défaut, la langue du navigateur est utilisée (français sinon).

## Connexion (site) — le bot Telegram reste ouvert

Tout le contenu du site est derrière une connexion **nom (ou e-mail) + mot de passe** (aucun
compte Google). Sans cookie de session valide, `/api/status` et `/api/pair` répondent `401`
et la page n'affiche que l'écran de connexion.

- **Créer un compte** : sur l'écran de connexion, le bouton **« Créer un compte »**
  (« Create account » en anglais) retourne la carte et ouvre le formulaire d'inscription
  (**nom** 3–24 caractères : lettres, chiffres, `_ . -` ; **adresse e-mail** ; **mot de passe**
  6 caractères minimum + confirmation). Le compte est créé par `POST /api/auth/register`
  (`{ name, email, password }`), la session s'ouvre tout de suite et l'utilisateur entre
  directement dans l'application (jumelage WhatsApp, chaîne, BUY FILE, menu ☰…).
  Deux e-mails partent automatiquement : le **bienvenue** et la **vérification**. Un nom déjà
  pris répond 409 « Ce nom est déjà pris. » (`code: taken`), une adresse déjà utilisée 409
  « Cette adresse e-mail est déjà utilisée. » (`code: emailTaken`), une adresse invalide 400
  (`code: emailInvalid`). 20 inscriptions par IP toutes les 10 minutes maximum.
  Un compte peut aussi être créé par l'admin **sans e-mail** : Telegram `/adduser <nom> <motdepasse>`,
  ou `SITE_ACCOUNTS="nom:motdepasse,…"` sur Railway (créés au démarrage s'ils n'existent
  pas encore). `/deluser <nom>` supprime un compte, `/users` liste les comptes, leur statut
  de connexion au site et la discussion Telegram reliée.
- **Connexion** : `POST /api/auth/login { name, password }` accepte le **nom du compte ou
  l'adresse e-mail** (casse ignorée).
- **Vérification de l'adresse e-mail** : le lien reçu (`/?verify=<jeton>`, valable 24 h,
  à usage unique) est validé automatiquement à l'ouverture par `POST /api/auth/verify`.
  Tant que l'adresse n'est pas vérifiée, un bandeau discret dans l'espace utilisateur propose
  « Renvoyer l'e-mail » (`POST /api/auth/resend-verification`, connecté).
- **Mot de passe oublié** : lien « Mot de passe oublié ? » sous le champ mot de passe →
  `POST /api/auth/forgot { email }` envoie un lien `/?reset=<jeton>` (valable 1 h) si un
  compte correspond. La réponse est toujours la même (`{ ok: true }`) que le compte existe ou
  non ; 5 demandes par IP toutes les 10 minutes. Le lien ouvre le panneau « Nouveau mot de
  passe » (`POST /api/auth/reset { token, password }`) : le mot de passe change, toutes les
  sessions sont déconnectées et le jeton est consommé.
- **Comptes** : `data/accounts.json` (mots de passe hachés scrypt + sel, jamais en clair ;
  jetons de session, de vérification et de réinitialisation aléatoires dont seul le SHA-256
  est gardé). Session de 7 jours (cookie `mx_auth` HttpOnly, SameSite=Lax), 10 essais de
  connexion par IP toutes les 10 minutes maximum.
- **Espace utilisateur séparé** : chaque tentative de jumelage appartient au compte qui l'a
  demandée (`POST /api/pair`) ; `GET /api/status?attempt=<id>` ne la renvoie qu'à ce compte
  (tentative d'un autre compte → `attempt: null`). Les comptes ne voient ni les appareils,
  ni les numéros, ni les tentatives des autres.
- **Bot Telegram** : aucune connexion n'est demandée pour jumeler. `/start` affiche le menu
  (photo + boutons), le bouton « 🔗 PAIR » montre directement les étapes de jumelage et
  `/pair <numéro>` fonctionne immédiatement, avec ou sans compte, sans aucun renvoi vers le site.
  Le compte du site reste **facultatif** (`/login <nom> [mot de passe]`) :
  1. **Directement dans Telegram** : `/login <nom> <mot de passe>` (ex. `/login natsu 123456`).
     Le bot vérifie le mot de passe, ouvre une session et relie la discussion au compte.
     Le message qui contient le mot de passe est supprimé dès que possible, aucun message du
     bot ne le répète, et 10 échecs en 10 minutes bloquent les essais pendant 10 minutes.
  2. `/login <nom>` seul : le bot attend que le compte se connecte (fenêtre de 30 minutes)
     puis relie la discussion au compte.
  `/linkuser <nom> [id Telegram]` permet à l'admin de relier un compte à une discussion.

## Jumelage sur le site

0. Connecte-toi avec ton nom (ou ton e-mail) et ton mot de passe (bouton ☰ en haut à gauche
   pour Support, CHN, BUY FILE et Déconnexion).
1. Saisis le numéro WhatsApp à relier (indicatif pays inclus, sans « + »).
2. Le site affiche un code de jumelage (ex. `K7QM-2XPD`) ; copie-le.
3. Dans WhatsApp : **Appareils liés → Lier un appareil → Lier avec un numéro de téléphone**.
4. La page passe à « Appareil lié » (juste « Mob-X-Ultra est en ligne » et la phrase `.menu`,
   rien d'autre) et le bot envoie au propriétaire le message de bienvenue :

   ```text
   ✅ *Mob-X-Ultra est en ligne !*

   ╔═════════════════╗
      ✦  M O B - X - U L T R A  ✦
   ╚═════════════════╝

   ▸ Bot      : Mob-X-Ultra
   ▸ Owner    : Alva Dev 🇨🇬 · +242065141056
   ▸ Préfixe  : .
   ▸ Mode     : public
   ▸ Commandes: 30
   ━━━━━━━━━━━━━━━━━
   ```

En cas de souci, la page explique la cause (numéro invalide, limite WhatsApp, numéro refusé…).
Le code est temporaire : un bouton « Demander un nouveau code » apparaît après 20 s.

Le bouton **« Jumeler un autre numéro »** rouvre le formulaire (jusqu'à 100 numéros liés au
total, réglable avec `MAX_SESSIONS`). Chaque appareil a ses propres réglages et son dossier
`data/sessions/<numéro>/` (l'ancienne session unique `data/session` est migrée automatiquement
au démarrage, avec `community.json`).

Les **actions d'administration** (redémarrer la session, déconnecter l'appareil) ne sont plus
exposées sur le site : passe par WhatsApp (`.restart`, `.logout` côté propriétaire) ou par
Telegram. L'état « connecté » du site est mémorisé dans l'onglet (`sessionStorage`), pas sur le
serveur.

Pour répondre à tes propres commandes, tu peux aussi écrire dans ta discussion « Message à
moi-même » : ces messages arrivent avec `fromMe = true`, le bot les reconnaît et répond.

### Telegram control bot (optional, English)

1. Create a bot with **@BotFather** and set `TELEGRAM_BOT_TOKEN` (Railway → Variables, or `.env`
   locally). Without a token this part stays off.
2. Admins: `TELEGRAM_ADMIN_IDS` (comma-separated Telegram ids). Default: the two owner accounts.
   Send `/id` to the bot to read your own id.
3. In Telegram: `/start` (photo card + buttons), `/pair 242061234567` (country code, no `+`),
   the bot replies with the code (`ABCD-1234`), then "Device linked" once you approve on the phone.
   `/cancel` stops a pairing. No login is required: pairing is open straight away
   (`/login <name> <password>` is optional and never needed before `/pair`).

| Public | Admin (`TELEGRAM_ADMIN_IDS`) |
| --- | --- |
| `/start` · `/login <name> <password>` · `/pair` · `/runtime` · `/ping` · `/writedev [message]` · `/help` · `/id` · `/cancel` | `/alive` · `/listpair` · `/delpair <number\|all>` · `/stopbot` · `/startbot` · `/xbug <message>` · `/spamnumber <number> <count 1-10> <message>` · `/broadcast <message>` · `/adduser` · `/deluser` · `/users` · `/linkuser` |

`/help` (et juste après une connexion réussie avec `/login`) envoie une **carte de menu**
style Dentsu Crash : en-tête (`Name`, `Owner`, `Version`, `Status`, `Prefix`, `Chat`) puis les
sections `『 LOGIN MENU 』`, `『 PUBLIC MENU 』` et `『 ADMIN MENU 』` (cette dernière seulement
pour les administrateurs), chaque commande sur une ligne `» /commande …`. Les boutons du
menu `/start` sont courts : `🔗 PAIR`, `🛒 BUY`, `⚡ PING`, `⏱ RUN`, `👨‍💻 DEV`, `📢 CHN`.

`/writedev` and `/xbug` go to the admin chats; the developer account is `https://t.me/Natsu_or_Dentsu`
(`TELEGRAM_DEV_URL`). `/spamnumber` is capped at 10 sends.

- The `/start` menu buttons are short: **🔗 PAIR**, **🛒 BUY**, **⚡ PING**, **⏱ RUN**,
  **👨‍💻 DEV**, **📢 CHN** (channel `@DPLOIEMENT_DUN_BOT2`). **🛒 BUY** shows both contacts
  (`t.me/Natsu_or_Dentsu` + WhatsApp `+242 05 332 3191`).
- `/broadcast <message>` sends the announcement to every private chat that started the bot with
  `/start` (stored in `data/telegram-users.json`, so it survives restarts).
- `/xbug <message>` is a bug report. `/xbug <number> <reason>` logs a **user report** for the
  admins (ticket `RP-…`): it sends nothing to the reported number. To act on a report, use
  WhatsApp's own **Block & report** from the phone — the bot never mass-reports or auto-bans.

The WhatsApp bot replies in French or English: `.lang en` / `.lang fr` switches the language
immediately (replies, permission errors, welcome message, `.ping`, `.runtime`, `.botinfo`…).

## Développement local

Prérequis : **Node.js 20 ou plus**.

```bash
npm install
npm start            # démarre le site (port 3000) et le bot
npm test             # vérifie syntaxe, registre, menus, utilitaires
npm run test:commands  # exécute les 204 commandes WhatsApp sur un faux WhatsApp (hors ligne)
npm run menu-image   # retélécharge l'image officielle du menu dans assets/menu.jpg
```

- **Test des commandes** : `npm run test:commands` lance chaque commande (en privé et en
  groupe, sans argument puis avec des arguments) sur un faux WhatsApp et un `fetch` neutralisé.
  Les commandes qui ont besoin d'Internet sont classées « network » (normal hors ligne) :
  pour les tester en réel : `SMOKE_NET=1 SMOKE_ONLY=weather,translate npm run test:commands`.

- Copie `.env.example` vers `.env` ou exporte les variables dans ton shell.
- **Photo du menu** : `assets/menu.jpg` (1280×960) est l'image officielle Mob-X-Ultra (logo bleu
  sur fond noir), envoyée par `.menu` à tous les bots. `npm run menu-image` la télécharge depuis
  l'adresse officielle ; pour en utiliser une autre :
  `MENU_IMAGE_URL=https://… npm run menu-image` ou
  `MENU_IMAGE_SOURCE=/chemin/photo.jpg npm run menu-image`.
- `PORT` change le port du site et `EXTRA_PORTS` les ports d'écoute supplémentaires
  (`EXTRA_PORTS=` vide pour n'écouter que sur `PORT`). `DATA_DIR` change le dossier des
  données (défaut : `data/`).

## Structure

```
index.js                  point d'entrée (serveur HTTP sur PORT + EXTRA_PORTS, gestionnaire de sessions)
railway.json              configuration de déploiement Railway
src/
  config.js               variables d'environnement et constantes
  logger.js               journaux console + mémoire (lus par .logs)
  store.js                petits fichiers JSON dans data/ (écriture atomique)
  utils.js                formatage, calculatrice, vCard, texte, cibles, identités PN/LID
  baileys.js              chargement unique de Baileys (baileys-2026 embarqué dans vendor/)
  menu.js                 menus texte (principal + catégories) et message de bienvenue
  sessions.js             SessionManager : jusqu'à 100 sessions, jumelage, migration, actions
  telegram.js             jumelage par Telegram (API Bot, long polling, /pair)
  downloads.js            cascade de téléchargement : davidcyril → drextrash → cobalt
  bot.js                  une session WhatsApp (connexion, routage, anti-lien, bienvenue, auto-join)
  commands/
    index.js              registre (30 commandes) et accès aux menus
    owner.js  group.js  tool.js  bug.js
  web/
    server.js             serveur HTTP + API JSON + fichiers statiques
    public/               index.html, style.css, app.js, favicon.svg
scripts/
  make-menu.js            enregistre l'image officielle dans assets/menu.jpg
  check.js                vérifications « npm test »
  smoke-commands.js       exécute toutes les commandes WhatsApp (« npm run test:commands »)
assets/
  menu.jpg                photo du menu (identique pour tous les bots)
data/                     session WhatsApp et réglages (ignoré par git)
```

## Téléchargements (cascade davidcyril → drextrash → cobalt)

Les commandes qui téléchargent un média ou des paroles (`.play`, `.ytmp3`, `.ytmp4`,
`.tiktok`, `.instagram`, `.fb`, `.spotify`, `.lyrics`, recherche `.yts`) passent par
`src/downloads.js`. Pour chaque demande, les sources sont essayées dans cet ordre et la
première qui répond gagne :

1. **davidcyril** — `https://apis.davidcyril.name.ng` (MP3/MP4 YouTube, TikTok, Facebook,
   Instagram, Spotify, paroles). Si `DAVIDCYRIL_API_KEY` est définie, elle est envoyée dans
   l'en-tête `X-API-Key` ; sinon l'API est appelée sans clé (certaines routes peuvent refuser).
2. **drextrash** — `https://api.drextrash.online` (recherche YouTube, MP3/MP4, TikTok,
   Instagram, Spotify, paroles).
3. **cobalt** — uniquement si `COBALT_API_URL` est définie (jeton facultatif
   `COBALT_API_KEY`).

Chaque source a un délai court (12 s pour les infos, 45 s pour le fichier) : en cas d'échec,
la suivante prend le relais. Le fichier est ensuite envoyé directement dans la discussion
(audio, vidéo, document) ; s'il dépasse la limite WhatsApp (60 Mo audio, 80 Mo vidéo) ou si
le téléchargement échoue, le bot renvoie le lien avec un bouton **📋 Copier**.

Un titre sans lien est d'abord converti en lien YouTube (recherche drextrash, puis page
publique YouTube en repli) avant d'interroger davidcyril.

## Notes techniques

- Baileys : le paquet `baileys-2026@1.3.0` (menu boutons, carrousel `.menu2`, vues uniques)
  n'est plus publié sur npm. Son tarball officiel est conservé dans le dépôt
  (`vendor/baileys-2026-1.3.0.tgz`) et installé via
  `"@whiskeysockets/baileys": "file:vendor/baileys-2026-1.3.0.tgz"` : le code importe
  toujours `@whiskeysockets/baileys` et retrouve exactement le comportement d'avant.
  `sharp` est épinglé en `^0.32.2` pour rester compatible avec cette version (et pour les
  stickers / conversions d'images).
- Le jumelage se fait uniquement par code (pas de QR). Plusieurs sessions tournent en
  parallèle (une par numéro lié, dossier `data/sessions/<numéro>/`, 100 max par défaut).
- `.menu` fonctionne aussi depuis le chat perso du propriétaire (« Message à moi-même ») et
  avec les identités LID de WhatsApp : le propriétaire est reconnu par son numéro (PN), et les
  réponses du bot ne sont jamais relancées comme des commandes.
- `.antilink` ne supprime les liens que si le bot est administrateur du groupe.
- `data/` n'est pas versionné : ne commit jamais ta session WhatsApp.

## Nouveautés (v2.0 — menu carrousel, tagall façon capture, permissions, stabilité)

- **`.menu2`** (`book`, `livre`) : le menu est envoyé en **carrousel interactif** (un seul
  message, `carouselMessage`) que l'on fait glisser **manuellement de gauche à droite** —
  aucun bouton `◀️`/`▶️`. WhatsApp donne à toutes les cartes la hauteur de la plus haute,
  calculée sur le texte complet : avec de longues pages, chaque carte affichait « Voir plus »
  puis un grand vide. Les commandes sont donc réparties à parts égales sur **jusqu'à 10
  cartes** (limite WhatsApp), chacune sous ~540 caractères / 46 lignes (sans « Voir plus »)
  et complétée de lignes `│` pour avoir exactement le même nombre de lignes. Chaque carte
  garde l'en-tête photo `assets/menu.jpg`, l'en-tête bref `> ✦ M O B - X - U L T R A ✦` +
  `Page : i/N`, puis un cadre `╭──⫷⫸ TITRE ⫷⫸──╮ … ╰────────────────╯` par rubrique (une
  rubrique peut continuer sur la carte suivante) ; ni bouton ni signature. Le champ
  `nativeFlowMessage` (boutons vides) reste présent sur chaque carte : sans lui WhatsApp
  ignore silencieusement le carrousel. Envoi via `relayMessage` avec le nœud `biz` interactif
  (`native_flow`). Si WhatsApp refuse le carrousel, repli sur `.menu` (inchangé).
- **`.menu`** : un seul message, photo + menu complet + boutons `🌐 CONNECT` et `👨‍💻 DEV`
  (`DEV_WHATSAPP_URL`, défaut `https://wa.me/242053323191`).
- **Modules visibles** : `AUDIO` (21), `CONVERTER` (29) et `LOGO` (41) sont enregistrés dans le
  registre (294 commandes au total) et apparaissent dans `.menu` comme dans `.menu2`.
- **`.tagall`** : photo du bot (`assets/menu.jpg`) avec en légende le modèle de la capture :
  `╭──────────────✿` / `│ ✦ TAG ALL ✦` / `│` / `╰──────────────✿`, puis `   ❖ <message>`,
  `   ❖`, `   ❖ 1. @membre`, `   ❖ 2. @membre`… et `   🍃` à la fin ; tous les membres sont mentionnés.
- **Permissions de groupe** : `.tagall`, `.del`, `.grouplink`, `.purge`, `.groupstatus` (lecture)
  et les interrupteurs fonctionnent sans être admin ; les commandes réellement administrateur
  répondent « ✗ First Ask Access Admin » (fr : « ✗ Demande d'abord l'accès admin »). Le
  propriétaire (numéro jumelé) contourne toutes les vérifications admin du groupe.
- **Plus d'arrêt tout seul** : reconnexion automatique dès qu'une session jumelée existe, même
  après une coupure pendant `starting` / `code` ; watchdog de 30 s ; `pause()` l'arrête.
