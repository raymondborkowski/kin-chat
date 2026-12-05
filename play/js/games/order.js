// In Order: five things to put in order (oldest to newest, smallest to largest…), the same for everyone
// each day. Drag them into place, then submit once. A point for each in its right place; all five is 6.
// Rules and copy from Kin/OrderGame.swift and Kin/OrderResults.swift.
import { html, useState, useRef, useEffect } from '../../vendor/preact-htm.js';
import { state, useStore, myDaily, recordDaily, closeGame, playOf } from '../state.js';
import { Icon, useToast, vibrate, reducedMotion } from '../ui.js';
import {
  RIGHT, useStyles, loadProgress, saveProgress, countOf, Chip, TrioBar, Headline, ShareCard, NextPuzzle,
  TrioGroupToday, useHelp, TrioHelp, Announcer, TrioMarks,
} from './trio.js';

useStyles('order');

const TINT = {
  screen: 'purple', music: 'pink', games: 'indigo', tech: 'blue', inventions: 'orange', sports: 'green', food: 'orange',
  animals: 'brown', geography: 'teal', landmarks: 'cyan', history: 'orange', space: 'blue', body: 'red', nature: 'green',
};

const inPlace = (order) => order.filter((item, i) => item === i).length;
const score = (order) => (inPlace(order) === 5 ? 6 : inPlace(order));
const marks = (order) => order.map((item, i) => (item === i ? RIGHT : '🟥')).join('');
const placed = (row) => countOf(row.detail, RIGHT);
export const summary = (row) => (placed(row) === 5 ? 'All five in order' : `${placed(row)} of 5 in place`);

function cheer(n) {
  switch (n) {
    case 5: return 'Perfect order!';
    case 3: return 'So close!';
    case 2: return 'Nicely done';
    case 1: return 'A tricky one';
    default: return 'Not today';
  }
}

/** The order on this device, if it's a whole one: else where everyone starts. */
function progress(puzzle) {
  const saved = loadProgress('order');
  if (saved && [...(saved.order || [])].sort().join() === '0,1,2,3,4') return saved;
  return { order: [...puzzle.startingOrder], moved: false };
}

function OrderGame() {
  const s = useStore();
  const puzzle = s.puzzles.order;
  const result = myDaily('order');
  const [p, setP] = useState(() => progress(puzzle));
  const [checking, setChecking] = useState(false);
  const [showResults, setShowResults] = useState(!!result);
  const [help, setHelp] = useHelp('order');
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();

  const update = (next) => { setP(next); saveProgress('order', next); };

  const nudge = (position, step) => {
    const target = position + step;
    if (checking || target < 0 || target > 4) return;
    const order = [...p.order];
    [order[position], order[target]] = [order[target], order[position]];
    update({ order, moved: true });
    vibrate(5);
    setAnnounce(`${puzzle.items[order[target]].name} moved to ${target + 1}`);
  };

  const submit = () => {
    if (checking || myDaily('order') || !p.moved) return;
    saveProgress('order', p);
    recordDaily('order', score(p.order), marks(p.order), { order: p.order });
    setChecking(true);
    const right = inPlace(p.order);
    vibrate(right === 5 ? [10, 60, 10] : 20);
    setAnnounce(right === 5 ? 'All five in order!' : `${right} of 5 in place.`);
    setTimeout(() => setShowResults(true), reducedMotion() ? 900 : 1800);
  };

  const bar = html`<${TrioBar} title="In Order" number=${puzzle.number} onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${OrderHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (showResults && myDaily('order')) {
    return html`<div class="game trio-game g-order">${bar}
      <${OrderResults} puzzle=${puzzle} row=${myDaily('order')} mine=${loadProgress('order')?.order || playOf(myDaily('order'))?.order} toast=${toast} />
      ${toastView}${helpSheet}</div>`;
  }

  return html`<div class="game trio-game g-order">
    ${bar}
    <div class="trio-head">
      <${Chip} title=${puzzle.categoryTitle} tint=${TINT[puzzle.category]} />
      <h2>${puzzle.topic}</h2>
      <p class="game-hint" aria-hidden=${checking}>${checking ? ' ' : 'Touch and hold, then drag into order'}</p>
    </div>
    <${Sorter} puzzle=${puzzle} order=${p.order} checking=${checking}
      onOrder=${(order) => update({ order, moved: true })} onNudge=${nudge} />
    <div class="bottom-action">
      <button class="btn filled wide big" onClick=${submit} disabled=${checking || !p.moved}>Submit</button>
    </div>
    <${Announcer} text=${announce} />
    ${toastView}
    ${helpSheet}
  </div>`;
}

/** The five rows: drag one (straight away with a mouse or by its grip, after a short hold anywhere else
    with a finger), or use its up and down buttons, which a keyboard and a screen reader reach too. */
function Sorter({ puzzle, order, checking, onOrder, onNudge }) {
  const list = useRef();
  const [drag, setDrag] = useState(null); // { item, dy }
  const live = useRef(null);
  const orderRef = useRef(order);
  orderRef.current = order;

  // A finger that's dragging a row mustn't scroll the page.
  useEffect(() => {
    const el = list.current;
    const stop = (e) => { if (live.current?.active) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);

  const rowHeight = () => {
    const rows = list.current.querySelectorAll('.order-row');
    return rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top : 66;
  };

  const begin = (d) => {
    d.active = true;
    clearTimeout(d.timer);
    vibrate(8);
    setDrag({ item: d.item, dy: d.y - d.startY });
  };

  const down = (e, item) => {
    if (checking || e.button > 0 || e.target.closest('.order-nudge')) return;
    const onGrip = !!e.target.closest('.order-grip');
    const d = { item, pointer: e.pointerId, startY: e.clientY, y: e.clientY, x: e.clientX, active: false, height: rowHeight(), moved: false };
    live.current = d;
    if (e.pointerType === 'mouse' || onGrip) {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (onGrip) begin(d);
    } else {
      d.timer = setTimeout(() => { if (live.current === d) { e.target.setPointerCapture?.(e.pointerId); begin(d); } }, 350);
    }
  };

  const move = (e) => {
    const d = live.current;
    if (!d || e.pointerId !== d.pointer) return;
    d.y = e.clientY;
    if (!d.active) {
      if (e.pointerType === 'mouse' && Math.abs(d.y - d.startY) > 4) begin(d);
      else if (e.pointerType !== 'mouse' && (Math.abs(d.y - d.startY) > 8 || Math.abs(e.clientX - d.x) > 8)) { clearTimeout(d.timer); live.current = null; }
      return;
    }
    e.preventDefault();
    let dy = d.y - d.startY;
    const now = [...orderRef.current];
    let at = now.indexOf(d.item);
    while (dy > d.height / 2 && at < 4) { [now[at], now[at + 1]] = [now[at + 1], now[at]]; at++; d.startY += d.height; dy -= d.height; d.moved = true; }
    while (dy < -d.height / 2 && at > 0) { [now[at], now[at - 1]] = [now[at - 1], now[at]]; at--; d.startY -= d.height; dy += d.height; d.moved = true; }
    if (now.join() !== orderRef.current.join()) { orderRef.current = now; onOrder(now); vibrate(4); }
    setDrag({ item: d.item, dy });
  };

  const up = (e) => {
    const d = live.current;
    if (!d || e.pointerId !== d.pointer) return;
    clearTimeout(d.timer);
    live.current = null;
    setDrag(null);
  };

  return html`<div class="order-list-wrap">
    <p class="order-end"><span aria-hidden="true">↑</span> <span class="sr-only">Top: </span>${puzzle.top}</p>
    <ol class=${`order-list ${drag ? 'dragging' : ''}`} ref=${list} aria-label=${`${puzzle.top} at the top, ${puzzle.bottom} at the bottom`}>
      ${order.map((item, position) => {
        const right = position === item;
        const name = puzzle.items[item].name;
        const isDragged = drag?.item === item;
        return html`<li key=${item}
            class=${`order-row ${isDragged ? 'lifted' : ''} ${checking ? (right ? 'right' : 'wrong') : ''}`}
            style=${isDragged ? `transform:translateY(${drag.dy}px)` : ''}
            onPointerDown=${(e) => down(e, item)} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}
            onContextMenu=${(e) => e.preventDefault()}
            aria-label=${`${position + 1}. ${name}${checking ? (right ? ', in place' : ', not in place') : ''}`}>
          <span class="order-rank" aria-hidden="true">${position + 1}</span>
          <span class="order-name" aria-hidden="true"><strong>${name}</strong>
            ${checking && html`<small>${puzzle.items[item].label}</small>`}</span>
          ${checking
            ? html`<span class=${`order-mark ${right ? 'right' : 'wrong'}`} aria-hidden="true"><${Icon} name=${right ? 'check' : 'close'} size=${18} /></span>`
            : html`<span class="order-nudge">
                <button class="icon-btn" disabled=${position === 0} aria-label=${`Move ${name} up`} onClick=${() => onNudge(position, -1)}>
                  <span aria-hidden="true">▲</span></button>
                <button class="icon-btn" disabled=${position === 4} aria-label=${`Move ${name} down`} onClick=${() => onNudge(position, 1)}>
                  <span aria-hidden="true">▼</span></button>
              </span>
              <span class="order-grip" aria-hidden="true">☰</span>`}
        </li>`;
      })}
    </ol>
    <p class="order-end"><span aria-hidden="true">↓</span> <span class="sr-only">Bottom: </span>${puzzle.bottom}</p>
  </div>`;
}

/** In Order, done: the cheer and points, the right order with each value and my marks, Share, the
    countdown, and everyone in the group who's played today. */
function OrderResults({ puzzle, row, mine, toast }) {
  const marks = [...row.detail.matchAll(/🟩|🟥/gu)].map((m) => m[0] === RIGHT);
  const n = placed(row);
  return html`<div class="results">
    <${Headline} title=${cheer(n)} subtitle=${`${summary(row)}.`} score=${row.score} />
    <section class="card trio-panel" aria-labelledby="order-answer-title">
      <${Chip} title=${puzzle.categoryTitle} tint=${TINT[puzzle.category]} />
      <h2 id="order-answer-title" class="trio-topic">${puzzle.topic}</h2>
      <p class="order-end"><span aria-hidden="true">↑</span> ${puzzle.top}</p>
      <ol class="order-list">
        ${puzzle.items.map((item, position) => {
          const right = !!marks[position];
          const had = mine && !right ? mine.indexOf(position) : -1;
          return html`<li class="order-answer" aria-label=${`${position + 1}. ${item.name}, ${item.label}. ${right ? 'You had it right.' : `Not in place.${had >= 0 ? ` You had it at ${had + 1}.` : ''}`}`}>
            <div class=${`order-row ${right ? 'right' : 'wrong'}`} aria-hidden="true">
              <span class="order-rank">${position + 1}</span>
              <span class="order-name"><strong>${item.name}</strong><small>${item.label}</small></span>
              <span class=${`order-mark ${right ? 'right' : 'wrong'}`}><${Icon} name=${right ? 'check' : 'close'} size=${18} /></span>
            </div>
            ${had >= 0 && html`<p class="order-had" aria-hidden="true">You had it at ${had + 1}</p>`}
          </li>`;
        })}
      </ol>
      <p class="order-end"><span aria-hidden="true">↓</span> ${puzzle.bottom}</p>
    </section>
    <${ShareCard} title="In Order" number=${puzzle.number} row=${row} line=${summary(row)} toast=${toast} />
    <${NextPuzzle} />
    <${TrioGroupToday} game="order" line=${summary} />
  </div>`;
}

function OrderHelp({ open, onClose }) {
  const example = [['Netflix', '1997', true], ['Google', '1998', true], ['Fortnite', '2017', false], ['Facebook', '2004', false]];
  return html`<${TrioHelp} open=${open} onClose=${onClose}
      intro="Five things, one question: what order do they go in? Oldest to newest, smallest to largest, slowest to fastest…"
      facts=${[
        'Touch and hold a row, then drag it up or down. Or use its up and down arrows.',
        'Happy with it? Tap Submit. You get one go.',
        'A point for each in its right place. All five right is 6.',
        'Everyone in your group gets the same five, new each midnight.',
        'Close it any time. Your order waits for you.',
      ]}>
    <div class="order-example" role="img" aria-label="Example: Netflix, 1997, and Google, 1998, are in place. Fortnite, 2017, and Facebook, 2004, are swapped, so neither is in place.">
      <p class="order-end" aria-hidden="true">↑ Oldest</p>
      <ol class="order-list" aria-hidden="true">
        ${example.map(([name, label, right], i) => html`<li class=${`order-row ${right ? 'right' : 'wrong'}`}>
          <span class="order-rank">${i + 1}</span>
          <span class="order-name"><strong>${name}</strong><small>${label}</small></span>
          <span class=${`order-mark ${right ? 'right' : 'wrong'}`}><${Icon} name=${right ? 'check' : 'close'} size=${18} /></span>
        </li>`)}
      </ol>
      <p class="order-end" aria-hidden="true">↓ Newest</p>
    </div>
  </${TrioHelp}>`;
}

export default {
  id: 'order',
  title: 'In Order',
  pitch: 'Five things. Put them in order.',
  emoji: '🔢',
  short: 'Order',
  Game: OrderGame,
  tile(puzzle) {
    const saved = loadProgress('order');
    return saved?.moved ? { status: 'midway', line: 'Sorted, not submitted' } : { status: 'fresh' };
  },
  done: (row) => summary(row),
  cell: (row) => html`<${TrioMarks} detail=${row.detail} size=${5} />`,
};
