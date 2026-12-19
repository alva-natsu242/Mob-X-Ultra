'use strict';

/* Mob-X-Ultra — 𝗠𝗲𝗱𝗶𝗮 · LOGO MAKER : crée un logo texte stylé (PNG 800×400)
   à partir du texte donné. Tout est dessiné localement avec sharp (SVG), sans
   clé ni service externe. Chaque style a sa palette et ses effets. */

function esc(value) {
  return String(value).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}

/* couleurs de fond [a, b], couleurs du texte [c, d], effets */
const STYLES = {
  gfx: { label: 'GFX', bg: ['#101852', '#2d0b5a'], fg: ['#7cf7ff', '#8a5bff'], glow: true },
  gfx2: { label: 'GFX 2', bg: ['#0f2027', '#2c5364'], fg: ['#ffe259', '#ffa751'], glow: true },
  gfx3: { label: 'GFX 3', bg: ['#232526', '#414345'], fg: ['#f7971e', '#ffd200'], glow: true },
  gfx4: { label: 'GFX 4', bg: ['#3a1c71', '#d76d77'], fg: ['#ffffff', '#ffe8d6'], glow: true },
  gfx5: { label: 'GFX 5', bg: ['#000428', '#004e92'], fg: ['#00c6ff', '#0072ff'], glow: true },
  gfx6: { label: 'GFX 6', bg: ['#42275a', '#734b6d'], fg: ['#fbd3e9', '#bb377d'], glow: true },
  gfx7: { label: 'GFX 7', bg: ['#141e30', '#243b55'], fg: ['#00ff87', '#60efff'], glow: true },
  gfx8: { label: 'GFX 8', bg: ['#4b134f', '#c94b4b'], fg: ['#ffd86f', '#fc6262'], glow: true },
  gfx9: { label: 'GFX 9', bg: ['#1f4037', '#99f2c8'], fg: ['#ffffff', '#0f5132'], glow: false },
  gfx10: { label: 'GFX 10', bg: ['#200122', '#6f0000'], fg: ['#ff9966', '#ff5e62'], glow: true },
  gfx11: { label: 'GFX 11', bg: ['#0f0c29', '#302b63'], fg: ['#f5f7fa', '#c3cfe2'], glow: true },
  gfx12: { label: 'GFX 12', bg: ['#7000ff', '#b721ff'], fg: ['#ffffff', '#ffe6ff'], glow: true },
  metallic: { label: 'Metallic', bg: ['#1c1c1c', '#3d3d3d'], fg: ['#ffffff', '#8e9eab'], stroke: '#2b2b2b', strokeWidth: 3 },
  ice: { label: 'Ice', bg: ['#0b3d5c', '#4ca1af'], fg: ['#ffffff', '#b3e5fc'], glow: true },
  snow: { label: 'Snow', bg: ['#1e3c72', '#2a5298'], fg: ['#ffffff', '#dbeafe'], snow: true, glow: true },
  impressive: { label: 'Impressive', bg: ['#000000', '#434343'], fg: ['#f12711', '#f5af19'], glow: true },
  matrix: { label: 'Matrix', bg: ['#000000', '#0b3d0b'], fg: ['#00ff41', '#00b32c'], matrix: true, glow: true },
  neon: { label: 'Neon', bg: ['#05010d', '#12002b'], fg: ['#00f5ff', '#ff00e5'], glow: true, stroke: '#ffffff', strokeWidth: 1 },
  light: { label: 'Light', bg: ['#fdfbfb', '#ebedee'], fg: ['#8e2de2', '#4a00e0'], glow: false },
  devil: { label: 'Devil', bg: ['#0f0000', '#4a0000'], fg: ['#ff3d00', '#ff9e00'], glow: true },
  purple: { label: 'Purple', bg: ['#2b0a3d', '#7b2ff7'], fg: ['#ffffff', '#e0b3ff'], glow: true },
  thunder: { label: 'Thunder', bg: ['#0b0f1a', '#1c2b4a'], fg: ['#fff700', '#00d2ff'], glow: true, bolt: true },
  leaves: { label: 'Leaves', bg: ['#0b3d20', '#1f7a3f'], fg: ['#d9f99d', '#86efac'], glow: false },
  '1917': { label: '1917', bg: ['#2b1d0e', '#5c3a1e'], fg: ['#ffe8c2', '#e0b080'], glow: false },
  arena: { label: 'Arena', bg: ['#141414', '#c31432'], fg: ['#ffffff', '#ffd6d6'], glow: true },
  hacker: { label: 'Hacker', bg: ['#000000', '#002200'], fg: ['#39ff14', '#0aff9d'], glow: true, matrix: true },
  sand: { label: 'Sand', bg: ['#c79081', '#dfa579'], fg: ['#ffffff', '#6b3e26'], glow: false },
  blackpink: { label: 'Blackpink', bg: ['#000000', '#3d0033'], fg: ['#ff2d95', '#ffffff'], glow: true },
  glitch: { label: 'Glitch', bg: ['#0a0a0a', '#1a1a2e'], fg: ['#ffffff', '#00fff9'], glitch: true, glow: true },
  fire: { label: 'Fire', bg: ['#1a0000', '#8a1c00'], fg: ['#ffe259', '#ff3d00'], glow: true, fire: true },
  slice: { label: 'Slice', bg: ['#0f0f0f', '#2b2b2b'], fg: ['#ff512f', '#f09819'], glow: false, slice: true },
  glow: { label: 'Glow', bg: ['#050505', '#111111'], fg: ['#ffffff', '#7dd3fc'], glow: true },
  gitch1: { label: 'Glitch 1', bg: ['#0d0221', '#240046'], fg: ['#ff00ff', '#00ffff'], glitch: true, glow: true },
  steal: { label: 'Steal', bg: ['#141414', '#3a0ca3'], fg: ['#f72585', '#ffd60a'], glow: true },
  avenger: { label: 'Avenger', bg: ['#050505', '#1c1c1c'], fg: ['#ffffff', '#d90429'], glow: true, stroke: '#d90429', strokeWidth: 4 },
  marvel: { label: 'Marvel', bg: ['#7a0000', '#b30000'], fg: ['#ffffff', '#ffd166'], stroke: '#1a1a1a', strokeWidth: 4 },
  glitch2: { label: 'Glitch 2', bg: ['#001', '#0f3d3e'], fg: ['#00ffcc', '#ff0066'], glitch: true, glow: true },
  grafiti: { label: 'Graffiti', bg: ['#2d2d2d', '#1a1a1a'], fg: ['#ffdd00', '#ff5e00'], glow: true, stroke: '#111111', strokeWidth: 5 },
  spongebob: { label: 'SpongeBob', bg: ['#fff176', '#ffd54f'], fg: ['#0277bd', '#1e88e5'], stroke: '#01579b', strokeWidth: 4 },
  brandlogo: { label: 'Brand Logo', bg: ['#0b132b', '#1c2541'], fg: ['#ffffff', '#5bc0be'], glow: true },
};

function logoSvg(style, text) {
  const st = STYLES[style];
  const size = text.length > 18 ? 58 : text.length > 12 ? 74 : text.length > 7 ? 96 : 120;
  const deco = [];
  if (st.matrix) {
    for (let i = 0; i < 26; i += 1) {
      const x = (i * 31) % 800;
      const h = 30 + ((i * 53) % 120);
      deco.push(`<rect x="${x}" y="${400 - h}" width="2" height="${h}" fill="${st.fg[0]}" opacity="0.28"/>`);
    }
  }
  if (st.snow) {
    for (let i = 0; i < 60; i += 1) {
      const x = (i * 97) % 800;
      const y = (i * 173) % 400;
      deco.push(`<circle cx="${x}" cy="${y}" r="${1 + (i % 3)}" fill="#ffffff" opacity="0.55"/>`);
    }
  }
  if (st.fire) {
    deco.push('<ellipse cx="400" cy="430" rx="360" ry="120" fill="#ff6d00" opacity="0.5"/>');
    deco.push('<ellipse cx="400" cy="450" rx="240" ry="90" fill="#ffab00" opacity="0.55"/>');
  }
  if (st.bolt) {
    deco.push('<polygon points="640,40 690,150 650,150 700,300 610,170 655,170 610,40" fill="#fff700" opacity="0.85"/>');
  }
  if (st.slice) {
    for (let i = -2; i < 8; i += 1) {
      deco.push(`<rect x="-100" y="${i * 60}" width="1000" height="6" fill="#ffffff" opacity="0.08" transform="rotate(-18 400 200)"/>`);
    }
  }
  const glowId = st.glow ? ` filter="url(#g)"` : '';
  const base = [
    `<defs>`,
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${st.bg[0]}"/><stop offset="1" stop-color="${st.bg[1]}"/></linearGradient>`,
    `<linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.fg[0]}"/><stop offset="1" stop-color="${st.fg[1]}"/></linearGradient>`,
    `<filter id="g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    `</defs>`,
    `<rect width="800" height="400" rx="28" fill="url(#bg)"/>`,
    ...deco,
  ];
  const font = `font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" text-anchor="middle"`;
  const stroke = st.stroke ? ` stroke="${st.stroke}" stroke-width="${st.strokeWidth || 2}" paint-order="stroke"` : '';
  if (st.glitch) {
    base.push(`<text x="396" y="228" font-size="${size}" ${font} fill="#ff0066" opacity="0.7">${esc(text)}</text>`);
    base.push(`<text x="404" y="232" font-size="${size}" ${font} fill="#00fff9" opacity="0.7">${esc(text)}</text>`);
  }
  base.push(
    `<text x="400" y="230" font-size="${size}" ${font} fill="url(#fg)"${stroke}${glowId}>${esc(text)}</text>`,
    `<text x="400" y="360" font-size="18" ${font} fill="#ffffff" opacity="0.6">${esc(st.label)} · ${esc(text.slice(0, 32))}</text>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400">${base.join('')}</svg>`;
}

function logoCommand(style, name = style, aliases = []) {
  const st = STYLES[style];
  return {
    name,
    emoji: '🎨',
    aliases,
    category: 'media',
    desc: `Logo stylé « ${st.label} » à partir d'un texte`,
    usage: `${name} <texte du logo>`,
    run: async (ctx) => {
      const text = ctx.args.join(' ').trim();
      if (!text) return ctx.reply(`🎨 Usage : *${ctx.prefix}${name} Mob-X-Ultra* — donne le texte de ton logo.`);
      let sharp;
      try {
        sharp = require('sharp');
      } catch {
        return ctx.reply('❌ Le moteur d\'image (sharp) n\'est pas installé sur ce serveur.');
      }
      const svg = logoSvg(style, text.slice(0, 24));
      const png = await sharp(Buffer.from(svg), { failOn: 'none' }).png().toBuffer();
      await ctx.send({ image: png, mimetype: 'image/png', caption: `🎨 *${st.label}* — ${text.slice(0, 40)}` });
    },
  };
}

const ORDER = [
  ['gfx'], ['gfx2'], ['gfx3'], ['gfx4'], ['gfx5'], ['gfx6'], ['gfx7'], ['gfx8'], ['gfx9'], ['gfx10'], ['gfx11'], ['gfx12'],
  ['metallic'], ['ice'], ['snow'], ['impressive'], ['matrix'], ['neon'], ['light'], ['devil'], ['purple'], ['thunder'],
  ['leaves'], ['1917'], ['arena'], ['hacker'], ['sand'], ['blackpink'], ['glitch'], ['fire'], ['slice'], ['glow'],
  ['gitch1', 'gitch1', ['glitch1']], ['steal'], ['avenger'], ['marvel'], ['glitch2'], ['grafiti'], ['spongebob'], ['brandlogo'],
];

module.exports = [
  {
    name: 'logomaker',
    emoji: '🎨',
    category: 'media',
    desc: 'Liste les styles de logos disponibles (.neon, .fire, .matrix…)',
    usage: 'logomaker',
    run: async (ctx) => {
      const names = ORDER.map(([style]) => `${ctx.prefix}${STYLES[style].label.toLowerCase().replace(/\s+/g, '')}`).join(' · ');
      return ctx.reply(
        [
          '🎨 *LOGO MAKER*',
          `Écris *${ctx.prefix}<style> <texte>* pour créer ton logo. Ex. : *${ctx.prefix}neon Mob-X-Ultra*`,
          '',
          ...ORDER.map(([style]) => `▸ ${ctx.prefix}${style} — ${STYLES[style].label}`),
          '',
          '_Styles :_ ' + names.slice(0, 120),
        ].join('\n'),
      );
    },
  },
  ...ORDER.map(([style, name, aliases]) => logoCommand(style, name || style, aliases || [])),
];

module.exports.STYLES = STYLES;
module.exports.logoSvg = logoSvg;
