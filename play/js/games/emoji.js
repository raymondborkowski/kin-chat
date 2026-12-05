// Emoji Riddle: one emoji string a day for a movie, TV show, song, book, saying or place, the same for
// everyone. Type the answer; up to two hints and three guesses. 6 for a first guess with no hints, 1 less
// for each hint or wrong guess, at least 1 for a solve; giving up or running out is 0.
// Rules and copy from Kin/EmojiGame.swift.
import { html, useState, useRef } from '../../vendor/preact-htm.js';
import { useStore, myDaily, recordDaily, closeGame } from '../state.js';
import { Icon, useToast, Sheet, vibrate, reducedMotion } from '../ui.js';
import {
  RIGHT, WRONG, HINT, GAVE_UP, useStyles, loadProgress, saveProgress, countOf, Chip, TrioBar, Headline, ShareCard,
  NextPuzzle, TrioGroupToday, useHelp, TrioHelp, Announcer, TrioMarks, marksOf,
} from './trio.js';

useStyles('emoji');

const MAX_GUESSES = 3;
const MAX_HINTS = 2;
const TINT = { movie: 'purple', tv: 'indigo', song: 'pink', book: 'brown', saying: 'orange', place: 'teal' };

/** Forgiving, like EmojiGame.normalize: ignores case, accents, punctuation, spaces and the words "the",
    "a" and "an"; "&" is "and". Words split on spaces only, so "Y.M.C.A." keeps its last letter. */
export function normalize(text) {
  const folded = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replaceAll('&', ' and ').replaceAll("'", '').replaceAll('’', '');
  return folded.split(/\s+/u)
    .map((word) => word.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))
    .filter((word) => word && !['the', 'a', 'an'].includes(word))
    .join('');
}

const matches = (guess, riddle) => {
  const typed = normalize(guess);
  return !!typed && [riddle.answer, ...riddle.alternates].some((a) => normalize(a) === typed);
};

const score = ({ solved, hints, wrong }) => (solved ? Math.max(1, 6 - hints - wrong) : 0);

/** What's happened so far, from the marks: hints, wrong guesses, the end. */
function tally(marks) {
  const hints = countOf(marks, HINT), wrong = countOf(marks, WRONG), solved = marks.includes(RIGHT);
  return { hints, wrong, solved, over: solved || marks.includes('🏳') || wrong >= MAX_GUESSES };
}

export function summary(row) {
  const hints = countOf(row.detail, HINT), wrong = countOf(row.detail, WRONG);
  const hintText = hints === 0 ? 'no hints' : `${hints} ${hints === 1 ? 'hint' : 'hints'}`;
  if (row.detail.includes(RIGHT)) return `Got it on guess ${wrong + 1}, ${hintText}`;
  if (row.detail.includes('🏳')) return 'Gave up';
  return 'Out of guesses';
}

function cheer(points, solved) {
  if (!solved) return 'Next time!';
  switch (points) {
    case 6: return 'First try!';
    case 5: return 'Got it!';
    case 4: return 'Nicely done';
    case 3: return 'Got there';
    default: return 'Phew!';
  }
}

const progress = () => {
  const saved = loadProgress('emoji');
  return {
    marks: typeof saved?.marks === 'string' ? saved.marks : '', guesses: Array.isArray(saved?.guesses) ? saved.guesses : [],
    answer: typeof saved?.answer === 'string' ? saved.answer : null,
  };
};

/** What the result keeps in `play` (EmojiPlay in Kin/PlayEmoji.swift): every hint and guess, in order. */
export function playFrom({ marks, guesses, answer }) {
  const wrong = guesses[Symbol.iterator]();
  const steps = [];
  for (const m of marksOf(marks)) {
    if (m === HINT) steps.push({ kind: 'hint' });
    else if (m === WRONG) {
      const text = wrong.next().value;
      steps.push(text == null ? { kind: 'wrong' } : { kind: 'wrong', text: String(text).slice(0, 80) });
    }
    else if (m === RIGHT) steps.push(answer ? { kind: 'solved', text: answer.slice(0, 80) } : { kind: 'solved' });
    else if (m.startsWith('🏳')) steps.push({ kind: 'gaveUp' });
  }
  return { steps };
}

function EmojiGame() {
  const s = useStore();
  const riddle = s.puzzles.emoji;
  const [p, setP] = useState(progress);
  const [typed, setTyped] = useState('');
  const [showResults, setShowResults] = useState(() => !!myDaily('emoji'));
  const [help, setHelp] = useHelp('emoji');
  const [confirming, setConfirming] = useState(false);
  const [shake, setShake] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const t = tally(p.marks);
  const left = MAX_GUESSES - t.wrong;

  const update = (next) => { setP(next); saveProgress('emoji', next); };
  const flash = (message) => { toast(message); setAnnounce(message); };

  const finish = (next, message) => {
    update(next);
    recordDaily('emoji', score(tally(next.marks)), next.marks, playFrom(next));
    input.current?.blur();
    flash(message);
    setTimeout(() => setShowResults(true), reducedMotion() ? 700 : 1400);
  };

  const guess = (e) => {
    e?.preventDefault();
    if (t.over || myDaily('emoji')) return;
    const text = typed.trim();
    if (!normalize(text)) return;
    if (matches(text, riddle)) {
      setTyped('');
      vibrate([10, 60, 10]);
      return finish({ ...p, marks: p.marks + RIGHT, answer: text }, t.wrong === 0 && t.hints === 0 ? 'Got it first try!' : 'Got it!');
    }
    if (p.guesses.some((g) => normalize(g) === normalize(text))) return flash('Already tried that');
    setShake((n) => n + 1);
    vibrate([30, 40, 30]);
    setTyped('');
    const next = { ...p, marks: p.marks + WRONG, guesses: [...p.guesses, text] };
    if (tally(next.marks).over) return finish(next, 'Out of guesses');
    update(next);
    const remaining = MAX_GUESSES - tally(next.marks).wrong;
    flash(`Not quite. ${remaining} ${remaining === 1 ? 'guess' : 'guesses'} left`);
  };

  const hint = () => {
    if (t.hints >= MAX_HINTS || t.over) return;
    update({ ...p, marks: p.marks + HINT });
    vibrate(5);
    setAnnounce(t.hints === 0 ? `Hint: ${riddle.spokenPattern}` : `Clue: ${riddle.clue}`);
  };

  const giveUp = () => {
    setConfirming(false);
    if (t.over) return;
    finish({ ...p, marks: p.marks + GAVE_UP }, `It was ${riddle.answer}`);
  };

  const bar = html`<${TrioBar} title="Emoji Riddle" number=${riddle.number} onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${EmojiHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (showResults && myDaily('emoji')) {
    return html`<div class="game trio-game g-emoji">${bar}<${EmojiResults} riddle=${riddle} row=${myDaily('emoji')} toast=${toast} />
      ${toastView}${helpSheet}</div>`;
  }

  return html`<div class="game trio-game g-emoji">
    ${bar}
    <div class="emoji-play">
      <div class="trio-head">
        <${Chip} title=${riddle.kindTitle} tint=${TINT[riddle.kind]} />
        <div class=${`emoji-board ${shake ? 'shake' : ''}`} key=${`b${shake}`} role="img" aria-label=${`Emoji: ${riddle.emoji}`}>${riddle.emoji}</div>
        <h2>Name the ${riddle.noun}</h2>
      </div>
      <div class="emoji-dots" role="img" aria-label=${`${left} ${left === 1 ? 'guess' : 'guesses'} left`}>
        <span>Guesses left</span>
        ${[0, 1, 2].map((i) => html`<span class=${`dot ${i < left ? '' : 'used'}`}></span>`)}
      </div>
      ${t.hints > 0 && html`<div class="emoji-hints">
        <${HintCard} number=${1} title=${`${riddle.wordCount} ${riddle.wordCount === 1 ? 'word' : 'words'}`}
          text=${riddle.pattern} mono=${true} spoken=${riddle.spokenPattern} />
        ${t.hints > 1 && html`<${HintCard} number=${2} title="Clue" text=${riddle.clue} spoken=${riddle.clue} />`}
      </div>`}
      ${p.guesses.length > 0 && html`<ul class="emoji-wrong" aria-label="Wrong guesses">
        ${p.guesses.map((g) => html`<li><span class="order-mark wrong" aria-hidden="true"><${Icon} name="close" size=${14} /></span>
          <s>${g}</s><span class="sr-only"> (wrong)</span></li>`)}
      </ul>`}
      <div class="button-row emoji-actions">
        <button class="btn outlined" onClick=${hint} disabled=${t.hints >= MAX_HINTS || t.over} aria-describedby="emoji-cost">
          <span aria-hidden="true">💡</span> ${t.hints >= MAX_HINTS ? 'No Hints Left' : `Hint ${t.hints + 1} of ${MAX_HINTS}`}</button>
        <button class="btn outlined" onClick=${() => setConfirming(true)} disabled=${t.over}>
          <span aria-hidden="true">🏳️</span> Give Up</button>
      </div>
      <p class="emoji-cost muted" id="emoji-cost">Each hint or wrong guess costs a point.</p>
    </div>
    <form class="emoji-answer" onSubmit=${guess}>
      <input ref=${input} class="emoji-input" value=${typed} onInput=${(e) => setTyped(e.currentTarget.value)}
        placeholder="Your answer" aria-label="Your answer" autocomplete="off" autocapitalize="words" autocorrect="off"
        spellcheck="false" enterkeyhint="go" disabled=${t.over} maxlength="80" />
      <button class="btn filled" type="submit" disabled=${!normalize(typed) || t.over}>Guess</button>
    </form>
    <${Sheet} open=${confirming} onClose=${() => setConfirming(false)} title="Give up and see the answer?" done=${null}>
      <h2 class="sheet-title">Give up and see the answer?</h2>
      <p class="muted">Giving up scores 0 points today.</p>
      <div class="emoji-confirm">
        <button class="btn filled danger wide" onClick=${giveUp}>Give Up</button>
        <button class="btn outlined wide" onClick=${() => setConfirming(false)}>Keep Guessing</button>
      </div>
    </${Sheet}>
    <${Announcer} text=${announce} />
    ${toastView}
    ${helpSheet}
  </div>`;
}

const HintCard = ({ number, title, text, mono, spoken }) => html`<div class="card emoji-hint" role="note" aria-label=${`Hint ${number}: ${spoken}`}>
  <span class="emoji-hint-icon" aria-hidden="true">💡</span>
  <div aria-hidden="true">
    <p class="emoji-hint-title">Hint ${number} · ${title}</p>
    <p class=${mono ? 'emoji-pattern' : 'emoji-clue'}>${text}</p>
  </div>
</div>`;

/** Emoji Riddle, done: the answer under the emoji, the cheer and points, Share, the countdown and the group. */
function EmojiResults({ riddle, row, toast }) {
  const solved = row.detail.includes(RIGHT);
  return html`<div class="results">
    <${Headline} title=${cheer(row.score, solved)} subtitle=${`${summary(row)}.`} score=${row.score} />
    <section class="card trio-panel emoji-reveal" aria-label=${`The answer: ${riddle.answer}. ${riddle.clue}`}>
      <${Chip} title=${riddle.kindTitle} tint=${TINT[riddle.kind]} />
      <p class="emoji-small" aria-hidden="true">${riddle.emoji}</p>
      <h2 aria-hidden="true">${riddle.answer}</h2>
      <p class="muted" aria-hidden="true">${riddle.clue}</p>
    </section>
    <${ShareCard} title="Emoji Riddle" number=${riddle.number} row=${row} line=${summary(row)} toast=${toast} />
    <${NextPuzzle} />
    <${TrioGroupToday} game="emoji" line=${summary} />
  </div>`;
}

function EmojiHelp({ open, onClose }) {
  return html`<${TrioHelp} open=${open} onClose=${onClose}
      intro="One riddle a day: a movie, TV show, song, book, saying or place, told in emoji. Type what you think it is."
      facts=${[
        'Don\'t worry about capitals, punctuation or "the". Close counts if it\'s the name.',
        "Stuck? Hint 1 shows the words' first letters. Hint 2 gives a clue.",
        'You get 3 guesses. You can give up any time to see the answer.',
        '6 points for a first guess with no hints, 1 less for each hint or wrong guess, at least 1 if you get it.',
        'Everyone in your group gets the same riddle, new each midnight.',
        'Close it any time. Your guesses and hints wait for you.',
      ]}>
    <div class="emoji-example" role="img" aria-label="Example: lion and crown emoji. Hint: 3 words, starting with T, L, K. The answer: The Lion King.">
      <div class="emoji-board small" aria-hidden="true">🦁👑</div>
      <div class="card emoji-hint" aria-hidden="true">
        <span class="emoji-hint-icon">💡</span>
        <div><p class="emoji-hint-title">Hint 1 · 3 words</p><p class="emoji-pattern">T__   L___   K___</p></div>
      </div>
    </div>
  </${TrioHelp}>`;
}

export default {
  id: 'emoji',
  title: 'Emoji Riddle',
  pitch: 'Guess the title from emoji.',
  emoji: '🤔',
  short: 'Emoji',
  Game: EmojiGame,
  tile() {
    const { marks } = progress();
    if (!marks) return { status: 'fresh' };
    const left = MAX_GUESSES - countOf(marks, WRONG);
    return { status: 'midway', line: `${left} ${left === 1 ? 'guess' : 'guesses'} left` };
  },
  done: (row) => summary(row),
  cell: (row) => html`<${TrioMarks} detail=${row.detail} size=${5} />`,
};
