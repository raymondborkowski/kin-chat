// App state: who I am, my groups and the one in focus, today's puzzles and the results, plus the little bit of routing.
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
  groups: [], // every group I'm in, newest first: [{ me, family }]
  adding: false, // joining another group from inside the app
  starting: false, // starting a new group instead of joining one
  inviting: false, // the Invite people sheet
  me: null, // my person in the active group
  family: null, // the active group
  people: [],
  today: dayKey(),
  puzzles: {},
  word: [],
  daily: [],
  myWords: [],
  suggestions: [], // the active group's game suggestions: open ones, and ones decided lately
  solo: [], // games I play on my own, outside the group (kin.solo.<user id>)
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

export const ALL_GAMES = ['word', 'groups', 'closest'];
/** The daily games this group has on. */
export const gamesOn = () => state.family?.games || ALL_GAMES;
export const isOrganizer = () => !!state.me && state.family?.organizer_id === state.me.id;
/** Everyone who votes on a new game: signed-in members, not kids on a parent's phone or people remembered (private.group_voters). */
export const voters = () => state.people.filter((p) => p.user_id && !p.in_memory).length;

export const person = (id) => state.people.find((p) => p.id === id);
export const nameOf = (id) => (id === state.me?.id ? 'You' : firstName(person(id)?.name || 'Someone'));
/** Leaderboards are each person's choice: anyone who left them never appears (FamilyStore.onLeaderboards). */
export const onLeaderboards = (id) => id === state.me?.id || (person(id) && person(id).leaderboards !== false);
export const leagueWord = () => (gamesOn().includes('word') ? state.word.filter((r) => onLeaderboards(r.person_id)) : []);
export const leagueDaily = () => state.daily.filter((r) => gamesOn().includes(r.game) && onLeaderboards(r.person_id));

/** Whether I've finished `game` today, so its scores show on the boards. */
export const finishedToday = (game) => (game === 'word' ? !!myWord() : !!myDaily(game));
/** What the boards count (Today's board, the League, You vs …): others' scores today only for games I've finished. */
const open = (game, r) => r.person_id === state.me?.id || r.day !== state.today || finishedToday(game);
export const boardWord = () => leagueWord().filter((r) => open('word', r));
export const boardDaily = () => leagueDaily().filter((r) => open(r.game, r));

export const myWord = (day = state.today) => state.word.find((r) => r.person_id === state.me?.id && r.day === day);
export const myDaily = (game, day = state.today) =>
  state.daily.find((r) => r.person_id === state.me?.id && r.day === day && r.game === game);

// ---------------------------------------------------------------------------------------------
// Games for me alone, and suggesting a game to the group (it joins once most of the group says yes)

const soloKey = () => `kin.solo.${state.user?.id}`;
const setSolo = (solo) => { local.set(soloKey(), solo); set({ solo }); };
export const addSolo = (game) => { if (!state.solo.includes(game)) setSolo([...state.solo, game]); };
export const removeSolo = (game) => setSolo(state.solo.filter((g) => g !== game));

const DAY = 24 * 60 * 60 * 1000;
/** Open suggestions still inside their week. */
export const openSuggestions = () => state.suggestions.filter((x) => x.status === 'open' && new Date(x.closes_at) > Date.now());
/** The group turned this game down in the last 30 days: when it can be suggested again, else null. */
export function declinedUntil(game) {
  const last = state.suggestions.filter((x) => x.game === game && x.status === 'declined' && x.decided_at)
    .map((x) => new Date(x.decided_at)).sort((a, b) => b - a)[0];
  return last && Date.now() - last < 30 * DAY ? { on: last, until: new Date(+last + 30 * DAY) } : null;
}

/** The suggestions and the group itself, fresh (a game the group just agreed on joins Today's games). */
export async function refreshSuggestions() {
  const id = state.family?.id;
  const [suggestions, { family, people }] = await Promise.all([backend.suggestions(id), backend.family(id)]);
  if (id !== state.family?.id) return;
  set({
    suggestions, family, people,
    groups: state.groups.map((g) => (g.family.id === id ? { ...g, family: { ...g.family, ...family } } : g)),
  });
}

/** Suggests a game (or says yes to someone else's suggestion of it). Returns where it stands: 'open' or 'added'. */
export async function suggestGame(game) {
  await backend.suggestGame(state.family.id, game);
  await refreshSuggestions();
  return gamesOn().includes(game) ? 'added' : 'open';
}

export async function voteGame(id, yes) {
  const status = await backend.voteGame(id, yes);
  await refreshSuggestions();
  return status;
}

export async function withdrawSuggestion(id) {
  await backend.withdrawSuggestion(id);
  await refreshSuggestions();
}

// ---------------------------------------------------------------------------------------------
// Loading

const GROUP_KEY = 'kin.group';

export async function boot() {
  try {
    const hash = new URLSearchParams(location.hash.slice(1));
    const returnedError = hash.get('error_description') || params.get('error_description');
    const user = await backend.user();
    if (!user) return set({ phase: 'signin', error: returnedError ? friendly(returnedError) : null });
    const groups = await backend.memberships(user);
    if (!groups.length) return set({ phase: 'join', user, groups });
    // The group I used last on this browser, else the one I joined most recently.
    const active = groups.find((g) => g.family.id === local.get(GROUP_KEY)) || groups[0];
    set({ user, groups });
    await loadGroup(active);
    // A family code or invite link opened while signed in: join that group too.
    if (state.code || state.invite) set({ phase: 'join', adding: true });
  } catch (e) {
    console.error(e);
    set({ phase: 'error', error: friendly(e) });
  }
}

/** Puts one group in focus: every request after this acts as my person there. */
async function loadGroup({ me, family: { id } }) {
  backend.setGroup(id);
  local.set(GROUP_KEY, id);
  const today = dayKey();
  const [{ family, people }, puzzles, suggestions] = await Promise.all([
    backend.family(id), backend.puzzles(today), backend.suggestions(id).catch(() => []),
  ]);
  set({
    me, family, people, puzzles, today, suggestions, solo: local.get(`kin.solo.${state.user.id}`, []),
    game: null, personDay: null, personPage: null, theirGame: null,
  });
  await refreshResults();
  if (location.search && !isDemo) history.replaceState(history.state, '', location.pathname);
  set({ phase: 'ready', error: null });
  flushUnsaved();
}

/** `tab`: where to land once it's loaded (the Chat tab opens another group's chat this way). */
export async function switchGroup(familyId, { tab = 'today' } = {}) {
  const group = state.groups.find((g) => g.family.id === familyId);
  if (!group || familyId === state.family?.id) return;
  set({ phase: 'loading', tab });
  try { await loadGroup(group); } catch (e) {
    console.error(e);
    set({ phase: 'error', error: friendly(e) });
  }
}

/** After changing a group's settings or leaving one: fetch my groups again and stay on `familyId`. */
export async function reloadGroups(familyId = state.family?.id) {
  const groups = await backend.memberships(state.user);
  set({ groups });
  const group = groups.find((g) => g.family.id === familyId) || groups[0];
  if (group.family.id === state.family?.id) return set({ family: { ...state.family, ...group.family } });
  set({ phase: 'loading', tab: 'today' });
  await loadGroup(group);
}

export async function refreshResults() {
  const since = [weekStart(state.today), addDays(state.today, -13)].sort()[0];
  const { word, daily, myWords } = await backend.results(since, state.me.id, state.family.id);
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
    await Promise.all([refreshResults(), refreshSuggestions()]);
  } catch (e) {
    console.warn('refresh failed', e);
  }
}

/** Done with a family code or invite (joined, or turned back). */
export function forgetInvite() {
  sessionStorage.removeItem('kin.code');
  sessionStorage.removeItem('kin.invite');
  if (location.search && !isDemo) history.replaceState(history.state, '', location.pathname);
  set({ code: '', invite: '', adding: false, starting: false });
}

/** Just joined a group (`personId` is me there): open it. */
export async function joined(personId) {
  forgetInvite();
  set({ phase: 'loading' });
  const groups = await backend.memberships(state.user);
  local.set(GROUP_KEY, groups.find((g) => g.me.id === personId)?.family.id ?? groups[0]?.family.id);
  await boot();
}

/** Just started a group: open it, and offer to invite people. */
export async function created(familyId) {
  forgetInvite();
  set({ phase: 'loading', starting: false });
  local.set(GROUP_KEY, familyId);
  await boot();
  set({ inviting: true, justCreated: true });
}

/** Back from "join another group" to the one I was looking at. */
export function cancelJoin() {
  forgetInvite();
  set({ phase: 'ready' });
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

/** `play` is how I played (each game's own small JSON object), so friends can see my game once they've played. */
const playText = (play) => (play == null ? null : JSON.stringify(play));

export function recordWord({ guesses, solved, grid, play }) {
  if (myWord()) return;
  save((r) => backend.saveWord(r), { person_id: state.me.id, day: state.today, family_id: state.me.family_id, guesses, solved, grid, play: playText(play) }, 'word');
}

export function recordDaily(game, score, detail, play) {
  if (myDaily(game)) return;
  save((r) => backend.saveDaily(r), { person_id: state.me.id, day: state.today, game, family_id: state.me.family_id, score, detail, play: playText(play) }, 'daily');
}

/** Someone's play for a result row, parsed; null for older rows and anything unreadable. */
export function playOf(row) {
  if (!row?.play) return null;
  try { return typeof row.play === 'string' ? JSON.parse(row.play) : row.play; } catch { return null; }
}

/** Saves left over from being offline. Only the active group's: the server takes a row as me only there. */
export async function flushUnsaved() {
  const all = local.get('kin.unsaved', []);
  const pending = all.filter(({ row }) => row.family_id === state.family?.id);
  if (!pending.length) return;
  local.set('kin.unsaved', all.filter((x) => !pending.includes(x)));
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

/** From one full page straight into a game: Back then goes to the tabs, not to the page. */
export function swapGame(game) {
  if (history.state?.game) history.replaceState({ game }, '');
  else history.pushState({ game }, '');
  set({ game });
  window.scrollTo(0, 0);
}

export function closeGame() {
  if (history.state?.game) history.back();
  else set({ game: null });
}

/** Group settings open over the tabs, like a game. */
export const openSettings = () => openGame('settings');
/** More games: every game the group doesn't play, to play alone or suggest. */
export const openMoreGames = () => openGame('more');

/** Someone's game on a day, in a sheet over whatever's open (a person's page, You vs, the League). */
export const openTheirGame = (personId, game, day = state.today) => set({ theirGame: { personId, game, day } });
export const closeTheirGame = () => set({ theirGame: null });

/**
 * Full-screen pages over the tabs, each its own history entry so Back (and Android's back button) closes it:
 * a person's page (`personDay`: their games today) and You vs them (`personPage`: the last two weeks).
 */
function pushView(view) {
  history.pushState(view, '');
  set({ personDay: view.person || null, personPage: view.vs || null, theirGame: null });
  window.scrollTo(0, 0);
}
export const openPersonDay = (personId) => pushView({ person: personId });
export const openPerson = (personId) => pushView({ person: state.personDay, vs: personId });
const closeView = (key, patch) => { if (history.state?.[key]) history.back(); else set(patch); };
export const closePersonDay = () => closeView('person', { personDay: null, personPage: null });
export const closePerson = () => closeView('vs', { personPage: null });

export function openTab(tab) {
  set({ tab, game: null, personDay: null, personPage: null });
  window.scrollTo(0, 0);
}

addEventListener('popstate', (e) => set({
  game: e.state?.game || null, personDay: e.state?.person || null, personPage: e.state?.vs || null, theirGame: null,
}));
// A reload starts on the tabs, so the entry a game or page left behind mustn't need its own Back press.
if (history.state?.game || history.state?.person || history.state?.vs) history.replaceState(null, '');
