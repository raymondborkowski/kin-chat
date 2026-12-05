// Pieces shared by Word Ladder, Scramble and Twelve: their stylesheets, the group's results today,
// a yes/no sheet, and a typing field that stays above the phone's keyboard.
import { html, useRef } from '../../vendor/preact-htm.js';
import { state, leagueDaily, nameOf, person, openTheirGame, closeGame } from '../state.js';
import { Avatar, Sheet } from '../ui.js';

/** Adds play/css/<id>.css once, when the game's module loads. */
export function loadCss(id) {
  const href = new URL(`../../css/${id}.css`, import.meta.url).href;
  if ([...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === href)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

loadCss('words');

/** A row in "The group today": someone else's opens their game (the sheet handles "play it first"). */
export function theirGameRow(r) {
  if (r.person_id === state.me.id) return {};
  // The sheet lives on the app's pages, not over a game, so this leaves the game for Today with their game open.
  const open = () => { closeGame(); openTheirGame(r.person_id, r.game, r.day); };
  return {
    role: 'button', tabindex: 0, onClick: open,
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
  };
}

/** The chevron on a row that opens someone's game. */
export const TheirChevron = ({ r }) => (r.person_id === state.me.id ? null : html`<span class="their-chev" aria-hidden="true">›</span>`);

export const points = (n) => `+${n} ${n === 1 ? 'point' : 'points'}`;

/** Everyone in the group who's finished `game` today, best first, as the iPhone's "The Group Today". */
export function GroupTodayCard({ game, title = 'The Group Today', line, trailing }) {
  const today = leagueDaily().filter((r) => r.game === game && r.day === state.today)
    .sort((a, b) => (a.person_id === state.me.id ? -1 : b.person_id === state.me.id ? 1 : b.score - a.score));
  return html`<section class="card group-today" aria-labelledby=${`${game}-today-title`}>
    <h2 id=${`${game}-today-title`} class="card-title">${title}</h2>
    ${today.length <= 1 && html`<p class="muted">You're the first to finish. Nudge the others!</p>`}
    <ul class="list">
      ${today.map((r) => html`<li class=${`list-row ${r.person_id === state.me.id ? 'me' : 'tappable'}`} key=${r.person_id}
          aria-label=${`${nameOf(r.person_id)}: ${line(r)}, ${r.score} points`} ...${theirGameRow(r)}>
        <${Avatar} person=${person(r.person_id)} size=${36} />
        <span class="list-text"><strong>${nameOf(r.person_id)}</strong><small>${line(r)}</small></span>
        <span class="list-trailing words-trailing">${trailing?.(r)}<strong class=${`words-plus ${r.score >= 4 ? 'high' : ''}`}>+${r.score}</strong></span>
        <${TheirChevron} r=${r} />
      </li>`)}
    </ul>
  </section>`;
}

/** A question with two answers, like the iPhone's confirmation dialogs. */
export function Confirm({ open, title, message, yes, no, onYes, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title=${title} done=${null}>
    <h2 class="sheet-title">${title}</h2>
    <p class="muted">${message}</p>
    <div class="words-confirm">
      <button class="btn danger wide" onClick=${onYes}>${yes}</button>
      <button class="btn outlined wide" onClick=${onClose}>${no}</button>
    </div>
  </${Sheet}>`;
}

/** The letters-only text field pinned to the bottom of the game, so the phone's own keyboard types into it
    and the screen shrinks to keep it (and the slot being typed into) in view. */
export function TypeBar({ value, onInput, onSubmit, max, placeholder, label, hint, button, ready, inputRef, onFocus }) {
  const local = useRef();
  const ref = inputRef || local;
  return html`<form class="words-typebar" onSubmit=${(e) => { e.preventDefault(); onSubmit(); }}>
    <input ref=${ref} class="words-input" value=${value} placeholder=${placeholder} aria-label=${label}
        aria-describedby=${hint ? 'words-input-hint' : null}
        autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go"
        inputmode="text" maxlength=${max} onFocus=${onFocus}
        onInput=${(e) => {
          const clean = e.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, max);
          if (clean !== e.currentTarget.value) e.currentTarget.value = clean;
          onInput(clean);
        }} />
    ${hint && html`<span id="words-input-hint" class="sr-only">${hint}</span>`}
    <button type="submit" class="btn filled words-go" disabled=${!ready} aria-label=${button}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z" fill="currentColor" /></svg>
    </button>
  </form>`;
}

/** Letters typed on a hardware keyboard while the field isn't focused go to it anyway. */
export function forwardKey(e, ref) {
  if (!/^[a-z]$/i.test(e.key) || !ref.current) return false;
  ref.current.focus();
  return true;
}
