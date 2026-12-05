// ?demo=1: a pretend family on this device only, for trying the app and taking screenshots before
// sign-in is switched on. Puzzles come from demo/puzzles.json (the first days of the real schedule).
import { dayKey, addDays, wordGrid, groupsScore, TIER_EMOJI, closestPoints, closestDetail } from './core.js';

const KEY = 'kin.demo';
const ME = 'demo-me';
const PEOPLE = [
  { id: ME, name: 'Megan', emoji: '🌻' },
  { id: 'demo-joan', name: 'Joan', emoji: '🧶' },
  { id: 'demo-chris', name: 'Chris', emoji: '🎸' },
  { id: 'demo-dave', name: 'Dave', emoji: '🚲' },
  { id: 'demo-lily', name: 'Lily', emoji: '🦄' },
  { id: 'demo-sam', name: 'Sam', emoji: '⚽️' },
].map((p) => ({ ...p, family_id: 'demo-family', role: 'parent', leaderboards: null, in_memory: false, uses_app: true }));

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

function seedResults(today, days) {
  const word = [], daily = [];
  for (let back = 0; back < 10; back++) {
    const day = addDays(today, -back);
    const entry = days[Math.min(back, days.length - 1)];
    PEOPLE.forEach((p, i) => {
      if (p.id === ME && back === 0) return; // today is mine to play
      const r = rng(back * 97 + i * 13 + 7);
      if (back === 0 && ![1, 2, 3].includes(i)) return;
      if (back > 0 && r() < 0.25) return;
      // Daily Word: a few believable rows ending in the answer (or not).
      const answer = entry.word.answer;
      const tries = 2 + Math.floor(r() * 5);
      const solved = r() > 0.1;
      const rows = [];
      for (let t = 0; t < (solved ? tries - 1 : 6); t++) rows.push(SAMPLE_GUESSES[(t + i + back) % SAMPLE_GUESSES.length]);
      if (solved) rows.push(answer);
      word.push({ person_id: p.id, day, guesses: rows.length, solved, grid: wordGrid(rows, answer) });
      // Four Groups: a mistake or two, tiers easiest first.
      const mistakes = Math.floor(r() * 3.2);
      const lines = [];
      let wrong = 0;
      for (const tier of [1, 2, 3, 4]) {
        if (wrong < mistakes && tier > 1) { lines.push([tier, tier, tier, tier === 4 ? 3 : 4].map((t) => TIER_EMOJI[t]).join('')); wrong++; }
        lines.push(TIER_EMOJI[tier].repeat(4));
      }
      daily.push({ person_id: p.id, day, game: 'groups', score: groupsScore(4, mistakes), detail: lines.join('\n') });
      // Closest Wins: everyone has their own knack.
      const q = entry.closest.question;
      const spread = [0.16, 0.22, 0.38, 0.28, 0.5, 0.25][i];
      const z = (r() + r() + r() - 1.5) * 2;
      let guess = q.scoring === 'year' ? Math.min(2026, Math.round(q.answer + z * 12)) : q.answer * Math.exp(z * spread);
      if (q.scoring !== 'year') guess = Number(guess.toPrecision(2));
      daily.push({ person_id: p.id, day, game: 'closest', score: closestPoints(guess, q), detail: closestDetail(guess) });
    });
  }
  return { word, daily };
}

export const demo = {
  demo: true,

  async user() {
    // ?demo=1&signedin=1 skips straight to Today, for screenshots.
    if (new URLSearchParams(location.search).get('signedin') === '1' && !load().signedIn) save({ ...load(), signedIn: true, joined: true });
    return load().signedIn ? { id: 'demo-user', user_metadata: { full_name: 'Megan Miller' } } : null; },
  async googleEnabled() { return true; },
  async signInWithGoogle() { save({ ...load(), signedIn: true }); location.reload(); },
  async signOut() { localStorage.removeItem(KEY); },
  async invitePreview() { return { person_name: 'Megan', inviter_name: 'Joan', family_name: 'The Millers' }; },
  async households() { return [{ id: 'h1', name: "Joan's", kids: [] }, { id: 'h2', name: "Chris & Dave's", kids: ['Lily', 'Sam'] }]; },
  async joinWithCode() { save({ ...load(), joined: true }); },
  async acceptInvite() { save({ ...load(), joined: true }); return true; },
  async me() { return load().joined ? PEOPLE[0] : null; },
  async family() { return { family: { id: 'demo-family', name: 'The Millers' }, people: PEOPLE }; },

  /** Today's puzzles: the file's entry for today, else its first day standing in for today. */
  async puzzles(day) {
    const days = await puzzlesFile();
    const entry = days.find((d) => d.day === day) || days[0];
    return { word: entry.word, groups: entry.groups, closest: entry.closest };
  },

  async results(since) {
    const days = await puzzlesFile();
    const today = dayKey();
    const seeded = seedResults(today, days);
    const mine = load().mine || { word: [], daily: [] };
    const word = [...seeded.word, ...mine.word];
    const daily = [...seeded.daily, ...mine.daily];
    return { word: word.filter((r) => r.day >= since), daily: daily.filter((r) => r.day >= since), myWords: word.filter((r) => r.person_id === ME) };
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

