// How someone played Emoji Riddle: the riddle and its answer, then each hint and guess in the order they came.
// `play` is EmojiPlay (Kin/PlayEmoji.swift): {steps: [{kind: 'hint'|'wrong'|'solved'|'gaveUp', text?}]}.
import { html } from '../../vendor/preact-htm.js';
import { Icon } from '../ui.js';
import { TrioMarks, Chip } from '../games/trio.js';
import { summary } from '../games/emoji.js';
import './playsB.js';

const TINT = { movie: 'purple', tv: 'indigo', song: 'pink', book: 'brown', saying: 'orange', place: 'teal' };

function Step({ step, hint, riddle }) {
  switch (step.kind) {
    case 'hint': return html`<li class="pb-step hint" aria-label=${hint === 1 ? `Took hint 1: ${riddle?.spokenPattern ?? ''}` : `Took hint 2: ${riddle?.clue ?? ''}`}>
      <span class="pb-dot hint" aria-hidden="true">💡</span>
      <span aria-hidden="true"><small>${hint === 1 ? 'Hint · first letters' : 'Hint · the clue'}</small>
        ${riddle && html`<span class=${hint === 1 ? 'pb-pattern' : ''}>${hint === 1 ? riddle.pattern : riddle.clue}</span>`}</span></li>`;
    case 'wrong': return html`<li class="pb-step wrong" aria-label=${`Wrong guess: ${step.text ?? ''}`}>
      <span class="pb-dot wrong" aria-hidden="true"><${Icon} name="close" size=${14} /></span><s aria-hidden="true">${step.text || 'A wrong guess'}</s></li>`;
    case 'solved': return html`<li class="pb-step solved" aria-label=${`Got it: ${step.text || riddle?.answer || ''}`}>
      <span class="pb-dot right" aria-hidden="true"><${Icon} name="check" size=${16} /></span><strong aria-hidden="true">${step.text || riddle?.answer}</strong></li>`;
    case 'gaveUp': return html`<li class="pb-step gave-up"><span class="pb-dot" aria-hidden="true">🏳️</span>Gave up</li>`;
    default: return null;
  }
}

export default function Play({ row, play, puzzle: riddle }) {
  const steps = Array.isArray(play?.steps) ? play.steps : [];
  let hint = 0;
  const ranOut = steps.length && !steps.some((s) => s.kind === 'solved' || s.kind === 'gaveUp');
  return html`<div class="pb pb-emoji">
    ${riddle && html`<div class="pb-riddle">
      <span class="pb-emoji-board" role="img" aria-label=${`Emoji: ${riddle.emoji}`}>${riddle.emoji}</span>
      <span><${Chip} title=${riddle.kindTitle} tint=${TINT[riddle.kind]} /><strong class="pb-answer">${riddle.answer}</strong></span>
    </div>`}
    ${steps.length ? html`<ol class="pb-steps">
        ${steps.map((step, i) => { if (step.kind === 'hint') hint++; return html`<${Step} key=${i} step=${step} hint=${hint} riddle=${riddle} />`; })}
        ${ranOut && html`<li class="pb-step gave-up"><span class="pb-dot" aria-hidden="true">⌛</span>Out of guesses</li>`}
      </ol>`
      : html`<p class="pb-summary"><${TrioMarks} detail=${row.detail} size=${12} /><span>${summary(row)}</span></p>`}
  </div>`;
}
