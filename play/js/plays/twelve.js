// How someone played Twelve: their dots, then the questions they missed with what they picked and the
// right answer; "All 12 questions" opens the rest. play is TwelvePlay (Kin/PlayTwelve.swift):
// {"picks": [3, 1, 0, …]}, the option picked for each question in the order shown. Older results have
// no picks, so only the right answers show.
import { html, useState } from '../../vendor/preact-htm.js';
import { Dots, marksOf, summary } from '../games/twelve.js';
import { loadCss } from '../games/explore.js';

loadCss('plays-c');

export default function Play({ row, play, puzzle }) {
  const [all, setAll] = useState(false);
  const marks = marksOf(row);
  const questions = puzzle?.questions;
  const head = html`<div class="pc-twelve-head"><${Dots} marks=${marks} size=${18} /><span class="muted">${summary(row)}</span></div>`;
  if (!questions) return head;
  const picks = Array.isArray(play?.picks) ? play.picks : [];
  const missed = questions.map((_, i) => i).filter((i) => i < marks.length && !marks[i]);
  const shown = all ? questions.map((_, i) => i) : missed;
  return html`<div class="pc-twelve">
    ${head}
    ${!shown.length ? html`<p class="muted small">Nothing missed.</p>`
      : html`${!all && html`<small class="muted">Where it slipped</small>`}
        <ol class="pc-twelve-list">
          ${shown.map((i) => {
            const q = questions[i];
            const right = !!marks[i];
            const said = !right && Number.isInteger(picks[i]) ? q.options[picks[i]] : null;
            return html`<li key=${i} aria-label=${`Question ${i + 1}, ${right ? 'right' : 'wrong'}. ${q.text}${said ? ` Said ${said}.` : ''} Answer: ${q.options[q.answer]}.`}>
              <span class=${`twelve-review-mark ${right ? 'right' : 'wrong'}`} aria-hidden="true">${right ? '✓' : '✕'}</span>
              <div aria-hidden="true">
                <strong>${i + 1}. ${q.text}</strong>
                ${said && html`<s class="pc-said">${said}</s>`}
                <span class="twelve-answer">${q.options[q.answer]}</span>
              </div>
            </li>`;
          })}
        </ol>`}
    <button class="btn text pc-more" onClick=${() => setAll(!all)} aria-expanded=${all}>${all ? 'Only the misses ▴' : 'All 12 questions ▾'}</button>
  </div>`;
}
