'use strict';

/*
 * Mob-X-Ultra — photo du menu principal.
 *
 *   node scripts/make-menu.js
 *
 * Enregistre dans assets/menu.jpg l'image officielle du bot (celle que chaque
 * Mob-X-Ultra envoie avec .menu). Par défaut elle est téléchargée depuis
 * l'adresse officielle ; tu peux la remplacer :
 *
 *   MENU_IMAGE_URL=https://…   autre adresse à télécharger
 *   MENU_IMAGE_SOURCE=/chemin  fichier local à utiliser à la place
 */

const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require('sharp');
} catch {
  console.error('sharp est requis : lance « npm install » puis « npm run menu-image ».');
  process.exit(1);
}

const DEFAULT_URL = 'https://ganga--link--ghhzdp9sv8hk.code.run/i/ot6stf6w25.jpg';
const SOURCE_URL = process.env.MENU_IMAGE_URL || DEFAULT_URL;
const SOURCE_FILE = process.env.MENU_IMAGE_SOURCE || '';
const OUT_FILE = path.join(__dirname, '..', 'assets', 'menu.jpg');

async function loadSource() {
  if (SOURCE_FILE) {
    if (!fs.existsSync(SOURCE_FILE)) throw new Error(`fichier introuvable : ${SOURCE_FILE}`);
    return fs.readFileSync(SOURCE_FILE);
  }
  if (typeof fetch !== 'function') throw new Error('fetch indisponible (Node.js 20+ requis)');
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`téléchargement impossible (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const source = await loadSource();
  const meta = await sharp(source).metadata();
  const width = Math.min(1280, meta.width || 1280);

  await sharp(source)
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(OUT_FILE);

  const stat = fs.statSync(OUT_FILE);
  const outMeta = await sharp(OUT_FILE).metadata();
  console.log(
    `Menu enregistré : ${path.relative(process.cwd(), OUT_FILE)} (${outMeta.width}×${outMeta.height}, ${(stat.size / 1024).toFixed(0)} Ko)`,
  );
}

main().catch((error) => {
  console.error('Génération du menu impossible :', error.message);
  process.exit(1);
});
