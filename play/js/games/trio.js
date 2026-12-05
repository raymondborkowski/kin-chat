// Pieces shared by In Order, Emoji Riddle and Two Truths (Kin/OrderTrioKit.swift): saving a game in
// progress, the result marks, the category chip, the end screen's headline, sharing, "The group today"
// and the How to Play sheet. A result's detail is a row of marks (🟩 right, 🟥 wrong, plus 💡 and 🏳️ in
// Emoji Riddle), exactly as the iPhone app writes it, so nothing in a result gives the answer away.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, local, leagueDaily, nameOf, person } from '../state.js';
import { GameBar, Avatar, Countdown, Sheet } from '../ui.js';
import { ShareButton, panel, tiles, pill, COLORS } from '../share-card.js';
import { theirGameRow, TheirChevron } from './wordsShared.js';

export const RIGHT = '🟩';
export const WRONG = '🟥';
export const HINT = '💡';
export const GAVE_UP = '🏳️';

/** Loads this game's stylesheet once, next to the app's own. */
export function useStyles(id) {
  const href = new URL(`../../css/${id}.css`, import.meta.url).href;
  if (!document.querySelector(`link[href="${href}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
}
useStyles('trio');

/** `<game>.<day>.<user>`: like the iPhone's TrioDaily.key, a half-played game carries on in any of my groups. */
export const progressKey = (game) => `${game}.${state.today}.${state.user?.id}`;
export const loadProgress = (game) => local.get(progressKey(game));
export const saveProgress = (game, value) => local.set(progressKey(game), value);

/** A result's marks one by one (🏳️ is two code points but one mark). */
export const marksOf = (detail = '') => detail.match(/🏳️?|\p{Extended_Pictographic}|\S/gu) || [];
export const countOf = (detail = '', mark) => marksOf(detail).filter((m) => m === mark || (mark === GAVE_UP && m.startsWith('🏳'))).length;

export const points = (score) => `${score} ${score === 1 ? 'point' : 'points'}`;

/** The marks drawn small: green and red squares, other marks (💡, 🏳️) as themselves. */
export const TrioMarks = ({ detail, size = 9 }) => html`
  <span class="trio-marks" style=${`--sq:${size}px`} aria-hidden="true">
    ${marksOf(detail).map((m) => (m === RIGHT || m === WRONG
      ? html`<span class=${`sq ${m === RIGHT ? 'right' : 'wrong'}`}></span>`
      : html`<span class="mark">${m}</span>`))}
  </span>`;

// SwiftUI's named colors as hues, for the category chip (the same chip Closest Wins uses).
const HUE = { purple: 280, pink: 330, indigo: 250, blue: 215, orange: 30, green: 140, brown: 25, teal: 180, cyan: 195, red: 4, mint: 165 };
export const hue = (tint) => HUE[tint] ?? 200;
export const Chip = ({ title, tint }) => html`<span class="category-chip" style=${`--hue:${hue(tint)}`}>
  <span class="sr-only">Category: </span>${title}</span>`;

export const TrioBar = ({ title, number, onBack, onHelp }) => html`<${GameBar} title=${title}
  subtitle=${`No. ${number} · ${weekday(state.today)}`} onBack=${onBack} onHelp=${onHelp} />`;

/** The big cheer, how it went, and the points. */
export const Headline = ({ title, subtitle, score }) => html`<section class="result-head" aria-live="polite">
  <h2>${title}</h2>
  <p class="muted">${subtitle}</p>
  <p class=${`points-pill ${score ? '' : 'zero'}`}>+${points(score)} this week</p>
</section>`;

/** What a shared result says: the game, its number, the marks, the points. Never the answer. */
export const shareLine = (title, number, row) => `${title} No. ${number}\n${row.detail}\n+${points(row.score)} · Kin-Chat`;

// The iPhone's tints for these games (DailyGame.tint, as SwiftUI draws them on a dark card).
const TINTS = { 'In Order': '#FF9F0A', 'Emoji Riddle': '#FF375F', 'Two Truths': '#63E6E2' };

/** TrioShareCard: the marks as big tiles, how it went and the points. */
const trioCard = (title, number, row, line) => {
  const tint = TINTS[title] || COLORS.accent;
  const cells = marksOf(row.detail).map((m) => (m === RIGHT || m === WRONG
    ? { color: m === RIGHT ? COLORS.right : COLORS.wrong, icon: m === RIGHT ? 'check' : 'x', iconSize: 20 }
    : { color: 'rgba(255,255,255,.12)', glow: false, icon: m, iconSize: 24 }));
  return {
    name: `${title.toLowerCase().replace(/\W+/g, '-')}-${number}`, kicker: title.toUpperCase(), number, tint, big: `+${row.score}`,
    blocks: [panel(tiles([cells], { size: 46, gap: 8 })), pill(line, 'star', tint)],
  };
};

export const ShareCard = ({ title, number, row, line, toast }) => html`<section class="card trio-share" aria-label="Your game">
  <h2 class="card-title">Your game</h2>
  <${TrioMarks} detail=${row.detail} size=${30} />
  <p class="muted">${line}</p>
  <${ShareButton} text=${shareLine(title, number, row)} card=${() => trioCard(title, number, row, line)} toast=${toast} />
</section>`;

export const NextPuzzle = () => html`<${Countdown} label="Next puzzle in" seconds=${false} />`;

/** Everyone in the group who has played today, best first, with how it went. */
export function TrioGroupToday({ game, line }) {
  const today = leagueDaily().filter((r) => r.game === game && r.day === state.today)
    .sort((a, b) => b.score - a.score || nameOf(a.person_id).localeCompare(nameOf(b.person_id)));
  return html`<section class="card group-today" aria-labelledby=${`${game}-today-title`}>
    <h2 id=${`${game}-today-title`} class="card-title">The group today</h2>
    ${today.length <= 1 && html`<p class="muted">You're the first to finish. Nudge the others!</p>`}
    <ul class="list">
      ${today.map((r) => html`<li class=${`list-row ${r.person_id === state.me.id ? 'me' : 'tappable'}`} key=${r.person_id}
          aria-label=${`${nameOf(r.person_id)}: ${line(r)}, ${points(r.score)}`} ...${theirGameRow(r)}>
        <${Avatar} person=${person(r.person_id)} size=${36} />
        <span class="list-text" aria-hidden="true"><strong>${nameOf(r.person_id)}</strong><small>${line(r)}</small></span>
        <span class="list-trailing trio-trailing" aria-hidden="true">
          <${TrioMarks} detail=${r.detail} size=${8} />
          <strong class=${`plus ${r.score >= 3 ? 'good' : ''}`}>+${r.score}</strong>
        </span>
        <${TheirChevron} r=${r} />
      </li>`)}
    </ul>
  </section>`;
}

/** How to Play: an intro, the game's own example, a few facts and Got it. Opens itself the first time. */
export function useHelp(game) {
  const [open, setOpen] = useState(() => !local.get(`${game}.seenHelp`, false));
  useEffect(() => { local.set(`${game}.seenHelp`, true); }, []);
  return [open, setOpen];
}

export const TrioHelp = ({ open, onClose, intro, facts, children }) => html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
  <h2 class="sheet-title">How to play</h2>
  <p class="muted">${intro}</p>
  <div class="trio-help-example">${children}</div>
  <ul class="facts">${facts.map((f) => html`<li>${f}</li>`)}</ul>
</${Sheet}>`;

/** Tells a screen reader what just happened, like UIAccessibility announcements. */
export const Announcer = ({ text }) => html`<p class="sr-only" aria-live="assertive">${text}</p>`;
