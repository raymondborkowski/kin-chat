// Hot & Cold: one mystery country a day, the same for everyone. Type any country; each guess says how
// far away it is, which way to head, and how warm you're getting. Rules, wording and the result format
// from Kin/HotColdGame.swift and Kin/HotColdViews.swift; every country in data/hotcold.json.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, set, useStore, local, myDaily, recordDaily, closeGame } from '../state.js';
import { GameBar, useToast, Countdown, Sheet, vibrate, reducedMotion } from '../ui.js';
import { ShareButton, panel, tiles, pill, line, COLORS } from '../share-card.js';
import {
  loadCss, normalize, editDistance, slack, marksOf, plural, pointsText, wait, useKeyboardSafe, Headline, GroupFinished, Fact,
} from './explore.js';
import { project, loadWorld, loadedWorld } from './worldmap.js';

loadCss('hotcold');

const GIVE_UP_AFTER = 10;
const FLAG = '🏳️';

// HotColdWarmth, coldest first. Colors are the iPhone's.
const WARMTH = [
  { label: 'Freezing', emoji: '🧊', color: 'rgb(143 199 247)' },
  { label: 'Cold', emoji: '❄️', color: 'rgb(79 140 237)' },
  { label: 'Cool', emoji: '🌊', color: 'rgb(69 184 189)' },
  { label: 'Mild', emoji: '🌤️', color: 'rgb(153 196 102)' },
  { label: 'Warm', emoji: '☀️', color: 'rgb(245 189 69)' },
  { label: 'Hot', emoji: '🌶️', color: 'rgb(242 128 56)' },
  { label: 'Burning', emoji: '🔥', color: 'rgb(224 61 51)' },
  { label: 'Found it', emoji: '🎯', color: 'rgb(51 179 112)' },
];
const HOT = 5, FOUND = 7;
const EMOJI = [...WARMTH.map((w) => w.emoji), FLAG];

/** HotColdWarmth(km:neighbor:found:): by distance; a country sharing a border is never colder than Hot. */
function warmthOf(km, neighbor, found) {
  if (found) return FOUND;
  const byDistance = km < 700 ? 6 : km < 1500 ? 5 : km < 3000 ? 4 : km < 5000 ? 3 : km < 8000 ? 2 : km < 12000 ? 1 : 0;
  return neighbor ? Math.max(byDistance, HOT) : byDistance;
}

// ---------------------------------------------------------------------------------------------
// The atlas: every country, the same every day (scripts/export_explore_web.py).

let atlas = null;
/** The atlas once loaded (null before), for the their-game view. */
export const loadedAtlas = () => atlas;
export const atlasReady = fetch(new URL('../../data/hotcold.json', import.meta.url))
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((data) => {
    const neighbors = {};
    for (const [a, list] of Object.entries(data.borders)) {
      for (const b of list) { (neighbors[a] ||= new Set()).add(b); (neighbors[b] ||= new Set()).add(a); }
    }
    const spellings = data.countries.flatMap((c) => [c.name, ...(c.aliases || [])].map((n) => ({ key: normalize(n), country: c })));
    atlas = { ...data, neighbors, spellings, named: Object.fromEntries(data.countries.map((c) => [c.name, c])) };
    set({}); // tiles that need distances can draw now
    return atlas;
  });
atlasReady.catch((e) => console.warn('Hot & Cold atlas', e));

/** HotColdAtlas.lookup: an exact name or alias, else the one clear near-miss. */
function lookup(typed) {
  const key = normalize(typed);
  if (!key) return null;
  const exact = atlas.spellings.find((s) => s.key === key);
  if (exact) return exact.country;
  const scored = atlas.spellings.map((s) => [editDistance(s.key, key), s.country]);
  const best = scored.reduce((m, x) => (x[0] < m[0] ? x : m), scored[0]);
  if (best[0] > slack([...key].length)) return null;
  const ties = new Set(scored.filter((x) => x[0] === best[0]).map((x) => x[1].name));
  return ties.size === 1 ? best[1] : null;
}

/** HotColdAtlas.suggestions: names (or aliases) that start with what's typed, or have a word that does. */
function suggestions(typed, excluding, limit = 4) {
  const key = normalize(typed);
  if (!key || !atlas) return [];
  const starts = [], words = [];
  for (const c of atlas.countries) {
    if (excluding.includes(c.name)) continue;
    const names = [c.name, ...(c.aliases || [])];
    if (names.some((n) => normalize(n).startsWith(key))) starts.push(c);
    else if (names.some((n) => n.split(' ').slice(1).some((w) => normalize(w).startsWith(key)))) words.push(c);
  }
  return [...starts, ...words].slice(0, limit);
}

// ---------------------------------------------------------------------------------------------
// Geography (HotColdGame.distance, bearing, compass)

const rad = (d) => (d * Math.PI) / 180;
function distance(a, b) {
  const p1 = rad(a.lat), p2 = rad(b.lat), dp = p2 - p1, dl = rad(b.lon - a.lon);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function bearing(a, b) {
  const p1 = rad(a.lat), p2 = rad(b.lat), dl = rad(b.lon - a.lon);
  const t = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));
  return ((t * 180) / Math.PI + 360) % 360;
}
const compass = (b) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.floor((b + 22.5) / 45) % 8];
const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

/** Miles alongside where the region measures in them (Locale.measurementSystem isn't metric). */
const usesMiles = (() => {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return ['US', 'GB', 'LR', 'MM'].includes(region);
  } catch { return false; }
})();
const fmt = (n) => Math.round(n).toLocaleString();
export const distanceText = (km) => (usesMiles ? `${fmt(km)} km · ${fmt(km * 0.621371)} mi` : `${fmt(km)} km`);
const spokenDistance = (km) => (usesMiles ? `${Math.round(km * 0.621371)} miles` : `${Math.round(km)} kilometers`);

/** HotColdGame.evaluate: everything a guess says, worked out from the two countries. */
export function evaluate(country, target) {
  const km = distance(country, target);
  const neighbor = !!atlas.neighbors[country.name]?.has(target.name);
  const found = country.name === target.name;
  const g = { country, km, bearing: bearing(country, target), neighbor, warmth: warmthOf(km, neighbor, found), found };
  g.spoken = found ? `${country.name}. That's it!`
    : `${country.name}, ${WARMTH[g.warmth].label}, ${spokenDistance(km)} away, head ${compass(g.bearing)}${neighbor ? ', shares a border' : ''}`;
  return g;
}

/** HotColdGame.score: 6 in three guesses or fewer, a point less for every two more, at least 1 once found. */
const scoreFor = (guesses, found) => (!found ? 0 : guesses <= 3 ? 6 : Math.max(1, 6 - Math.floor((guesses - 2) / 2)));

/** HotColdGame.detail: one warmth emoji per guess, and a white flag if they gave up. */
const detailFor = (guesses, gaveUp) => [...guesses.map((g) => WARMTH[g.warmth].emoji), ...(gaveUp ? [FLAG] : [])].slice(0, 400).join('');

/** HotColdGame.Summary, read back from any phone's result. */
export function summaryOf(row) {
  const marks = marksOf(row.detail, EMOJI).filter((m) => m !== FLAG);
  const found = marks[marks.length - 1] === WARMTH[FOUND].emoji;
  const guesses = marks.length;
  const line = found ? (guesses === 1 ? 'Found it first try!' : `Found in ${guesses} guesses`) : `Gave up after ${plural(guesses, 'guess', 'guesses')}`;
  return { marks, found, guesses, line };
}

/** HotColdPlay (Kin/PlayHotCold.swift): the countries guessed in order, by atlas name, and a give-up:
    {"guesses": ["France", "Egypt"], "gaveUp": false}. Capped well inside a result's 8000 characters. */
const MOST_GUESSES = 120;
const hotColdPlay = (p) => ({ guesses: p.guesses.slice(-MOST_GUESSES), gaveUp: !!p.gaveUp });

const key = () => `hotcold.${state.today}.${state.user.id}`;
const progressOf = () => {
  const saved = local.get(key());
  return { guesses: Array.isArray(saved?.guesses) ? saved.guesses : [], gaveUp: !!saved?.gaveUp };
};

// ---------------------------------------------------------------------------------------------
// The map: the world's countries (js/games/worldmap.js), every guess filled with its warmth and the found
// country in green. Countries too small for the 1:110m shapes are dots. The view glides to fit every guess.

/** The atlas's names for countries the game spells differently. N. Cyprus and Somaliland are drawn as part
    of Cyprus and Somalia; other land with no country in the game (Greenland, W. Sahara, …) stays plain. */
const ATLAS_NAMES = {
  'United States of America': 'United States', 'Dem. Rep. Congo': 'DR Congo', Congo: 'Republic of the Congo',
  'Central African Rep.': 'Central African Republic', "Côte d'Ivoire": 'Ivory Coast', 'Eq. Guinea': 'Equatorial Guinea',
  eSwatini: 'Eswatini', 'S. Sudan': 'South Sudan', 'Dominican Rep.': 'Dominican Republic', 'Solomon Is.': 'Solomon Islands',
  'Bosnia and Herz.': 'Bosnia and Herzegovina', Macedonia: 'North Macedonia', 'N. Cyprus': 'Cyprus', Somaliland: 'Somalia',
};
const gameName = (name) => { const n = ATLAS_NAMES[name] || name; return atlas?.named[n] ? n : null; };
const worldReady = () => atlasReady.then(() => loadWorld(gameName));

/** The whole world, Alaska to Tierra del Fuego, before the first guess. */
const WORLD = (() => {
  const [, top] = project(0, 80), [, bottom] = project(0, -56), [right] = project(180, 0);
  return { x: 0, y: (top + bottom) / 2, w: right * 2, h: bottom - top };
})();

/** HotColdMap.region: the box around every pin, padded; the whole world before the first guess. */
function regionFor(pins) {
  if (!pins.length) return WORLD;
  const points = pins.map((p) => project(p.lon, p.lat));
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: Math.min(WORLD.w, Math.max(50, (x1 - x0) * 1.5)), h: Math.min(260, Math.max(50, (y1 - y0) * 1.5)) };
}

function useGlide(target) {
  const [region, setRegion] = useState(target);
  const from = useRef(target);
  const sig = JSON.stringify(target);
  useEffect(() => {
    const start = from.current, t0 = performance.now(), ms = reducedMotion() ? 0 : 800;
    let frame;
    const step = (now) => {
      const k = ms ? Math.min(1, (now - t0) / ms) : 1;
      const e = 1 - (1 - k) ** 3;
      const r = Object.fromEntries(Object.keys(target).map((x) => [x, start[x] + (target[x] - start[x]) * e]));
      from.current = r;
      setRegion(r);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [sig]);
  return region;
}

function useWorld() {
  const [world, setWorld] = useState(loadedWorld);
  useEffect(() => { if (!world) worldReady().then(setWorld, (e) => console.warn('Hot & Cold map', e)); }, []);
  return world;
}

/** Every country's shape as one block of markup, built once: Preact compares one string, not 180 paths. */
let landHtml = '';
const landOf = (world) => (landHtml ||= [...world.land, ...world.shapes.values()].map((d) => `<path d="${d}"/>`).join(''));

const spokenMap = (pins) => {
  if (!pins.length) return 'World map. Your guesses will appear here.';
  const found = pins.find((p) => p.warmth === FOUND);
  const guessed = pins.filter((p) => p !== found).map((p) => `${p.id}, ${WARMTH[p.warmth].label}`);
  return `World map${guessed.length ? ` with ${plural(guessed.length, 'guess', 'guesses')}: ${guessed.join('; ')}` : ''}.${found ? ` ${found.id} is today's country.` : ''}`;
};

export function HotColdMap({ pins, height = 250 }) {
  const box = useRef();
  const [width, setWidth] = useState(340);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width || 340));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const world = useWorld();
  const r = useGlide(regionFor(pins));
  // Fill the frame: widen whichever side is short for its shape.
  const aspect = width / height;
  let w = r.w, h = r.h;
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const px = w / width; // map units per pixel, so dots and pins keep their size at any zoom
  const shaped = (p) => world?.shapes.has(p.id);
  return html`<div class="hc-map" ref=${box} style=${`height:${height}px`} role="img" aria-label=${spokenMap(pins)}>
    <svg viewBox=${`${r.x - w / 2} ${r.y - h / 2} ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      ${world && html`<path class="sea" d=${world.outline} />
        <path class="graticule" d=${world.lines} />
        <g class="land" dangerouslySetInnerHTML=${{ __html: landOf(world) }} />`}
      <g class="small">${world && (atlas?.countries || []).filter((c) => !world.shapes.has(c.name))
        .map((c) => { const [x, y] = project(c.lon, c.lat); return html`<circle cx=${x} cy=${y} r=${2.2 * px} />`; })}</g>
      <g class="guessed">${world && pins.filter(shaped).map((p) => html`<path key=${p.id} class=${p.warmth === FOUND ? 'found' : ''}
          d=${world.shapes.get(p.id)} style=${`--c:${WARMTH[p.warmth].color}`} />`)}</g>
      ${pins.map((p) => {
        const [x, y] = project(p.lon, p.lat);
        const dot = !shaped(p) || p.warmth === FOUND;
        return html`<g class=${`pin ${p.emphasized ? 'latest' : ''}`} key=${p.id} transform=${`translate(${x} ${y}) scale(${px})`}
            style=${`--c:${WARMTH[p.warmth].color}`}>
          ${p.emphasized && html`<circle class="ring" r="18" />`}
          ${dot && html`<circle class="dot" r=${p.warmth === FOUND ? 10 : p.emphasized ? 9 : 6} />`}
          ${p.warmth === FOUND && html`<path class="star" d="M0-6 1.8-1.9 6.2-1.9 2.6.9 4 5.2 0 2.6-4 5.2-2.6.9-6.2-1.9-1.8-1.9z" />`}
        </g>`;
      })}
    </svg>
  </div>`;
}

/** HotColdPin.pins */
export function pinsFor(guesses, latest, target) {
  const pins = guesses.filter((g) => !g.found).map((g) => ({
    id: g.country.name, lat: g.country.lat, lon: g.country.lon, warmth: g.warmth, emphasized: g.country.name === latest && !target,
  }));
  if (target) pins.push({ id: target.name, lat: target.lat, lon: target.lon, warmth: FOUND, emphasized: true });
  return pins;
}

// ---------------------------------------------------------------------------------------------
// Guesses

export const Arrow = ({ bearing: b, size = 16 }) => html`<svg class="hc-arrow" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"
  style=${`transform:rotate(${b}deg)`}><path d="M12 2 4.5 21.3l.7.7L12 19l6.8 3 .7-.7z" /></svg>`;

export const WarmthLabel = ({ warmth, large }) => html`<span class=${`warmth ${large ? 'large' : ''}`} style=${`--c:${WARMTH[warmth].color}`}>
  <span aria-hidden="true">${WARMTH[warmth].emoji}</span> ${WARMTH[warmth].label}</span>`;

const LatestCard = ({ guess: g }) => html`<section class="card hc-latest" key=${g.country.name} aria-label=${`Latest guess: ${g.spoken}`}>
  <div class="hc-latest-top">
    <div>
      <h2>${g.country.name}</h2>
      <${WarmthLabel} warmth=${g.warmth} large=${true} />
    </div>
    ${!g.found && html`<div class="hc-way" style=${`--c:${WARMTH[g.warmth].color}`}>
      <span class="hc-way-dial"><${Arrow} bearing=${g.bearing} size=${30} /></span>
      <small>${capitalize(compass(g.bearing))}</small>
    </div>`}
  </div>
  ${!g.found && html`<div class="hc-latest-bottom">
    <span class="hc-km">📏 ${distanceText(g.km)}</span>
    ${g.neighbor && html`<strong class="hc-border">👋 Shares a border</strong>`}
  </div>`}
</section>`;

function GuessList({ guesses, latest }) {
  const sorted = [...guesses].sort((a, b) => a.km - b.km);
  return html`<section class="card hc-list" aria-label="Guesses, warmest first">
    <p class="muted small">Warmest first</p>
    <ul>
      ${sorted.map((g) => html`<li class=${g.country.name === latest ? 'latest' : ''} key=${g.country.name}
          aria-label=${g.spoken + (g.country.name === latest ? '. Latest guess.' : '')}>
        <span class="hc-dot" style=${`--c:${WARMTH[g.warmth].color}`} aria-hidden="true"></span>
        <strong>${g.country.name}</strong>
        <span class="hc-row-info" aria-hidden="true">
          ${g.neighbor && !g.found && html`<span>👋</span>`}
          <span class="muted">${g.found ? 'Found!' : distanceText(g.km)}</span>
          ${!g.found && html`<${Arrow} bearing=${g.bearing} size=${13} />`}
          <${WarmthLabel} warmth=${g.warmth} />
        </span>
      </li>`)}
    </ul>
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// The game

function HotColdGame() {
  const s = useStore();
  const puzzle = s.puzzles.hotcold;
  const [ready, setReady] = useState(!!atlas);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!atlas) atlasReady.then(() => setReady(true), () => setFailed(true)); }, []);
  const header = html`<${GameBar} title="Hot & Cold" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`} onBack=${closeGame} />`;
  if (!ready) {
    return html`<div class="game hotcold-game">${header}
      <p class="muted center explore-wait">${failed ? "Couldn't load the map. Check your connection and try again." : 'Loading…'}</p></div>`;
  }
  return html`<${Play} puzzle=${puzzle} />`;
}

function Play({ puzzle }) {
  const target = puzzle.target;
  const result = myDaily('hotcold');
  const [p, setP] = useState(progressOf);
  const [typed, setTyped] = useState('');
  const [typing, setTyping] = useState(false);
  const [help, setHelp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const bar = useRef();
  const latestRef = useRef();
  const finishing = useRef(false);

  const guesses = p.guesses.map((n) => atlas.named[n]).filter(Boolean).map((c) => evaluate(c, target));
  const found = guesses[guesses.length - 1]?.found || false;
  const over = found || p.gaveUp || !!result;
  const list = typing ? suggestions(typed, p.guesses) : [];
  const latestName = p.guesses[p.guesses.length - 1];
  const latest = guesses.find((g) => g.country.name === latestName);

  const follow = useKeyboardSafe(bar, () => latestRef.current);
  const flash = (text) => { toast(text, 1800); };
  const update = (next) => { setP(next); local.set(key(), next); };

  const finish = async (final) => {
    if (finishing.current) return;
    finishing.current = true;
    const gs = final.guesses.map((n) => atlas.named[n]).filter(Boolean).map((c) => evaluate(c, target));
    const won = gs[gs.length - 1]?.found || false;
    if (!myDaily('hotcold')) recordDaily('hotcold', scoreFor(gs.length, won), detailFor(gs, final.gaveUp), hotColdPlay(final));
    flash(won ? (gs.length <= 3 ? 'Bullseye!' : 'Found it!') : `It was ${target.name}`);
    await wait(1400);
    setShowResults(true);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (result) return;
    if (found || p.gaveUp) { finish(p); return; }
    if (local.get('hotcold.seenHelp', false)) { input.current?.focus(); return; }
    local.set('hotcold.seenHelp', true);
    const t = setTimeout(() => setHelp(true), 500);
    return () => clearTimeout(t);
  }, []);

  const guess = (country) => {
    if (over) return;
    setTyped('');
    if (p.guesses.includes(country.name)) return flash(`Already guessed ${country.name}`);
    const next = { ...p, guesses: [...p.guesses, country.name] };
    update(next);
    vibrate(8);
    const g = evaluate(country, target);
    setAnnounce(g.spoken);
    if (g.found) {
      input.current?.blur();
      vibrate([10, 50, 10]);
      finish(next);
    } else {
      input.current?.focus({ preventScroll: true });
      if (g.neighbor) flash('It shares a border!');
      follow();
    }
  };

  const submit = (e) => {
    e?.preventDefault();
    if (over) return;
    const all = suggestions(typed, p.guesses);
    const country = lookup(typed) || (all.length === 1 ? all[0] : null);
    if (country) return guess(country);
    if (normalize(typed)) {
      vibrate([30, 40, 30]);
      flash('Not a country we know');
      input.current?.focus({ preventScroll: true });
    }
  };

  const giveUp = () => {
    setConfirming(false);
    input.current?.blur();
    const next = { ...p, gaveUp: true };
    update(next);
    finish(next);
  };

  const header = html`<${GameBar} title="Hot & Cold" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${HotColdHelp} open=${help} onClose=${() => { setHelp(false); if (!over) input.current?.focus(); }} />`;

  if (showResults && myDaily('hotcold')) {
    return html`<div class="game hotcold-game">${header}<${Results} puzzle=${puzzle} guesses=${guesses} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  return html`<div class="game hotcold-game">
    ${header}
    <div class="explore-body">
      <p class="muted center">${guesses.length ? `${plural(guesses.length, 'guess', 'guesses')} so far` : 'Find the mystery country'}</p>
      <${HotColdMap} pins=${pinsFor(guesses, latestName, null)} />
      <div ref=${latestRef} class="hc-follow">${latest && html`<${LatestCard} guess=${latest} />`}</div>
      ${guesses.length > 1 && html`<${GuessList} guesses=${guesses} latest=${latestName} />`}
      ${guesses.length >= (puzzle.giveUpAfter || GIVE_UP_AFTER) && !over && html`<button class="btn outlined give-up" onClick=${() => setConfirming(true)}>🏳️ Give Up</button>`}
    </div>
    <form class=${`answer-bar ${over ? 'gone' : ''}`} ref=${bar} onSubmit=${submit}>
      ${list.length > 0 && html`<ul class="card hc-suggestions" role="listbox" aria-label="Suggestions">
        ${list.map((c) => html`<li role="option" aria-selected="false"><button type="button" onPointerDown=${(e) => e.preventDefault()} onClick=${() => guess(c)}
            aria-label=${`${c.name}. Guesses ${c.name}`}><strong>${c.name}</strong><small class="muted">${c.continent}</small></button></li>`)}
      </ul>`}
      <div class="answer-row">
        <input ref=${input} class="answer-input" type="text" value=${typed} onInput=${(e) => setTyped(e.currentTarget.value)}
          placeholder="Type a country" aria-label="Country" aria-describedby="hc-hint"
          autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck=${false} enterkeyhint="go"
          disabled=${over} onFocus=${() => { setTyping(true); follow(); }} onBlur=${() => setTyping(false)} />
        <button class="btn filled" type="submit" disabled=${!normalize(typed) || over}>Guess</button>
      </div>
      <p id="hc-hint" class="sr-only">Type a country, then Go. Suggestions appear above.</p>
    </form>
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
    <${Sheet} open=${confirming} onClose=${() => setConfirming(false)} title="Give up and see the answer?" done=${null}>
      <h2 class="sheet-title">Give up and see the answer?</h2>
      <p class="muted">You'll get 0 points today.</p>
      <button class="btn danger wide" onClick=${giveUp}>Give Up</button>
      <button class="btn outlined wide" onClick=${() => setConfirming(false)}>Keep Guessing</button>
    </${Sheet}>
  </div>`;
}

/** HotColdShareCard: how many guesses, and each one as a warmth dot, seven a row. Never a country. */
function hotColdCard(number, row) {
  const sum = summaryOf(row);
  const dots = sum.marks.map((m) => WARMTH.findIndex((w) => w.emoji === m)).filter((w) => w >= 0)
    .map((w) => ({ color: WARMTH[w].color, icon: w === FOUND ? 'star' : null, iconSize: 16 }));
  const rows = [];
  for (let i = 0; i < Math.min(dots.length, 28); i += 7) rows.push(dots.slice(i, i + 7));
  return {
    name: `hot-and-cold-${number}`, kicker: 'HOT & COLD', number, tint: '#F26B40',
    big: sum.found ? { value: String(sum.guesses), size: 44, label: sum.guesses === 1 ? 'guess' : 'guesses' } : { value: '—', size: 44, label: 'gave up' },
    blocks: [
      ...(rows.length ? [panel(tiles(rows, { size: 32, gap: 8, shape: 'circle' }))] : []),
      ...(dots.length > 28 ? [line(`+${dots.length - 28} more`, 13)] : []),
      pill(`+${row.score} ${row.score === 1 ? 'point' : 'points'}`, 'star', COLORS.honey),
    ],
  };
}

function Results({ puzzle, guesses, toast }) {
  const mine = myDaily('hotcold');
  const sum = summaryOf(mine);
  const target = puzzle.target;
  const share = `Hot & Cold No. ${puzzle.number}\n${mine.detail}\n${sum.line} · +${mine.score} · Kin-Chat`;
  return html`<div class="results explore-results">
    <${Headline} title=${sum.found ? (sum.guesses <= 3 ? 'Bullseye!' : 'Found it!') : 'Next time!'}
      subtitle=${sum.found ? `${sum.line}.` : `It was ${target.name}.`} score=${mine.score} />
    <section class="card hc-answer">
      <${HotColdMap} pins=${pinsFor(guesses, null, target)} height=${230} />
      <div class="hc-answer-row">
        <div><p class="muted small">Today's country</p><h2>${target.name}</h2></div>
        <span class="hc-continent">${target.continent}</span>
      </div>
    </section>
    ${guesses.length > 1 && html`<${GuessList} guesses=${guesses} latest=${null} />`}
    <section class="card share-card">
      <div class="hc-share" aria-hidden="true">
        ${sum.marks.slice(0, 28).map((m) => { const w = WARMTH.findIndex((x) => x.emoji === m); return html`<span class="hc-dot big" style=${`--c:${WARMTH[w]?.color || 'gray'}`}>${w === FOUND ? '★' : ''}</span>`; })}
        ${sum.marks.length > 28 && html`<small>+${sum.marks.length - 28} more</small>`}
      </div>
      <${ShareButton} text=${share} card=${() => hotColdCard(puzzle.number, mine)} toast=${toast} />
    </section>
    <${Countdown} label="Next puzzle in" />
    <${GroupFinished} game="hotcold" line=${(r) => summaryOf(r).line} />
  </div>`;
}

function HotColdHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">There's a mystery country today. Guess any country and we'll tell you how close you are.</p>
    <h3 class="help-subtitle">Each guess shows</h3>
    <ul class="explore-facts">
      <${Fact} icon="📏">How far it is from the mystery country, center to center.</${Fact}>
      <${Fact} icon="➤">An arrow pointing the way to go.</${Fact}>
      <${Fact} icon="👋">A wave when your guess shares a border with it.</${Fact}>
    </ul>
    <div class="card">
      <h3 class="help-subtitle">From freezing to burning</h3>
      <p class="hc-scale">${WARMTH.slice(0, FOUND).map((_, i) => html`<${WarmthLabel} warmth=${i} />`)}</p>
    </div>
    <ul class="explore-facts">
      <${Fact} icon="⭐">Find it in 3 guesses or fewer for 6 points. Every 2 guesses more costs a point, but finding it is always worth at least 1.</${Fact}>
      <${Fact} icon="🏳️">Stuck? After 10 guesses you can give up and see the answer (0 points).</${Fact}>
      <${Fact} icon="👪">Everyone in your group gets the same country, new each midnight.</${Fact}>
      <${Fact} icon="⏸">Close it any time. Your guesses wait for you.</${Fact}>
    </ul>
  </${Sheet}>`;
}

export default {
  id: 'hotcold',
  title: 'Hot & Cold',
  pitch: 'Find the mystery country.',
  emoji: '🌍',
  short: 'Hot',
  Game: HotColdGame,
  tile(puzzle) {
    const p = progressOf();
    if (!p.guesses.length) return { status: 'fresh' };
    const n = p.guesses.length;
    if (!atlas) return { status: 'midway', line: plural(n, 'guess', 'guesses') };
    const best = Math.max(0, ...p.guesses.map((x) => atlas.named[x]).filter(Boolean).map((c) => evaluate(c, puzzle.target).warmth));
    return { status: 'midway', line: `${plural(n, 'guess', 'guesses')} · ${WARMTH[best].label} so far` };
  },
  done: (row) => summaryOf(row).line,
  cell(row) {
    const sum = summaryOf(row);
    return html`<span class="guess">${sum.found ? `🎯${sum.guesses}` : FLAG}</span>`;
  },
};
