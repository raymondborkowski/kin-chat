// Two Truths: five rounds a day, the same for everyone. Each round is three short statements on one
// topic; two are true and one is made up. Tap the fake, see the answer and why. A point a round; all five is 6.
// Rules and copy from Kin/TruthsGame.swift.
import { html, useState, useRef, useEffect } from '../../vendor/preact-htm.js';
import { useStore, myDaily, recordDaily, closeGame } from '../state.js';
import { Icon, useToast, vibrate } from '../ui.js';
import {
  RIGHT, WRONG, useStyles, loadProgress, saveProgress, countOf, Chip, TrioBar, Headline, ShareCard, NextPuzzle,
  TrioGroupToday, useHelp, TrioHelp, Announcer, TrioMarks, hue,
} from './trio.js';

useStyles('truths');

const ROUNDS = 5;
export const TINT = {
  animals: 'brown', ocean: 'cyan', space: 'indigo', food: 'orange', body: 'red', history: 'orange', geography: 'teal',
  science: 'purple', sports: 'green', screen: 'purple', music: 'pink', tech: 'blue', words: 'indigo', inventions: 'orange', nature: 'green',
};

const spotted = (row) => countOf(row.detail, RIGHT);
export const summary = (row) => (spotted(row) === ROUNDS ? 'Spotted all 5 fakes' : `Spotted ${spotted(row)} of 5 fakes`);
const score = (right) => (right === ROUNDS ? 6 : right);
const marks = (picks, cards) => picks.map((pick, i) => (pick === cards[i].lie ? RIGHT : WRONG)).join('');

function cheer(n) {
  return ['Fooled!', 'Tricky today', 'Sneaky ones', 'Nicely done', 'Sharp eye!', 'Fake finder!'][n] || 'Fooled!';
}

const progress = () => {
  const saved = loadProgress('truths');
  const picks = Array.isArray(saved?.picks) && saved.picks.length <= ROUNDS ? saved.picks : [];
  return { picks, advanced: Math.min(Number(saved?.advanced) || 0, picks.length) };
};

function TruthsGame() {
  const s = useStore();
  const { number, cards } = s.puzzles.truths;
  const [p, setP] = useState(() => (myDaily('truths') ? { ...progress(), advanced: ROUNDS } : progress()));
  const [help, setHelp] = useHelp('truths');
  const [announce, setAnnounce] = useState('');
  const [toastView, toast] = useToast();
  const heading = useRef();
  const result = myDaily('truths');
  const finished = !!result && p.advanced >= ROUNDS;
  const current = Math.min(p.advanced, ROUNDS - 1);
  const card = cards[current];
  const revealed = p.picks.length > current;
  const right = revealed && p.picks[current] === card.lie;
  const verdict = right ? 'You spotted the fake!' : 'Fooled you! That one\'s true.';

  const update = (next) => { setP(next); saveProgress('truths', next); };

  // A new round: start reading from its topic.
  useEffect(() => { if (p.advanced > 0 && !finished) heading.current?.focus(); }, [current]);

  const pick = (index) => {
    if (revealed || p.picks.length !== current || myDaily('truths')) return;
    const picks = [...p.picks, index];
    update({ ...p, picks });
    const got = index === card.lie;
    vibrate(got ? [10, 60, 10] : [30, 40, 30]);
    setAnnounce(`${got ? 'You spotted the fake!' : 'Fooled you! That one\'s true.'} The fake: ${card.statements[card.lie]} ${card.why}`);
    if (picks.length === ROUNDS) {
      const n = picks.filter((pk, i) => pk === cards[i].lie).length;
      // `play` (TruthsPlay in Kin/PlayTruths.swift): the statement picked each round, by its place as shown.
      recordDaily('truths', score(n), marks(picks, cards), { picks });
    }
  };

  const next = () => update({ ...p, advanced: Math.min(p.advanced + 1, ROUNDS) });

  const bar = html`<${TrioBar} title="Two Truths" number=${number} onBack=${closeGame} onHelp=${() => setHelp(true)} />`;
  const helpSheet = html`<${TruthsHelp} open=${help} onClose=${() => setHelp(false)} />`;

  if (finished) {
    return html`<div class="game trio-game g-truths">${bar}<${TruthsResults} number=${number} cards=${cards} row=${result} toast=${toast} />
      ${toastView}${helpSheet}</div>`;
  }

  const sofar = p.picks.filter((pk, i) => pk === cards[i].lie).length;
  return html`<div class="game trio-game g-truths">
    ${bar}
    <div class="truths-round" key=${current}>
      <div class="truths-dots" role="img" aria-label=${`Round ${current + 1} of ${ROUNDS}. ${sofar} spotted so far.`}>
        <span class="truths-pills" aria-hidden="true">
          ${cards.map((c, i) => html`<span class=${`pill ${i < p.picks.length ? (p.picks[i] === c.lie ? 'right' : 'wrong') : ''} ${i === current ? 'current' : ''}`}></span>`)}
        </span>
        <span class="truths-count" aria-hidden="true">Round ${current + 1} of ${ROUNDS}</span>
      </div>
      <div class="trio-head">
        <${Chip} title=${card.themeTitle} tint=${TINT[card.theme]} />
        <h2 ref=${heading} tabindex="-1">${card.topic}</h2>
        <p class=${`truths-prompt ${revealed ? (right ? 'right' : 'wrong') : ''}`}>${revealed ? verdict : 'Two are true. Which one is the fake?'}</p>
      </div>
      <div class="truths-statements" role="group" aria-label="Statements">
        ${card.statements.map((text, index) => {
          const picked = revealed && p.picks[current] === index;
          const mark = revealed ? (index === card.lie ? 'fake' : 'truth') : 'open';
          return html`<button class=${`truths-statement ${mark} ${picked ? 'picked' : ''}`} onClick=${() => pick(index)}
              aria-disabled=${revealed} aria-label=${revealed ? `${text} (${mark === 'fake' ? 'Fake' : 'True'}${picked ? ', your pick' : ''})` : text}
              aria-describedby=${revealed ? null : 'truths-pick-hint'}>
            <span class="truths-text">${text}</span>
            ${revealed && html`<span class="truths-tag" aria-hidden="true">
              <span class=${`tag ${mark}`}><${Icon} name=${mark === 'fake' ? 'close' : 'check'} size=${14} /> ${mark === 'fake' ? 'Fake' : 'True'}</span>
              ${picked && html`<small>Your pick</small>`}
            </span>`}
          </button>`;
        })}
      </div>
      ${!revealed && html`<p id="truths-pick-hint" class="sr-only">Choose it if you think this one is the fake</p>`}
      ${revealed && html`<div class="card fact truths-why"><${Icon} name="bulb" /><p><span class="sr-only">Why: </span>${card.why}</p></div>`}
    </div>
    ${revealed && html`<div class="bottom-action">
      <button class="btn filled wide big" onClick=${next}>${current === ROUNDS - 1 ? 'See Results' : 'Next Round'}</button>
    </div>`}
    <${Announcer} text=${announce} />
    ${toastView}
    ${helpSheet}
  </div>`;
}

/** Two Truths, done: the cheer and points, each round's fake with my mark and why, Share, the countdown and the group. */
function TruthsResults({ number, cards, row, toast }) {
  const marks = [...row.detail.matchAll(/🟩|🟥/gu)].map((m) => m[0] === RIGHT);
  const n = spotted(row);
  return html`<div class="results">
    <${Headline} title=${cheer(n)} subtitle=${`${summary(row)}.`} score=${row.score} />
    <section class="truths-fakes" aria-labelledby="truths-fakes-title">
      <h2 id="truths-fakes-title" class="card-title">Today's fakes</h2>
      ${cards.map((card, i) => {
        const right = !!marks[i];
        const lie = card.statements[card.lie];
        return html`<div class="card truths-fake" aria-label=${`${card.topic}. The fake: ${lie} ${card.why} ${right ? 'You spotted it.' : 'It fooled you.'}`} role="group">
          <span class=${`order-mark ${right ? 'right' : 'wrong'}`} aria-hidden="true"><${Icon} name=${right ? 'check' : 'close'} size=${18} /></span>
          <div aria-hidden="true">
            <p class="truths-topic" style=${`--hue:${hue(TINT[card.theme])}`}>${card.topic}</p>
            <p class="truths-lie">${lie}</p>
            <p class="muted">${card.why}</p>
          </div>
        </div>`;
      })}
    </section>
    <${ShareCard} title="Two Truths" number=${number} row=${row} line=${summary(row)} toast=${toast} />
    <${NextPuzzle} />
    <${TrioGroupToday} game="truths" line=${summary} />
  </div>`;
}

function TruthsHelp({ open, onClose }) {
  const example = [['An octopus has three hearts.', 'truth'], ['An octopus has ten arms.', 'fake'], ['Octopus blood is blue.', 'truth']];
  return html`<${TrioHelp} open=${open} onClose=${onClose}
      intro="Five rounds. Each has three statements on one topic: two are true and one is made up. Tap the one you think is the fake."
      facts=${[
        "After each pick you'll see the answer and why.",
        'A point for each fake you spot. All five is 6.',
        'Everyone in your group gets the same rounds, new each midnight.',
        "Close it any time. You'll pick up at the same round.",
      ]}>
    <div class="truths-statements" role="img" aria-label="Example: an octopus has three hearts, true. An octopus has ten arms, the fake. Octopus blood is blue, true.">
      ${example.map(([text, mark]) => html`<div class=${`truths-statement ${mark} ${mark === 'fake' ? 'picked' : ''}`} aria-hidden="true">
        <span class="truths-text">${text}</span>
        <span class="truths-tag"><span class=${`tag ${mark}`}><${Icon} name=${mark === 'fake' ? 'close' : 'check'} size=${14} /> ${mark === 'fake' ? 'Fake' : 'True'}</span>
          ${mark === 'fake' && html`<small>Your pick</small>`}</span>
      </div>`)}
    </div>
  </${TrioHelp}>`;
}

export default {
  id: 'truths',
  title: 'Two Truths',
  pitch: 'Three facts. Spot the fake.',
  emoji: '🕵️',
  short: 'Truths',
  Game: TruthsGame,
  tile() {
    const { picks } = progress();
    return picks.length ? { status: 'midway', line: `Round ${Math.min(picks.length + 1, ROUNDS)} of ${ROUNDS}` } : { status: 'fresh' };
  },
  done: (row) => summary(row),
  cell: (row) => html`<${TrioMarks} detail=${row.detail} size=${5} />`,
};
