# Mob-X-Ultra

Bot WhatsApp à **30 commandes** réparties en **4 menus** (OWNER, GROUP, TOOL, BUG), avec un
site de jumelage par code à 8 caractères et une image de menu envoyée directement dans WhatsApp.

**Dev : Alva Dev 🇨🇬** · Congo • Brazzaville

---

## Ce que contient le bot

- **30 commandes** : `menu` + 29 commandes rangées dans 4 catégories, chacune avec son sous-menu.
- **Menu photo** : `.menu` envoie l'image `assets/menu.jpg` avec le menu en légende.
- **Jumelage par code** : un site web intégré (`/`) permet de saisir un numéro, de recevoir un
  code à 8 caractères et de suivre l'état de la session en direct.
- **Anti-lien** par groupe (`.antilink on`), mode `public` ou `self` (owner uniquement),
  préfixe et nom du bot modifiables.
- **Rapports de bug** enregistrés (`.bugreport`) et transmis au propriétaire.
- **Journaux** accessibles avec `.logs`, diagnostic avec `.debug`, `.sysinfo`, `.ping`.
- Données rangées dans `data/` (réglages, groupes, propriétaires, rapports, session WhatsApp).

## Les 30 commandes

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

`/healthz` répond `{ "ok": true, "connected": true, … }` quand la session est en ligne.

## Jumelage sur le site

1. Saisis le numéro WhatsApp à relier (indicatif pays inclus, sans « + »).
2. Le site affiche un code de jumelage (ex. `K7QM-2XPD`) ; copie-le.
3. Dans WhatsApp : **Appareils liés → Lier un appareil → Lier avec un numéro de téléphone**.
4. La page passe à « Appareil lié » et le bot t'envoie le menu en message de bienvenue.

En cas de souci, la page explique la cause (numéro invalide, limite WhatsApp, numéro refusé…).
Le code est temporaire : un bouton « Demander un nouveau code » apparaît après 20 s.

Les **actions propriétaire** (redémarrer la session, déconnecter l'appareil) demandent ton
numéro de propriétaire ; la déconnexion se confirme en deux clics. L'API n'expose jamais les
numéros en clair (ils sont masqués : `+242 •••• 42`).

### API du site

| Route | Méthode | Rôle |
| --- | --- | --- |
| `/healthz` | GET | Santé pour Railway |
| `/api/status` | GET | État public : `state`, `code`, `error`, `connected`, `botName`, `mode`, `prefix`, `version`, `uptimeSeconds` |
| `/api/session` | GET | État + `paired` (session enregistrée), `dev`, `country` |
| `/api/pair` | POST `{ "number": "242…" }` | Demande un code de jumelage |
| `/api/restart` | POST `{ "number": "242…" }` | Redémarre la session (numéro propriétaire requis) |
| `/api/logout` | POST `{ "number": "242…", "confirm": true }` | Déconnecte l'appareil (propriétaire + confirmation) |

## Développement local

Prérequis : **Node.js 20 ou plus**.

```bash
npm install
npm start            # démarre le site (port 3000) et le bot
npm test             # vérifie syntaxe, registre, menus, utilitaires
npm run menu-image   # régénère assets/menu.jpg à partir de assets/menu-bg.jpg
```

- Copie `.env.example` vers `.env` ou exporte les variables dans ton shell.
- `assets/menu-bg.jpg` est créé par `npm run menu-image` s'il manque ; remplace-le par ta
  propre image 1080×1350 pour personnaliser le fond du menu, puis relance la commande.
- `PORT` change le port du site et `EXTRA_PORTS` les ports d'écoute supplémentaires
  (`EXTRA_PORTS=` vide pour n'écouter que sur `PORT`). `DATA_DIR` change le dossier des
  données (défaut : `data/`).

## Structure

```
index.js                  point d'entrée (serveur HTTP sur PORT + EXTRA_PORTS, démarrage du bot)
railway.json              configuration de déploiement Railway
src/
  config.js               variables d'environnement et constantes
  logger.js               journaux console + mémoire (lus par .logs)
  store.js                petits fichiers JSON dans data/ (écriture atomique)
  utils.js                formatage, calculatrice, vCard, texte, cibles
  baileys.js              chargement unique de Baileys (alias baileys-2026)
  menu.js                 menus texte (principal + catégories)
  bot.js                  session WhatsApp, jumelage, routage, anti-lien
  commands/
    index.js              registre (30 commandes) et accès aux menus
    owner.js  group.js  tool.js  bug.js
  web/
    server.js             serveur HTTP + API JSON + fichiers statiques
    public/               index.html, style.css, app.js, favicon.svg
scripts/
  make-menu.js            génère assets/menu-bg.jpg et assets/menu.jpg
  check.js                vérifications « npm test »
assets/
  menu.jpg  menu-bg.jpg
data/                     session WhatsApp et réglages (ignoré par git)
```

## Notes techniques

- Baileys est installé via l'alias npm `"@whiskeysockets/baileys": "npm:baileys-2026@^1.3.0"` ;
  le code importe `@whiskeysockets/baileys`. `sharp` est épinglé en `^0.32.2` pour rester
  compatible avec cette version (et pour les stickers / conversions d'images).
- Le jumelage se fait uniquement par code (pas de QR). Une seule session à la fois
  (`data/session`).
- `.antilink` ne supprime les liens que si le bot est administrateur du groupe.
- `data/` n'est pas versionné : ne commit jamais ta session WhatsApp.
