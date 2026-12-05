// How someone played In Order: their five top to bottom, each with its value and a tick or a cross, and
// where the crossed ones belong (Kin/PlayOrder.swift). play: { order: [1, 0, 2, 4, 3] }, indexes into the
// puzzle's items, which are in the right order. Older results show the right order with their marks.
import { html } from '../../vendor/preact-htm.js';
import './playsA.js';

const RIGHT = '🟩';

export default function Play({ row, play, puzzle }) {
  if (!puzzle?.items) return html`<p class="play-fallback">${row.detail}</p>`;
  const saved = play?.order;
  const order = Array.isArray(saved) && [...saved].sort().join() === '0,1,2,3,4' ? saved : null;
  const marks = [...(row.detail || '').matchAll(/🟩|🟥/gu)].map((m) => m[0] === RIGHT);
  const placed = marks.filter(Boolean).length;
  const rows = [0, 1, 2, 3, 4].map((position) => {
    const item = order ? order[position] : position;
    const right = order ? item === position : !!marks[position];
    return { position, ...puzzle.items[item], right, belongs: order && !right ? item + 1 : null };
  });
  return html`<div class="pa-order">
    <p class="pa-topic">${puzzle.topic}</p>
    <p class="pa-end"><span aria-hidden="true">↑</span> ${puzzle.top}</p>
    <ol class="pa-order-list">${rows.map((r) => html`<li class=${`pa-order-row ${r.right ? 'right' : 'wrong'}`} key=${r.position}
        aria-label=${`${r.position + 1}. ${r.name}, ${r.label}. ${r.right ? 'In place.' : `Not in place${r.belongs ? `, belongs at ${r.belongs}` : ''}.`}`}>
      <span class="rank" aria-hidden="true">${r.position + 1}</span>
      <span class="name" aria-hidden="true"><strong>${r.name}</strong><small>${r.label}${r.belongs ? ` · belongs at ${r.belongs}` : ''}</small></span>
      <span class=${`mark ${r.right ? 'right' : 'wrong'}`} aria-hidden="true">${r.right ? '✓' : '✗'}</span>
    </li>`)}</ol>
    <p class="pa-end"><span aria-hidden="true">↓</span> ${puzzle.bottom}</p>
    <p class="pa-line">${placed === 5 ? 'All five in order' : `${placed} of 5 in place`}</p>
  </div>`;
}
