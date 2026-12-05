// App state: who I am, my family, today's puzzles and the results, plus the little bit of routing.
import { useState, useEffect } from '../vendor/preact-htm.js';
import { dayKey, addDays, weekStart, firstName } from './core.js';
import { friendly } from './backend.js';

const params = new URLSearchParams(location.search);
export const isDemo = params.get('demo') === '1';
const backend = isDemo ? (await import('./demo.js')).demo : (await import('./backend.js')).live;
export { backend };

export const state = {
  phase: 'loading', // loading | signin | join | ready | error
  error: null,
  user: null,
  me: null,
  family: null,
  people: [],
  today: dayKey(),
  puzzles: {},
  word: [],
  daily: [],
  myWords: [],
  tab: 'today',
  game: null,
  saving: false,
  // What brought them here: a family code or a personal invite (kept across the Google round trip).
  code: '',
  invite: '',
};
// A link's own code or invite wins over one remembered from an earlier link.
if (params.has('code') || params.has('invite')) {
  sessionStorage.removeItem('kin.code');
  sessionStorage.removeItem('kin.invite');
}
state.code = (params.get('code') || sessionStorage.getItem('kin.code') || '').trim().toUpperCase();
state.invite = (params.get('invite') || sessionStorage.getItem('kin.invite') || '').trim();
if (state.code) sessionStorage.setItem('kin.code', state.code);
if (state.invite) sessionStorage.setItem('kin.invite', state.invite);

const listeners = new Set();
let version = 0;
export function set(patch) {
  Object.assign(state, patch);
  version++;
  listeners.forEach((f) => f());
}

export function useStore() {
  const [, force] = useState(0);
  const seen = version;
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    // Anything that changed between the first render and subscribing (boot often wins that race).
    if (version !== seen) f();
    return () => listeners.delete(f);
  }, []);
  return state;
}

// ---------------------------------------------------------------------------------------------
// Local, per-browser bits: games in progress, settings.

export const local = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  },
};

// ---------------------------------------------------------------------------------------------
// People

export const person = (id) => state.people.find((p) => p.id === id);
export const nameOf = (id) => (id === state.me?.id ? 'You' : firstName(person(id)?.name || 'Someone'));
/** Leaderboards are each person's choice: anyone who left them never appears (FamilyStore.onLeaderboards). */
export const onLeaderboards = (id) => id === state.me?.id || (person(id) && person(id).leaderboards !== false);
export const leagueWord = () => state.word.filter((r) => onLeaderboards(r.person_id));
export const leagueDaily = () => state.daily.filter((r) => onLeaderboards(r.person_id));

export const myWord = (day = state.today) => state.word.find((r) => r.person_id === state.me?.id && r.day === day);
export const myDaily = (game, day = state.today) =>
  state.daily.find((r) => r.person_id === state.me?.id && r.day === day && r.game === game);

// ---------------------------------------------------------------------------------------------
// Loading

export async function boot() {
  try {
    const hash = new URLSearchParams(location.hash.slice(1));
    const returnedError = hash.get('error_description') || params.get('error_description');
    const user = await backend.user();
    if (!user) return set({ phase: 'signin', error: returnedError ? friendly(returnedError) : null });
    const me = await backend.me(user);
    if (!me) return set({ phase: 'join', user });
    await loadFamily(user, me);
  } catch (e) {
    console.error(e);
    set({ phase: 'error', error: friendly(e) });
  }
}

async function loadFamily(user, me) {
  const today = dayKey();
  const [{ family, people }, puzzles] = await Promise.all([backend.family(me.family_id), backend.puzzles(today)]);
  set({ user, me, family, people, puzzles, today });
  await refreshResults();
  sessionStorage.removeItem('kin.code');
  sessionStorage.removeItem('kin.invite');
  if (location.search && !isDemo) history.replaceState(history.state, '', location.pathname);
  set({ phase: 'ready', error: null });
}

export async function refreshResults() {
  const since = [weekStart(state.today), addDays(state.today, -13)].sort()[0];
  const { word, daily, myWords } = await backend.results(since, state.me.id);
  set({ word, daily, myWords });
}

let lastRefresh = 0;
/** Coming back to the app: a new day means new puzzles; otherwise just fresh results. */
export async function refresh() {
  if (state.phase !== 'ready' || Date.now() - lastRefresh < 5000) return;
  lastRefresh = Date.now();
  try {
    const today = dayKey();
    if (today !== state.today) set({ today, puzzles: await backend.puzzles(today) });
    await refreshResults();
  } catch (e) {
    console.warn('refresh failed', e);
  }
}

export async function joined() {
  set({ phase: 'loading' });
  await boot();
}

// ---------------------------------------------------------------------------------------------
// Saving results, in exactly the iPhone app's formats.

async function save(write, row, list) {
  set({ [list]: [...state[list], row] });
  if (list === 'word') set({ myWords: [...state.myWords, row] });
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await write(row); return; } catch (e) {
      console.warn('save failed', e);
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  // Still offline: keep it and try again next time the app opens.
  local.set('kin.unsaved', [...local.get('kin.unsaved', []), { list, row }]);
}

export function recordWord({ guesses, solved, grid }) {
  if (myWord()) return;
  save((r) => backend.saveWord(r), { person_id: state.me.id, day: state.today, family_id: state.me.family_id, guesses, solved, grid }, 'word');
}

export function recordDaily(game, score, detail) {
  if (myDaily(game)) return;
  save((r) => backend.saveDaily(r), { person_id: state.me.id, day: state.today, game, family_id: state.me.family_id, score, detail }, 'daily');
}

export async function flushUnsaved() {
  const pending = local.get('kin.unsaved', []);
  if (!pending.length) return;
  local.set('kin.unsaved', null);
  for (const { list, row } of pending) {
    try { await (list === 'word' ? backend.saveWord(row) : backend.saveDaily(row)); } catch {
      local.set('kin.unsaved', [...local.get('kin.unsaved', []), { list, row }]);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Routing: tabs, and games that open over them. Android's back button closes a game.

export function openGame(game) {
  history.pushState({ game }, '');
  set({ game });
  window.scrollTo(0, 0);
}

export function closeGame() {
  if (history.state?.game) history.back();
  else set({ game: null });
}

export function openTab(tab) {
  set({ tab, game: null });
  window.scrollTo(0, 0);
}

addEventListener('popstate', (e) => set({ game: e.state?.game || null }));
