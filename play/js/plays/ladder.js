// How someone played Word Ladder: their ladder from the start word beside one shortest way, and what they took back.
// `play` is LadderPlay (Kin/PlayLadder.swift): {steps: [words after the start], gaveUp, tookBack?: [words undone]}.
import { html } from '../../vendor/preact-htm.js';
import { summary, MiniLadder, Rung } from '../games/ladder.js';
import './playsB.js';

const cap = (w = '') => w.charAt(0) + w.slice(1).toLowerCase();

export default function Play({ row, play, puzzle, mine }) {
  const s = summary(row);
  const steps = Array.isArray(play?.steps) ? play.steps : null;
  const climb = puzzle && steps ? [puzzle.start, ...steps] : null;
  const same = climb && climb.join() === puzzle.path.join();
  const back = Array.isArray(play?.tookBack) ? play.tookBack : [];
  const who = mine ? 'Your' : 'Their';
  return html`<div class="pb pb-ladder">
    <p class="pb-summary"><span aria-hidden="true">${s.squares}</span><span>${s.line} · par ${s.par}</span></p>
    ${puzzle && html`<div class="pb-ladders">
      ${climb && html`<div class="pb-col">
        <h4>${play.gaveUp ? `${who} climb` : `${who} ladder`}</h4>
        <${MiniLadder} words=${climb} goal=${puzzle.goal} />
        ${play.gaveUp && html`<div class="pb-gave-up" role="img" aria-label=${`Gave up before ${cap(puzzle.goal)}`}>
          <span class="pb-gap" aria-hidden="true">⋮</span>
          <div class="ladder-mini faded" aria-hidden="true"><${Rung} small word=${puzzle.goal} kind="goal" /></div>
          <small aria-hidden="true">🏳️ Gave up</small></div>`}
      </div>`}
      ${!same && html`<div class="pb-col faint"><h4>A shortest way</h4><${MiniLadder} words=${puzzle.path} goal=${puzzle.goal} /></div>`}
    </div>`}
    ${back.length > 0 && html`<div class="pb-took-back" role="img" aria-label=${`Took back ${back.map(cap).join(', ')}`}>
      <h4 aria-hidden="true">↩ Took back</h4>
      <span aria-hidden="true">${back.map((w, i) => html`<s class="pb-chip" key=${i}>${w}</s>`)}</span>
    </div>`}
  </div>`;
}
