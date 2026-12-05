// ?demo=1: two pretend groups on this device only, for trying the app and taking screenshots before
// sign-in is switched on. Puzzles come from demo/puzzles.json (the first days of the real schedule).
import { dayKey, addDays, wordGrid, groupsScore, TIER_EMOJI, closestPoints, closestDetail } from './core.js';

const KEY = 'kin.demo';
// Grown-ups are signed in (and vote on new games); kids play on a parent's phone, without the app of their own.
const person = (family_id) => (p) => ({
  family_id, role: 'parent', leaderboards: null, in_memory: false, uses_app: true, user_id: p.kid ? null : `${p.id}-user`, ...(p.kid && { uses_app: false }), ...p,
});

/** Megan is in both groups: Joan organizes the Millers, Megan organizes College Friends. */
const GROUPS = [
  {
    family: { id: 'demo-family', name: 'The Millers', emoji: '🏡', games: ['word', 'groups', 'closest'], organizer_id: 'demo-joan', join_code: 'MILLER' },
    joined_at: '2026-06-01T12:00:00Z',
    people: [
      { id: 'demo-me', name: 'Megan', emoji: '🌻' },
      { id: 'demo-joan', name: 'Joan', emoji: '🧶' },
      { id: 'demo-chris', name: 'Chris', emoji: '🎸' },
      { id: 'demo-dave', name: 'Dave', emoji: '🚲' },
      { id: 'demo-lily', name: 'Lily', emoji: '🦄', role: 'kid', kid: true },
      { id: 'demo-sam', name: 'Sam', emoji: '⚽️', role: 'kid', kid: true },
    ].map(person('demo-family')),
  },
  {
    family: { id: 'demo-college', name: 'College Friends', emoji: '🎓', games: ['word', 'closest'], organizer_id: 'demo-me-college', join_code: 'COLLEGE' },
    joined_at: '2026-03-01T12:00:00Z',
    people: [
      { id: 'demo-me-college', name: 'Megan', emoji: '🌻' },
      { id: 'demo-priya', name: 'Priya', emoji: '📚' },
      { id: 'demo-tom', name: 'Tom', emoji: '🏀' },
      { id: 'demo-alex', name: 'Alex', emoji: '🎧' },
      { id: 'demo-jordan', name: 'Jordan', emoji: '☕️' },
    ].map(person('demo-college')),
  },
];
const ME_IDS = GROUPS.map((g) => g.people[0].id);

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));

let schedule;
async function puzzlesFile() {
  schedule ??= await fetch(new URL('../demo/puzzles.json', import.meta.url)).then((r) => r.json());
  return schedule;
}

/** A tiny seeded generator, so the pretend family plays the same way every time. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const SAMPLE_GUESSES = ['CRANE', 'SLOTH', 'PIANO', 'GHOST', 'BRICK', 'TULIP', 'MOUSE', 'FLAME'];

function seedResults(today, days, people, salt) {
  const word = [], daily = [];
  for (let back = 0; back < 10; back++) {
    const day = addDays(today, -back);
    // The same puzzle `puzzles(day)` serves, so a game played against it reads right in their play.
    const entry = days.find((d) => d.day === day) || days[0];
    people.forEach((p, i) => {
      if (i === 0 && back === 0) return; // today is mine to play
      const r = rng(back * 97 + i * 13 + 7 + salt);
      if (back === 0 && ![1, 2, 3].includes(i)) return;
      if (back > 0 && r() < 0.25) return;
      // Daily Word: a few believable rows ending in the answer (or not).
      const answer = entry.word.answer;
      const tries = 2 + Math.floor(r() * 5);
      const solved = r() > 0.1;
      const rows = [];
      for (let t = 0; t < (solved ? tries - 1 : 6); t++) rows.push(SAMPLE_GUESSES[(t + i + back) % SAMPLE_GUESSES.length]);
      if (solved) rows.push(answer);
      word.push({ person_id: p.id, day, guesses: rows.length, solved, grid: wordGrid(rows, answer), play: JSON.stringify({ guesses: rows, hard: false }) });
      // Four Groups: a mistake or two, tiers easiest first.
      const mistakes = Math.floor(r() * 3.2);
      const lines = [];
      const sets = []; // the same tries as words, for their play
      const words = (tier) => entry.groups.groups.find((g) => g.tier === tier).words;
      let wrong = 0;
      for (const tier of [1, 2, 3, 4]) {
        if (wrong < mistakes && tier > 1) {
          lines.push([tier, tier, tier, tier === 4 ? 3 : 4].map((t) => TIER_EMOJI[t]).join(''));
          sets.push([...words(tier).slice(1), words(tier === 4 ? 3 : 4)[wrong]]);
          wrong++;
        }
        lines.push(TIER_EMOJI[tier].repeat(4));
        sets.push([...words(tier)]);
      }
      daily.push({ person_id: p.id, day, game: 'groups', score: groupsScore(4, mistakes), detail: lines.join('\n'), play: JSON.stringify({ guesses: sets }) });
      // Closest Wins: everyone has their own knack.
      const q = entry.closest.question;
      const spread = [0.16, 0.22, 0.38, 0.28, 0.5, 0.25][i];
      const z = (r() + r() + r() - 1.5) * 2;
      let guess = q.scoring === 'year' ? Math.min(2026, Math.round(q.answer + z * 12)) : q.answer * Math.exp(z * spread);
      if (q.scoring !== 'year') guess = Number(guess.toPrecision(2));
      daily.push({ person_id: p.id, day, game: 'closest', score: closestPoints(guess, q), detail: closestDetail(guess), play: JSON.stringify({ guess }) });
      daily.push(...seedPlaysB(p.id, day, days.find((d) => d.day === day) || days[0], i, rng(back * 53 + i * 29 + 3 + salt)));
    });
  }
  return { word, daily };
}

// ---------------------------------------------------------------------------------------------
// Rare Find, Twelve, Hot & Cold and Zoom Out: the pretend family's games, with plays (how they played)
// in the same JSON the games save (Kin/PlayRare.swift, PlayTwelve.swift, PlayHotCold.swift, PlayZoom.swift).

let hotColdAtlas;
const squash = (t) => String(t).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const RARE_MISSES = ['Brownie', 'Cupcake', 'Mount Doom', 'Big Hill', 'Brunch', 'Toast crumbs', 'Granola bar', 'Fudge'];
const ZOOM_MISSES = { animal: ['Bear', 'Wombat', 'Sloth'], landmark: ['Cathedral', 'Castle', 'Temple'], food: ['Mango', 'Papaya', 'Durian'], object: ['Lamp', 'Vase', 'Clock'] };
const WARMTH_EMOJI = ['🧊', '❄️', '🌊', '🌤️', '☀️', '🌶️', '🔥', '🎯'];

function rarePlayRow(puzzle, r) {
  const n = puzzle.answers.length;
  const gems = [...new Set(Array.from({ length: 1 + Math.floor(r() * 3) }, () => Math.floor(r() ** 1.6 * n)))];
  const misses = RARE_MISSES.filter((m) => !puzzle.answers.some((a) => a.keys.includes(squash(m))) && r() < 0.3).slice(0, 3);
  return { game: 'rare', score: Math.max(...gems.map((i) => puzzle.answers[i].points)), detail: gems.join(','), play: { misses } };
}

function twelvePlayRow(puzzle, r) {
  const picks = puzzle.questions.map((q) => {
    if (r() < [0, 0.88, 0.68, 0.45][q.difficulty]) return q.answer;
    return (q.answer + 1 + Math.floor(r() * 3)) % q.options.length;
  });
  const right = picks.filter((x, i) => x === puzzle.questions[i].answer).length;
  return { game: 'twelve', score: Math.min(6, Math.floor(right / 2)), detail: picks.map((x, i) => (x === puzzle.questions[i].answer ? '1' : '0')).join(''), play: { picks } };
}

function hotColdPlayRow(puzzle, r) {
  const t = puzzle.target;
  const rad = (d) => (d * Math.PI) / 180;
  const km = (a) => 6371 * 2 * Math.asin(Math.sqrt(Math.sin(rad(t.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(t.lat)) * Math.sin(rad(t.lon - a.lon) / 2) ** 2));
  const near = (a) => (hotColdAtlas.borders[a.name] || []).includes(t.name) || (hotColdAtlas.borders[t.name] || []).includes(a.name);
  const warmth = (a) => {
    const d = km(a);
    const w = d < 700 ? 6 : d < 1500 ? 5 : d < 3000 ? 4 : d < 5000 ? 3 : d < 8000 ? 2 : d < 12000 ? 1 : 0;
    return near(a) ? Math.max(w, 5) : w;
  };
  // Closing in: a few countries, each nearer than the last, then the find (or a give-up).
  const pool = hotColdAtlas.countries.filter((c) => c.name !== t.name).sort((a, b) => km(b) - km(a));
  const found = r() > 0.12;
  const count = found ? 2 + Math.floor(r() * 6) : 10;
  const guesses = Array.from({ length: count }, (_, k) => pool[Math.min(pool.length - 1, Math.floor(((k + r()) / count) * pool.length))]);
  const names = [...new Set(guesses.map((c) => c.name))];
  const marks = names.map((n) => WARMTH_EMOJI[warmth(hotColdAtlas.countries.find((c) => c.name === n))]);
  if (found) { names.push(t.name); marks.push('🎯'); }
  const n = names.length;
  const score = !found ? 0 : n <= 3 ? 6 : Math.max(1, 6 - Math.floor((n - 2) / 2));
  return { game: 'hotcold', score, detail: marks.join('') + (found ? '' : '🏳️'), play: { guesses: names, gaveUp: !found } };
}

function zoomPlayRow(puzzle, r) {
  const last = (puzzle.scales || [0, 0, 0, 0, 0, 0]).length - 1;
  const solved = r() > 0.1;
  const at = solved ? Math.min(last, Math.floor(r() * r() * (last + 1))) : last;
  const wrong = (ZOOM_MISSES[puzzle.category] || ZOOM_MISSES.object).filter((w) => squash(w) !== squash(puzzle.answer));
  const marks = [], guesses = [];
  for (let step = 0; step <= at; step++) {
    if (step === at && solved) { marks.push('✅'); guesses.push({ text: puzzle.answer.toLowerCase(), step }); break; }
    if (r() < 0.55 && wrong.length) { marks.push('❌'); guesses.push({ text: wrong.shift(), step }); } else marks.push('🔍');
  }
  return { game: 'zoom', score: solved ? Math.max(1, 6 - at) : 0, detail: marks.join(''), play: { guesses } };
}

/** The four games for everyone but me, the last week; plays are JSON strings, as the server returns them. */
async function seedPlaysC(today, days, people, salt) {
  hotColdAtlas ??= await fetch(new URL('../data/hotcold.json', import.meta.url)).then((r) => r.json()).catch(() => null);
  const daily = [];
  for (let back = 0; back < 7; back++) {
    const day = addDays(today, -back);
    const entry = days.find((d) => d.day === day) || days[0];
    people.forEach((p, i) => {
      if (i === 0 || (back === 0 && ![1, 2, 3].includes(i))) return;
      const r = rng(back * 131 + i * 17 + 5 + salt);
      if (back > 0 && r() < 0.3) return;
      const rows = [
        entry.rare && rarePlayRow(entry.rare, r),
        entry.twelve && twelvePlayRow(entry.twelve, r),
        entry.hotcold && hotColdAtlas && hotColdPlayRow(entry.hotcold, r),
        entry.zoom && zoomPlayRow(entry.zoom, r),
      ].filter(Boolean);
      for (const row of rows) daily.push({ ...row, person_id: p.id, day, play: JSON.stringify(row.play) });
    });
  }
  return daily;
}

// Emoji Riddle, Word Ladder, Two Truths and Scramble: results with plays (what each person actually did),
// against the same puzzle demo.puzzles(day) shows, so their games open in the "their game" sheet.

const DECOYS = ['Toy Story', 'Frozen', 'Jaws', 'Grease', 'Rocky', 'Cars', 'Big', 'Up'];

function seedPlaysB(person_id, day, entry, i, r) {
  const rows = [];
  const row = (game, score, detail, play) => rows.push({ person_id, day, game, score, detail, play: JSON.stringify(play) });
  // Emoji Riddle: straight in, a hint and a miss, or three misses and out.
  const riddle = entry.emoji;
  if (riddle) {
    const style = Math.floor(r() * 4);
    const steps = [];
    if (style >= 1) steps.push({ kind: 'hint' });
    if (style >= 2) steps.push({ kind: 'wrong', text: DECOYS[(i + style) % DECOYS.length] });
    if (style === 3) steps.push({ kind: 'hint' }, { kind: 'wrong', text: DECOYS[(i + 5) % DECOYS.length] }, { kind: 'wrong', text: DECOYS[(i + 6) % DECOYS.length] });
    else steps.push({ kind: 'solved', text: riddle.answer.toLowerCase() });
    const mark = { hint: '💡', wrong: '🟥', solved: '🟩' };
    const hints = steps.filter((s) => s.kind === 'hint').length, wrong = steps.filter((s) => s.kind === 'wrong').length;
    row('emoji', style === 3 ? 0 : Math.max(1, 6 - hints - wrong), steps.map((s) => mark[s.kind]).join(''), { steps });
  }
  // Word Ladder: par, par after taking a step back, or giving up partway.
  const ladder = entry.ladder;
  if (ladder) {
    const style = Math.floor(r() * 3), par = ladder.par;
    if (style === 2) {
      const steps = ladder.path.slice(1, 3);
      row('ladder', 0, `Gave up after ${steps.length} steps, par ${par}`, { steps, gaveUp: true, tookBack: [ladder.path[3]] });
    } else {
      row('ladder', 6, `${par} steps, par ${par}`, style === 1 ? { steps: ladder.path.slice(1), gaveUp: false, tookBack: [ladder.path[2]] } : { steps: ladder.path.slice(1), gaveUp: false });
    }
  }
  // Two Truths: right about two times in three.
  const truths = entry.truths;
  if (truths) {
    const picks = truths.cards.map((c) => (r() < 0.66 ? c.lie : (c.lie + 1 + Math.floor(r() * 2)) % 3));
    const right = picks.filter((pk, k) => pk === truths.cards[k].lie).length;
    row('truths', right === 5 ? 6 : right, picks.map((pk, k) => (pk === truths.cards[k].lie ? '🟩' : '🟥')).join(''), { picks });
  }
  // Scramble: most words, a hint here and there, a wrong order or two.
  const scramble = entry.scramble;
  if (scramble) {
    const words = scramble.ordered.map((word, k) => {
      const solved = r() < 0.8, hint = r() < 0.3;
      const w = { hint, solved };
      if (solved) w.typed = word;
      if (r() < 0.35) w.misses = [scramble.scrambles[k].split('').reverse().join('')];
      return w;
    });
    const order = words.map((w, k) => (w.solved ? k : -1)).filter((k) => k >= 0).sort(() => r() - 0.5);
    const solved = order.length;
    row('scramble', solved >= 5 ? 6 : solved, words.map((w) => (w.solved ? (w.hint ? '🟨' : '🟩') : '⬜')).join(''), { words, order });
  }
  return rows;
}

/** A group with any changes made in its settings on this device. */
const allGroups = () => [...GROUPS, ...(load().created || [])];
const groupOf = (id) => {
  const g = allGroups().find((x) => x.family.id === id);
  return { ...g, family: { ...g.family, ...load().edits?.[id] } };
};
const DAY = 24 * 60 * 60 * 1000;
const meIn = (familyId) => groupOf(familyId).people[0].id;

/** Game suggestions, kept on this device. The first time: Joan has suggested Zoom Out to the Millers and Chris
    said yes, so my yes would make three of the four grown-ups, enough to add it. */
function suggestionsState() {
  const s = load();
  if (s.suggestions) return s.suggestions;
  // ...and Chris's In Order was turned down last week, so it waits a while before anyone suggests it again.
  const now = Date.now();
  const at = (days) => new Date(now + days * DAY).toISOString();
  const games = groupOf('demo-family').family.games;
  const list = [
    { id: 'demo-suggestion-1', family_id: 'demo-family', game: 'zoom', suggested_by: 'demo-joan', created_at: at(-1), closes_at: at(6),
      status: 'open', yes: ['demo-joan', 'demo-chris'], no: [], needed: 3, decided_at: null },
    { id: 'demo-suggestion-0', family_id: 'demo-family', game: 'order', suggested_by: 'demo-chris', created_at: at(-8), closes_at: at(-1),
      status: 'declined', yes: ['demo-chris'], no: ['demo-joan', 'demo-dave'], needed: 3, decided_at: at(-5) },
  ].filter((x) => !games.includes(x.game));
  save({ ...s, suggestions: list });
  return list;
}
const saveSuggestions = (list) => save({ ...load(), suggestions: list });

/** Like private.settle_game_suggestion: added on a majority of signed-in members, declined once that can't happen. */
function settle(list, x) {
  if (x.status !== 'open') return x.status;
  const voters = Math.max(1, groupOf(x.family_id).people.filter((p) => p.user_id && !p.in_memory).length);
  const needed = Math.floor(voters / 2) + 1;
  const decide = (status) => Object.assign(x, { status, needed, decided_at: new Date().toISOString() });
  x.needed = needed;
  if (x.yes.length >= needed) {
    const games = groupOf(x.family_id).family.games;
    saveSuggestions(list);
    if (!games.includes(x.game)) demo.editGroup(x.family_id, { games: [...games, x.game] });
    decide('added');
  } else if (x.no.length > voters - needed) decide('declined');
  else if (new Date(x.closes_at) < Date.now()) decide('expired');
  return x.status;
}

const myGroups = () => allGroups().filter((g) => !(load().left || []).includes(g.family.id)).map((g) => groupOf(g.family.id));

export const demo = {
  demo: true,

  setGroup() {},

  async user() {
    // ?demo=1&signedin=1 skips straight to Today, for screenshots.
    if (new URLSearchParams(location.search).get('signedin') === '1' && !load().signedIn) save({ ...load(), signedIn: true, joined: true });
    return load().signedIn ? { id: 'demo-user', user_metadata: { full_name: 'Megan Miller' } } : null; },
  async googleEnabled() { return true; },
  async signInWithGoogle() { save({ ...load(), signedIn: true }); location.reload(); },
  async signOut() { localStorage.removeItem(KEY); },
  async invitePreview() { return { person_name: 'Megan', inviter_name: 'Joan', family_name: 'The Millers' }; },
  async households() { return [{ id: 'h1', name: "Joan's", kids: [] }, { id: 'h2', name: "Chris & Dave's", kids: ['Lily', 'Sam'] }]; },
  // Both pretend groups are joined at once; joining again shows what the server says to a repeat.
  async joinWithCode() {
    if (load().joined) throw new Error('duplicate key value violates unique constraint "people_user_family_key"');
    save({ ...load(), joined: true });
    return ME_IDS[0];
  },
  async acceptInvite() { return this.joinWithCode(); },
  /** A new pretend group with just me in it, kept on this device. */
  async createGroup({ groupName, myName, emoji }) {
    const s = load();
    const id = `demo-new-${(s.created || []).length + 1}`;
    const me = person(id)({ id: `${id}-me`, name: myName.trim(), emoji: '🌻' });
    const group = { family: { id, name: groupName.trim(), emoji: emoji || null, games: ['word', 'groups', 'closest'], organizer_id: me.id, join_code: 'DEMO42' },
      joined_at: new Date().toISOString(), people: [me] };
    save({ ...s, joined: true, created: [...(s.created || []), group] });
    return id;
  },
  async memberships() {
    if (!load().joined) return [];
    return myGroups().sort((a, b) => b.joined_at.localeCompare(a.joined_at))
      .map((g) => ({ me: { ...g.people[0], joined_at: g.joined_at }, family: g.family }));
  },
  async family(familyId) { const g = groupOf(familyId); return { family: g.family, people: g.people }; },

  async updateGroup(familyId, { name, emoji, games }) {
    const g = groupOf(familyId);
    if (g.family.organizer_id !== meIn(familyId)) throw new Error('only the group organizer can change this');
    const voters = g.people.filter((p) => p.user_id && !p.in_memory).length;
    if (games && games.some((x) => !g.family.games.includes(x)) && voters > 1) {
      throw new Error('New games need a yes from most of the group. Suggest it from Today instead.');
    }
    this.editGroup(familyId, { name, emoji, games });
    if (games) {
      const list = suggestionsState();
      list.filter((x) => x.family_id === familyId && x.status === 'open' && games.includes(x.game))
        .forEach((x) => Object.assign(x, { status: 'added', decided_at: new Date().toISOString() }));
      saveSuggestions(list);
    }
  },

  editGroup(familyId, { name, emoji, games }) {
    const s = load();
    const edit = { ...s.edits?.[familyId] };
    if (name != null) edit.name = name.trim();
    if (emoji != null) edit.emoji = emoji.trim() || null;
    if (games != null) edit.games = games;
    save({ ...s, edits: { ...s.edits, [familyId]: edit } });
  },

  async suggestions(familyId) {
    const list = suggestionsState();
    list.filter((x) => x.family_id === familyId && x.status === 'open').forEach((x) => settle(list, x));
    saveSuggestions(list);
    return suggestionsState().filter((x) => x.family_id === familyId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async suggestGame(familyId, game) {
    const me = meIn(familyId);
    if (groupOf(familyId).family.games.includes(game)) throw new Error('The group already plays this game.');
    const list = suggestionsState();
    const mine = list.filter((x) => x.family_id === familyId);
    const open = mine.find((x) => x.game === game && x.status === 'open');
    if (open) { await this.voteGame(open.id, true); return open.id; }
    if (mine.some((x) => x.suggested_by === me && x.status === 'open')) {
      throw new Error("You already have a game waiting for the group. Once they've decided, you can suggest another.");
    }
    const no = mine.filter((x) => x.game === game && x.status === 'declined' && Date.now() - new Date(x.decided_at) < 30 * DAY)
      .map((x) => new Date(x.decided_at)).sort((a, b) => b - a)[0];
    if (no) {
      const after = new Date(+no + 30 * DAY).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
      throw new Error(`The group said no to this game recently. You can suggest it again after ${after}.`);
    }
    const now = Date.now();
    const x = { id: `demo-suggestion-${now}`, family_id: familyId, game, suggested_by: me, created_at: new Date(now).toISOString(),
      closes_at: new Date(now + 7 * DAY).toISOString(), status: 'open', yes: [me], no: [], needed: 1, decided_at: null };
    list.push(x);
    settle(list, x);
    saveSuggestions(list);
    return x.id;
  },

  async voteGame(id, yes) {
    const list = suggestionsState();
    const x = list.find((s) => s.id === id);
    if (!x) throw new Error('That suggestion is gone.');
    if (settle(list, x) !== 'open') { saveSuggestions(list); return x.status; }
    const me = meIn(x.family_id);
    x.yes = x.yes.filter((p) => p !== me);
    x.no = x.no.filter((p) => p !== me);
    (yes ? x.yes : x.no).push(me);
    const status = settle(list, x);
    saveSuggestions(list);
    return status;
  },

  async withdrawSuggestion(id) {
    const list = suggestionsState();
    const x = list.find((s) => s.id === id);
    if (!x || x.status !== 'open' || x.suggested_by !== meIn(x.family_id)) throw new Error('Only the person who suggested it can take it back.');
    Object.assign(x, { status: 'withdrawn', decided_at: new Date().toISOString() });
    saveSuggestions(list);
  },

  async leaveGroup(familyId) {
    if (myGroups().length < 2) throw new Error('this is your only group');
    const s = load();
    save({ ...s, left: [...(s.left || []), familyId] });
  },

  /** Today's puzzles: the file's entry for today, else its first day standing in for today. */
  async puzzles(day) {
    const days = await puzzlesFile();
    const entry = days.find((d) => d.day === day) || days[0];
    const { day: _, ...games } = entry; // every game the file has, the optional ones included
    return games;
  },

  /** Like the server: my results count in every group I'm in, for the games that group has on. */
  async results(since, meId, familyId) {
    const days = await puzzlesFile();
    const today = dayKey();
    const g = groupOf(familyId);
    const others = seedResults(today, days, g.people, GROUPS.findIndex((x) => x.family.id === familyId) * 1000);
    others.daily.push(...await seedPlaysC(today, days, g.people, GROUPS.findIndex((x) => x.family.id === familyId) * 1000));
    const past = seedResults(today, days, GROUPS[0].people, 0); // my own days before today, played once
    const mine = load().mine || { word: [], daily: [] };
    const isMe = (r) => r.person_id === ME_IDS[0];
    const myWords = [...past.word.filter(isMe), ...mine.word].map((r) => ({ ...r, person_id: meId }));
    const on = g.family.games;
    // My pretend past covers the group's games; what I've played here covers anything (games I play on my own too).
    const myDaily = [...past.daily.filter((r) => isMe(r) && on.includes(r.game)), ...mine.daily].map((r) => ({ ...r, person_id: meId }));
    const seeded = { word: others.word.filter((r) => r.person_id !== meId), daily: others.daily.filter((r) => r.person_id !== meId) };
    // My own results come back for every game (games I play on my own included); the app shows the group only its games.
    const word = [...(on.includes('word') ? seeded.word : []), ...myWords];
    const daily = [...seeded.daily.filter((r) => on.includes(r.game)), ...myDaily];
    return { word: word.filter((r) => r.day >= since), daily: daily.filter((r) => r.day >= since), myWords };
  },

  async saveWord(row) {
    const s = load(); s.mine ||= { word: [], daily: [] };
    if (!s.mine.word.some((r) => r.day === row.day)) s.mine.word.push(row);
    save(s);
  },

  async saveDaily(row) {
    const s = load(); s.mine ||= { word: [], daily: [] };
    if (!s.mine.daily.some((r) => r.day === row.day && r.game === row.game)) s.mine.daily.push(row);
    save(s);
  },
};

