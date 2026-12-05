// Rules, scoring and formats shared with the iPhone app. Every function here mirrors a Swift one
// (named in its comment), so a result from either platform reads the same on both.

// ---------------------------------------------------------------------------------------------
// Days: local-date keys "yyyy-MM-dd", so a new puzzle arrives at each person's midnight.

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Noon on that day, so adding days never trips over daylight saving. */
export const dayDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (key, n) => { const d = dayDate(key); d.setDate(d.getDate() + n); return dayKey(d); };

/** Monday of the week holding `key` (WordLeague.weekStart). */
export function weekStart(key = dayKey()) {
  const d = dayDate(key);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d);
}

export function msToMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, next - now);
}

export const weekday = (key) => dayDate(key).toLocaleDateString(undefined, { weekday: 'long' });
export const firstName = (name = '') => name.trim().split(/\s+/)[0] || name;

// ---------------------------------------------------------------------------------------------
// Daily Word (WordGame.swift, WordLeague.swift)

export const MARK = { hit: '🟩', near: '🟨', miss: '⬜️' };

/** Green for the right spot, yellow for elsewhere, counting repeated letters properly (DailyWord.marks). */
export function marks(guess, answer) {
  const g = [...guess], a = [...answer];
  const out = Array(5).fill('miss');
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (g[i] === a[i]) out[i] = 'hit';
    else left[a[i]] = (left[a[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (out[i] !== 'hit' && left[g[i]] > 0) { out[i] = 'near'; left[g[i]]--; }
  }
  return out;
}

/** Hard mode: greens stay put and every hint gets used (DailyWord.hardModeProblem). */
export function hardModeProblem(guess, guesses, answer) {
  const g = [...guess];
  for (const previous of guesses) {
    const p = [...previous];
    const m = marks(previous, answer);
    for (let i = 0; i < 5; i++) {
      if (m[i] === 'hit' && g[i] !== p[i]) return `${['1st', '2nd', '3rd', '4th', '5th'][i]} letter must be ${p[i]}`;
    }
    const needed = {};
    for (let i = 0; i < 5; i++) if (m[i] !== 'miss') needed[p[i]] = (needed[p[i]] || 0) + 1;
    for (const letter of Object.keys(needed).sort()) {
      if (g.filter((c) => c === letter).length < needed[letter]) return `Guess must contain ${letter}`;
    }
  }
  return null;
}

export const wordGrid = (guesses, answer) => guesses.map((g) => marks(g, answer).map((m) => MARK[m]).join('')).join('\n');
/** 6 for a first-try solve down to 1 for a sixth; 0 for a miss (WordLeague.points). */
export const wordPoints = (r) => (r.solved ? Math.max(1, 7 - r.guesses) : 0);
/** Lower is better; a miss counts as 7 (WordLeague.score). */
export const wordScore = (r) => (r.solved ? r.guesses : 7);

export function wordShareText(number, result, { hard = false, streak = 0 } = {}) {
  let header = `Daily Word No. ${number} · ${result.solved ? result.guesses : 'X'}/6`;
  if (hard) header += ' ★ Hard mode';
  const lines = [header, '', result.grid];
  if (streak > 1) lines.push('', `🔥 ${streak}-day streak`);
  lines.push('', 'Kin-Chat · Daily Word');
  return lines.join('\n');
}

/** Streaks, wins and the guess distribution (WordLeague.stats). Today unplayed doesn't break a streak. */
export function wordStats(results, today = dayKey()) {
  const stats = { played: results.length, wins: 0, current: 0, max: 0, dist: [0, 0, 0, 0, 0, 0] };
  for (const r of results) if (r.solved) { stats.wins++; stats.dist[Math.min(Math.max(r.guesses, 1), 6) - 1]++; }
  const solved = new Set(results.filter((r) => r.solved).map((r) => r.day));
  let run = 0, previous = null;
  for (const key of [...solved].sort()) {
    run = previous && addDays(previous, 1) === key ? run + 1 : 1;
    stats.max = Math.max(stats.max, run);
    previous = key;
  }
  let day = results.some((r) => r.day === today) ? today : addDays(today, -1);
  while (solved.has(day)) { stats.current++; day = addDays(day, -1); }
  stats.winRate = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  return stats;
}

// ---------------------------------------------------------------------------------------------
// Four Groups (GroupsGame.swift)

export const TIER_EMOJI = { 1: '🟨', 2: '🟩', 3: '🟧', 4: '🟪' };
export const EMOJI_TIER = { '🟨': 1, '🟩': 2, '🟧': 3, '🟪': 4 };

/** A solve is worth 6 less a point per mistake; a miss keeps up to 2 for groups found. */
export const groupsScore = (found, mistakes) => (found === 4 ? 6 - mistakes : Math.min(found, 2));

/** One row per guess, each word as its group's colored square. Capped at 400, like the server. */
export function groupsGrid(guesses, puzzle) {
  const tierOf = (w) => puzzle.groups.find((g) => g.words.includes(w))?.tier;
  const grid = guesses.map((guess) => guess.map((w) => TIER_EMOJI[tierOf(w)] || '').join('')).join('\n');
  return [...grid].slice(0, 400).join('');
}

/** What a finished result says, read back from its grid (GroupsGame.Summary). */
export function groupsSummary(detail) {
  const rows = detail.split('\n').filter(Boolean).map((r) => [...r]);
  const found = rows.filter((r) => r.length === 4 && new Set(r).size === 1).length;
  const mistakes = rows.length - found;
  const solved = found === 4;
  const line = solved
    ? (mistakes === 0 ? 'Perfect, no mistakes' : `Solved with ${mistakes} mistake${mistakes === 1 ? '' : 's'}`)
    : `Found ${found} of 4 groups`;
  return { solved, found, mistakes, line };
}

// ---------------------------------------------------------------------------------------------
// Closest Wins (ClosestGame.swift)

const RELATIVE = [[0.02, 6], [0.05, 5], [0.10, 4], [0.20, 3], [0.35, 2], [0.50, 1]];
const YEARS = [[0, 6], [2, 5], [5, 4], [10, 3], [20, 2], [35, 1]];

/** How far off: a fraction of the answer, or a number of years (ClosestScoring.miss). */
export function closestMiss(guess, q) {
  const off = Math.abs(guess - q.answer);
  return q.scoring === 'year' ? Math.round(off) : off / q.answer;
}

export function closestPoints(guess, q) {
  const miss = closestMiss(guess, q);
  const row = (q.scoring === 'year' ? YEARS : RELATIVE).find(([within]) => miss <= within + 1e-9);
  return row ? row[1] : 0;
}

/** What a result stores: "1665", "26.2" (ClosestGame.detail). */
export const closestDetail = (g) => (Number.isInteger(g) ? String(g) : g.toFixed(2).replace(/\.?0+$/, ''));

const decimalSeparator = (1.1).toLocaleString().replace(/\d/g, '') || '.';

export function closestFormat(value, q) {
  if (q.scoring === 'year') return String(Math.round(value));
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function percent(fraction) {
  const value = fraction * 100;
  const digits = value >= 100 ? 0 : 1;
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }) + '%';
}

/** "Off by 165 · 9.9%", "Off by 3 years" or "Spot on!" */
export function closestDistance(guess, q) {
  const off = Math.abs(guess - q.answer);
  if (off <= 0.0001) return 'Spot on!';
  if (q.scoring === 'year') { const y = Math.round(off); return `Off by ${y} ${y === 1 ? 'year' : 'years'}`; }
  return `Off by ${closestFormat(off, q)} · ${percent(off / q.answer)}`;
}

/** The typed text with a key added, or unchanged if the key isn't allowed there (ClosestKeypad.append). */
export function keypadAppend(key, typed, q) {
  const parts = typed.split('.');
  if (key === '.') {
    if (!q.decimals || parts.length !== 1) return typed;
    return typed === '' ? '0.' : typed + '.';
  }
  if (parts.length === 2) return parts[1].length < 2 ? typed + key : typed;
  if (typed === '0') return key;
  return typed.length < (q.scoring === 'year' ? 4 : 10) ? typed + key : typed;
}

/** "1,665", "26.2", "1957": grouped as you type, years left alone. */
export function keypadDisplay(typed, q) {
  const parts = typed.split('.');
  const whole = parseInt(parts[0] || '0', 10) || 0;
  let text = q.scoring === 'year' ? String(whole) : whole.toLocaleString();
  if (parts.length > 1) text += decimalSeparator + parts[1];
  return text;
}

export function cheer(points) {
  return ['Way off!', 'A stretch', 'In the ballpark', 'Not bad', 'Nicely done', 'So close!', 'Bullseye!'][points] || 'Way off!';
}

export function closestShareText(number, guess, q, score) {
  const off = Math.abs(guess - q.answer);
  const distance = off < 0.0001 ? 'Spot on!' : q.scoring === 'year' ? closestDistance(guess, q) : `Off by ${percent(off / q.answer)}`;
  const dots = '🟢'.repeat(score) + '⚪️'.repeat(6 - score);
  return `Closest Wins No. ${number} 🎯\n${distance} · ${score} ${score === 1 ? 'point' : 'points'}\n${dots}\nKin-Chat`;
}

// ---------------------------------------------------------------------------------------------
// League (WordLeague.standings): Monday to Sunday, every game, up to 6 points each a day.

export function standings(wordResults, dailyResults, today = dayKey()) {
  const start = weekStart(today), end = addDays(start, 7);
  const inWeek = (r) => r.day >= start && r.day < end;
  const games = [
    ...wordResults.filter(inWeek).map((r) => [r.person_id, wordPoints(r)]),
    ...dailyResults.filter(inWeek).map((r) => [r.person_id, r.score]),
  ];
  const by = new Map();
  for (const [id, pts] of games) {
    const row = by.get(id) || { person_id: id, points: 0, played: 0, rank: 0 };
    row.points += pts; row.played++;
    by.set(id, row);
  }
  const rows = [...by.values()].sort((a, b) => b.points - a.points || b.played - a.played);
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    row.rank = prev && prev.points === row.points && prev.played === row.played ? prev.rank : i + 1;
  });
  return rows;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
