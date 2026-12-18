'use strict';

/*
 * Mob-X-Ultra — génère images du menu.
 *
 *   node scripts/make-menu.js
 *
 * Produit :
 *   assets/menu-bg.jpg  fond « Nuit de Brazzaville » (créé seulement s'il manque ;
 *                       tu peux le remplacer par ta propre photo 1080×1350)
 *   assets/menu.jpg     photo du menu principal, envoyée avec la commande .menu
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

const W = 1080;
const H = 1350;
const ASSETS = path.join(__dirname, '..', 'assets');
const BG_FILE = path.join(ASSETS, 'menu-bg.jpg');
const OUT_FILE = path.join(ASSETS, 'menu.jpg');

const C = {
  nuit: '#071c24',
  nuit2: '#0c2a34',
  nuit3: '#113642',
  fleuve: '#1fa79a',
  menthe: '#7ee0d2',
  soleil: '#ffb23e',
  braise: '#ef6a45',
  creme: '#f4ebd7',
};

const FONT = 'Liberation Sans, DejaVu Sans, Arial, sans-serif';

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function weaveBand(y, height) {
  const colors = [C.soleil, C.braise, C.nuit3, C.fleuve, C.creme, C.nuit2];
  const step = 74;
  const skew = 22;
  let out = `<g clip-path="url(#band-clip-${y})">`;
  let i = 0;
  for (let x = -120; x < W + 120; x += step) {
    const color = colors[i % colors.length];
    out += `<polygon points="${x + skew},${y} ${x + step + skew},${y} ${x + step},${y + height} ${x},${y + height}" fill="${color}"/>`;
    i += 1;
  }
  out += '</g>';
  return `<clipPath id="band-clip-${y}"><rect x="0" y="${y}" width="${W}" height="${height}"/></clipPath>${out}`;
}

function backgroundSvg() {
  let rings = '';
  const cx = 1020;
  const cy = 96;
  for (let r = 90; r <= 380; r += 68) {
    rings += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.menthe}" stroke-width="2" stroke-opacity="${(0.3 - r / 1900).toFixed(2)}"/>`;
  }
  let dots = '';
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      const x = 70 + col * 34;
      const y = 720 + row * 34 + col * 8;
      dots += `<circle cx="${x}" cy="${y}" r="2.2" fill="${C.menthe}" fill-opacity="0.16"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#10414d"/>
        <stop offset="0.5" stop-color="#0a2731"/>
        <stop offset="1" stop-color="${C.nuit}"/>
      </linearGradient>
      <radialGradient id="glow-teal" cx="0.08" cy="0.02" r="0.75">
        <stop offset="0" stop-color="${C.fleuve}" stop-opacity="0.5"/>
        <stop offset="1" stop-color="${C.fleuve}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="glow-sun" cx="0.95" cy="0.96" r="0.6">
        <stop offset="0" stop-color="${C.soleil}" stop-opacity="0.22"/>
        <stop offset="1" stop-color="${C.soleil}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#base)"/>
    <rect width="${W}" height="${H}" fill="url(#glow-teal)"/>
    <rect width="${W}" height="${H}" fill="url(#glow-sun)"/>
    ${rings}
    ${dots}
  </svg>`;
}

const MENUS = [
  { title: 'OWNER MENU', count: '06 commandes', hint: 'Mode, préfixe, nom, redémarrage, déconnexion', color: C.soleil },
  { title: 'GROUP MENU', count: '08 commandes', hint: 'Tagall, kick, add, promote, demote, anti-lien, infos', color: C.menthe },
  { title: 'TOOL MENU', count: '09 commandes', hint: 'Sticker, to-image, vue unique, calcul, QR, vCard…', color: C.creme },
  { title: 'BUG MENU', count: '06 commandes', hint: 'Rapport de bug, debug, système, journaux, ping', color: C.braise },
];

function overlaySvg() {
  const cardX = 68;
  const cardW = W - cardX * 2;
  const cardH = 150;
  const gap = 18;
  const top = 512;
  let cards = '';

  MENUS.forEach((menu, index) => {
    const y = top + index * (cardH + gap);
    const num = String(index + 1).padStart(2, '0');
    cards += `
      <g>
        <rect x="${cardX}" y="${y}" width="${cardW}" height="${cardH}" rx="26" fill="${C.nuit2}" fill-opacity="0.88" stroke="${C.creme}" stroke-opacity="0.14" stroke-width="2"/>
        <rect x="${cardX}" y="${y + 28}" width="7" height="${cardH - 56}" rx="3.5" fill="${menu.color}"/>
        <circle cx="${cardX + 82}" cy="${y + cardH / 2}" r="38" fill="${menu.color}"/>
        <text x="${cardX + 82}" y="${y + cardH / 2 + 11}" text-anchor="middle" font-family="${FONT}" font-size="31" font-weight="bold" fill="${C.nuit}">${num}</text>
        <text x="${cardX + 144}" y="${y + 63}" font-family="${FONT}" font-size="45" font-weight="bold" fill="${C.creme}" letter-spacing="1">${esc(menu.title)}</text>
        <text x="${cardX + cardW - 30}" y="${y + 61}" text-anchor="end" font-family="${FONT}" font-size="28" font-weight="bold" fill="${menu.color}">${esc(menu.count)}</text>
        <text x="${cardX + 144}" y="${y + 106}" font-family="${FONT}" font-size="26" fill="${C.creme}" fill-opacity="0.62">${esc(menu.hint)}</text>
      </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    ${weaveBand(0, 24)}
    ${weaveBand(H - 24, 24)}

    <text x="68" y="104" font-family="${FONT}" font-size="25" font-weight="bold" fill="${C.menthe}" letter-spacing="5">BOT WHATSAPP • CONGO</text>

    <text x="62" y="252" font-family="${FONT}" font-size="150" font-weight="bold" fill="${C.creme}" letter-spacing="-2">MOB-X-</text>
    <text x="62" y="402" font-family="${FONT}" font-size="150" font-weight="bold" fill="${C.soleil}" letter-spacing="-2">ULTRA</text>

    <g transform="translate(668 300) rotate(-8)">
      <rect x="0" y="0" width="168" height="62" rx="31" fill="${C.fleuve}"/>
      <text x="84" y="41" text-anchor="middle" font-family="${FONT}" font-size="28" font-weight="bold" fill="${C.nuit}" letter-spacing="2">V 1.0</text>
    </g>

    <text x="68" y="466" font-family="${FONT}" font-size="29" fill="${C.creme}" fill-opacity="0.72">30 commandes  ·  4 menus  ·  un code à 8 caractères</text>

    ${cards}

    <line x1="68" y1="1204" x2="${W - 68}" y2="1204" stroke="${C.creme}" stroke-opacity="0.2" stroke-width="2"/>

    <text x="68" y="1268" font-family="${FONT}" font-size="38" font-weight="bold" fill="${C.creme}">Dev : Alva Dev</text>
    <text x="68" y="1306" font-family="${FONT}" font-size="26" fill="${C.menthe}">Congo • Brazzaville</text>

    <text x="${W - 68}" y="1266" text-anchor="end" font-family="${FONT}" font-size="29" font-weight="bold" fill="${C.soleil}">Tape  .menu  sur WhatsApp</text>
    <text x="${W - 68}" y="1304" text-anchor="end" font-family="${FONT}" font-size="24" fill="${C.creme}" fill-opacity="0.5">Mob-X-Ultra • baileys-2026</text>
  </svg>`;
}

async function main() {
  fs.mkdirSync(ASSETS, { recursive: true });

  if (!fs.existsSync(BG_FILE)) {
    await sharp(Buffer.from(backgroundSvg())).jpeg({ quality: 90, mozjpeg: true }).toFile(BG_FILE);
    console.log(`Fond créé : ${path.relative(process.cwd(), BG_FILE)}`);
  } else {
    console.log(`Fond existant conservé : ${path.relative(process.cwd(), BG_FILE)}`);
  }

  const base = await sharp(BG_FILE).resize(W, H, { fit: 'cover', position: 'centre' }).toBuffer();
  const overlay = Buffer.from(overlaySvg());

  await sharp(base)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .jpeg({ quality: 87, mozjpeg: true })
    .toFile(OUT_FILE);

  const stat = fs.statSync(OUT_FILE);
  console.log(`Menu généré : ${path.relative(process.cwd(), OUT_FILE)} (${W}×${H}, ${(stat.size / 1024).toFixed(0)} Ko)`);
}

main().catch((error) => {
  console.error('Génération du menu impossible :', error.message);
  process.exit(1);
});
