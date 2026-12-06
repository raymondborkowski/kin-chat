// Daily Word: the same five-letter word for everyone, six tries. Rules from Kin/WordGame.swift.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { marks, hardModeProblem, wordGrid, wordPoints, wordScore, wordShareText, wordStats, weekday, ordinal } from './core.js';
import { state, useStore, local, myWord, recordWord, closeGame, leagueWord, nameOf, person, openTheirGame } from './state.js';
import { GameBar, Icon, Avatar, MiniGrid, useToast, Countdown, Sheet, reducedMotion, vibrate, useKeys } from './ui.js';
import { ShareButton, panel, tiles, pill, row, COLORS } from './share-card.js';
import './plays/playsA.js';

let validWords;
const wordsReady = fetch(new URL('../data/words.json', import.meta.url)).then((r) => r.json()).then((list) => { validWords = new Set(list); });

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const FLIP = 300; // ms between tiles turning over
const CHEERS = ['Genius!', 'Magnificent!', 'Impressive!', 'Splendid!', 'Great!', 'Phew!'];

// Per account, not per group: a half-played puzzle follows you when you switch groups.
const guessesKey = () => `word.${state.today}.${state.user.id}`;
const hardKey = () => `word.hard.${state.today}.${state.user.id}`;

export function WordGame() {
  const s = useStore();
  const puzzle = s.puzzles.word;
  const answer = puzzle.answer.toUpperCase();
  const result = myWord();
  const [guesses, setGuesses] = useState(() => {
    const saved = local.get(guessesKey(), []);
    return result && !saved.length ? [] : saved;
  });
  const [current, setCurrentState] = useState('');
  // Fast typists press keys faster than Preact re-renders, so the live value lives in a ref too.
  const live = useRef('');
  const setCurrent = (v) => { live.current = v; setCurrentState(v); };
  const [revealing, setRevealing] = useState(null);
  const [won, setWon] = useState(false);
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(() => !local.get('word.seenHelp', false));
  const [hard, setHard] = useState(() => local.get('word.hardMode', false));
  const [showResults, setShowResults] = useState(!!result);
  const [toastView, toast] = useToast();

  const finished = !!result || guesses.at(-1) === answer || guesses.length === 6;
  const canType = !finished && revealing == null;

  useEffect(() => { local.set('word.seenHelp', true); }, []);
  useEffect(() => { local.set('word.hardMode', hard); }, [hard]);

  const type = (letter) => {
    if (!canType || live.current.length >= 5) return;
    setCurrent(live.current + letter);
    vibrate(5);
  };
  const del = () => { if (canType && live.current) setCurrent(live.current.slice(0, -1)); };

  const reject = (message) => {
    vibrate([30, 40, 30]);
    setShake((n) => n + 1);
    toast(message);
  };

  const submit = async () => {
    const word = live.current;
    if (!canType) return;
    if (word.length < 5) return reject('Not enough letters');
    await wordsReady.catch(() => {});
    if (validWords && !validWords.has(word.toLowerCase())) return reject('Not in word list');
    if (hard) { const problem = hardModeProblem(word, guesses, answer); if (problem) return reject(problem); }
    // A game earns its star only if every guess was made in hard mode.
    if (!guesses.length || !hard) local.set(hardKey(), hard);
    const next = [...guesses, word];
    setGuesses(next);
    local.set(guessesKey(), next);
    setCurrent('');
    reveal(next);
  };

  const reveal = (next) => {
    const row = next.length - 1;
    setRevealing(row);
    const quick = reducedMotion();
    const done = quick ? 250 : FLIP * 4 + 520;
    setTimeout(() => {
      setRevealing(null);
      const solved = next[row] === answer;
      if (!solved && next.length < 6) return;
      if (solved) { setWon(true); vibrate([10, 60, 10]); toast(CHEERS[row]); } else { vibrate([40, 60, 40]); toast(answer, 2400); }
      recordWord({ guesses: next.length, solved, grid: wordGrid(next, answer), play: { guesses: next, hard: local.get(hardKey(), false) } });
      setTimeout(() => setShowResults(true), quick ? 900 : 1700);
    }, done);
  };

  // A hardware keyboard types straight into the board.
  useKeys((e) => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); } else if (e.key === 'Backspace') del();
    else if (/^[a-z]$/i.test(e.key)) type(e.key.toUpperCase());
  });

  // What each key has taught you; the row being revealed waits for its tiles.
  const known = {};
  guesses.forEach((g, i) => {
    if (i === revealing) return;
    marks(g, answer).forEach((m, j) => {
      const was = known[g[j]];
      if (was === 'hit' || (was === 'near' && m === 'miss')) return;
      known[g[j]] = m;
    });
  });

  const subtitle = `No. ${puzzle.number} · ${weekday(state.today)}`;
  const bar = html`<${GameBar} title=${html`Daily Word${hard ? html` <span class="hard-star" aria-label="Hard mode">★</span>` : ''}`}
      subtitle=${subtitle} onBack=${closeGame} onHelp=${() => setHelp(true)} />`;

  if (showResults && myWord()) {
    return html`<div class="game word-game">${bar}<${WordResults} answer=${answer} number=${puzzle.number} toast=${toast} guesses=${guesses} />${toastView}</div>`;
  }

  return html`<div class="game word-game">
    ${bar}
    <div class=${`board ${shake ? 'shake' : ''}`} key=${`shake${shake}`} role="grid" aria-label="Board"
         aria-describedby="board-status">
      ${Array.from({ length: 6 }, (_, row) => {
        const entered = row < guesses.length;
        const text = entered ? guesses[row] : row === guesses.length ? current : '';
        const m = entered ? marks(guesses[row], answer) : null;
        const winning = won && row === guesses.length - 1 && revealing == null;
        return html`<div class=${`board-row ${winning ? 'win' : ''}`} role="row" key=${row}>
          ${Array.from({ length: 5 }, (_, col) => {
            const letter = text[col] || '';
            const cls = ['tile', letter && !m ? 'filled' : '', m ? `mark ${m[col]}` : '', row === revealing ? 'flip' : '', row === guesses.length ? 'current' : ''];
            return html`<div class=${cls.join(' ')} role="gridcell" style=${`--i:${col}`} key=${col}
                aria-label=${letter ? `${letter}${m ? `, ${m[col] === 'hit' ? 'correct' : m[col] === 'near' ? 'elsewhere' : 'not in word'}` : ''}` : 'empty'}>${letter}</div>`;
          })}
        </div>`;
      })}
    </div>
    <p id="board-status" class="sr-only" aria-live="polite">
      ${current ? `Typing ${current.split('').join(' ')}` : guesses.length ? `${guesses.length} of 6 guesses used` : 'Type a five-letter word'}
    </p>
    ${finished && revealing == null
      ? html`<div class="bottom-action"><button class="btn filled wide" onClick=${() => setShowResults(true)}>
          <${Icon} name="group" size=${20} /> See how you compare</button></div>`
      : html`<div class="keyboard" role="group" aria-label="Keyboard">
          ${ROWS.map((letters, r) => html`<div class="key-row">
            ${r === 2 && html`<button class=${`key wide ${current.length === 5 ? 'ready' : ''}`} onClick=${submit} aria-label="Enter">ENTER</button>`}
            ${[...letters].map((l) => html`<button class=${`key ${known[l] || ''}`} onClick=${() => type(l)}
                aria-label=${`${l}${known[l] ? `, ${known[l] === 'hit' ? 'correct spot' : known[l] === 'near' ? 'in the word' : 'not in the word'}` : ''}`}>${l}</button>`)}
            ${r === 2 && html`<button class="key wide" onClick=${del} aria-label="Delete"><${Icon} name="backspace" size=${22} /></button>`}
          </div>`)}
        </div>`}
    ${toastView}
    <${WordHelp} open=${help} onClose=${() => setHelp(false)} hard=${hard} setHard=${setHard} started=${guesses.length > 0 && !finished} />
  </div>`;
}

const WORD_COLORS = { '🟩': COLORS.hit, '🟨': COLORS.near };

/** WordShareCard: the score, the colored tiles (never the letters), and the streak or hard mode. */
function wordCard(number, result, { hard, streak }) {
  const rows = result.grid.split('\n').filter(Boolean).map((r) => [...r].filter((c) => c !== '\uFE0F').map((c) => ({ color: WORD_COLORS[c] || COLORS.miss })));
  const pills = [
    ...(streak > 1 ? [pill(`${streak}-day streak`, '🔥', COLORS.accent)] : []),
    ...(hard ? [pill('Hard mode', 'star', COLORS.near)] : []),
  ];
  if (!pills.length) pills.push(pill(result.solved ? 'Solved' : 'Not this time', result.solved ? 'check' : '🌙', COLORS.hit));
  return {
    name: `daily-word-${number}`, kicker: 'DAILY WORD', number, tint: COLORS.accent, glow: COLORS.hit,
    big: `${result.solved ? result.guesses : 'X'}/6`,
    blocks: [panel(tiles(rows, { size: 44, radius: 9 })), pills.length > 1 ? row(pills) : pills[0]],
  };
}

function WordResults({ answer, number, toast, guesses: typed = [] }) {
  const mine = myWord();
  // My board, letters and all: what I typed on this device, else what was saved with my result.
  let saved = mine.play;
  if (typeof saved === 'string') { try { saved = JSON.parse(saved); } catch { saved = null; } }
  const board = (typed.length ? typed : saved?.guesses || []).map((g) => String(g).toUpperCase()).filter((g) => g.length === 5);
  const today = leagueWord().filter((r) => r.day === state.today)
    .sort((a, b) => (nameOf(a.person_id) === 'You' ? -1 : nameOf(b.person_id) === 'You' ? 1 : nameOf(a.person_id).localeCompare(nameOf(b.person_id))));
  const others = today.filter((r) => r.person_id !== mine.person_id);
  let standing;
  if (!mine.solved) standing = 'Tomorrow’s a fresh one';
  else if (!others.length) standing = 'First in your group to finish';
  else {
    const ahead = others.filter((r) => wordScore(r) < wordScore(mine)).length;
    const tied = others.some((r) => wordScore(r) === wordScore(mine));
    standing = ahead === 0 && !tied ? 'Leading your group so far' : `${tied ? 'Tied for ' : ''}${ordinal(ahead + 1)} in your group so far`;
  }
  const streak = wordStats(state.myWords, state.today).current;
  const extras = { hard: local.get(hardKey(), false), streak };
  return html`<div class="results">
    <section class="result-head">
      <h2>${mine.solved ? `Solved in ${mine.guesses}` : 'So close'}</h2>
      <p class="muted">The word was <strong class="answer-word">${answer}</strong>.${mine.solved ? ' Nice work!' : ''}</p>
      ${mine.solved && html`<p class="points-pill word">+${wordPoints(mine)} points this week</p>`}
      <p class="standing">${standing}</p>
    </section>
    <section class="card share-card">
      ${board.length
        ? html`<div class="pa-board result-board">${board.map((g, i) => {
            const m = marks(g, answer);
            return html`<div class="pa-board-row" key=${i}>${[...g].map((l, j) => html`<span class=${`tile mark ${m[j]}`}>${l}</span>`)}</div>`;
          })}</div>`
        : html`<${MiniGrid} grid=${mine.grid} size=${22} />`}
      ${streak > 1 && html`<p class="streak"><${Icon} name="flame" size=${18} /> ${streak}-day streak</p>`}
      <${ShareButton} text=${wordShareText(number, mine, extras)} card=${() => wordCard(number, mine, extras)} toast=${toast} />
    </section>
    <${Countdown} label="Next word in" />
    <${GroupToday} title="Your group today" game="word" rows=${today.map((r) => ({
      id: r.person_id, line: r.solved ? `Solved in ${r.guesses}` : 'Played',
      trailing: html`<${MiniGrid} grid=${r.grid} size=${7} />`,
    }))} />
  </div>`;
}

/** From a game's results, someone's game today. The "their game" sheet lives on the tabs, so the game closes
    first and the sheet opens over Today. */
/** Someone's game, over this game's results (the sheet opens on top; the game stays open). */
export function openTheirGameFromResults(personId, game) {
  openTheirGame(personId, game, state.today);
}

/** Everyone who's played today. With `game`, other people's rows open their game. */
export function GroupToday({ title, rows, game, empty = "Nobody else has played yet. You're first." }) {
  const opens = (row) => game && row.id !== state.me.id;
  const open = (row) => openTheirGameFromResults(row.id, game);
  return html`<section class="card group-today" aria-labelledby="group-today-title">
    <h2 id="group-today-title" class="card-title">${title}</h2>
    ${rows.length ? html`<ul class="list">
      ${rows.map((row) => html`<li class=${`list-row ${row.id === state.me.id ? 'me' : ''} ${opens(row) ? 'pa-open' : ''}`} key=${row.id}
          role=${opens(row) ? 'button' : null} tabindex=${opens(row) ? 0 : null}
          aria-label=${opens(row) ? `${nameOf(row.id)}: ${row.line}. Shows their game` : null}
          onClick=${opens(row) ? () => open(row) : null}
          onKeyDown=${opens(row) ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(row)) : null}>
        <${Avatar} person=${person(row.id)} size=${36} />
        <span class="list-text"><strong>${nameOf(row.id)}${row.crown ? ' 👑' : ''}</strong><small>${row.line}</small></span>
        <span class="list-trailing">${row.trailing}</span>
        ${opens(row) && html`<span class="pa-chevron" aria-hidden="true">›</span>`}
      </li>`)}
    </ul>` : html`<p class="muted">${empty}</p>`}
  </section>`;
}

function WordHelp({ open, onClose, hard, setHard, started }) {
  const example = (word, index, mark, note) => html`<div class="help-example">
    <div class="help-tiles" aria-hidden="true">${[...word].map((l, i) => html`<span class=${`tile small ${i === index ? `mark ${mark}` : 'filled'}`}>${l}</span>`)}</div>
    <p>${note}</p></div>`;
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">Guess the word in 6 tries. Type a word and tap Enter.</p>
    <div class="card">
      ${example('PLANT', 0, 'hit', 'P is in the word, in the right spot.')}
      ${example('HONEY', 1, 'near', 'O is in the word, but in a different spot.')}
      ${example('CHAIR', 3, 'miss', "I isn't in the word.")}
    </div>
    <label class="card switch-row">
      <span><strong><${Icon} name="star" size=${18} /> Hard mode</strong>
        <small>Every hint has to be used in your next guesses. Games played start to finish in hard mode get a ★.</small>
        ${started && html`<small class="accent-text">${hard ? "Applies from your next guess. This game won't get a ★ if it started without it." : "Turning it off now means this game won't get a ★."}</small>`}
      </span>
      <input type="checkbox" role="switch" class="switch" checked=${hard} onChange=${(e) => setHard(e.currentTarget.checked)} />
    </label>
    <ul class="facts">
      <li>Everyone in your group gets the same word.</li>
      <li>A new word arrives at midnight.</li>
      <li>Your result counts in your group's league.</li>
    </ul>
  </${Sheet}>`;
}

