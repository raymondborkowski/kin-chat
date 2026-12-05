// How someone played Closest Wins: the question, their guess against the answer, how far off
// (Kin/PlayClosest.swift). play: { guess: 1500 }. Older results carry the guess in detail, so they look the same.
import { html } from '../../vendor/preact-htm.js';
import { closestFormat, closestDistance } from '../core.js';
import { CATEGORY_HUES } from '../closest.js';
import './playsA.js';

export default function Play({ row, play, puzzle }) {
  const q = puzzle?.question;
  const guess = Number.isFinite(Number(play?.guess)) ? Number(play.guess) : Number(row.detail);
  if (!q || !Number.isFinite(guess)) return html`<p class="play-fallback">Guessed ${row.detail}</p>`;
  const lo = Math.min(guess, q.answer), hi = Math.max(guess, q.answer);
  const pad = Math.max((hi - lo) * 0.25, Math.abs(q.answer) * 0.05, 1);
  const x = (v) => `${((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100}%`;
  const unit = q.scoring === 'year' ? '' : q.unit;
  return html`<div class="pa-closest" role="group"
      aria-label=${`${q.text} Guessed ${closestFormat(guess, q)}. The answer is ${closestFormat(q.answer, q)} ${unit}. ${closestDistance(guess, q)}.`}>
    <span class="category-chip" style=${`--hue:${CATEGORY_HUES[q.category] ?? 200}`} aria-hidden="true">${q.categoryTitle}</span>
    <p class="pa-question" aria-hidden="true">${q.text}</p>
    <div class="pa-figures" aria-hidden="true">
      <div class="pa-figure pa-guess"><small>Guessed</small><strong>${closestFormat(guess, q)}</strong> <span>${unit}</span></div>
      <div class="pa-figure pa-answer"><small>Answer</small><strong>${closestFormat(q.answer, q)}</strong> <span>${unit}</span></div>
    </div>
    <div class="pa-line-track" aria-hidden="true">
      <span class="gap" style=${`left:${x(lo)};width:calc(${x(hi)} - ${x(lo)})`}></span>
      <span class="dot" style=${`left:${x(guess)}`}></span>
      <span class="flag" style=${`left:${x(q.answer)}`}>⚑</span>
    </div>
    <p class="pa-line" aria-hidden="true">${closestDistance(guess, q)}</p>
  </div>`;
}
