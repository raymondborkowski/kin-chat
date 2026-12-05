// How someone played Rare Find: the day's prompt, their gems with tiers and points, and what they typed
// that wasn't on the list. play is RarePlay (Kin/PlayRare.swift): {"misses": ["Gingerbread man", …]}.
// Older results have no misses saved; the gems come from the row's detail either way.
import { html } from '../../vendor/preact-htm.js';
import { found, GemRow } from '../games/rare.js';
import { loadCss } from '../games/explore.js';

loadCss('plays-c'); // css/plays-c.css, shared by the Rare Find, Twelve, Hot & Cold and Zoom Out plays

export default function Play({ row, play, puzzle }) {
  if (!puzzle?.answers) return html`<p class="play-fallback">${row.detail}</p>`;
  const gems = found(row, puzzle);
  const misses = Array.isArray(play?.misses) ? play.misses : [];
  return html`<div class="pc-rare">
    <p class="pc-kicker"><span aria-hidden="true">💎</span> ${puzzle.prompt}</p>
    ${gems.length
      ? html`<div class="rare-slots" role="list" aria-label="Gems">${gems.map((i) => html`<${GemRow} answer=${puzzle.answers[i]} key=${i} />`)}</div>`
      : html`<p class="pc-none">No gems</p>`}
    ${misses.length > 0 && html`<div class="pc-misses" aria-label=${`Not on the list: ${misses.join(', ')}`}>
      <small class="muted">Not on the list</small>
      <p aria-hidden="true">${misses.map((m) => html`<span class="pc-chip">✕ ${m}</span>`)}</p>
    </div>`}
  </div>`;
}
