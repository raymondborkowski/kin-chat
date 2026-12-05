// Rare Find: one category a day ("Name a fruit"). Type up to three answers; each one on the list is a
// gem, and the rarer the gem the more it's worth. Your best gem counts. Rules, wording and the result
// format from Kin/RareGame.swift, Kin/RareBank.swift and Kin/RareViews.swift.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { weekday } from '../core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame, nameOf, person } from '../state.js';
import { GameBar, Avatar, useToast, Countdown, Sheet, vibrate } from '../ui.js';
import { ShareButton, panel, alpha } from '../share-card.js';
import { loadCss, rareKeys, plural, pointsText, wait, todayRows, useKeyboardSafe, Headline, Fact, theirGame } from './explore.js';

loadCss('rare');

const TRIES = 3;
const MISSES = 10;

// RareTier: name, emoji, points range; colors live in css/rare.css (.tier-1 … .tier-4).
export const TIERS = {
  1: { name: 'Common', emoji: '⚪️', points: '1–2' },
  2: { name: 'Uncommon', emoji: '🟢', points: '3–4' },
  3: { name: 'Rare', emoji: '🔵', points: '5' },
  4: { name: 'Rarest', emoji: '💎', points: '6' },
};

const key = () => `rare.${state.today}.${state.user.id}`;

/** RarePlay (Kin/PlayRare.swift): the answers typed that weren't on the list, in order: {"misses": [...]}. */
const LONGEST = 40;
const rarePlay = (p) => ({ misses: (p.missed || []).slice(0, MISSES).map((m) => String(m).slice(0, LONGEST)) });

/** The game in progress on this device, if it fits today's list. */
function progressOf(puzzle) {
  const saved = local.get(key());
  if (saved && Array.isArray(saved.answers) && saved.answers.every((i) => puzzle.answers[i])) {
    return { answers: saved.answers, misses: saved.misses || 0, missed: Array.isArray(saved.missed) ? saved.missed : [] };
  }
  return { answers: [], misses: 0, missed: [] };
}

const isOver = (p, puzzle) => p.answers.length >= (puzzle.tries || TRIES) || p.misses >= (puzzle.misses || MISSES);

/** RareCategory.match: the answer a typed word means, if it's on the list. */
function match(puzzle, typed) {
  const keys = rareKeys(typed);
  if (!keys.length) return -1;
  return puzzle.answers.findIndex((a) => a.keys.some((k) => keys.includes(k)));
}

/** RareGame.answers: positions in the day's list, read back from a result ("12,40,3"). */
const answersOf = (row) => String(row.detail || '').split(',').filter((x) => /^[+-]?\d+$/.test(x)).map(Number);
export const found = (row, puzzle) => answersOf(row).filter((i) => puzzle.answers[i]);
const score = (answers, puzzle) => Math.max(0, ...answers.map((i) => puzzle.answers[i].points));

/** RareGame.summary */
function summary(row, puzzle) {
  const gems = found(row, puzzle);
  if (!gems.length) return 'No gems found';
  const best = Math.max(...gems.map((i) => puzzle.answers[i].tier));
  return `Best find: ${TIERS[best].name} · ${plural(gems.length, 'gem')}`;
}

/** RareCategory.examples: a few answers from a tier, spread across it, for "you could have said". */
function examples(puzzle, tier, skipping, count = 3) {
  const inTier = puzzle.answers.map((a, i) => i).filter((i) => puzzle.answers[i].tier === tier && !skipping.has(i));
  if (!inTier.length) return [];
  const step = Math.max(1, Math.floor(inTier.length / count));
  const out = [];
  for (let s = 0; s < inTier.length && out.length < count; s += step) out.push(puzzle.answers[inTier[s]].name);
  return out;
}

function shareTextFor(number, tiers, points) {
  const gems = tiers.length ? tiers.map((t) => TIERS[t].emoji).join('') : 'No gems';
  return `Rare Find No. ${number}\n${gems}\n${pointsText(points)} · Kin-Chat`;
}

// RareTier.color, stone to amethyst, for the share card.
const GEM_COLORS = { 1: '#CCC7BD', 2: '#78D19E', 3: '#73A8FA', 4: '#CC94FC' };

/** A gem per try: its tier's color and name, or an empty slot. Never the answers. */
const gemSlots = (tiers, tries) => ({
  height: 70,
  draw(ctx, x, y, w) {
    const each = w / tries;
    for (let slot = 0; slot < tries; slot++) {
      const tier = tiers[slot], cx = x + each * slot + each / 2, color = tier ? GEM_COLORS[tier] : 'rgba(255,255,255,.12)';
      ctx.save();
      if (tier) { ctx.shadowColor = alpha(color, 0.6); ctx.shadowBlur = 30; ctx.shadowOffsetY = 9; }
      ctx.beginPath();
      ctx.moveTo(cx, y); ctx.lineTo(cx + 18, y + 22); ctx.lineTo(cx, y + 44); ctx.lineTo(cx - 18, y + 22); ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = '700 13px ui-rounded, "SF Pro Rounded", "Google Sans", Roboto, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255,245,232,${tier ? 0.85 : 0.4})`;
      ctx.fillText(tier ? TIERS[tier].name : '–', cx, y + 66);
      ctx.restore();
    }
  },
});

/** RareShareCard: the points and a gem for each find. */
const rareCard = (number, tiers, points, tries) => ({
  name: `rare-find-${number}`, kicker: 'RARE FIND', number, tint: GEM_COLORS[4], glow: GEM_COLORS[3], big: `+${points}`,
  blocks: [panel(gemSlots(tiers, tries), 18)],
});

/** One gem: its color, the answer, its tier and points. The tier is spelled out, never color alone. */
export const GemRow = ({ answer, fresh }) => html`<div class=${`gem-row tier-${answer.tier} ${fresh ? 'fresh' : ''}`} role="listitem"
    aria-label=${`${answer.name}. ${TIERS[answer.tier].name}, ${plural(answer.points, 'point')}`}>
  <${GemIcon} tier=${answer.tier} />
  <span class="gem-text"><strong>${answer.name}</strong><small>${TIERS[answer.tier].name}</small></span>
  <span class="gem-points">+${answer.points}</span>
</div>`;

const GEM_SHAPES = {
  4: 'M12 2 22 9 12 22 2 9z', // diamond
  3: 'M12 2 21 12 12 22 3 12z', // rhombus
  2: 'M12 2 20.7 7v10L12 22l-8.7-5V7z', // hexagon
  1: 'M12 2 20.7 7v10L12 22l-8.7-5V7z',
};
const GemIcon = ({ tier, size = 34 }) => html`<span class="gem-icon" style=${`--s:${size}px`} aria-hidden="true">
  <svg viewBox="0 0 24 24" width=${size * 0.62} height=${size * 0.62}><path d=${GEM_SHAPES[tier]} /></svg></span>`;

function RareGame() {
  const s = useStore();
  const puzzle = s.puzzles.rare;
  const result = myDaily('rare');
  const [p, setP] = useState(() => progressOf(puzzle));
  const [text, setText] = useState('');
  const [help, setHelp] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [shake, setShake] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const input = useRef();
  const bar = useRef();
  const slots = useRef();
  const finishing = useRef(false);
  const tries = puzzle.tries || TRIES;
  const missesAllowed = puzzle.misses || MISSES;

  // The newest gem (or the next empty slot) stays in view above the answer bar and the keyboard.
  const follow = useKeyboardSafe(bar, () => slots.current?.querySelector('.slot-next') || [...(slots.current?.querySelectorAll('.gem-row') || [])].pop());

  const update = (next) => { setP(next); local.set(key(), next); };

  const finish = async (final) => {
    if (finishing.current || myDaily('rare')) return;
    finishing.current = true;
    input.current?.blur();
    await wait(900);
    recordDaily('rare', score(final.answers, puzzle), final.answers.join(',').slice(0, 400), rarePlay(final));
    setShowResults(true);
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (result) return;
    if (isOver(p, puzzle)) { finish(p); return; }
    if (local.get('rare.seenHelp', false)) { input.current?.focus(); return; }
    local.set('rare.seenHelp', true);
    const t = setTimeout(() => setHelp(true), 500);
    return () => clearTimeout(t);
  }, []);

  const over = isOver(p, puzzle) || !!result;

  const submit = (e) => {
    e?.preventDefault();
    const typed = text.trim();
    if (!typed || over) return;
    const index = match(puzzle, typed);
    if (index < 0) {
      setShake((n) => n + 1);
      vibrate([30, 40, 30]);
      const next = { ...p, misses: p.misses + 1, missed: [...(p.missed || []), typed.slice(0, LONGEST)] };
      update(next);
      if (isOver(next, puzzle)) {
        setText('');
        toast('Out of guesses');
        finish(next);
      } else {
        toast('Not on our list');
      }
      return;
    }
    setText('');
    if (p.answers.includes(index)) return toast('Already found that one');
    const next = { ...p, answers: [...p.answers, index] };
    update(next);
    vibrate([10, 50, 10]);
    const a = puzzle.answers[index];
    setAnnounce(`${a.name}: ${TIERS[a.tier].name}, ${plural(a.points, 'point')}.`);
    if (isOver(next, puzzle)) finish(next);
    else follow();
  };

  const header = html`<${GameBar} title="Rare Find" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${RareHelp} open=${help} onClose=${() => { setHelp(false); if (!over) input.current?.focus(); }} />`;

  if (showResults && myDaily('rare')) {
    return html`<div class="game rare-game">${header}<${RareResults} puzzle=${puzzle} toast=${toast} />${toastView}${helpSheet}</div>`;
  }

  const others = todayRows('rare').filter((r) => r.person_id !== state.me.id).length;
  const left = missesAllowed - p.misses;
  return html`<div class="game rare-game">
    ${header}
    <div class="explore-body">
      <p class="badge played-badge">${others ? `${others} ${others === 1 ? 'has' : 'have'} played` : 'Be the first to play'}</p>
      <section class="card rare-prompt">
        <${GemIcon} tier=${4} size=${40} />
        <h2>${puzzle.prompt}</h2>
        <p class="muted">Think past the obvious. Rarer answers score more.</p>
      </section>
      <div class=${`rare-slots ${shake ? 'shake' : ''}`} key=${`s${shake}`} ref=${slots} role="list" aria-label="Your answers">
        ${Array.from({ length: tries }, (_, slot) => slot < p.answers.length
          ? html`<${GemRow} answer=${puzzle.answers[p.answers[slot]]} fresh=${slot === p.answers.length - 1} key=${`g${slot}`} />`
          : html`<div class=${`rare-slot ${slot === p.answers.length ? 'slot-next' : ''}`} role="listitem" key=${`e${slot}`}
              aria-label=${`Answer ${slot + 1}, empty`}><span class="slot-gem" aria-hidden="true">◇</span>Answer ${slot + 1}</div>`)}
      </div>
      ${p.misses > 0 && html`<p class="muted small center misses">${left} wrong ${left === 1 ? 'guess' : 'guesses'} left</p>`}
    </div>
    <form class="answer-bar" ref=${bar} onSubmit=${submit}>
      <div class="answer-row">
        <input ref=${input} class="answer-input" type="text" value=${text} onInput=${(e) => setText(e.currentTarget.value)}
          placeholder="Type an answer" aria-label="Type an answer" aria-describedby="rare-go-hint"
          autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck=${false} enterkeyhint="go"
          disabled=${over} onFocus=${follow} />
        <button class="btn filled round-go" type="submit" aria-label="Go" disabled=${!text.trim() || over}>
          <svg class="icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z"/></svg>
        </button>
      </div>
      <p id="rare-go-hint" class="sr-only">Then press Go</p>
      ${p.answers.length > 0 && html`<button type="button" class="btn outlined wide" disabled=${over}
          onClick=${() => finish(p)} aria-describedby="rare-finish-hint">Finish with my best gem</button>
        <p id="rare-finish-hint" class="sr-only">Ends today's game. Only your best answer counts, so another try can't hurt.</p>`}
    </form>
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    ${helpSheet}
  </div>`;
}

const TITLES = { 4: 'Rarest find!', 3: 'A rare find!', 2: 'Nicely unusual', 1: 'A safe pick' };

function RareResults({ puzzle, toast }) {
  const mine = myDaily('rare');
  const gems = found(mine, puzzle);
  const best = gems.length ? Math.max(...gems.map((i) => puzzle.answers[i].tier)) : null;
  const mineTiers = new Set(gems.map((i) => puzzle.answers[i].tier));
  const missed = [4, 3, 2, 1].filter((t) => !mineTiers.has(t));
  const today = todayRows('rare');
  // How many people found each answer, so a find only one person made can be called out.
  const counts = {};
  for (const r of today) for (const i of new Set(answersOf(r))) counts[i] = (counts[i] || 0) + 1;
  const tiers = gems.map((i) => puzzle.answers[i].tier);
  return html`<div class="results explore-results">
    <${Headline} kicker=${puzzle.prompt} title=${best ? TITLES[best] : 'No gems today'} score=${mine.score} />
    ${gems.length
      ? html`<div class="rare-slots" role="list" aria-label="Your gems">${gems.map((i) => html`<${GemRow} answer=${puzzle.answers[i]} />`)}</div>`
      : html`<p class="muted center">None of today's guesses were on our list. Tomorrow's a new category!</p>`}
    <section class="card rare-missed" aria-labelledby="rare-missed-title">
      <h2 id="rare-missed-title" class="card-title">You could have said</h2>
      ${missed.map((t) => html`<div class="missed-tier">
        <p class="tier-line"><span class=${`dot tier-${t}`} aria-hidden="true"></span>${TIERS[t].name} · ${TIERS[t].points} points</p>
        <p>${examples(puzzle, t, new Set(gems)).join(' · ')}</p>
      </div>`)}
      <p class="muted small">${puzzle.answers.length} answers on our list today</p>
    </section>
    <section class="card share-card">
      <div class="rare-share" aria-hidden="true">
        ${Array.from({ length: puzzle.tries || TRIES }, (_, slot) => {
          const t = slot < gems.length ? puzzle.answers[gems[slot]].tier : null;
          return html`<span class=${`share-gem ${t ? `tier-${t}` : 'none'}`}><${GemIcon} tier=${t || 4} size=${30} /><small>${t ? TIERS[t].name : '–'}</small></span>`;
        })}
      </div>
      <${ShareButton} text=${shareTextFor(puzzle.number, tiers, mine.score)} card=${() => rareCard(puzzle.number, tiers, mine.score, puzzle.tries || TRIES)} toast=${toast} />
    </section>
    <${Countdown} label="Next category in" seconds=${false} />
    <section class="card group-today" aria-labelledby="rare-group-title">
      <h2 id="rare-group-title" class="card-title">The group today</h2>
      ${today.length <= 1 && html`<p class="muted">You're the first to play. Nudge the others!</p>`}
      <ul class="list">
        ${today.map((r) => {
          const picks = found(r, puzzle);
          const name = nameOf(r.person_id);
          return html`<li class=${`list-row rare-person ${theirGame(r).class}`} key=${r.person_id} ...${theirGame(r).props}
              aria-label=${`${name}: ${picks.length ? picks.map((i) => `${puzzle.answers[i].name}, ${TIERS[puzzle.answers[i].tier].name}`).join('; ') : 'no gems'}. ${plural(r.score, 'point')}`}>
            <${Avatar} person=${person(r.person_id)} size=${36} />
            <span class="list-text"><strong>${name}</strong>
              ${picks.length ? html`<span class="rare-chips">${picks.map((i) => html`<span class=${`rare-chip tier-${puzzle.answers[i].tier}`}>
                  ${counts[i] === 1 && today.length > 1 ? '✦ ' : ''}${puzzle.answers[i].name}</span>`)}</span>`
                : html`<small>No gems</small>`}
            </span>
            <strong class=${`list-trailing explore-plus ${r.score >= 5 ? 'good' : ''}`}>+${r.score}</strong>
          </li>`;
        })}
      </ul>
    </section>
  </div>`;
}

function RareHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">One category a day. Name something that fits, but try to think of what nobody else will.</p>
    <div class="card rare-help-tiers">
      <h3>Every answer is a gem</h3>
      ${[1, 2, 3, 4].map((t) => html`<p class=${`help-tier tier-${t}`} aria-label=${`${TIERS[t].name}: ${TIERS[t].points} points`}>
        <${GemIcon} tier=${t} size=${30} /><strong>${TIERS[t].name}</strong><span class="muted">${TIERS[t].points} points</span></p>`)}
    </div>
    <ul class="explore-facts">
      <${Fact} icon="3">Type up to three answers. Your best gem is your score.</${Fact}>
      <${Fact} icon="📊">The most obvious answers are Common; the ones people rarely think of are Rare and Rarest.</${Fact}>
      <${Fact} icon="✕">Not on our list? It doesn't use up an answer, but you get ${MISSES} misses in all.</${Fact}>
      <${Fact} icon="🙈">The group's answers stay hidden until you've played.</${Fact}>
      <${Fact} icon="⏸">Close it any time. Your gems wait for you.</${Fact}>
    </ul>
  </${Sheet}>`;
}

export default {
  id: 'rare',
  title: 'Rare Find',
  pitch: 'Name something nobody else will',
  emoji: '💎',
  short: 'Rare',
  Game: RareGame,
  tile(puzzle) {
    const p = progressOf(puzzle);
    if (!p.answers.length && !p.misses) return { status: 'fresh' };
    return { status: 'midway', line: `${p.answers.length} of ${puzzle.tries || TRIES} answers in` };
  },
  done: (row, puzzle) => summary(row, puzzle),
  cell(row, puzzle) {
    const tiers = found(row, puzzle).map((i) => puzzle.answers[i].tier);
    return html`<span class="guess">${tiers.length ? TIERS[Math.max(...tiers)].emoji : '0'}</span>`;
  },
};
