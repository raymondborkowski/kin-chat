// Twelve: twelve quick questions a day, four easy, four medium, four hard, four options each. Tap an
// answer to see if you're right and a little fact. No timer. Rules, scoring and the result format from
// Kin/TwelveGame.swift; the end screen and help from TwelveViews.swift. The day's questions come from
// daily_puzzles (Kin/ScheduleExportWords.swift).
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame, leagueDaily, nameOf, person, playOf } from '../state.js';
import { GameBar, useToast, Countdown, Sheet, vibrate, useKeys, Avatar } from '../ui.js';
import { ShareButton, panel, tiles, pill } from '../share-card.js';
import { loadCss, points } from './wordsShared.js';
import { theirGame } from './explore.js';

loadCss('twelve');

const ID = 'twelve';
const COUNT = 12;
const LETTERS = ['A', 'B', 'C', 'D'];
const key = () => `twelve.${state.today}.${state.user.id}`;
export const DIFFICULTY = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
const TOPIC = {
  geography: { icon: '🌍', hue: 175 }, science: { icon: '⚛️', hue: 130 }, history: { icon: '🏛️', hue: 30 },
  screen: { icon: '🎬', hue: 275 }, culture: { icon: '🎵', hue: 330 }, sports: { icon: '🏅', hue: 25 },
  food: { icon: '🍴', hue: 0 }, words: { icon: '🔤', hue: 215 },
};

/** League points: one for every two right; all twelve is 6. */
const score = (right) => Math.min(6, Math.floor(right / 2));
/** "1" for right and "0" for wrong, in order ("110101111010"). No questions, no answers. */
const detail = (picks, questions) => picks.map((pick, i) => (pick === questions[i].answer ? '1' : '0')).join('');
export const marksOf = (row) => [...row.detail].map((c) => c === '1');
/** A finished result read back from its detail (TwelveGame.summary), from either app. */
export function summary(row) {
  const right = marksOf(row).filter(Boolean).length;
  return right === COUNT ? 'All twelve right!' : `${right} of ${COUNT} right`;
}

function progress(puzzle) {
  const saved = local.get(key());
  const qs = puzzle.questions;
  if (saved && Array.isArray(saved.picks) && saved.picks.length <= qs.length
      && saved.picks.every((pick, i) => Number.isInteger(pick) && pick >= 0 && pick < qs[i].options.length)) return { picks: saved.picks };
  return { picks: [] };
}

/** Twelve dots in three groups of four (easy, medium, hard): green with a check, red with a cross, a ring for the question on screen. */
export const Dots = ({ marks, current = null, size = 22 }) => {
  const right = marks.filter(Boolean).length;
  return html`<span class="twelve-dots" style=${`--d:${size}px`} role="img" aria-label=${`${marks.length} of 12 answered, ${right} right`}>
    ${[0, 1, 2].map((group) => html`<span class="twelve-dot-group">
      ${[0, 1, 2, 3].map((offset) => {
        const i = group * 4 + offset;
        if (i < marks.length) return html`<span class=${`twelve-dot ${marks[i] ? 'right' : 'wrong'}`}>${marks[i] ? '✓' : '✕'}</span>`;
        return html`<span class=${`twelve-dot open ${i === current ? 'current' : ''}`}></span>`;
      })}
    </span>`)}
  </span>`;
};

// ---------------------------------------------------------------------------------------------
// The game

function TwelveGame() {
  const s = useStore();
  const puzzle = s.puzzles.twelve;
  const questions = puzzle.questions;
  const result = myDaily(ID);
  const [p, setP] = useState(() => progress(puzzle));
  // The question on screen: one behind `picks.length` while its answer is showing.
  const [current, setCurrent] = useState(() => Math.min(progress(puzzle).picks.length, questions.length - 1));
  const [help, setHelp] = useState(() => !local.get('twelve.seenHelp', false));
  const [showResults, setShowResults] = useState(!!result);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const nextButton = useRef();
  const card = useRef();

  const q = questions[Math.min(current, questions.length - 1)];
  const pick = current < p.picks.length ? p.picks[current] : null;
  const right = p.picks.filter((x, i) => x === questions[i].answer).length;

  const finish = (picks = p.picks) => {
    if (!myDaily(ID)) recordDaily(ID, score(picks.filter((x, i) => x === questions[i].answer).length), detail(picks, questions), { picks });
    setShowResults(true);
  };

  useEffect(() => {
    local.set('twelve.seenHelp', true);
    // All answered here but not recorded (closed before See Results): record it now.
    if (!result && p.picks.length >= questions.length) finish();
  }, []);

  const choose = (index) => {
    if (pick != null || current !== p.picks.length || myDaily(ID)) return;
    const next = { picks: [...p.picks, index] };
    setP(next);
    local.set(key(), next);
    const correct = index === q.answer;
    vibrate(correct ? [10, 50, 10] : [30, 40, 30]);
    setAnnounce(correct ? `Right! ${q.fact}` : `Not quite. The answer is ${q.options[q.answer]}. ${q.fact}`);
    setTimeout(() => nextButton.current?.focus({ preventScroll: true }), 50);
  };

  const next = () => {
    if (pick == null) return;
    if (current + 1 >= questions.length) return finish();
    setCurrent(current + 1);
    setAnnounce('');
    window.scrollTo({ top: 0 });
    setTimeout(() => card.current?.focus({ preventScroll: true }), 50);
  };

  useKeys((e) => {
    if (showResults || help) return;
    const n = { a: 0, b: 1, c: 2, d: 3, 1: 0, 2: 1, 3: 2, 4: 3 }[e.key.toLowerCase()];
    if (n != null && pick == null && n < q.options.length) choose(n);
    else if ((e.key === 'Enter' || e.key === 'ArrowRight') && pick != null && e.target === document.body) { e.preventDefault(); next(); }
  });

  const bar = html`<${GameBar} title="Twelve" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${TwelveHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (showResults && myDaily(ID)) {
    return html`<div class="game twelve-game">${bar}<${TwelveResults} puzzle=${puzzle} picks=${p.picks} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  const topic = TOPIC[q.topic] || { icon: '❓', hue: 200 };
  const state_ = (i) => (pick == null ? 'open' : i === q.answer ? 'right' : i === pick ? 'wrong' : 'faded');
  return html`<div class="game twelve-game">
    ${bar}
    <div class="twelve-scroll">
      <${Dots} marks=${p.picks.map((x, i) => x === questions[i].answer)} current=${current} />
      <section class="twelve-question" key=${current} ref=${card} tabindex="-1" aria-labelledby="twelve-q">
        <div class="twelve-meta">
          <span class="twelve-topic" style=${`--hue:${topic.hue}`}><span aria-hidden="true">${topic.icon}</span> ${q.topicTitle}</span>
          <span class="twelve-count">${current + 1} of ${questions.length} · ${DIFFICULTY[q.difficulty] || 'Hard'}</span>
        </div>
        <h2 id="twelve-q">${q.text}</h2>
      </section>
      <div class="twelve-options" role="group" aria-label="Answers">
        ${q.options.map((text, i) => {
          const st = state_(i);
          return html`<button class=${`twelve-option ${st}`} key=${`${current}-${i}`} onClick=${() => choose(i)} disabled=${pick != null}
              aria-label=${`${text}${st === 'right' ? ', correct answer' : st === 'wrong' ? ', your answer, wrong' : ''}`}>
            <span class="twelve-letter" aria-hidden="true">${LETTERS[i]}</span>
            <span class="twelve-option-text" aria-hidden="true">${text}</span>
            ${(st === 'right' || st === 'wrong') && html`<span class="twelve-mark" aria-hidden="true">${st === 'right' ? '✓' : '✕'}</span>`}
          </button>`;
        })}
      </div>
      ${pick != null && html`<section class=${`twelve-fact ${pick === q.answer ? 'right' : 'wrong'}`}>
        <strong>${pick === q.answer ? '✓ Right!' : '✕ Not quite'}</strong>
        <p><span aria-hidden="true">💡 </span>${q.fact}</p>
      </section>`}
    </div>
    ${pick != null && html`<div class="bottom-action twelve-next">
      <button ref=${nextButton} class="btn filled wide big" onClick=${next}>${current + 1 >= questions.length ? 'See Results' : 'Next Question'}</button>
    </div>`}
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
  </div>`;
}

const CYAN = '#4DCCEB';

/** TwelveShareCard: right and wrong by difficulty, four a row. Never the questions. */
function twelveCard(number, marks, score) {
  const rows = ['Easy', 'Medium', 'Hard'].map((label, r) => ({
    label,
    cells: [0, 1, 2, 3].map((c) => { const m = marks[r * 4 + c]; return { color: m ? '#4DBD73' : '#F06B66', icon: m ? 'check' : 'x', iconSize: 15, iconColor: 'rgba(41,31,26,.75)' }; }),
  }));
  return {
    name: `twelve-${number}`, kicker: 'TWELVE', number, tint: CYAN, big: { value: `${marks.filter(Boolean).length}/12`, size: 40, label: 'right' },
    blocks: [panel(tiles(rows, { size: 48, height: 38, radius: 10, gap: 8, label: 52 })), pill(points(score), 'star', CYAN)],
  };
}

function TwelveResults({ puzzle, picks: here, toast }) {
  const mine = myDaily(ID);
  // Mine from this device, else from the result (finished on another one).
  const saved = playOf(mine)?.picks;
  const picks = here.length ? here : Array.isArray(saved) ? saved : [];
  const marks = marksOf(mine);
  const right = marks.filter(Boolean).length;
  const cheer = right === 12 ? 'Perfect twelve!' : right >= 10 ? 'Brilliant!' : right >= 8 ? 'Sharp!' : right >= 6 ? 'Solid round' : right >= 4 ? 'Not bad' : 'Tough one!';
  const rows = [0, 4, 8].map((i) => marks.slice(i, i + 4).map((m) => (m ? '🟩' : '🟥')).join(''));
  const share = `Twelve No. ${puzzle.number} · ${right}/12\n${rows.join('\n')}\n${points(mine.score)} · Kin-Chat`;
  return html`<div class="results">
    <section class="result-head">
      <h2>${cheer}</h2>
      <p class="muted">${right} of 12 right</p>
      <p class=${`points-pill twelve ${mine.score ? '' : 'zero'}`}>${points(mine.score)} this week</p>
    </section>
    <div class="twelve-result-dots"><${Dots} marks=${marks} size=${24} /></div>
    <section class="card share-card">
      <div class="twelve-share-grid" aria-hidden="true">
        ${['Easy', 'Medium', 'Hard'].map((label, row) => html`<div class="twelve-share-row"><span>${label}</span>
          ${[0, 1, 2, 3].map((c) => { const m = marks[row * 4 + c]; return html`<span class=${`twelve-share-sq ${m ? 'right' : 'wrong'}`}>${m ? '✓' : '✕'}</span>`; })}
        </div>`)}
      </div>
      <${ShareButton} text=${share} card=${() => twelveCard(puzzle.number, marks, mine.score)} toast=${toast} />
    </section>
    <${Countdown} label="Next twelve in" seconds=${false} />
    <${GroupToday} />
    <section class="card twelve-review" aria-labelledby="twelve-review-title">
      <h2 id="twelve-review-title" class="card-title">Today's questions</h2>
      <ol>
        ${puzzle.questions.map((q, i) => {
          const correct = !!marks[i];
          const said = i < picks.length ? q.options[picks[i]] : null;
          return html`<li aria-label=${`Question ${i + 1}, ${correct ? 'right' : 'wrong'}. ${q.text} Answer: ${q.options[q.answer]}.${!correct && said ? ` You said ${said}.` : ''}`}>
            <span class=${`twelve-review-mark ${correct ? 'right' : 'wrong'}`} aria-hidden="true">${correct ? '✓' : '✕'}</span>
            <div aria-hidden="true">
              <strong>${q.text}</strong>
              <span class="twelve-answer">${q.options[q.answer]}</span>
              ${!correct && said && html`<small class="muted">You said ${said}</small>`}
            </div>
          </li>`;
        })}
      </ol>
    </section>
  </div>`;
}

/** Everyone who's finished today, me first, with their dots; tap someone for their game (TwelveResultsView.groupToday). */
function GroupToday() {
  const today = leagueDaily().filter((r) => r.game === ID && r.day === state.today)
    .sort((a, b) => (a.person_id === state.me.id ? -1 : b.person_id === state.me.id ? 1 : b.score - a.score));
  return html`<section class="card group-today" aria-labelledby="twelve-today-title">
    <h2 id="twelve-today-title" class="card-title">The group today</h2>
    ${today.length <= 1 && html`<p class="muted">You're the first to finish. Nudge the others!</p>`}
    <ul class="list">
      ${today.map((r) => html`<li class=${`list-row ${theirGame(r).class}`} key=${r.person_id} ...${theirGame(r).props}
          aria-label=${`${nameOf(r.person_id)}: ${summary(r)}, ${r.score} points`}>
        <${Avatar} person=${person(r.person_id)} size=${36} />
        <span class="list-text"><strong>${nameOf(r.person_id)}</strong><small>${summary(r)}</small></span>
        <span class="list-trailing words-trailing"><${Dots} marks=${marksOf(r)} size=${11} /><strong class=${`words-plus ${r.score >= 4 ? 'high' : ''}`}>+${r.score}</strong></span>
      </li>`)}
    </ul>
  </section>`;
}

function TwelveHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to Play">
    <h2 class="sheet-title">How to Play</h2>
    <p class="muted">Twelve quick questions on everything from sports to science. Tap the answer you think is right.</p>
    <div class="card twelve-help-example">
      <strong>Easy to hard</strong>
      <${Dots} marks=${[true, true, true, false, true, true, false]} current=${7} />
      <p class="muted">Four easy, four medium, four hard. Each dot shows how you did.</p>
    </div>
    <ul class="facts">
      <li>One tap answers. You'll see right away if you got it, with a little fact.</li>
      <li>No clock. Take your time.</li>
      <li>A point for every two right answers. All twelve is 6.</li>
      <li>Everyone in your group gets the same twelve, new each midnight.</li>
      <li>Close it any time. Your answers wait for you.</li>
    </ul>
  </${Sheet}>`;
}

export default {
  id: ID,
  title: 'Twelve',
  pitch: '12 quick quiz questions',
  emoji: '🔢',
  short: 'Twelve',
  Game: TwelveGame,
  tile(puzzle) {
    const n = progress(puzzle).picks.length;
    return n ? { status: 'midway', line: `${n} of ${COUNT} answered` } : { status: 'fresh' };
  },
  done: (row) => summary(row),
  cell: (row) => html`<span class="guess">${marksOf(row).filter(Boolean).length}/12</span>`,
};
