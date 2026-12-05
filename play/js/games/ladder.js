// Word Ladder: climb from a start word to a goal word, one letter at a time, every step a real word.
// Rules, scoring and the result format from Kin/LadderGame.swift; the screen from LadderGameView.swift
// and LadderViews.swift. The day's ladder comes from daily_puzzles (Kin/ScheduleExportWords.swift).
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame } from '../state.js';
import { GameBar, useToast, Countdown, Sheet, reducedMotion, vibrate, useKeys } from '../ui.js';
import { ShareButton, panel, pill, tile, COLORS } from '../share-card.js';
import { loadCss, points, GroupTodayCard, Confirm, TypeBar, forwardKey } from './wordsShared.js';

loadCss('ladder');

const ID = 'ladder';
const key = () => `ladder.${state.today}.${state.user.id}`;
const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 250) : ms));

// Four letters: the generated list (data/ladder.json). Five: the Daily Word's guesses (data/words.json).
let lists;
const loadLists = () => (lists ??= Promise.all([
  fetch(new URL('../../data/ladder.json', import.meta.url)).then((r) => r.json()),
  fetch(new URL('../../data/words.json', import.meta.url)).then((r) => r.json()),
]).then(([four, five]) => ({ four: new Set(four), five: new Set(five) })));

// ---------------------------------------------------------------------------------------------
// Rules (LadderGame)

const isWord = (word, l) => (word.length === 4 ? l.four.has(word.toUpperCase()) : word.length === 5 ? l.five.has(word.toLowerCase()) : false);
const changes = (a, b) => [...a].filter((c, i) => i < b.length && c !== b[i]).length + Math.abs(a.length - b.length);
export const changedIndex = (a, b) => {
  const diffs = [...a].map((c, i) => (c !== b[i] ? i : -1)).filter((i) => i >= 0);
  return a.length === b.length && diffs.length === 1 ? diffs[0] : null;
};

/** Why `word` can't come next after `ladder` (start first), or null if it can. */
function problem(word, ladder, l) {
  const last = ladder.at(-1);
  if (word.length !== last.length) return `Use ${last.length} letters`;
  if (word === last) return 'Change one letter';
  if (ladder.includes(word)) return 'Already on your ladder';
  if (changes(last, word) !== 1) return 'Change just one letter';
  if (!isWord(word, l)) return 'Not in the word list';
  return null;
}

/** 6 for par (or better), a point less per extra step, at least 1 for finishing; giving up is 0. */
const score = (steps, par, solved) => (solved ? Math.max(1, 6 - Math.max(0, steps - par)) : 0);
const detail = (steps, par, solved) => (solved ? `${steps} steps, par ${par}` : `Gave up after ${steps} steps, par ${par}`);

/** A finished result read back from its detail (LadderGame.Summary), from either app. */
export function summary(row) {
  const numbers = (row.detail.match(/\d+/g) || []).map(Number);
  const s = { solved: !row.detail.startsWith('Gave up'), steps: numbers[0] ?? 0, par: numbers[1] ?? 0 };
  if (!s.solved) s.line = 'Gave up';
  else if (s.steps < s.par) s.line = `Under par! ${s.steps} steps`;
  else if (s.steps === s.par) s.line = `Par, ${s.steps} steps`;
  else s.line = `${s.steps} steps, ${s.steps - s.par} over par`;
  s.squares = s.solved ? '🟩'.repeat(Math.min(s.steps, s.par)) + '🟨'.repeat(Math.max(0, s.steps - s.par)) : `${'⬜'.repeat(s.steps)}🏳️`;
  return s;
}

const shareTextFor = (number, row) => {
  const s = summary(row);
  return `Word Ladder No. ${number} 🪜\n${s.squares}\n${s.line} · par ${s.par} · ${points(row.score)} · Kin-Chat`;
};

/** Rungs from the bottom up, one per step: green up to par, honey past it, gray if they gave up. */
const rungs = (s) => {
  const count = Math.min(Math.max(s.steps, 1), 9);
  return {
    height: count * 26 + 12,
    draw(ctx, x, y, w) {
      const cx = x + w / 2, h = count * 26 + 12;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect?.(cx + side * 81 - 4, y, 8, h, 4);
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fill();
      }
      for (let i = 0; i < count; i++) {
        const color = !s.solved ? 'rgba(255,255,255,.3)' : i < s.par ? COLORS.sage : COLORS.honey;
        tile(ctx, cx - 75, y + h - 10 - 18 - i * 26, 150, 18, 6, color, { glow: s.solved });
      }
    },
  };
};

/** LadderShareCard: par, the points and the climb as rungs. Never the words. */
const ladderCard = (number, row) => {
  const s = summary(row);
  return {
    name: `word-ladder-${number}`, kicker: 'WORD LADDER', number, tint: '#5CCC80', subtitle: `Par ${s.par}`, big: `+${row.score}`,
    blocks: [panel(rungs(s)), pill(s.line, s.solved ? '🏁' : '🏳️', COLORS.sage)],
  };
};

function progress(puzzle) {
  const saved = local.get(key());
  const length = puzzle.start.length;
  const tookBack = Array.isArray(saved?.tookBack) ? saved.tookBack : [];
  if (saved && Array.isArray(saved.steps) && saved.steps.every((w) => w.length === length)) return { steps: saved.steps, gaveUp: !!saved.gaveUp, tookBack };
  return { steps: [], gaveUp: false, tookBack: [] };
}

const MAX_TOOK_BACK = 20;

/** What the result keeps in `play` (LadderPlay in Kin/PlayLadder.swift): the climb, giving up, and Undo's words. */
export function playFrom({ steps, gaveUp, tookBack }) {
  const back = (tookBack || []).slice(-MAX_TOOK_BACK);
  return back.length ? { steps, gaveUp, tookBack: back } : { steps, gaveUp };
}

// ---------------------------------------------------------------------------------------------
// The game

function LadderGame() {
  const s = useStore();
  const puzzle = s.puzzles.ladder;
  const { start, goal, par } = puzzle;
  const length = start.length;
  const result = myDaily(ID);
  const [p, setP] = useState(() => progress(puzzle));
  const [typed, setTypedState] = useState('');
  const live = useRef('');
  const setTyped = (v) => { live.current = v; setTypedState(v); };
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(() => !local.get('ladder.seenHelp', false));
  const [giveUp, setGiveUp] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const inputRung = useRef();

  const ladder = [start, ...p.steps];
  const solved = p.steps.at(-1) === goal;
  const over = solved || p.gaveUp || !!result;

  const update = (next) => { setP(next); local.set(key(), next); };

  useEffect(() => {
    local.set('ladder.seenHelp', true);
    loadLists();
    // Finished here but not recorded (closed mid-celebration): record it now.
    if (!result && (solved || p.gaveUp)) finish(p, p.gaveUp);
  }, []);

  // Keep the rung being typed into on screen, above the phone's keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    const show = () => { if (document.activeElement === input.current) inputRung.current?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); };
    vv?.addEventListener('resize', show);
    return () => vv?.removeEventListener('resize', show);
  }, []);
  useEffect(() => { inputRung.current?.scrollIntoView({ block: 'nearest' }); }, [p.steps.length]);

  const flash = (message) => { toast(message); setAnnounce(message); };

  const finish = async (final, gaveUp) => {
    if (finishing) return;
    setFinishing(true);
    input.current?.blur();
    const steps = final.steps.length;
    recordDaily(ID, score(steps, par, !gaveUp), detail(steps, par, !gaveUp), playFrom({ ...final, gaveUp }));
    if (gaveUp) setAnnounce("Here's a shortest way.");
    else { vibrate([10, 60, 10]); flash(steps < par ? 'Under par!' : steps === par ? 'Par!' : 'You made it!'); }
    await wait(gaveUp ? 300 : 1300);
    setShowResults(true);
  };

  const submit = async () => {
    if (over || finishing) return;
    const word = live.current;
    const l = await loadLists().catch(() => null);
    const why = l ? problem(word, ladder, l) : (word.length !== length ? `Use ${length} letters` : null);
    if (why) {
      setShake((n) => n + 1);
      vibrate([30, 40, 30]);
      return flash(why);
    }
    const next = { ...p, steps: [...p.steps, word] };
    update(next);
    setTyped('');
    if (input.current) input.current.value = '';
    vibrate(8);
    if (word === goal) finish(next, false);
    else setAnnounce(`${cap(word)}. Step ${next.steps.length}.`);
  };

  const undo = () => {
    if (!p.steps.length || over) return;
    const word = p.steps.at(-1);
    update({ ...p, steps: p.steps.slice(0, -1), tookBack: [...(p.tookBack || []), word].slice(-MAX_TOOK_BACK) });
    setAnnounce(`Took back ${cap(word)}.`);
  };

  const confirmGiveUp = () => {
    setGiveUp(false);
    const next = { ...p, gaveUp: true };
    update(next);
    finish(next, true);
  };

  useKeys((e) => {
    if (over || finishing) return;
    if (forwardKey(e, input)) return;
    if (e.key === 'Enter') submit();
  });

  const bar = html`<${GameBar} title="Word Ladder" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => { input.current?.blur(); setHelp(true); }} />`;
  const helpSheet = html`<${LadderHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (showResults && myDaily(ID)) {
    return html`<div class="game ladder-game">${bar}<${LadderResults} puzzle=${puzzle} steps=${p.steps} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  const n = p.steps.length;
  return html`<div class=${`game ladder-game len${length}`}>
    ${bar}
    <div class="ladder-scroll">
      <div class="ladder-pills" role="img" aria-label=${`Par ${par} steps. You've taken ${n}.`}>
        <span class="ladder-pill strong">🏁 Par ${par}</span>
        <span class="ladder-pill">🪜 ${n} ${n === 1 ? 'step' : 'steps'}</span>
      </div>
      <div class="ladder-board" role="group" aria-label="Ladder">
        <${Rung} word=${start} kind="start" label=${`Start: ${cap(start)}`} />
        ${p.steps.map((w, i) => html`<${Rung} key=${i} word=${w} kind=${w === goal ? 'goal' : 'step'} goal=${goal}
            changed=${changedIndex(ladder[i], w)} label=${`Step ${i + 1}: ${cap(w)}`} />`)}
        ${!over && html`
          <div ref=${inputRung} class=${shake ? 'shake' : ''} key=${`in${shake}`}>
            <button class="ladder-input-rung" onClick=${() => input.current?.focus()}
                aria-label=${typed ? `Next step: ${typed.split('').join(' ')}` : 'Next step, empty. Type a word that changes one letter'}>
              <${Rung} word=${typed} kind="input" goal=${goal} length=${length} />
            </button>
          </div>
          <span class="ladder-gap" aria-hidden="true">⋮</span>
          <${Rung} word=${goal} kind="goal" label=${`Goal: ${cap(goal)}`} />`}
      </div>
      <div class=${`button-row ladder-actions ${over ? 'hidden' : ''}`}>
        <button class="btn outlined" onClick=${undo} disabled=${!n || over || finishing}><span aria-hidden="true">↩</span> Undo</button>
        <button class="btn outlined" onClick=${() => { input.current?.blur(); setGiveUp(true); }} disabled=${over || finishing}><span aria-hidden="true">⚑</span> Give Up</button>
      </div>
    </div>
    ${!over && html`<${TypeBar} inputRef=${input} value=${typed} onInput=${setTyped} onSubmit=${submit} max=${length}
        placeholder="Next word" label="Next word" hint=${`Change one letter of ${cap(ladder.at(-1))}`}
        button="Add step" ready=${typed.length === length && !finishing} />`}
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
    <${Confirm} open=${giveUp} title="Give up today's ladder?" message="You'll see a shortest way up, and today scores 0 points."
        yes="Give Up" no="Keep Climbing" onYes=${confirmGiveUp} onClose=${() => setGiveUp(false)} />
  </div>`;
}

const cap = (w = '') => w.charAt(0) + w.slice(1).toLowerCase();

/** One word as a row of tiles: the changed letter lit, a dot under letters already matching the goal. */
export function Rung({ word, kind, changed = null, goal, length = word.length, label, small }) {
  const letters = [...word];
  return html`<div class=${`ladder-rung ${small ? 'small' : ''}`} role=${label ? 'img' : null} aria-label=${label || null} aria-hidden=${label ? null : 'true'}>
    ${Array.from({ length }, (_, i) => {
      const letter = letters[i] || '';
      const inPlace = kind !== 'goal' && kind !== 'start' && goal && i < letters.length && goal[i] === letters[i];
      const cls = ['ladder-tile', kind, changed === i ? 'changed' : '', kind === 'input' && i === letters.length ? 'caret' : '', kind === 'input' && !letter ? 'empty' : '', inPlace ? 'in-place' : ''];
      return html`<span class=${cls.join(' ')} key=${i}>${letter}</span>`;
    })}
  </div>`;
}

/** A finished ladder, small: each word with its changed letter lit. */
export const MiniLadder = ({ words, goal }) => html`<div class="ladder-mini" role="img" aria-label=${words.map(cap).join(', then ')}>
  ${words.map((w, i) => html`<${Rung} small word=${w} kind=${i === 0 ? 'start' : w === goal ? 'goal' : 'step'}
      changed=${i > 0 ? changedIndex(words[i - 1], w) : null} />`)}
</div>`;

function LadderResults({ puzzle, steps, toast }) {
  const mine = myDaily(ID);
  const s = summary(mine);
  const title = !s.solved ? 'Next time' : s.steps < s.par ? 'Under par!' : s.steps === s.par ? 'Par!' : s.steps - s.par === 1 ? 'So close!' : 'You made it!';
  const subtitle = s.solved ? `${s.steps} steps, par ${s.par}.` : "Here's one way up.";
  const climb = [puzzle.start, ...steps];
  const sameAsPar = climb.join() === puzzle.path.join();
  const card = (heading, words) => html`<section class="card ladder-card">
    <h3>${heading}</h3><${MiniLadder} words=${words} goal=${puzzle.goal} /></section>`;
  return html`<div class="results">
    <section class="result-head">
      <h2>${title}</h2>
      <p class="muted">${subtitle}</p>
      <p class=${`points-pill ladder ${mine.score ? '' : 'zero'}`}>${points(mine.score)}</p>
    </section>
    <div class="ladder-cards">
      ${steps.length > 0 && !sameAsPar && card(s.solved ? 'Your ladder' : 'Your climb', climb)}
      ${card(sameAsPar ? 'Your ladder: a shortest way!' : 'A shortest way', puzzle.path)}
    </div>
    <section class="card share-card">
      <p class="ladder-squares" aria-hidden="true">${s.squares}</p>
      <p class="muted">${s.line} · par ${s.par}</p>
      <${ShareButton} text=${shareTextFor(puzzle.number, mine)} card=${() => ladderCard(puzzle.number, mine)} toast=${toast} />
    </section>
    <${Countdown} label="Next ladder in" />
    <${GroupTodayCard} game=${ID} line=${(r) => summary(r).line} />
  </div>`;
}

function LadderHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to Play">
    <h2 class="sheet-title">How to Play</h2>
    <p class="muted">Climb from the top word to the bottom word. Change one letter at a time, and every step has to be a real word.</p>
    <div class="card ladder-help-example">
      <${MiniLadder} words=${['COLD', 'CORD', 'WORD', 'WARD', 'WARM']} goal="WARM" />
      <p>COLD to WARM in four steps. The changed letter lights up green.</p>
    </div>
    <ul class="facts">
      <li>Par is the fewest steps it takes. Make it in par for 6 points; each extra step costs 1, and finishing is always worth at least 1.</li>
      <li>A small green dot means a letter already matches the goal.</li>
      <li>Undo takes back your last step, as often as you like. No timer, no rush.</li>
      <li>Stuck? Give up to see a shortest way (no points that day).</li>
      <li>Everyone in your group climbs the same ladder, new each midnight.</li>
      <li>Close it any time. Your ladder waits for you.</li>
    </ul>
  </${Sheet}>`;
}

export default {
  id: ID,
  title: 'Word Ladder',
  pitch: 'Change one letter at a time',
  emoji: '🪜',
  short: 'Ladder',
  Game: LadderGame,
  tile(puzzle) {
    const n = progress(puzzle).steps.length;
    return n ? { status: 'midway', line: `${n} step${n === 1 ? '' : 's'} so far · par ${puzzle.par}` } : { status: 'fresh' };
  },
  done: (row) => summary(row).line,
  cell: (row) => { const s = summary(row); return html`<span class="guess">${s.solved ? `${s.steps}/${s.par}` : '🏳️'}</span>`; },
};
