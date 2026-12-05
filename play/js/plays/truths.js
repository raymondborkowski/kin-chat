// How someone played Two Truths: each round's three statements, their pick, and the fake marked.
// `play` is TruthsPlay (Kin/PlayTruths.swift): {picks: [the statement picked each round, by its place as shown]}.
import { html } from '../../vendor/preact-htm.js';
import { Icon } from '../ui.js';
import { RIGHT, hue } from '../games/trio.js';
import { TINT } from '../games/truths.js';
import './playsB.js';

export default function Play({ row, play, puzzle, mine }) {
  const cards = puzzle?.cards || [];
  const marks = [...(row.detail || '').matchAll(/🟩|🟥/gu)].map((m) => m[0] === RIGHT);
  const picks = Array.isArray(play?.picks) ? play.picks : null;
  const pickedLabel = mine ? 'Your pick' : 'Their pick';
  if (!cards.length) return html`<p class="play-fallback">${row.detail}</p>`;
  return html`<ol class="pb pb-truths">
    ${cards.map((card, i) => {
      const pick = picks && Number.isInteger(picks[i]) && picks[i] >= 0 && picks[i] < card.statements.length ? picks[i] : null;
      const right = pick != null ? pick === card.lie : !!marks[i];
      const fake = card.statements[card.lie];
      const spoken = pick != null
        ? `${card.topic}. ${pickedLabel}: ${card.statements[pick]}. ${right ? 'Spotted the fake.' : `Fooled. The fake: ${fake}`}`
        : `${card.topic}. ${right ? 'Spotted' : 'Fooled'}. The fake: ${fake}`;
      const shown = pick != null ? card.statements.map((text, j) => ({ text, j })) : [{ text: fake, j: card.lie }];
      return html`<li class="pb-round" key=${i} aria-label=${spoken}>
        <header aria-hidden="true">
          <span class=${`pb-dot ${right ? 'right' : 'wrong'}`}><${Icon} name=${right ? 'check' : 'close'} size=${14} /></span>
          <strong style=${`--hue:${hue(TINT[card.theme])}`}>${card.topic}</strong>
          <small>${i + 1} of ${cards.length}</small>
        </header>
        <ul aria-hidden="true">${shown.map(({ text, j }) => {
          const isFake = j === card.lie, picked = j === pick;
          return html`<li class=${`pb-statement ${isFake ? 'fake' : 'truth'} ${picked ? 'picked' : ''}`} key=${j}>
            <span class="pb-tick">${isFake ? '✕' : '✓'}</span>
            <span><span class="pb-text">${text}</span>
              ${(isFake || picked) && html`<span class="pb-tags">${isFake && html`<span class="pb-tag fake">Fake</span>`}${picked && html`<span class="pb-tag pick">${pickedLabel}</span>`}</span>`}</span>
          </li>`;
        })}</ul>
      </li>`;
    })}
  </ol>`;
}
