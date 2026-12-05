// Scramble: five scrambled words on a daily theme, shortest first. Type each answer; a hint pins the
// first letter; skip around in any order. Rules, scoring and the result format from Kin/ScrambleGame.swift;
// the screen from ScrambleGameView.swift and ScrambleViews.swift. The day's set, its jumbles and every
// other spelling the phone accepts come from daily_puzzles (Kin/ScheduleExportWords.swift).
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame } from '../state.js';
import { GameBar, Icon, useToast, Countdown, Sheet, reducedMotion, vibrate, useKeys } from '../ui.js';
import { ShareButton, panel, tiles, pill, COLORS } from '../share-card.js';
import { loadCss, points, GroupTodayCard, Confirm, TypeBar, forwardKey } from './wordsShared.js';

loadCss('scramble');

const ID = 'scramble';
const key = () => `scramble.${state.today}.${state.user.id}`;
const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 250) : ms));
const cap = (w = '') => w.charAt(0) + w.slice(1).toLowerCase();
const CHEERS = ['Nice!', 'Got it!', 'Yes!', 'Lovely!', 'Brilliant!'];
const SOLVED = '🟩', HINTED = '🟨', MISSED = '⬜';

/** The answer counts if it's the word, or another real word of exactly its letters (ScrambleGame.accepts). */
const accepts = (puzzle, typed, i) => typed === puzzle.ordered[i] || (puzzle.alternates?.[i] || []).includes(typed);

/** The jumble with the first letter pulled to the front, once a hint is used. */
function hinted(scramble, word) {
  const rest = [...scramble];
  const at = rest.indexOf(word[0]);
  if (at >= 0) rest.splice(at, 1);
  return word[0] + rest.join('');
}

/** A point a word; all five is 6. Hints are free. */
const score = (solved) => (solved >= 5 ? 6 : solved);
/** One square per word in order: green solved, yellow solved with the hint, white missed. */
const detail = (p, count) => Array.from({ length: count }, (_, i) => (p.solved.includes(i) ? (p.hinted.includes(i) ? HINTED : SOLVED) : MISSED)).join('');
const marksOf = (d) => [...d].filter((c) => c !== '️');

/** A finished result read back from its detail (ScrambleGame.Summary), from either app. */
export function summary(row) {
  const marks = marksOf(row.detail);
  const solved = marks.filter((c) => c === SOLVED || c === HINTED).length;
  const hints = marks.filter((c) => c === HINTED).length;
  const words = solved === 5 ? 'All five words' : `${solved} of 5 words`;
  return { solved, hints, line: hints === 0 ? words : `${words}, ${hints} hint${hints === 1 ? '' : 's'}` };
}

/** ScrambleShareCard: one tile a word, solved, solved with a hint or missed. Never the words. */
function scrambleCard(number, row) {
  const s = summary(row);
  const cells = marksOf(row.detail).map((m) => (m === SOLVED ? { color: COLORS.sage } : m === HINTED
    ? { color: COLORS.honey, icon: '💡', iconSize: 20 } : { color: '#48484A' }));
  return {
    name: `scramble-${number}`, kicker: 'SCRAMBLE', number, tint: '#6699FF', big: { value: `${s.solved}/5`, size: 40, label: 'words' },
    blocks: [panel(tiles([cells], { size: 50, gap: 8 })), pill(points(row.score), 'star', COLORS.honey)],
  };
}

function progress(puzzle) {
  const saved = local.get(key());
  const ok = (list) => Array.isArray(list) && list.every((i) => Number.isInteger(i) && i >= 0 && i < puzzle.ordered.length);
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  if (saved && ok(saved.solved) && ok(saved.hinted)) {
    return { solved: saved.solved, hinted: saved.hinted, finished: !!saved.finished, answers: obj(saved.answers), misses: obj(saved.misses) };
  }
  return { solved: [], hinted: [], finished: false, answers: {}, misses: {} };
}

const MAX_MISSES = 6;

/** What the result keeps in `play` (ScramblePlay in Kin/PlayScramble.swift): per word, shortest first, what was
    typed, the hint, solved and the misses; and the order they were solved in. */
export function playFrom(p, count) {
  const words = Array.from({ length: count }, (_, i) => {
    const w = { hint: p.hinted.includes(i), solved: p.solved.includes(i) };
    if (p.answers?.[i]) w.typed = p.answers[i];
    const misses = (p.misses?.[i] || []).slice(-MAX_MISSES);
    if (misses.length) w.misses = misses;
    return w;
  });
  return { words, order: p.solved };
}

const Marks = ({ detail: d, size = 9 }) => html`<span class="scramble-marks" style=${`--sq:${size}px`} aria-hidden="true">
  ${marksOf(d).map((c) => html`<span class=${`sq ${c === SOLVED ? 'solved' : c === HINTED ? 'hinted' : ''}`}></span>`)}</span>`;

// ---------------------------------------------------------------------------------------------
// The game

function ScrambleGame() {
  const s = useStore();
  const puzzle = s.puzzles.scramble;
  const words = puzzle.ordered;
  const result = myDaily(ID);
  const [p, setP] = useState(() => progress(puzzle));
  const unsolvedOf = (pr) => words.map((_, i) => i).filter((i) => !pr.solved.includes(i));
  const [current, setCurrent] = useState(() => unsolvedOf(progress(puzzle))[0] ?? 0);
  const [typed, setTypedState] = useState('');
  const live = useRef('');
  const setTyped = (v) => { live.current = v; setTypedState(v); if (input.current && input.current.value !== v) input.current.value = v; };
  // Letters as shown, per word; Shuffle mixes them again (on this device, just for now).
  const [shown, setShown] = useState(() => Object.fromEntries(progress(puzzle).hinted.map((i) => [i, hinted(puzzle.scrambles[i], words[i])])));
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(() => !local.get('scramble.seenHelp', false));
  const [confirm, setConfirm] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const rows = useRef([]);

  const over = p.solved.length === words.length || p.finished || !!result;
  const unsolved = unsolvedOf(p);
  const flash = (message) => { toast(message); setAnnounce(message); };
  const update = (next) => { setP(next); local.set(key(), next); };
  const letters = (i) => shown[i] ?? puzzle.scrambles[i];

  useEffect(() => {
    local.set('scramble.seenHelp', true);
    // Finished here but not recorded (closed mid-celebration): record it now.
    if (!result && over) finish(p);
  }, []);

  // Keep the word being answered in view, above the phone's keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    const show = () => { if (document.activeElement === input.current) rows.current[current]?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); };
    show();
    vv?.addEventListener('resize', show);
    return () => vv?.removeEventListener('resize', show);
  }, [current]);

  const nextUnsolved = (after, list) => list.find((i) => i > after) ?? list[0] ?? after;

  const finish = async (final) => {
    if (finishing) return;
    setFinishing(true);
    input.current?.blur();
    const done = { ...final, finished: true };
    update(done);
    recordDaily(ID, score(done.solved.length), detail(done, words.length), playFrom(done, words.length));
    const all = done.solved.length === words.length;
    if (all) flash('All five!');
    await wait(all ? 1300 : 300);
    setShowResults(true);
  };

  const solve = (i, answer) => {
    const next = { ...p, solved: [...p.solved, i], answers: { ...p.answers, [i]: answer } };
    update(next);
    setTyped('');
    vibrate([10, 50, 10]);
    const word = words[i];
    const left = words.length - next.solved.length;
    const cheer = CHEERS[next.solved.length % 5];
    toast(answer === word ? cheer : `${cheer} ${cap(word)}`);
    setAnnounce(`${cap(word)}. ${left === 0 ? 'All five!' : `${left} to go.`}`);
    if (left === 0) finish(next);
    else if (i === current) setCurrent(nextUnsolved(i, unsolvedOf(next)));
  };

  const submit = () => {
    const answer = live.current;
    if (over || finishing || !answer) return;
    // The word I'm on first, then any other I haven't solved (typed ahead is fine).
    const order = [current, ...unsolved.filter((i) => i !== current)];
    const hit = order.find((i) => !p.solved.includes(i) && accepts(puzzle, answer, i));
    if (hit != null) return solve(hit, answer);
    setShake((n) => n + 1);
    vibrate([30, 40, 30]);
    update({ ...p, misses: { ...p.misses, [current]: [...(p.misses?.[current] || []), answer].slice(-MAX_MISSES) } });
    const word = words[current];
    if (answer.length !== word.length) flash(`This one has ${word.length} letters`);
    else if ([...answer].sort().join('') !== [...word].sort().join('')) flash('Use the letters shown');
    else flash('Not quite. Try another order');
  };

  const pick = (i) => {
    if (over || p.solved.includes(i)) return;
    setCurrent(i);
    setTyped('');
    input.current?.focus();
  };

  const hint = () => {
    if (p.hinted.includes(current) || p.solved.includes(current)) return;
    const word = words[current];
    update({ ...p, hinted: [...p.hinted, current] });
    setShown({ ...shown, [current]: hinted(letters(current), word) });
    setAnnounce(`It starts with ${word[0]}.`);
    input.current?.focus();
  };

  const reshuffle = () => {
    if (p.solved.includes(current)) return;
    const base = letters(current);
    const pinned = p.hinted.includes(current);
    const before = [...(pinned ? base.slice(1) : base)];
    let rest = [...before];
    while (rest.join('') === before.join('') && new Set(rest).size > 1) {
      for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    }
    const mixed = (pinned ? base[0] : '') + rest.join('');
    setShown({ ...shown, [current]: mixed });
    setAnnounce(mixed.split('').join(' '));
  };

  const skip = () => {
    setCurrent(nextUnsolved(current, unsolved));
    setTyped('');
    input.current?.focus();
  };

  useKeys((e) => {
    if (over || finishing) return;
    if (forwardKey(e, input)) return;
    if (e.key === 'Enter') submit();
  });

  const bar = html`<${GameBar} title="Scramble" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => { input.current?.blur(); setHelp(true); }} />`;
  const helpSheet = html`<${ScrambleHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (showResults && myDaily(ID)) {
    return html`<div class="game scramble-game">${bar}<${ScrambleResults} puzzle=${puzzle} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  const solvedHere = p.solved.includes(current);
  const usedHint = p.hinted.includes(current);
  return html`<div class="game scramble-game">
    ${bar}
    <div class="scramble-scroll">
      <section class="scramble-theme" aria-label=${`Today's theme: ${puzzle.theme}`}>
        <p class="scramble-kicker" aria-hidden="true">TODAY'S THEME</p>
        <h2 aria-hidden="true">${puzzle.theme}</h2>
      </section>
      <ul class="scramble-rows" aria-label="Words">
        ${words.map((word, i) => {
          const solved = p.solved.includes(i);
          const hint = p.hinted.includes(i);
          const selected = i === current && !over;
          const shownLetters = solved ? word : letters(i);
          const label = solved ? `Word ${i + 1}: ${cap(word)}, solved`
            : `Word ${i + 1}, ${word.length} letters: ${[...shownLetters].join(' ')}${hint ? `. Starts with ${word[0]}` : ''}`;
          return html`<li key=${i} ref=${(el) => { rows.current[i] = el; }}>
            <button class=${`scramble-row ${selected ? 'selected' : ''} ${solved ? 'solved' : ''} ${selected && shake ? 'shake' : ''}`} onClick=${() => pick(i)}
                disabled=${over} aria-pressed=${selected} aria-label=${label} key=${selected ? `s${shake}` : 'n'}>
              <span class="scramble-letters" aria-hidden="true">
                ${[...shownLetters].map((c, j) => html`<span class=${`scramble-tile ${solved ? 'solved' : hint && j === 0 ? 'pinned' : ''}`} key=${j}>${c}</span>`)}
              </span>
              <span class="scramble-status" aria-hidden="true">${solved ? (hint ? '💡' : html`<span class="scramble-check">✓</span>`) : selected ? '⌨️' : ''}</span>
            </button>
          </li>`;
        })}
      </ul>
      <div class=${`scramble-controls ${over ? 'hidden' : ''}`}>
        <div class="button-row">
          <button class="btn outlined" onClick=${hint} disabled=${usedHint || solvedHere || over || finishing}
              aria-description="Shows the first letter. Hints don't cost points."><${Icon} name="bulb" size=${18} /> ${usedHint ? 'Hint Used' : 'Hint'}</button>
          <button class="btn outlined" onClick=${reshuffle} disabled=${over || finishing}
              aria-description="Mixes this word's letters again"><${Icon} name="shuffle" size=${18} /> Shuffle</button>
          <button class="btn outlined" onClick=${skip} disabled=${p.solved.length >= words.length - 1 || over || finishing}
              aria-description="Moves to the next word. You can come back.">Skip <span aria-hidden="true">⏭</span></button>
        </div>
        <button class="btn outlined wide" onClick=${() => { input.current?.blur(); setConfirm(true); }} disabled=${over || finishing}
            aria-description="Ends the game and shows the answers">I'm Done</button>
      </div>
    </div>
    ${!over && html`<${TypeBar} inputRef=${input} value=${typed} onInput=${setTyped} onSubmit=${submit} max=${8}
        placeholder=${`Word ${current + 1}: ${words[current].length} letters`} label=${`Answer for word ${current + 1}`}
        button="Check answer" ready=${typed.length >= 4 && !finishing} />`}
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
    <${Confirm} open=${confirm} title=${`Finish with ${p.solved.length} of 5?`} message="You'll get a point for each word you've solved."
        yes="Finish and See Answers" no="Keep Going" onYes=${() => { setConfirm(false); finish(p); }} onClose=${() => setConfirm(false)} />
  </div>`;
}

function ScrambleResults({ puzzle, toast }) {
  const mine = myDaily(ID);
  const s = summary(mine);
  const marks = marksOf(mine.detail);
  const title = s.solved === 5 ? 'All five!' : s.solved >= 3 ? 'Nicely done!' : s.solved >= 1 ? 'Good effort!' : 'Next time';
  const share = `Scramble No. ${puzzle.number} 🔀\n${mine.detail}\n${s.line} · ${points(mine.score)} · Kin-Chat`;
  return html`<div class="results">
    <section class="result-head">
      <h2>${title}</h2>
      <p class="muted">${s.line}.</p>
      <p class=${`points-pill scramble ${mine.score ? '' : 'zero'}`}>${points(mine.score)}</p>
    </section>
    <section class="card scramble-answers" aria-labelledby="scramble-theme-title">
      <h2 id="scramble-theme-title" class="card-title">${puzzle.theme}</h2>
      <ul>
        ${puzzle.ordered.map((word, i) => {
          const mark = marks[i] || MISSED;
          const how = mark === SOLVED ? 'solved' : mark === HINTED ? 'solved with a hint' : 'missed';
          return html`<li class=${mark === MISSED ? 'missed' : ''} aria-label=${`${cap(word)}: ${how}`}>
            <span class=${`scramble-mark ${mark === SOLVED ? 'solved' : mark === HINTED ? 'hinted' : ''}`} aria-hidden="true">${mark === SOLVED ? '✓' : mark === HINTED ? '💡' : ''}</span>
            <strong aria-hidden="true">${word}</strong>
          </li>`;
        })}
      </ul>
    </section>
    <section class="card share-card">
      <${Marks} detail=${mine.detail} size=${36} />
      <${ShareButton} text=${share} card=${() => scrambleCard(puzzle.number, mine)} toast=${toast} />
    </section>
    <${Countdown} label="Next scramble in" />
    <${GroupTodayCard} game=${ID} line=${(r) => summary(r).line} trailing=${(r) => html`<${Marks} detail=${r.detail} size=${9} />`} />
  </div>`;
}

function ScrambleHelp({ open, onClose }) {
  const tiles = (word, cls) => html`<span class="scramble-letters">${[...word].map((c) => html`<span class=${`scramble-tile ${cls}`}>${c}</span>`)}</span>`;
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to Play">
    <h2 class="sheet-title">How to Play</h2>
    <p class="muted">Five words on today's theme, with their letters mixed up. Type each one to unscramble it.</p>
    <div class="card scramble-help-example" role="img" aria-label="Example. Theme: Breakfast. S T O A T unscrambles to toast.">
      <strong>Theme: Breakfast</strong>
      ${tiles('STOAT', '')}
      <span class="muted" aria-hidden="true">↓</span>
      ${tiles('TOAST', 'solved')}
    </div>
    <ul class="facts">
      <li>Tap a word to work on it, or Skip to come back later. Words run shortest first.</li>
      <li>Stuck? A hint shows the first letter. Hints are free.</li>
      <li>Shuffle mixes the letters again, for a fresh look.</li>
      <li>A point for each word, and 6 for all five. No timer, no wrong-answer penalty.</li>
      <li>Everyone in your group gets the same five, new each midnight.</li>
      <li>Close it any time. Your words wait for you.</li>
    </ul>
  </${Sheet}>`;
}

export default {
  id: ID,
  title: 'Scramble',
  pitch: 'Unscramble 5 mixed-up words',
  emoji: '🔀',
  short: 'Scramble',
  Game: ScrambleGame,
  tile(puzzle) {
    const p = progress(puzzle);
    return p.solved.length || p.hinted.length ? { status: 'midway', line: `${p.solved.length} of 5 words` } : { status: 'fresh' };
  },
  done: (row) => summary(row).line,
  cell: (row) => html`<${Marks} detail=${row.detail} size=${5} />`,
};
