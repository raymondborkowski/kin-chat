// ?demo=1: two pretend groups on this device only, for trying the app and taking screenshots before
// sign-in is switched on. Puzzles come from demo/puzzles.json (the first days of the real schedule).
import { dayKey, addDays, wordGrid, groupsScore, TIER_EMOJI, closestPoints, closestDetail } from './core.js';

const KEY = 'kin.demo';
const person = (family_id) => (p) => ({ ...p, family_id, role: 'parent', leaderboards: null, in_memory: false, uses_app: true });

/** Megan is in both groups: Joan organizes the Millers, Megan organizes College Friends. */
const GROUPS = [
  {
    family: { id: 'demo-family', name: 'The Millers', emoji: '🏡', games: ['word', 'groups', 'closest'], organizer_id: 'demo-joan' },
    joined_at: '2026-06-01T12:00:00Z',
    people: [
      { id: 'demo-me', name: 'Megan', emoji: '🌻' },
      { id: 'demo-joan', name: 'Joan', emoji: '🧶' },
      { id: 'demo-chris', name: 'Chris', emoji: '🎸' },
      { id: 'demo-dave', name: 'Dave', emoji: '🚲' },
      { id: 'demo-lily', name: 'Lily', emoji: '🦄' },
      { id: 'demo-sam', name: 'Sam', emoji: '⚽️' },
    ].map(person('demo-family')),
  },
  {
    family: { id: 'demo-college', name: 'College Friends', emoji: '🎓', games: ['word', 'closest'], organizer_id: 'demo-me-college' },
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
    });
  }
  return { word, daily };
}

/** A group with any changes made in its settings on this device. */
const groupOf = (id) => {
  const g = GROUPS.find((x) => x.family.id === id);
  return { ...g, family: { ...g.family, ...load().edits?.[id] } };
};
const myGroups = () => GROUPS.filter((g) => !(load().left || []).includes(g.family.id)).map((g) => groupOf(g.family.id));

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
  async memberships() {
    if (!load().joined) return [];
    return myGroups().sort((a, b) => b.joined_at.localeCompare(a.joined_at))
      .map((g) => ({ me: { ...g.people[0], joined_at: g.joined_at }, family: g.family }));
  },
  async family(familyId) { const g = groupOf(familyId); return { family: g.family, people: g.people }; },

  async updateGroup(familyId, { name, emoji, games }) {
    const s = load();
    const edit = { ...s.edits?.[familyId] };
    if (name != null) edit.name = name.trim();
    if (emoji != null) edit.emoji = emoji.trim() || null;
    if (games != null) edit.games = games;
    save({ ...s, edits: { ...s.edits, [familyId]: edit } });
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
    const past = seedResults(today, days, GROUPS[0].people, 0); // my own days before today, played once
    const mine = load().mine || { word: [], daily: [] };
    const isMe = (r) => r.person_id === ME_IDS[0];
    const myWords = [...past.word.filter(isMe), ...mine.word].map((r) => ({ ...r, person_id: meId }));
    const myDaily = [...past.daily.filter(isMe), ...mine.daily].map((r) => ({ ...r, person_id: meId }));
    const seeded = { word: others.word.filter((r) => r.person_id !== meId), daily: others.daily.filter((r) => r.person_id !== meId) };
    const on = g.family.games;
    const word = on.includes('word') ? [...seeded.word, ...myWords] : seeded.word;
    const daily = [...seeded.daily, ...myDaily].filter((r) => on.includes(r.game));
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

