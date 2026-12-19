'use strict';

/* Mob-X-Ultra — 𝗚𝗮𝗺𝗲 : petits jeux en solo contre le bot.
   Les parties en cours sont gardées par chat dans store.getCfg('games').
   Une partie abandonnée depuis plus de 30 minutes est oubliée. */

const { pick } = require('../texts/fun');

const GAME_TTL = 30 * 60 * 1000;
const HANGMAN_WORDS = [
  'BANANE', 'ORDINATEUR', 'ELEPHANT', 'TELEPHONE', 'CHOCOLAT', 'MONTAGNE', 'VOYAGE',
  'MUSIQUE', 'FOOTBALL', 'PYRAMIDE', 'GUITARE', 'PAPILLON', 'CUISINE', 'SOLEIL', 'JARDIN',
  'FROMAGE', 'VOITURE', 'CLAVIER', 'BOUTIQUE', 'PLANETE', 'LUMIERE', 'FENETRE', 'RIVIERE',
];
const HANGMAN_LIVES = 6;
const HANGMAN_STEPS = ['😀', '🙂', '😐', '😟', '😧', '😰', '😵'];

/* ── état par chat ── */
function gamesOf(bot) {
  const games = bot.store.getCfg('games', {});
  return games && typeof games === 'object' && !Array.isArray(games) ? games : {};
}

function getGame(ctx) {
  const state = gamesOf(ctx.bot)[ctx.chat] || null;
  if (!state) return null;
  if (Date.now() - Number(state.at || 0) > GAME_TTL) {
    setGame(ctx, null);
    return null;
  }
  return state;
}

function setGame(ctx, state) {
  const games = gamesOf(ctx.bot);
  if (state) {
    state.at = Date.now();
    games[ctx.chat] = state;
  } else {
    delete games[ctx.chat];
  }
  ctx.bot.store.setCfg('games', games);
}

function otherGameMessage(state) {
  const labels = { guess: 'devine le nombre', hangman: 'pendu', tictactoe: 'morpion' };
  return `🎮 Une partie est déjà en cours ici (${labels[state.game] || state.game}). Termine-la ou écris *stop* pour l'abandonner.`;
}

function randomInt(max) {
  return Math.floor(Math.random() * max);
}

/* ── pendu ── */
function hangmanView(state) {
  const shown = [...state.word].map((letter) => (state.found.includes(letter) ? letter : '_')).join(' ');
  const wrong = state.wrong.length ? state.wrong.join(' ') : '—';
  const lives = HANGMAN_LIVES - state.wrong.length;
  return [
    `🪢 *PENDU* ${HANGMAN_STEPS[Math.min(state.wrong.length, HANGMAN_LIVES)]} ${HANGMAN_STEPS[Math.min(state.wrong.length, HANGMAN_LIVES)]}`,
    '',
    `\`${shown}\``,
    `▸ Lettres ratées (${state.wrong.length}/${HANGMAN_LIVES}) : ${wrong}`,
    `▸ Vies restantes : ${Math.max(0, lives)}`,
    '',
    `Propose une lettre : *${state.prefix}hangman a*`,
  ].join('\n');
}

/* ── morpion ── */
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const CELLS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

function tttWinner(board) {
  for (const [a, b, c] of LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'draw' : '';
}

function tttBoard(board) {
  const cell = (i) => (board[i] === 'X' ? '❌' : board[i] === 'O' ? '⭕' : CELLS[i]);
  return [
    `${cell(0)} ${cell(1)} ${cell(2)}`,
    `${cell(3)} ${cell(4)} ${cell(5)}`,
    `${cell(6)} ${cell(7)} ${cell(8)}`,
  ];
}

function tttView(state) {
  return [
    '🎮 *MORPION* — tu es ❌, le bot est ⭕',
    '',
    ...tttBoard(state.board),
    '',
    `Joue une case : *${state.prefix}tictactoe 5* (numéros 1 à 9)`,
  ].join('\n');
}

function tttChoose(board) {
  const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const findLine = (mark) => {
    for (const [a, b, c] of LINES) {
      const trio = [a, b, c];
      const mine = trio.filter((i) => board[i] === mark).length;
      const blanks = trio.filter((i) => !board[i]);
      if (mine === 2 && blanks.length === 1) return blanks[0];
    }
    return -1;
  };
  const win = findLine('O');
  if (win >= 0) return win;
  const block = findLine('X');
  if (block >= 0) return block;
  if (empty.includes(4)) return 4;
  const corners = [0, 2, 6, 8].filter((i) => empty.includes(i));
  if (corners.length) return pick(corners);
  return pick(empty);
}

function command(name, aliases, desc, usage, run) {
  return { name, aliases, category: 'game', desc, usage, run };
}

module.exports = [
  command('coin', ['pileface'], 'Lance une pièce (pile ou face)', 'coin', async (ctx) => {
    const result = Math.random() < 0.5 ? 'Pile' : 'Face';
    return ctx.reply(`🪙 La pièce tourne… et tombe sur *${result}* !`);
  }),

  command('dice', ['de', 'dé'], 'Lance un dé (1 à 6, ou 1 à N)', 'dice [faces]', async (ctx) => {
    const faces = Math.min(1000, Math.max(2, Number(ctx.args[0]) || 6));
    const value = 1 + randomInt(faces);
    return ctx.reply(`🎲 Dé ${faces} faces → *${value}*`);
  }),

  command('guess', ['devine'], 'Devine un nombre entre 1 et 100 (sans argument pour commencer)', 'guess [nombre]', async (ctx) => {
    const state = getGame(ctx);
    const text = (ctx.args[0] || '').trim().toLowerCase();

    if (text === 'stop') {
      if (state) setGame(ctx, null);
      return ctx.reply('🛑 Partie abandonnée.');
    }

    if (!state || state.game !== 'guess') {
      const number = 1 + randomInt(100);
      setGame(ctx, { game: 'guess', number, tries: 0 });
      return ctx.reply(`🔢 *Devine le nombre !*\nJ'ai choisi un nombre entre 1 et 100.\nPropose ta réponse : *${ctx.prefix}guess 50*`);
    }

    if (state.game === 'guess' && !/^\d+$/.test(text)) {
      return ctx.reply(`🔢 Propose un nombre entre 1 et 100 (ou *${ctx.prefix}guess stop*).`);
    }

    const value = Number(text);
    state.tries += 1;
    if (value === state.number) {
      setGame(ctx, null);
      return ctx.reply(`🎉 Bravo ! C'était bien *${state.number}*, trouvé en ${state.tries} essai(s).`);
    }
    if (state.tries >= 10) {
      setGame(ctx, null);
      return ctx.reply(`💥 Perdu ! Le nombre était *${state.number}*. Relance avec *${ctx.prefix}guess*.`);
    }
    setGame(ctx, state);
    const hint = value < state.number ? '📈 Plus grand' : '📉 Plus petit';
    return ctx.reply(`${hint} ! (essai ${state.tries}/10)`);
  }),

  command('hangman', ['pendu'], 'Joue au pendu (sans argument pour commencer)', 'hangman [lettre]', async (ctx) => {
    const state = getGame(ctx);
    const letter = (ctx.args.join('') || '').trim().toUpperCase();

    if (letter === 'STOP') {
      if (state && state.game === 'hangman') {
        const word = state.word;
        setGame(ctx, null);
        return ctx.reply(`🛑 Partie abandonnée. Le mot était *${word}*.`);
      }
      return ctx.reply('ℹ️ Aucune partie de pendu en cours.');
    }

    if (!state || state.game !== 'hangman') {
      const word = pick(HANGMAN_WORDS);
      const fresh = { game: 'hangman', word, found: [], wrong: [], prefix: ctx.prefix };
      setGame(ctx, fresh);
      return ctx.reply(`🪢 *PENDU* — devine le mot (${word.length} lettres).\n\n${hangmanView(fresh)}`);
    }

    if (!/^[A-Z]$/.test(letter)) {
      return ctx.reply(`🪢 Envoie *une seule lettre* : ${ctx.prefix}hangman a (ou *${ctx.prefix}hangman stop*).`);
    }
    if (state.found.includes(letter) || state.wrong.includes(letter)) {
      return ctx.reply(`ℹ️ La lettre *${letter}* a déjà été proposée.\n\n${hangmanView(state)}`);
    }

    if (state.word.includes(letter)) {
      state.found.push(letter);
      if ([...state.word].every((ch) => state.found.includes(ch))) {
        setGame(ctx, null);
        return ctx.reply(`🎉 Gagné ! Le mot était *${state.word}*.`);
      }
      setGame(ctx, state);
      return ctx.reply(`✅ Bien joué !\n\n${hangmanView(state)}`);
    }

    state.wrong.push(letter);
    if (state.wrong.length >= HANGMAN_LIVES) {
      const word = state.word;
      setGame(ctx, null);
      return ctx.reply(`💀 Perdu ! Le mot était *${word}*. Relance avec *${ctx.prefix}hangman*.`);
    }
    setGame(ctx, state);
    return ctx.reply(`❌ Raté !\n\n${hangmanView(state)}`);
  }),

  command('rps', ['pfc', 'chifoumi'], 'Pierre-feuille-ciseaux contre le bot', 'rps pierre|feuille|ciseaux', async (ctx) => {
    const aliases = { p: 'pierre', pierre: 'pierre', caillou: 'pierre', f: 'feuille', feuille: 'feuille', papier: 'feuille', c: 'ciseaux', ciseau: 'ciseaux', ciseaux: 'ciseaux' };
    const choice = aliases[(ctx.args[0] || '').trim().toLowerCase()];
    if (!choice) return ctx.reply(`✊ Usage : ${ctx.prefix}rps pierre|feuille|ciseaux`);
    const bot = pick(['pierre', 'feuille', 'ciseaux']);
    const icons = { pierre: '✊', feuille: '✋', ciseaux: '✌️' };
    const wins = { pierre: 'ciseaux', feuille: 'pierre', ciseaux: 'feuille' };
    let verdict = '🤝 Égalité !';
    if (wins[choice] === bot) verdict = '🎉 Tu gagnes !';
    else if (wins[bot] === choice) verdict = '😅 Le bot gagne !';
    return ctx.reply(`✊ *Pierre-feuille-ciseaux*\n▸ Toi : ${icons[choice]} ${choice}\n▸ Bot : ${icons[bot]} ${bot}\n\n${verdict}`);
  }),

  command('tictactoe', ['ttt', 'morpion'], 'Joue au morpion contre le bot (1-9 pour jouer)', 'tictactoe [1-9]', async (ctx) => {
    const raw = (ctx.args[0] || '').trim().toLowerCase();
    const state = getGame(ctx);

    if (raw === 'stop') {
      if (state && state.game === 'tictactoe') {
        setGame(ctx, null);
        return ctx.reply('🛑 Partie de morpion abandonnée.');
      }
      return ctx.reply('ℹ️ Aucune partie de morpion en cours.');
    }

    if (!state || state.game !== 'tictactoe') {
      if (raw) return ctx.reply(`🎮 Aucune partie en cours. Lance *${ctx.prefix}tictactoe* pour commencer.`);
      const fresh = { game: 'tictactoe', board: Array(9).fill(''), prefix: ctx.prefix, wins: 0, losses: 0, draws: 0 };
      setGame(ctx, fresh);
      return ctx.reply(tttView(fresh));
    }

    if (!/^[1-9]$/.test(raw)) return ctx.reply(`🎮 Choisis une case entre 1 et 9 : *${ctx.prefix}tictactoe 5*`);
    const index = Number(raw) - 1;
    if (state.board[index]) return ctx.reply(`⛔ La case ${raw} est déjà prise.\n\n${tttView(state)}`);

    state.board[index] = 'X';
    let result = tttWinner(state.board);
    if (result !== 'X' && result !== 'draw') {
      state.board[tttChoose(state.board)] = 'O';
      result = tttWinner(state.board);
    }

    if (result === 'X' || result === 'O' || result === 'draw') {
      const score = `Score de la session — toi ${state.wins + (result === 'X' ? 1 : 0)} · bot ${state.losses + (result === 'O' ? 1 : 0)} · nuls ${state.draws + (result === 'draw' ? 1 : 0)}`;
      setGame(ctx, null);
      const head = result === 'X' ? '🎉 Tu gagnes !' : result === 'O' ? '🤖 Le bot gagne cette manche !' : '🤝 Match nul !';
      return ctx.reply(`${head}\n\n${tttBoard(state.board).join('\n')}\n\n${score}\nRelance avec *${ctx.prefix}tictactoe*.`);
    }

    setGame(ctx, state);
    return ctx.reply(`🎮 Ton coup est joué, au tour du bot.\n\n${tttView(state)}`);
  }),
];
