// Pieces shared by Rare Find, Hot & Cold and Zoom Out: forgiving text matching (HotColdText and
// RareMatch in the Swift app), the keyboard-aware answer bar, the group list and the results headline.
import { html, useEffect, useRef } from '../../vendor/preact-htm.js';
import { state, leagueDaily, nameOf, person, openTheirGame } from '../state.js';
import { Avatar } from '../ui.js';

/** Each game's stylesheet, added once when its module loads. */
export function loadCss(id) {
  const href = new URL(`../../css/${id}.css`, import.meta.url).href;
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}
loadCss('explore');
loadCss('plays-c'); // their games (js/plays/rare.js, hotcold.js, zoom.js, twelve.js) and tappable rows

/** Case, accents and full-width letters folded away (String.folding in Swift). */
const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** HotColdText.normalize: "Côte d'Ivoire" → "cotedivoire"; "The Bahamas" → "bahamas"; "&" reads as "and". */
export function normalize(text) {
  let folded = fold(String(text)).replaceAll('&', ' and ').trim();
  for (const article of ['the ', 'a ', 'an ']) if (folded.startsWith(article)) folded = folded.slice(article.length);
  return folded.replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

/** HotColdText.editDistance: a letter added, dropped, changed, or two swapped each count one. */
export function editDistance(a, b) {
  a = [...a]; b = [...b];
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** HotColdText.slack: typos allowed for a word this long. */
export const slack = (length) => (length >= 9 ? 2 : length >= 5 ? 1 : 0);

/** RareMatch.keys: squashed to letters and digits, with and without a plural ending. */
export function rareKeys(text) {
  const folded = fold(String(text)).replaceAll('&', ' and ').replaceAll("'", '').replaceAll('’', '');
  const words = folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length > 1 && ['the', 'a', 'an'].includes(words[0])) words.shift();
  const base = words.join('');
  if (!base) return [];
  const keys = new Set([base]);
  const n = [...base].length;
  if (n > 4 && base.endsWith('ies')) keys.add(base.slice(0, -3) + 'y');
  if (n > 3 && base.endsWith('es')) keys.add(base.slice(0, -2));
  if (n > 3 && base.endsWith('s') && !base.endsWith('ss')) keys.add(base.slice(0, -1));
  return [...keys];
}

/** Splits a result's detail into its emoji marks, the way Swift reads a String's Characters. */
export function marksOf(detail, known) {
  const out = [];
  let rest = String(detail || '');
  while (rest) {
    const hit = known.find((k) => rest.startsWith(k));
    if (hit) { out.push(hit); rest = rest.slice(hit.length); continue; }
    const [first] = rest;
    if (first !== '️') out.push(first);
    rest = rest.slice(first.length);
  }
  return out;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const pointsText = (n) => `+${n} ${n === 1 ? 'point' : 'points'}`;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Today's results for a game in my group's league, best first. */
export const todayRows = (game) => leagueDaily()
  .filter((r) => r.game === game && r.day === state.today)
  .sort((a, b) => b.score - a.score || nameOf(a.person_id).localeCompare(nameOf(b.person_id)));

/** The phone's keyboard, kept off the answer bar: on browsers where it overlays the page instead of
    resizing it, the bar is lifted by the covered height (visualViewport), and whatever `follow` returns
    is scrolled into view above the bar whenever the keyboard opens or a new answer lands. */
export function useKeyboardSafe(barRef, follow) {
  const followRef = useRef(follow);
  followRef.current = follow;
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const keep = () => {
      const covered = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
      root.style.setProperty('--kb', `${Math.round(covered)}px`);
      if (barRef.current) root.style.setProperty('--bar-h', `${barRef.current.offsetHeight}px`);
      const el = followRef.current?.();
      if (el && document.activeElement?.closest?.('.answer-bar')) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    vv?.addEventListener('resize', keep);
    vv?.addEventListener('scroll', keep);
    addEventListener('resize', keep);
    const ro = barRef.current && new ResizeObserver(keep);
    if (ro) ro.observe(barRef.current);
    keep();
    return () => {
      vv?.removeEventListener('resize', keep);
      vv?.removeEventListener('scroll', keep);
      removeEventListener('resize', keep);
      ro?.disconnect();
      root.style.removeProperty('--kb');
    };
  }, []);
  return () => {
    const el = followRef.current?.();
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
}

/** The big title, a line under it and the points (HotColdHeadline). */
export const Headline = ({ title, subtitle, score, kicker }) => html`<section class="result-head explore-head">
  ${kicker && html`<p class="muted kicker">${kicker}</p>`}
  <h2>${title}</h2>
  ${subtitle && html`<p class="muted subtitle">${subtitle}</p>`}
  <p class=${`points-pill ${score ? '' : 'zero'}`}>${pointsText(score)}${kicker ? ' this week' : ''}</p>
</section>`;

/** A results-list row's class and handlers: someone else's opens their game (the "their game" sheet);
    my own row stays put. Spread onto the <li>: <li class=${`list-row ${theirGame(r).class}`} ...${theirGame(r).props}>. */
export function theirGame(r) {
  if (r.person_id === state.me?.id) return { class: 'me', props: {} };
  const open = () => openTheirGame(r.person_id, r.game, r.day);
  return {
    class: 'tappable pc-tap',
    props: {
      role: 'button', tabindex: 0, onClick: open,
      onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
    },
  };
}

/** Everyone who's finished today, best first, with a line each (HotColdGroupToday); tap someone for their game. */
export function GroupFinished({ game, line, title = 'The group today' }) {
  const rows = todayRows(game);
  return html`<section class="card group-today" aria-labelledby=${`${game}-group-title`}>
    <h2 id=${`${game}-group-title`} class="card-title">${title}</h2>
    ${rows.length <= 1 && html`<p class="muted">You're the first to finish. Nudge the others!</p>`}
    <ul class="list">
      ${rows.map((r) => html`<li class=${`list-row ${theirGame(r).class}`} key=${r.person_id} ...${theirGame(r).props}
          aria-label=${`${nameOf(r.person_id)}: ${line(r)}, ${plural(r.score, 'point')}`}>
        <${Avatar} person=${person(r.person_id)} size=${36} />
        <span class="list-text"><strong>${nameOf(r.person_id)}</strong><small>${line(r)}</small></span>
        <strong class=${`list-trailing explore-plus ${r.score >= 3 ? 'good' : ''}`}>+${r.score}</strong>
      </li>`)}
    </ul>
  </section>`;
}

/** A help line with its icon, like the iPhone's Label rows. */
export const Fact = ({ icon, children }) => html`<li class="explore-fact"><span class="fact-icon" aria-hidden="true">${icon}</span><span>${children}</span></li>`;
