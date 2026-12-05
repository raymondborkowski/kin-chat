// How someone played Four Groups: every try as four chips in their group's color, then the groups
// (Kin/PlayGroups.swift). play: { guesses: [['SEAL', 'JAR', 'LIPS', 'DEAL'], …] }, each in the grid order
// they saw. Older results show their colored grid.
import { html } from '../../vendor/preact-htm.js';
import { groupsSummary } from '../core.js';
import { MiniGrid } from '../ui.js';
import './playsA.js';

const groupOf = (puzzle, word) => puzzle.groups.find((g) => g.words.includes(word));
const exactly = (group, guess) => guess.every((w) => group.words.includes(w));

export default function Play({ row, play, puzzle }) {
  const guesses = (play?.guesses || []).filter((g) => Array.isArray(g) && g.length === 4);
  const summary = groupsSummary(row.detail);
  if (!puzzle?.groups || !guesses.length) {
    return html`<div class="pa-groups"><p class="pa-line">${summary.line}</p><${MiniGrid} grid=${row.detail} kind="groups" size=${16} /></div>`;
  }
  const found = new Set(guesses.map((g) => puzzle.groups.find((x) => exactly(x, g))?.title).filter(Boolean));
  return html`<div class="pa-groups">
    <p class="pa-line">${summary.line}</p>
    <ol class="pa-tries">${guesses.map((guess, i) => {
      const right = puzzle.groups.find((g) => exactly(g, guess));
      const oneAway = !right && puzzle.groups.some((g) => guess.filter((w) => g.words.includes(w)).length === 3);
      const said = right ? `Right: ${right.title}.` : oneAway ? 'One away.' : 'Not a group.';
      return html`<li class="pa-try" key=${i} aria-label=${`Try ${i + 1}: ${guess.join(', ')}. ${said}`}>
        ${guess.map((w) => html`<span class=${`pa-chip t${groupOf(puzzle, w)?.tier || 1} ${w.length > 9 ? 'xlong' : w.length > 7 ? 'long' : ''}`} aria-hidden="true">${w}</span>`)}
        <span class=${`pa-verdict ${right ? 'right' : oneAway ? 'away' : 'wrong'}`} aria-hidden="true">
          ${right ? '✓' : oneAway ? '1 away' : '✗'}</span>
      </li>`;
    })}</ol>
    <ul class="pa-groups-list" aria-label="The groups">
      ${[...puzzle.groups].sort((a, b) => a.tier - b.tier).map((g) => html`<li class=${`pa-group t${g.tier} ${found.has(g.title) ? '' : 'missed'}`}
          aria-label=${`${g.title}: ${g.words.join(', ')}${found.has(g.title) ? '' : ', missed'}`}>
        <span aria-hidden="true"><strong>${g.title}</strong><small>${g.words.join(', ')}</small></span>
        ${!found.has(g.title) && html`<em aria-hidden="true">Missed</em>`}
      </li>`)}
    </ul>
  </div>`;
}
