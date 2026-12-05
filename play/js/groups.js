// Four Groups: sixteen words, four hidden groups of four, four mistakes allowed.
// Rules from Kin/GroupsGameView.swift; the grid and score formats from Kin/GroupsGame.swift.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { groupsScore, groupsGrid, groupsSummary, weekday } from './core.js';
import { state, useStore, local, myDaily, recordDaily, closeGame, leagueDaily } from './state.js';
import { GameBar, Icon, MiniGrid, useToast, Countdown, Sheet, reducedMotion, vibrate } from './ui.js';
import { ShareButton, panel, tiles, pill, COLORS } from './share-card.js';
import { GroupToday } from './word.js';

const key = () => `groups.${state.today}.${state.user.id}`;
const wait = (ms) => new Promise((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 250) : ms));

/** The progress saved on this device, if it belongs to today's puzzle. */
export function groupsProgress(puzzle) {
  const saved = local.get(key());
  const words = puzzle.groups.flatMap((g) => g.words);
  if (saved && saved.order?.length === 16 && words.every((w) => saved.order.includes(w))) return saved;
  return { order: [...puzzle.order], guesses: [], found: [], mistakes: 0 };
}

export function GroupsGame() {
  const s = useStore();
  const puzzle = s.puzzles.groups;
  const result = myDaily('groups');
  const [p, setP] = useState(() => groupsProgress(puzzle));
  const [selected, setSelected] = useState([]);
  const [revealed, setRevealed] = useState(() => (result ? [0, 1, 2, 3].filter((i) => !groupsProgress(puzzle).found.includes(i)) : []));
  const [busy, setBusy] = useState(false);
  const [solving, setSolving] = useState([]);
  const [shake, setShake] = useState(0);
  const [help, setHelp] = useState(() => !local.get('groups.seenHelp', false));
  const [showResults, setShowResults] = useState(!!result);
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();

  useEffect(() => { local.set('groups.seenHelp', true); }, []);

  const over = p.found.length === 4 || p.mistakes >= 4 || !!result;
  const banners = [...p.found, ...revealed];
  const gone = new Set(banners.flatMap((i) => puzzle.groups[i].words));
  const remaining = p.order.filter((w) => !gone.has(w));

  const update = (next) => { setP(next); local.set(key(), next); };

  const toggle = (word) => {
    if (busy || over) return;
    vibrate(5);
    setSelected(selected.includes(word) ? selected.filter((w) => w !== word) : selected.length < 4 ? [...selected, word] : selected);
  };

  const shuffle = () => {
    if (busy) return;
    const rest = [...remaining];
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    update({ ...p, order: [...p.order.filter((w) => gone.has(w)), ...rest] });
  };

  const finish = async (final) => {
    const found = final.found.length;
    recordDaily('groups', groupsScore(found, final.mistakes), groupsGrid(final.guesses, puzzle), { guesses: final.guesses });
    toast(found === 4 ? ['Perfect!', 'Great!', 'Nice!', 'Phew!'][final.mistakes] || 'Phew!' : 'Next time!');
    await wait(1300);
    setShowResults(true);
  };

  const submit = async () => {
    if (selected.length !== 4 || busy || over) return;
    const guess = new Set(selected);
    if (p.guesses.some((g) => g.length === 4 && g.every((w) => guess.has(w)))) return toast('Already guessed');
    // Keep the guess in grid order, as the player saw it.
    const guesses = [...p.guesses, p.order.filter((w) => guess.has(w))];
    const index = puzzle.groups.findIndex((g) => g.words.every((w) => guess.has(w)));
    if (index >= 0) {
      setBusy(true);
      setSolving(selected);
      update({ ...p, guesses });
      await wait(550);
      const next = { ...p, guesses, found: [...p.found, index] };
      update(next);
      setSelected([]); setSolving([]);
      vibrate([10, 50, 10]);
      setAnnounce(`Found ${puzzle.groups[index].title}: ${puzzle.groups[index].words.join(', ')}.`);
      setBusy(false);
      if (next.found.length === 4) await finish(next);
      return;
    }
    const next = { ...p, guesses, mistakes: p.mistakes + 1 };
    update(next);
    setShake((n) => n + 1);
    vibrate([30, 40, 30]);
    const oneAway = puzzle.groups.some((g) => g.words.filter((w) => guess.has(w)).length === 3);
    if (next.mistakes >= 4) {
      // Out of mistakes: the rest of the groups appear one at a time.
      setBusy(true);
      setSelected([]);
      setAnnounce('Out of mistakes. Here are the groups.');
      await wait(700);
      const shown = [];
      for (const i of [0, 1, 2, 3].filter((i) => !next.found.includes(i))) {
        shown.push(i);
        setRevealed([...shown]);
        await wait(750);
      }
      setBusy(false);
      await finish(next);
    } else if (oneAway) {
      toast('One away…');
    } else {
      setAnnounce(`Not a group. ${4 - next.mistakes} mistakes left.`);
    }
  };

  const bar = html`<${GameBar} title="Four Groups" subtitle=${`No. ${puzzle.number} · ${weekday(state.today)}`}
      onBack=${closeGame} onHelp=${() => setHelp(true)} />`;

  if (showResults && myDaily('groups')) {
    return html`<div class="game groups-game">${bar}<${GroupsResults} puzzle=${puzzle} toast=${toast} />${toastView}</div>`;
  }

  return html`<div class="game groups-game">
    ${bar}
    <p class="game-hint">${over ? ' ' : 'Make four groups of four'}</p>
    <div class="groups-stage">
    <div class=${`groups-board ${shake ? 'shake' : ''}`} key=${`b${shake}`} aria-label="Puzzle grid">
      ${banners.map((i) => html`<${Banner} group=${puzzle.groups[i]} key=${`g${i}`} />`)}
      <div class="tiles" role="group" aria-label="Words">
        ${remaining.map((w) => html`<button key=${w}
            class=${`word-tile ${selected.includes(w) ? 'selected' : ''} ${solving.includes(w) ? 'solving' : ''} ${w.length > 8 ? 'long' : ''}`}
            style=${`--i:${solving.indexOf(w)}`} aria-pressed=${selected.includes(w)} disabled=${over || busy}
            onClick=${() => toggle(w)}>${w}</button>`)}
      </div>
    </div>
    <div class=${`groups-controls ${over ? 'hidden' : ''}`}>
      <div class="mistakes" role="img" aria-label=${`${4 - p.mistakes} mistakes left`}>
        <span>Mistakes left</span>
        ${[0, 1, 2, 3].map((i) => html`<span class=${`dot ${i < 4 - p.mistakes ? '' : 'used'}`}></span>`)}
      </div>
      <div class="button-row">
        <button class="btn outlined" onClick=${shuffle} disabled=${busy || over}><${Icon} name="shuffle" size=${18} /> Shuffle</button>
        <button class="btn outlined" onClick=${() => setSelected([])} disabled=${!selected.length || busy || over}>Deselect all</button>
        <button class="btn filled" onClick=${submit} disabled=${selected.length !== 4 || busy || over}>Submit</button>
      </div>
    </div>
    </div>
    ${over && !busy && html`<div class="bottom-action"><button class="btn filled wide" onClick=${() => setShowResults(true)}>See results</button></div>`}
    <p class="sr-only" aria-live="polite">${announce}</p>
    ${toastView}
    <${GroupsHelp} open=${help} onClose=${() => setHelp(false)} />
  </div>`;
}

const Banner = ({ group }) => html`<div class=${`banner t${group.tier}`} role="note">
  <strong>${group.title}</strong><span>${group.words.join(', ')}</span></div>`;

const TIER_COLORS = { '🟨': COLORS.honey, '🟩': COLORS.sage, '🟧': COLORS.apricot, '🟪': COLORS.plum };
const pointsLine = (n) => `+${n} ${n === 1 ? 'point' : 'points'}`;

/** GroupsShareCard: how it went and every guess as colored tiles. No words, no group names. */
function groupsCard(number, mine) {
  const s = groupsSummary(mine.detail);
  const rows = mine.detail.split('\n').filter(Boolean).map((r) => [...r].filter((c) => c !== '\uFE0F').map((c) => ({ color: TIER_COLORS[c] || COLORS.gray })));
  return {
    name: `four-groups-${number}`, kicker: 'FOUR GROUPS', number, tint: '#8C80F2',
    big: s.solved ? { value: 'Solved', size: 34, label: s.mistakes === 0 ? 'no mistakes' : `${s.mistakes} mistake${s.mistakes === 1 ? '' : 's'}` }
      : { value: `${s.found} of 4`, size: 40, label: 'groups' },
    blocks: [panel(tiles(rows, { size: 56, height: 40 })), pill(pointsLine(mine.score), 'star', COLORS.honey)],
  };
}

function GroupsResults({ puzzle, toast }) {
  const mine = myDaily('groups');
  const summary = groupsSummary(mine.detail);
  const today = leagueDaily().filter((r) => r.game === 'groups' && r.day === state.today).sort((a, b) => b.score - a.score);
  const share = `Four Groups No. ${puzzle.number}\n${mine.detail}\n${pointsLine(mine.score)} · Kin-Chat`;
  return html`<div class="results">
    <section class="result-head">
      <h2>${summary.solved ? (summary.mistakes === 0 ? 'Perfect!' : 'Solved!') : 'Next time!'}</h2>
      <p class="muted">${summary.line}</p>
      <p class="points-pill groups">+${mine.score} ${mine.score === 1 ? 'point' : 'points'} this week</p>
    </section>
    <section class="banners" aria-label="Today's groups">
      ${[...puzzle.groups].sort((a, b) => a.tier - b.tier).map((g) => html`<${Banner} group=${g} />`)}
    </section>
    <section class="card share-card">
      <h2 class="card-title">Your game</h2>
      <${MiniGrid} grid=${mine.detail} kind="groups" size=${24} />
      <${ShareButton} text=${share} card=${() => groupsCard(puzzle.number, mine)} toast=${toast} />
    </section>
    <${Countdown} label="Next puzzle in" />
    <${GroupToday} title="The group today" game="groups" rows=${today.map((r) => ({
      id: r.person_id, line: `${groupsSummary(r.detail).line} · +${r.score}`,
      trailing: html`<${MiniGrid} grid=${r.detail} kind="groups" size=${7} />`,
    }))} />
  </div>`;
}

function GroupsHelp({ open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title="How to play">
    <h2 class="sheet-title">How to play</h2>
    <p class="muted">Find four groups of four words that share something.</p>
    <ul class="facts">
      <li>Tap four words, then Submit.</li>
      <li>Groups get trickier from <span class="chip t1">easiest</span> to <span class="chip t4">trickiest</span>. Some words look like they fit two groups, but only one is right.</li>
      <li>Four mistakes and the game is over. “One away…” means three of your four belong together.</li>
      <li>Solve with no mistakes for 6 league points, one less per mistake. Missing still earns up to 2 for groups found.</li>
      <li>Leave any time; it picks up where you were.</li>
    </ul>
  </${Sheet}>`;
}
