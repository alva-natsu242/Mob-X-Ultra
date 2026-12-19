# Mob-X-Ultra

Bot WhatsApp **Mob-X-Ultra v2.0** : **un seul menu** (`.menu`) qui liste **204 commandes** en
9 blocs (Système, Privacy, Media, Group, AI, Personal, Game, Adver, Compliment), une photo de
menu puis le bouton **🌐 PAIR** vers le site de jumelage Vercel, avec jusqu'à **100 numéros liés**
sur le même serveur. Le menu s'adapte : `> ▸ Owner : natsu`, `Runtime`, `Version : 2.0`.

**Dev : Alva Dev 🇨🇬** · Congo • Brazzaville

---

## Ce que contient le bot

- **30 commandes** : `menu` + 29 commandes rangées dans 4 catégories, chacune avec son sous-menu.
- **Menu photo** : `.menu` envoie l'image `assets/menu.jpg` avec le menu en légende.
- **Jumelage par code** : un site web intégré (`/`) permet de saisir un numéro, de recevoir un
  code à 8 caractères et de suivre l'état de sa propre tentative en direct. Le site est
  volontairement minimal : il n'affiche ni liste d'appareils, ni numéro, ni informations sur
  les autres sessions ; chacun connecte son numéro et c'est tout.
- **Jumelage par Telegram (facultatif)** : avec `TELEGRAM_BOT_TOKEN`, on peut aussi écrire
  `/pair <numéro>` en privé au bot Telegram pour recevoir le code et suivre la connexion.
- **Jusqu'à 100 sessions** : chaque numéro lié a sa propre session (réglages, groupes,
  propriétaires, rapports) et son dossier `data/sessions/<numéro>/`. Sur le site, le bouton
  « Jumeler un autre numéro » relance simplement le formulaire.
- **Chaîne et groupe** : le site porte un bouton « Suivre la chaîne WhatsApp » (logo officiel)
  vers la chaîne Mob-X-Ultra ; à chaque connexion, le bot suit automatiquement les 2 chaînes
  officielles et rejoint le groupe officiel (une seule fois par session, voir plus bas).
- **Message de bienvenue** envoyé au propriétaire à la connexion (texte seul : état, bot,
  propriétaire, préfixe, mode, nombre de commandes).
- **Anti-lien** par groupe (`.antilink on`), mode `public` ou `self` (owner uniquement),
  préfixe et nom du bot modifiables.
- **Rapports de bug** enregistrés (`.bugreport`) et transmis au propriétaire.
- **Journaux** accessibles avec `.logs`, diagnostic avec `.debug`, `.sysinfo`, `.ping`.
- Données rangées dans `data/` (réglages, groupes, propriétaires, rapports, session WhatsApp).

## Les commandes (v2.0 — 204 commandes, un seul menu)

### 📜 Menu général

| Commande | Rôle |
| --- | --- |
| `.menu` | Affiche le menu principal (photo + légende). Alias : `start`, `aide`, `help` |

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
| `.tagall [message]` | Mentionne tous les membres | admin |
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
   | `AUTO_JOIN_CHANNELS` | `120363…@newsletter,…` | Chaînes suivies à la connexion (vide = désactivé ; défaut : les 2 chaînes officielles) |
   | `AUTO_JOIN_GROUP` | `https://chat.whatsapp.com/…` | Groupe rejoint à la connexion, lien ou code (vide = désactivé ; défaut : groupe officiel) |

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

## Site sur Vercel (optionnel)

Le bot doit tourner sur Railway (connexion WhatsApp permanente) ; Vercel ne sert que la page
de jumelage et relaie les appels à Railway. `vercel.json` (à la racine du dépôt) fait cela :

- il publie `src/web/public` (la page du site) ;
- il relaie `/api/*` et `/healthz` vers `${BACKEND_URL}`.

Sur Vercel : **Add New → Project** → importe `alva-natsu242/Mob-X-Ultra` → dans
*Settings → Environment Variables*, ajoute `BACKEND_URL` = l'adresse Railway **sans slash final**
(ex. `https://mob-x-ultra.up.railway.app`) → **Redeploy**. Ensuite `https://<projet>.vercel.app`
affiche le site ; si `BACKEND_URL` est absente ou fausse, la page s'affiche mais le formulaire
répond « serveur injoignable ».

## Jumelage sur le site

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

### Jumelage par Telegram

1. Crée un bot avec **@BotFather** et mets le jeton dans `TELEGRAM_BOT_TOKEN` (Railway →
   Variables, ou `.env` en local). Sans jeton, cette partie est simplement désactivée.
2. Dans Telegram, écris au bot : `/start` (aide), puis `/pair 242061234567` (indicatif pays
   inclus, sans « + »). Le bot répond avec le code (`ABCD-1234`) puis confirme
   « Appareil lié » dès que tu valides dans WhatsApp. `/annuler` arrête le suivi en cours.
3. Le code n'est envoyé qu'en discussion privée ; dans un groupe, le bot renvoie vers le privé.

### Chaînes et groupe (auto-join)

À chaque connexion (`onReady`), après le message de bienvenue, le bot suit les chaînes de
`AUTO_JOIN_CHANNELS` puis rejoint le groupe de `AUTO_JOIN_GROUP`. Chaque cible est mémorisée
dans `data/sessions/<numéro>/community.json` : elle n'est tentée qu'une fois par session. En cas
d'échec (hors « déjà membre »), elle sera retentée à la connexion suivante. Mets une valeur
vide pour désactiver l'un ou l'autre.

### API du site

| Route | Méthode | Rôle |
| --- | --- | --- |
| `/healthz` | GET | Santé pour Railway (compteurs de sessions) |
| `/api/status[?attempt=<id>]` | GET | `{ ok, status: { attempt, version, uptimeSeconds } }` — uniquement la tentative demandée par ce visiteur |
| `/api/pair` | POST `{ "number": "242…" }` | Crée (ou retrouve) la session du numéro et demande un code → `202 { ok, attempt }` |

`attempt` : `{ id, sid, state, code, error, connected, number, botName, mode, prefix }` avec
`state` parmi `starting`, `code`, `connected`, `error`. `sid` et `id` sont des identifiants
aléatoires ; aucun numéro complet n'est renvoyé. `/api/status` ne liste aucune session et
n'expose aucun compteur ; `/api/session/:sid/*` n'existe plus (404).

## Développement local

Prérequis : **Node.js 20 ou plus**.

```bash
npm install
npm start            # démarre le site (port 3000) et le bot
npm test             # vérifie syntaxe, registre, menus, utilitaires
npm run menu-image   # retélécharge l'image officielle du menu dans assets/menu.jpg
```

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
  baileys.js              chargement unique de Baileys (alias baileys-2026)
  menu.js                 menus texte (principal + catégories) et message de bienvenue
  sessions.js             SessionManager : jusqu'à 100 sessions, jumelage, migration, actions
  telegram.js             jumelage par Telegram (API Bot, long polling, /pair)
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
assets/
  menu.jpg                photo du menu (identique pour tous les bots)
data/                     session WhatsApp et réglages (ignoré par git)
```

## Notes techniques

- Baileys est installé via l'alias npm `"@whiskeysockets/baileys": "npm:baileys-2026@^1.3.0"` ;
  le code importe `@whiskeysockets/baileys`. `sharp` est épinglé en `^0.32.2` pour rester
  compatible avec cette version (et pour les stickers / conversions d'images).
- Le jumelage se fait uniquement par code (pas de QR). Plusieurs sessions tournent en
  parallèle (une par numéro lié, dossier `data/sessions/<numéro>/`, 100 max par défaut).
- `.menu` fonctionne aussi depuis le chat perso du propriétaire (« Message à moi-même ») et
  avec les identités LID de WhatsApp : le propriétaire est reconnu par son numéro (PN), et les
  réponses du bot ne sont jamais relancées comme des commandes.
- `.antilink` ne supprime les liens que si le bot est administrateur du groupe.
- `data/` n'est pas versionné : ne commit jamais ta session WhatsApp.
