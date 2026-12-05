// How someone played Scramble: the theme, each word as jumbled, what they made of it, the hint and the misses.
// `play` is ScramblePlay (Kin/PlayScramble.swift): {words: [{typed?, hint, solved, misses?}] shortest first,
// order: [places solved, in order]}.
import { html } from '../../vendor/preact-htm.js';
import { Icon } from '../ui.js';
import './playsB.js';

const cap = (w = '') => w.charAt(0) + w.slice(1).toLowerCase();
const ordinal = (n) => ({ 1: '1st', 2: '2nd', 3: '3rd' })[n] || `${n}th`;

export default function Play({ row, play, puzzle }) {
  const words = puzzle?.ordered || [];
  if (!words.length) return html`<p class="play-fallback">${row.detail}</p>`;
  const marks = [...row.detail].filter((c) => c !== '️');
  const entries = Array.isArray(play?.words) && play.words.length === words.length ? play.words : null;
  const order = Array.isArray(play?.order) ? play.order : [];
  return html`<div class="pb pb-scramble">
    <h4 class="pb-theme">${puzzle.theme}</h4>
    <ul>
      ${words.map((word, i) => {
        const e = entries?.[i] || { hint: marks[i] === '🟨', solved: marks[i] === '🟩' || marks[i] === '🟨' };
        const place = order.indexOf(i);
        const misses = Array.isArray(e.misses) ? e.misses : [];
        const spoken = [cap(word), e.solved ? (e.hint ? 'solved with a hint' : 'solved') : 'missed',
          place >= 0 && `solved ${ordinal(place + 1)}`, e.typed && e.typed !== word && `as ${cap(e.typed)}`,
          misses.length && `tried ${misses.map(cap).join(', ')}`].filter(Boolean).join(', ');
        return html`<li class=${`pb-word ${e.solved ? 'solved' : 'missed'} ${e.hint ? 'hinted' : ''}`} key=${i} aria-label=${spoken}>
          <span class=${`pb-dot ${e.solved ? (e.hint ? 'hint' : 'right') : 'open'}`} aria-hidden="true">
            ${e.solved && (e.hint ? '💡' : html`<${Icon} name="check" size=${16} />`)}</span>
          <span class="pb-word-text" aria-hidden="true">
            <span><strong>${word}</strong><small class="pb-jumble">${puzzle.scrambles?.[i]}</small></span>
            ${e.typed && e.typed !== word && html`<small>Made it ${e.typed}</small>`}
            ${misses.length > 0 && html`<s class="pb-misses">${misses.join('  ')}</s>`}
          </span>
          ${place >= 0 && html`<span class="pb-place" aria-hidden="true">${ordinal(place + 1)}</span>`}
        </li>`;
      })}
    </ul>
  </div>`;
}
