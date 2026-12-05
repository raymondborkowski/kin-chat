// How someone played the Daily Word: their board, letters and all (Kin/PlayWord.swift).
// play: { guesses: ['CRANE', 'SLOTH', …], hard: false }. Older results show their grid.
import { html } from '../../vendor/preact-htm.js';
import { marks } from '../core.js';
import { MiniGrid, Icon } from '../ui.js';
import './playsA.js';

const SAID = { hit: 'correct', near: 'elsewhere', miss: 'not in word' };

export default function Play({ row, play, puzzle }) {
  const answer = puzzle?.answer?.toUpperCase();
  const guesses = (play?.guesses || []).map((g) => String(g).toUpperCase()).filter((g) => g.length === 5);
  return html`<div class="pa-word">
    ${answer && guesses.length
      ? html`<div class="pa-board">${guesses.map((g, i) => {
          const m = marks(g, answer);
          return html`<div class="pa-board-row" role="img" key=${i}
              aria-label=${`Guess ${i + 1}, ${g}: ${[...g].map((l, j) => `${l} ${SAID[m[j]]}`).join(', ')}`}>
            ${[...g].map((l, j) => html`<span class=${`tile mark ${m[j]}`} aria-hidden="true">${l}</span>`)}
          </div>`;
        })}</div>`
      : html`<${MiniGrid} grid=${row.grid} size=${18} />`}
    <p class="pa-line">${row.solved ? `Solved in ${row.guesses}` : answer ? `The word was ${answer}` : 'Not solved'}
      ${play?.hard && html` <span class="pa-hard"><${Icon} name="star" size=${15} /> Hard mode</span>`}</p>
  </div>`;
}
