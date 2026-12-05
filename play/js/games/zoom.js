// Zoom Out: one photo a day, the same for everyone, starting zoomed in close on a detail. Every wrong
// guess (or a tap on Zoom Out) pulls back a step; five steps reach the whole photo. Rules, wording and
// the result format from Kin/ZoomGame.swift and Kin/ZoomViews.swift. Photos load from zoom/<token>.webp,
// a name that says nothing about the picture; only the day's puzzle says which one to show.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame } from '../state.js';
import { GameBar, useToast, Countdown, Sheet, vibrate } from '../ui.js';
import { ShareButton, panel, line, symbol, alpha } from '../share-card.js';
import { loadCss, normalize, editDistance, slack, marksOf, plural, wait, useKeyboardSafe, Headline, GroupFinished, Fact } from './explore.js';

loadCss('zoom');

const SCALES = [6, 4, 2.7, 1.85, 1.3, 1];
export const WRONG = '❌', SKIPPED = '🔍', SOLVED = '✅';
const CATEGORY_ICON = { landmark: '🏛️', animal: '🐾', object: '💡', food: '🍴' };

export const scalesOf = (puzzle) => puzzle.scales || SCALES;
export const lastStep = (puzzle) => scalesOf(puzzle).length - 1;

/** ZoomGame.score: 6 at the closest zoom, a point less for each step out, 0 if never named. */
const scoreFor = (step, solved) => (solved ? Math.max(1, 6 - step) : 0);

const singular = (w) => ([...w].length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** ZoomGame.matches: case, accents, punctuation, a leading "the", a plural and a typo or two don't matter. */
function matches(guess, puzzle) {
  const typed = singular(normalize(guess));
  if (!typed) return false;
  return [puzzle.answer, ...(puzzle.aliases || [])].some((name) => {
    const k = singular(normalize(name));
    return k === typed || editDistance(k, typed) <= slack([...k].length);
  });
}

/** ZoomGame.Summary, read back from any phone's result. */
export function summaryOf(row, last = SCALES.length - 1) {
  const marks = marksOf(row.detail, [WRONG, SKIPPED, SOLVED]);
  const solved = marks.includes(SOLVED);
  const before = marks.indexOf(SOLVED);
  const step = Math.min(last, before < 0 ? marks.length : before);
  const line = !solved ? 'Not today' : step === 0 ? 'Got it at the closest zoom' : `Got it after ${plural(step, 'zoom-out')}`;
  return { marks, solved, step, line };
}

/** ZoomPlay (Kin/PlayZoom.swift): every guess typed, in order, with the zoom step it was typed at:
    {"guesses": [{"text": "bear", "step": 0}, {"text": "koala", "step": 2}]}. Each mark is one step: a wrong
    guess or a zoom-out moves on a step, a right guess ends it. */
function zoomPlay(p, puzzle) {
  const out = [];
  let step = 0, next = 0;
  for (const mark of p.marks) {
    if (mark !== SKIPPED && next < p.guesses.length) out.push({ text: String(p.guesses[next++]).slice(0, 40), step: Math.min(step, lastStep(puzzle)) });
    if (mark !== SOLVED) step++;
  }
  return { guesses: out.slice(0, 30) };
}

const key = () => `zoom.${state.today}.${state.user.id}`;
function progressOf() {
  const saved = local.get(key());
  return { marks: Array.isArray(saved?.marks) ? saved.marks : [], guesses: Array.isArray(saved?.guesses) ? saved.guesses : [], ended: !!saved?.ended };
}
const stepOf = (p, puzzle) => Math.min(lastStep(puzzle), p.marks.filter((m) => m !== SOLVED).length);
const solvedOf = (p) => p.marks[p.marks.length - 1] === SOLVED;

/** ZoomPhotoView: the photo filling a frame shaped like it (between 4:5 and 3:2), magnified `scale`
    times around `focus`; near an edge the photo stops at the frame instead of showing a gap. */
export function Photo({ image, scale, focus, label, value, shake }) {
  const aspect = image.width / Math.max(image.height, 1);
  const frame = Math.min(1.5, Math.max(0.8, aspect));
  // The photo's size at scale 1, in percent of the frame: it covers the frame.
  const [bw, bh] = aspect > frame ? [(aspect / frame) * 100, 100] : [100, (frame / aspect) * 100];
  const w = bw * scale, h = bh * scale;
  const x = Math.min(0, Math.max(100 - w, 50 - focus.x * w));
  const y = Math.min(0, Math.max(100 - h, 50 - focus.y * h));
  return html`<div class=${`zoom-frame ${shake ? 'shake' : ''}`} key=${`f${shake}`} style=${`aspect-ratio:${frame};--a:${frame}`}
      role="img" aria-label=${label} aria-description=${value}>
    <img src=${image.src} alt="" draggable="false" style=${`width:${w}%;height:${h}%;left:${x}%;top:${y}%`} />
  </div>`;
}

/** ZoomMeter: six steps from close up to the whole photo, and what a right answer is worth now. */
function Meter({ step, puzzle }) {
  const worth = scoreFor(step, true);
  const n = scalesOf(puzzle).length;
  return html`<div class="zoom-meter" role="img" aria-label=${`Zoom ${step + 1} of ${n}. A right answer is worth ${plural(worth, 'point')}.`}>
    <span class="zoom-steps" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<span class=${`${i <= step ? 'on' : ''} ${i === step ? 'now' : ''}`}></span>`)}</span>
    <span class="muted" aria-hidden="true">${step === lastStep(puzzle) ? 'Last look · worth 1' : `Worth ${worth} points`}</span>
  </div>`;
}

/** Loads the day's photo; null while loading, false if it can't be had. */
export function usePhoto(puzzle) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    if (!puzzle.image) { setImage(false); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => setImage({ src: img.src, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => setImage(false);
    img.src = new URL(`../../${puzzle.image}`, import.meta.url).href;
  }, [puzzle.image]);
  return image;
}

function ZoomGame() {
  const s = useStore();
  const puzzle = s.puzzles.zoom;
  const image = usePhoto(puzzle);
  const header = (onHelp) => html`<${GameBar} title="Zoom Out" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${onHelp} />`;
  if (image === false) {
    return html`<div class="game zoom-game">${header()}
      <div class="zoom-missing">
        <p class="zoom-missing-icon" aria-hidden="true">🖼️</p>
        <h2>Today's photo isn't available yet</h2>
        <p class="muted">Check back after the next update.</p>
        <button class="btn filled wide" onClick=${closeGame}>Close</button>
      </div></div>`;
  }
  if (!image) return html`<div class="game zoom-game">${header()}<p class="muted center explore-wait">Loading today's photo…</p></div>`;
  return html`<${Play} puzzle=${puzzle} image=${image} header=${header} />`;
}

function Play({ puzzle, image, header }) {
  const result = myDaily('zoom');
  const [p, setP] = useState(progressOf);
  const [typed, setTyped] = useState('');
  const [help, setHelp] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [shake, setShake] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const bar = useRef();
  const photoRef = useRef();
  const finishing = useRef(false);

  const step = stepOf(p, puzzle);
  const over = solvedOf(p) || p.ended || !!result;
  const atFull = step === lastStep(puzzle);
  const follow = useKeyboardSafe(bar, () => photoRef.current);
  const update = (next) => { setP(next); local.set(key(), next); };

  const finish = async (final) => {
    if (finishing.current) return;
    finishing.current = true;
    const solved = solvedOf(final);
    const st = stepOf(final, puzzle);
    if (!myDaily('zoom')) recordDaily('zoom', scoreFor(st, solved), final.marks.slice(0, 400).join(''), zoomPlay(final, puzzle));
    toast(solved ? (st === 0 ? 'Eagle eye!' : 'Got it!') : `It was: ${puzzle.answer}`, 1800);
    await wait(1400);
    setShowResults(true);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (result) return;
    if (solvedOf(p) || p.ended) { finish(p); return; }
    if (!local.get('zoom.seenHelp', false)) {
      local.set('zoom.seenHelp', true);
      const t = setTimeout(() => setHelp(true), 500);
      return () => clearTimeout(t);
    }
  }, []);

  /** A step out; at the full photo there's nowhere left to go, so the game ends. */
  const stepOut = (base, mark, message) => {
    const ending = stepOf(base, puzzle) === lastStep(puzzle);
    const next = { ...base, marks: [...base.marks, mark], ended: ending };
    update(next);
    if (ending) {
      input.current?.blur();
      finish(next);
    } else {
      const worth = scoreFor(stepOf(next, puzzle), true);
      setAnnounce([message, `Zoomed out. Now worth ${plural(worth, 'point')}.`].filter(Boolean).join(' '));
    }
  };

  const submit = (e) => {
    e?.preventDefault();
    const guess = typed.trim();
    if (over || !normalize(guess)) return;
    setTyped('');
    if (matches(guess, puzzle)) {
      const next = { ...p, guesses: [...p.guesses, guess], marks: [...p.marks, SOLVED] };
      update(next);
      input.current?.blur();
      vibrate([10, 50, 10]);
      finish(next);
      return;
    }
    if (p.guesses.some((g) => normalize(g) === normalize(guess))) return toast('Already tried that', 1800);
    setShake((n) => n + 1);
    vibrate([30, 40, 30]);
    stepOut({ ...p, guesses: [...p.guesses, guess] }, WRONG, `Not ${guess}.`);
    input.current?.focus({ preventScroll: true });
    follow();
  };

  const zoomOut = () => { if (!over) { stepOut(p, SKIPPED, null); follow(); } };

  const helpSheet = html`<${ZoomHelp} open=${help} onClose=${() => setHelp(false)} puzzle=${puzzle} />`;

  if (showResults && myDaily('zoom')) {
    return html`<div class="game zoom-game">${header(() => setHelp(true))}<${Results} puzzle=${puzzle} image=${image} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  return html`<div class="game zoom-game">
    ${header(() => setHelp(true))}
    <div class="explore-body">
      <p class="zoom-hint" aria-label=${`Hint: ${puzzle.hint}`}><span aria-hidden="true">${CATEGORY_ICON[puzzle.category] || '🔎'}</span> ${puzzle.hint}</p>
      <div ref=${photoRef} class="zoom-follow">
        <${Photo} image=${image} scale=${scalesOf(puzzle)[step]} focus=${puzzle.focus || { x: 0.5, y: 0.5 }} shake=${shake}
          label=${atFull ? "Today's photo, all of it" : "Today's photo, zoomed in"} value=${`Zoom ${step + 1} of ${scalesOf(puzzle).length}`} />
      </div>
      <${Meter} step=${step} puzzle=${puzzle} />
      ${p.guesses.length > 0 && html`<div class="zoom-guesses" aria-label=${`Guesses so far: ${p.guesses.join(', ')}`}>
        <p class="muted small">Not quite</p>
        <p class="zoom-chips" aria-hidden="true">${p.guesses.map((g) => html`<span class="badge">✕ ${g}</span>`)}</p>
      </div>`}
    </div>
    <form class=${`answer-bar ${over ? 'gone' : ''}`} ref=${bar} onSubmit=${submit}>
      <div class="answer-row">
        <input ref=${input} class="answer-input" type="text" value=${typed} onInput=${(e) => setTyped(e.currentTarget.value)}
          placeholder="What is it?" aria-label="Your guess" autocapitalize="none" autocomplete="off" autocorrect="off"
          spellcheck=${false} enterkeyhint="go" disabled=${over} onFocus=${follow} />
        <button class="btn filled" type="submit" disabled=${!normalize(typed) || over}>Guess</button>
      </div>
      <button type="button" class="btn outlined wide" onPointerDown=${(e) => e.preventDefault()} onClick=${zoomOut} disabled=${over}
          aria-describedby="zoom-out-hint">${atFull ? '👁 Show the Answer' : '➖ Zoom Out'}</button>
      <p id="zoom-out-hint" class="sr-only">${atFull ? 'Ends the game with 0 points' : 'Shows more of the photo. Worth 1 point less.'}</p>
    </form>
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
  </div>`;
}

const TINT = '#CC9461';

/** One lens a zoom step: green with a check where they got it, outlined up to there, faint after. */
const lenses = (sum, n) => ({
  height: 40,
  draw(ctx, x, y, w) {
    const gap = 10, left = x + (w - n * 40 - (n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      const hit = sum.solved && i === sum.step, seen = i <= sum.step, cx = left + i * 50 + 20, cy = y + 20;
      ctx.beginPath();
      ctx.arc(cx, cy, hit ? 20 : 19.25, 0, Math.PI * 2);
      ctx.fillStyle = hit ? 'rgb(51,179,112)' : `rgba(255,255,255,${seen ? 0.16 : 0.06})`;
      ctx.fill();
      if (!hit) { ctx.strokeStyle = alpha(TINT, seen ? 0.7 : 0.25); ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.save();
      ctx.globalAlpha = seen ? 1 : 0.35;
      symbol(ctx, hit ? 'check' : 'lens', cx, cy, hit ? 18 : 17 - i, '#FFF5E8');
      ctx.restore();
    }
  },
});

/** ZoomShareCard: the points and how far out it took. Never the photo or the answer. */
const zoomCard = (number, row, sum, n) => ({
  name: `zoom-out-${number}`, kicker: 'ZOOM OUT', number, tint: TINT, big: `+${row.score}`,
  blocks: [panel(lenses(sum, n)), line(sum.line, 22)],
});

function Results({ puzzle, image, toast }) {
  const mine = myDaily('zoom');
  const sum = summaryOf(mine, lastStep(puzzle));
  const n = scalesOf(puzzle).length;
  const share = `Zoom Out No. ${puzzle.number}\n${mine.detail}\n${sum.line} · +${mine.score} · Kin-Chat`;
  return html`<div class="results explore-results">
    <${Headline} title=${sum.solved ? (sum.step === 0 ? 'Eagle eye!' : 'Got it!') : 'Next time!'}
      subtitle=${sum.solved ? `${sum.line}.` : `It was: ${puzzle.answer}.`} score=${mine.score} />
    <section class="card zoom-answer">
      <img src=${image.src} alt=${`Photo of ${puzzle.answer}`} width=${image.width} height=${image.height} />
      <div class="zoom-answer-row">
        <h2>${puzzle.answer}</h2>
        <span class="muted small"><span aria-hidden="true">${CATEGORY_ICON[puzzle.category] || ''}</span> ${puzzle.hint}</span>
      </div>
      <p class="muted zoom-credit">${puzzle.credit}</p>
    </section>
    <section class="card share-card">
      <div class="zoom-lenses" aria-hidden="true">
        ${Array.from({ length: n }, (_, i) => {
          const hit = sum.solved && i === sum.step;
          return html`<span class=${`lens ${hit ? 'hit' : i <= sum.step ? 'seen' : ''}`}>${hit ? '✓' : '🔍'}</span>`;
        })}
      </div>
      <p class="zoom-share-line">${sum.line}</p>
      <${ShareButton} text=${share} card=${() => zoomCard(puzzle.number, mine, sum, n)} toast=${toast} />
    </section>
    <${Countdown} label="Next puzzle in" />
    <${GroupFinished} game="zoom" line=${(r) => summaryOf(r, lastStep(puzzle)).line} />
  </div>`;
}

function ZoomHelp({ open, onClose, puzzle }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">Today's photo starts zoomed right in on a detail. What is it? A famous place, an animal, an everyday thing or something to eat.</p>
    <div class="card zoom-help-meter">
      <${Meter} step=${0} puzzle=${puzzle} />
      <p>Type your guess. Each wrong guess, or a tap on Zoom Out, pulls back a step. After five steps you see the whole photo.</p>
    </div>
    <ul class="explore-facts">
      <${Fact} icon="⭐">Name it at the closest zoom for 6 points, 1 less for every step out. Miss it at the full photo and it's 0.</${Fact}>
      <${Fact} icon="✎">Spelling is forgiving: "giraffes", "Giraffe" and "girafe" all count.</${Fact}>
      <${Fact} icon="👪">Everyone in your group gets the same photo, new each midnight.</${Fact}>
      <${Fact} icon="⏸">Close it any time. Your game waits for you.</${Fact}>
    </ul>
  </${Sheet}>`;
}

export default {
  id: 'zoom',
  title: 'Zoom Out',
  pitch: 'What is it? Zoom out to see.',
  emoji: '🔍',
  short: 'Zoom',
  Game: ZoomGame,
  tile(puzzle) {
    const p = progressOf();
    if (!p.marks.length) return { status: 'fresh' };
    const step = stepOf(p, puzzle);
    return { status: 'midway', line: `Zoom ${step + 1} of ${scalesOf(puzzle).length} · worth ${scoreFor(step, true)}` };
  },
  done: (row, puzzle) => summaryOf(row, lastStep(puzzle)).line,
  cell(row, puzzle) {
    const sum = summaryOf(row, lastStep(puzzle));
    return html`<span class="guess">${sum.solved ? `✅${sum.step}` : '❌'}</span>`;
  },
};
