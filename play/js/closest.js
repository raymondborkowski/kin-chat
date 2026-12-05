// Closest Wins: one question, one number. Everyone guesses once and nobody sees anyone else's guess
// until they've locked in theirs. Rules from Kin/ClosestGame.swift and Kin/ClosestReveal.swift.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import {
  closestPoints, closestDetail, closestMiss, closestFormat, closestDistance, keypadAppend, keypadDisplay, cheer,
  closestShareText, weekday,
} from './core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame, leagueDaily, nameOf, person } from './state.js';
import { GameBar, Icon, Avatar, useToast, Countdown, Sheet, shareText, vibrate, useKeys } from './ui.js';
import { GroupToday } from './word.js';

const typedKey = () => `closest.${state.today}.${state.user.id}`;
export const closestTyped = () => local.get(typedKey(), '');

export const CATEGORY_HUES = {
  food: 30, sports: 140, screen: 280, music: 330, games: 250, body: 0, animals: 25, space: 220,
  geography: 180, landmarks: 195, history: 35, everyday: 48, money: 130, speed: 160,
};

const Chip = ({ q }) => html`<span class="category-chip" style=${`--hue:${CATEGORY_HUES[q.category] ?? 200}`}>${q.categoryTitle}</span>`;

export function ClosestGame() {
  const s = useStore();
  const { number, question: q } = s.puzzles.closest;
  const mine = myDaily('closest');
  const [typed, setTypedState] = useState(closestTyped);
  const live = useRef(typed);
  const setTyped = (v) => { live.current = v; setTypedState(v); };
  const [help, setHelp] = useState(() => !local.get('closest.seenHelp', false));
  const [toastView, toast] = useToast();

  useEffect(() => { local.set('closest.seenHelp', true); }, []);
  useEffect(() => { if (!mine) local.set(typedKey(), typed || null); }, [typed]);

  const value = Number(typed) > 0 ? Number(typed) : null;
  const press = (k) => {
    const next = keypadAppend(k, live.current, q);
    if (next === live.current) return vibrate([20, 30, 20]);
    setTyped(next); vibrate(5);
  };
  const del = () => { if (live.current) { setTyped(live.current.slice(0, -1)); vibrate(5); } };
  const lock = () => {
    const value = Number(live.current) > 0 ? Number(live.current) : null;
    if (!value || myDaily('closest')) return;
    recordDaily('closest', closestPoints(value, q), closestDetail(value), { guess: value });
    local.set(typedKey(), null);
    vibrate([10, 60, 10]);
  };

  useKeys((e) => {
    if (myDaily('closest')) return;
    if (/^[0-9.]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') del();
    else if (e.key === 'Enter') lock();
  });

  const bar = html`<${GameBar} title="Closest Wins" subtitle=${`No. ${number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${ClosestHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (mine) return html`<div class="game closest-game">${bar}<${Reveal} q=${q} number=${number} mine=${mine} toast=${toast} />${toastView}${helpSheet}</div>`;

  const answered = leagueDaily().filter((r) => r.game === 'closest' && r.day === state.today && r.person_id !== state.me.id).length;
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
  return html`<div class="game closest-game">
    ${bar}
    <div class="closest-question">
      <p class="badge"><${Icon} name="group" size=${18} /> ${answered ? `${answered} ${answered === 1 ? 'has' : 'have'} answered` : 'Be the first to answer'}</p>
      <${Chip} q=${q} />
      <h2>${q.text}</h2>
    </div>
    <div class="closest-display" aria-live="polite" aria-label=${`Your guess: ${typed ? `${keypadDisplay(typed, q)} ${q.unit}` : 'nothing typed yet'}`}>
      <output class=${typed ? '' : 'empty'}>${typed ? keypadDisplay(typed, q) : '?'}</output>
      <span>${q.unit}</span>
    </div>
    <div class="keypad" role="group" aria-label="Number pad">
      ${keys.map((k) => {
        if (k === '.') return q.decimals ? html`<button class="pad-key" onClick=${() => press('.')} aria-label="Decimal point">.</button>` : html`<span></span>`;
        if (k === 'del') return html`<button class="pad-key subtle" onClick=${del} aria-label="Delete"><${Icon} name="backspace" size=${26} /></button>`;
        return html`<button class="pad-key" onClick=${() => press(k)}>${k}</button>`;
      })}
    </div>
    <div class="bottom-action">
      <button class="btn filled wide big" onClick=${lock} disabled=${!value}
          aria-describedby="lock-hint"><${Icon} name="lock" size=${20} /> Lock it in</button>
      <p id="lock-hint" class="sr-only">${value ? "You can't change your answer after this" : 'Type a number first'}</p>
    </div>
    ${toastView}
    ${helpSheet}
  </div>`;
}

function Reveal({ q, number, mine, toast }) {
  const myGuess = Number(mine.detail) || 0;
  const entries = leagueDaily()
    .filter((r) => r.game === 'closest' && r.day === state.today && Number.isFinite(Number(r.detail)))
    .map((r) => ({ id: r.person_id, guess: Number(r.detail), points: r.score, miss: closestMiss(Number(r.detail), q), name: nameOf(r.person_id) }))
    .sort((a, b) => a.miss - b.miss || a.name.localeCompare(b.name));
  const best = Math.min(...entries.map((e) => e.miss));
  return html`<div class="results closest-reveal">
    <section class="closest-question compact">
      <${Chip} q=${q} />
      <h2>${q.text}</h2>
    </section>
    <${NumberLine} q=${q} entries=${entries} />
    <section class="result-head">
      <h2>${cheer(mine.score)}</h2>
      <p class="muted">${closestDistance(myGuess, q)}</p>
      <p class=${`points-pill closest ${mine.score ? '' : 'zero'}`}>+${mine.score} ${mine.score === 1 ? 'point' : 'points'} this week</p>
    </section>
    <section class="card fact"><${Icon} name="bulb" /><p><span class="sr-only">Fun fact: </span>${q.fact}</p></section>
    <${GroupToday} title="The group today" game="closest" rows=${entries.map((e) => ({
      id: e.id, crown: entries.length > 1 && e.miss === best,
      line: `${closestFormat(e.guess, q)} · ${closestDistance(e.guess, q).replace('Off by ', 'off ')}`,
      trailing: html`<strong class=${`plus ${e.points ? '' : 'zero'}`}>+${e.points}</strong>`,
    }))} />
    <button class="btn filled wide" onClick=${() => shareText(closestShareText(number, myGuess, q, mine.score), toast)}>
      <${Icon} name="share" size=${20} /> Share</button>
    <${Countdown} label="Next question in" seconds=${false} />
  </div>`;
}

/** From the lowest number to the highest: the answer as a pin, every guess as a face beneath it. */
function NumberLine({ q, entries }) {
  const values = [q.answer, ...entries.map((e) => e.guess)];
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi - lo < 1e-9) { lo -= Math.max(1, Math.abs(lo) * 0.1); hi += Math.max(1, Math.abs(hi) * 0.1); }
  const pad = (hi - lo) * 0.08;
  const x = (v) => ((v - lo + pad) / (hi - lo + 2 * pad)) * 100;
  // Faces close together stack into lanes so none hide another.
  const lanes = [];
  const placed = [...entries].sort((a, b) => a.guess - b.guess).map((e) => {
    const pos = x(e.guess);
    let lane = lanes.findIndex((last) => pos - last > 9);
    if (lane < 0) { lane = lanes.length; lanes.push(pos); } else lanes[lane] = pos;
    return { ...e, pos, lane };
  });
  return html`<figure class="number-line" style=${`--lanes:${Math.max(1, lanes.length)}`}
      aria-label=${`The answer is ${closestFormat(q.answer, q)} ${q.unit}`}>
    <p class="answer-label">THE ANSWER</p>
    <p class="answer-value">${closestFormat(q.answer, q)} <small>${q.unit}</small></p>
    <div class="track">
      <span class="pin" style=${`left:${x(q.answer)}%`}></span>
      ${placed.map((e, i) => html`<span class=${`face ${e.id === state.me.id ? 'me' : ''}`} key=${e.id}
          style=${`left:${e.pos}%;--lane:${e.lane};--i:${i}`} title=${`${e.name}: ${closestFormat(e.guess, q)}`}>
        <${Avatar} person=${person(e.id)} size=${30} /></span>`)}
    </div>
    <div class="track-ends" aria-hidden="true"><span>${closestFormat(lo, q)}</span><span>${closestFormat(hi, q)}</span></div>
  </figure>`;
}

function ClosestHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">One question a day with a number for an answer. Make your best guess and lock it in.</p>
    <table class="points-table">
      <caption>League points</caption>
      <thead><tr><th scope="col">Points</th><th scope="col">Within</th><th scope="col">For years</th></tr></thead>
      <tbody>
        ${[[6, '2%', 'exact'], [5, '5%', '2 years'], [4, '10%', '5 years'], [3, '20%', '10 years'], [2, '35%', '20 years'], [1, '50%', '35 years']]
          .map(([p, pct, yrs]) => html`<tr><td>${p}</td><td>${pct}</td><td>${yrs}</td></tr>`)}
      </tbody>
    </table>
    <ul class="facts">
      <li>One guess each. You can't change it once it's locked.</li>
      <li>Nobody sees anyone's guess until they've locked in their own.</li>
      <li>A new question arrives at midnight.</li>
    </ul>
  </${Sheet}>`;
}
