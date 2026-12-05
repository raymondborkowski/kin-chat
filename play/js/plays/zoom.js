// How someone played Zoom Out: the photo and its answer, then each step they took from the closest zoom
// out, with a glimpse of what they saw and what they typed. play is ZoomPlay (Kin/PlayZoom.swift):
// {"guesses": [{"text": "bear", "step": 0}, {"text": "koala", "step": 2}]}. The steps themselves come
// from the row's detail (one mark each), so older results show them too, just without the words.
import { html } from '../../vendor/preact-htm.js';
import { WRONG, SKIPPED, SOLVED, scalesOf, lastStep, summaryOf, Photo, usePhoto } from '../games/zoom.js';
import { loadCss } from '../games/explore.js';

loadCss('plays-c');

/** One step per mark, with the words typed for the guesses among them (ZoomPlayView.steps). */
function stepsOf(marks, texts) {
  let next = 0;
  return marks.filter((m) => [WRONG, SKIPPED, SOLVED].includes(m))
    .map((m) => (m === SKIPPED ? { kind: 'zoomed' } : { kind: m === SOLVED ? 'right' : 'wrong', text: texts[next++] }));
}

export default function Play({ row, play, puzzle }) {
  const image = usePhoto(puzzle || {});
  if (!puzzle) return html`<p class="play-fallback">${row.detail}</p>`;
  const last = lastStep(puzzle);
  const sum = summaryOf(row, last);
  const texts = Array.isArray(play?.guesses) ? play.guesses.map((g) => String(g?.text ?? '')) : [];
  const steps = stepsOf(sum.marks, texts);
  const focus = puzzle.focus || { x: 0.5, y: 0.5 };
  const thumb = (scale, cls) => image && html`<span class=${`pc-zoom-thumb ${cls}`} aria-hidden="true">
    <${Photo} image=${image} scale=${scale} focus=${focus} label="" value="" shake=${0} /></span>`;
  const what = (s, i) => {
    if (s.kind === 'right') return html`<span class="pc-chip right">✓ ${s.text || 'Got it'}</span>`;
    if (s.kind === 'wrong') return html`<span class="pc-chip">✕ ${s.text || 'Wrong guess'}</span>`;
    return html`<span class="muted">${i >= last ? '👁 Showed the answer' : '➖ Zoomed out'}</span>`;
  };
  const spoken = (s, i) => (s.kind === 'right' ? `${s.text || 'named it'}, right` : s.kind === 'wrong' ? `guessed ${s.text || 'wrong'}, not it`
    : i >= last ? 'showed the answer' : 'zoomed out');
  return html`<div class="pc-zoom">
    <div class="pc-zoom-head">
      ${thumb(1, 'big')}
      <span><strong>${puzzle.answer}</strong><small class="muted">${sum.line}</small></span>
    </div>
    <ol class="pc-zoom-steps">
      ${steps.map((s, i) => html`<li key=${i} aria-label=${`Zoom ${Math.min(i, last) + 1}: ${spoken(s, i)}`}>
        ${thumb(scalesOf(puzzle)[Math.min(i, last)], '')}
        <small class="muted pc-zoom-n" aria-hidden="true">Zoom ${Math.min(i, last) + 1}</small>
        <span aria-hidden="true">${what(s, i)}</span>
      </li>`)}
    </ol>
  </div>`;
}

