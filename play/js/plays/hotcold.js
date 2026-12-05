// How someone played Hot & Cold: the mystery country, a small map of their guesses, and each guess in the
// order they made it with how warm, how far and which way. play is HotColdPlay (Kin/PlayHotCold.swift):
// {"guesses": ["France", "Egypt", "Kuwait"], "gaveUp": false}. Older results show the warmth marks only.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import {
  atlasReady, loadedAtlas, evaluate, summaryOf, HotColdMap, pinsFor, Arrow, WarmthLabel, distanceText,
} from '../games/hotcold.js';
import { loadCss } from '../games/explore.js';

loadCss('plays-c');

export default function Play({ row, play, puzzle }) {
  const [atlas, setAtlas] = useState(loadedAtlas);
  useEffect(() => { if (!atlas) atlasReady.then(setAtlas, () => {}); }, []);
  const sum = summaryOf(row);
  const target = puzzle?.target;
  const names = Array.isArray(play?.guesses) ? play.guesses : [];
  const guesses = atlas && target ? names.map((n) => atlas.named[n]).filter(Boolean).map((c) => evaluate(c, target)) : [];
  return html`<div class="pc-hotcold">
    <div class="pc-hc-head">
      ${target && html`<span><small class="muted">Mystery country</small><strong>${target.name}</strong></span>`}
      <span class="muted">${sum.line}</span>
    </div>
    ${!guesses.length ? html`<p class="pc-marks" aria-hidden="true">${sum.marks.join('')}</p>`
      : html`<${HotColdMap} pins=${pinsFor(guesses, null, target)} height=${170} />
        <ol class="pc-hc-list">
          ${guesses.map((g, i) => html`<li key=${g.country.name} aria-label=${`Guess ${i + 1}: ${g.spoken}`}>
            <span class="pc-num" aria-hidden="true">${i + 1}</span>
            <span class="pc-hc-name" aria-hidden="true"><strong>${g.country.name}</strong>
              ${!g.found && html`<small class="muted">${distanceText(g.km)} <${Arrow} bearing=${g.bearing} size=${11} />${g.neighbor ? ' 👋' : ''}</small>`}
            </span>
            <${WarmthLabel} warmth=${g.warmth} />
          </li>`)}
          ${play?.gaveUp && html`<li class="pc-gave-up"><span class="pc-num" aria-hidden="true">🏳️</span><span class="muted">Gave up</span></li>`}
        </ol>`}
  </div>`;
}

