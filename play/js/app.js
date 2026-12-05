// Kin-Chat's daily games on the web: sign in, join a group, then Today, League and Me (and switch groups).
import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import {
  wordPoints, wordStats, standings, groupsSummary, closestFormat, firstName, dayDate, weekStart, addDays, ordinal,
} from './core.js';
import {
  state, set, useStore, boot, refresh, flushUnsaved, joined, cancelJoin, switchGroup, reloadGroups, backend, isDemo, local,
  person, nameOf, leagueWord, leagueDaily, myWord, myDaily, openGame, closeGame, openTab, openSettings, gamesOn, isOrganizer,
  openTheirGame, closeTheirGame, openPerson, closePerson, playOf, boardWord, boardDaily, finishedToday, created,
} from './state.js';
import { friendly } from './backend.js';
import { Icon, GoogleLogo, Avatar, MiniGrid, Countdown, Sheet, useToast } from './ui.js';
import { WordGame } from './word.js';
import { GroupsGame, groupsProgress } from './groups.js';
import { ClosestGame, closestTyped } from './closest.js';
import { EXTRA_GAMES } from './games/registry.js';
import { PLAYS } from './plays/registry.js';
// Alerts (Web Push): the Me switch, Today's one-time card, and opening what an alert was about.
import { AlertsCard, AlertsNudge, forgetAlerts, followPendingLink } from './push.js';
import { LeagueShare } from './league-share.js';
import { Chat, ChatTabIcon, chatTabLabel, BlockedPeople, useChatSync } from './chat.js';

// ---------------------------------------------------------------------------------------------
// Install: Android offers it through beforeinstallprompt; we show our own friendly card instead.

let installEvent = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; set({ canInstall: true }); });
addEventListener('appinstalled', () => { installEvent = null; set({ canInstall: false, installed: true }); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);

/**
 * How this browser adds Kin-Chat to the Home Screen, or null if it's already there (or a computer):
 * 'prompt'  Chrome and friends on Android: one tap opens the browser's own Install box.
 * 'ios'     iPhone and iPad: no button a site can press, so we show the Share → Add to Home Screen steps.
 * 'menu'    Other Android browsers: Add to Home screen from the browser's menu.
 */
function installKind(s = state) {
  if (standalone() || s.installed) return null;
  if (s.canInstall) return 'prompt';
  if (isIOS) return 'ios';
  if (isAndroid || isDemo) return isDemo && !isAndroid && !isIOS ? 'prompt' : 'menu';
  return null;
}

async function install() {
  if (!installEvent) return false;
  installEvent.prompt();
  const choice = await installEvent.userChoice.catch(() => null);
  installEvent = null;
  set({ canInstall: false, installed: choice?.outcome === 'accepted' });
  return true;
}

const ShareGlyph = () => html`<svg class="ios-share" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
  <path fill="currentColor" d="M12 2.5 7.8 6.7l1.1 1.1 2.3-2.3V15h1.6V5.5l2.3 2.3 1.1-1.1zM5 10v10.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5V10h-4v1.6h2.4v8.8H6.6v-8.8H9V10z"/></svg>`;

/** The steps for browsers a site can't install from with one tap. */
function InstallSteps({ kind }) {
  if (kind === 'ios') return html`<ol class="install-steps">
    <li><span class="step-n">1</span><span>Tap <strong>Share</strong> <${ShareGlyph} /> in Safari's toolbar${isIOS && /CriOS|FxiOS|EdgiOS/.test(ua) ? ' (or your browser\'s menu)' : ''}</span></li>
    <li><span class="step-n">2</span><span>Scroll down and tap <strong>Add to Home Screen</strong></span></li>
    <li><span class="step-n">3</span><span>Tap <strong>Add</strong>. Kin-Chat is on your Home Screen.</span></li>
  </ol>`;
  return html`<ol class="install-steps">
    <li><span class="step-n">1</span><span>Tap your browser's menu <strong>⋮</strong> in the corner</span></li>
    <li><span class="step-n">2</span><span>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong></span></li>
    <li><span class="step-n">3</span><span>Tap <strong>Add</strong> or <strong>Install</strong></span></li>
  </ol>`;
}

/** Opens the Install box straight away where the browser allows it; otherwise the steps. */
async function startInstall(showSteps) {
  if (await install()) return;
  showSteps();
}

/**
 * Offered once, by itself, the first time someone reaches Today (right after joining, usually):
 * the moment they're most likely to want it. Closing it leaves the slim banner at the top of Today.
 */
function InstallSheet({ open, onClose, kind }) {
  const [steps, setSteps] = useState(false);
  const showSteps = steps || kind !== 'prompt';
  return html`<${Sheet} open=${open} onClose=${onClose} title="Add Kin-Chat to your Home Screen" done=${null}>
    <div class="install-sheet">
      <img src="icons/icon-192.png" width="72" height="72" alt="" class="install-app-icon" />
      <h2 class="sheet-title">Put Kin-Chat on your Home Screen</h2>
      <p class="muted">Today's puzzles in one tap, full screen, like any other app. No app store needed.</p>
      ${showSteps
        ? html`<${InstallSteps} kind=${kind === 'prompt' ? 'menu' : kind} /><button class="btn filled big wide" onClick=${onClose}>Done</button>`
        : html`<button class="btn filled big wide" onClick=${async () => { if (await install()) onClose(); else setSteps(true); }}>
            <${Icon} name="install" size=${20} /> Add to Home Screen</button>`}
      <button class="btn text" onClick=${onClose}>Not now</button>
    </div>
  </${Sheet}>`;
}

/** A slim reminder at the top of Today until it's installed or closed. */
function InstallBanner({ onSteps }) {
  const s = useStore();
  const [hidden, setHidden] = useState(() => local.get('install.dismissed', false));
  const kind = installKind(s);
  if (!kind || hidden) return null;
  return html`<section class="install-banner" aria-label="Add Kin-Chat to your Home Screen">
    <img src="icons/icon-192.png" width="36" height="36" alt="" />
    <span class="install-banner-text"><strong>Add to Home Screen</strong><small>One tap, like an app</small></span>
    <button class="btn filled" onClick=${() => (kind === 'prompt' ? startInstall(onSteps) : onSteps())}>Add</button>
    <button class="icon-btn" aria-label="Not now" onClick=${() => { local.set('install.dismissed', true); setHidden(true); }}><${Icon} name="close" size=${20} /></button>
  </section>`;
}

/** On Me, always there until it's installed. */
function InstallCard() {
  const s = useStore();
  const [steps, setSteps] = useState(false);
  const kind = installKind(s);
  if (!kind) return null;
  return html`<section class="card install-card" aria-labelledby="install-title">
    <span class="install-icon"><${Icon} name="install" /></span>
    <div>
      <h2 id="install-title">Add Kin-Chat to your Home Screen</h2>
      <p class="muted">Open today's puzzles in one tap, full screen, like any other app.</p>
      ${steps || kind !== 'prompt'
        ? html`<${InstallSteps} kind=${kind === 'prompt' ? 'menu' : kind} />`
        : html`<button class="btn filled" onClick=${() => startInstall(() => setSteps(true))}>Add to Home Screen</button>`}
    </div>
  </section>`;
}

/** Today's install offer: the sheet once, by itself, then the banner. */
function InstallOffer() {
  const s = useStore();
  const kind = installKind(s);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // Not on top of another sheet, and not right after starting a group (inviting people comes first).
    if (!kind || s.inviting || s.justCreated || local.get('install.offered', false)) return;
    // A moment after Today appears, so it doesn't land on top of the page loading.
    const t = setTimeout(() => { local.set('install.offered', true); setOpen(true); }, 1200);
    return () => clearTimeout(t);
  }, [kind, s.inviting, s.justCreated]);
  return html`<${InstallBanner} onSteps=${() => setOpen(true)} />
    <${InstallSheet} open=${open && !!kind} onClose=${() => setOpen(false)} kind=${kind} />`;
}

// ---------------------------------------------------------------------------------------------
// Sign in and join

function Brand({ children }) {
  return html`<div class="brand">
    <img src="icons/icon-192.png" width="88" height="88" alt="" class="brand-icon" />
    <h1>Kin-Chat</h1>
    ${children}
  </div>`;
}

const BASE_GAMES = [
  { id: 'word', title: 'Daily Word', icon: 'word', pitch: 'Guess the secret 5-letter word', short: 'Word' },
  { id: 'groups', title: 'Four Groups', icon: 'grid', pitch: 'Sort 16 words into 4 groups', short: 'Groups' },
  { id: 'closest', title: 'Closest Wins', icon: 'target', pitch: 'Guess a number. Closest wins!', short: 'Closest' },
];
const GAMES = [...BASE_GAMES, ...EXTRA_GAMES];
const extra = (id) => EXTRA_GAMES.find((g) => g.id === id);
/** A game's tile icon: one of ours, or the emoji an optional game brings. */
const GameIcon = ({ game, size }) => (game.emoji
  ? html`<span class="emoji-icon" aria-hidden="true" style=${size ? `font-size:${size}px` : ''}>${game.emoji}</span>`
  : html`<${Icon} name=${game.icon} size=${size} />`);
/** The games this group has on, in their usual order. */
const groupGames = () => GAMES.filter((g) => gamesOn().includes(g.id));
const groupEmoji = (family) => family?.emoji || '👪';

function SignIn() {
  const s = useStore();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(s.error);
  useEffect(() => { if (s.invite) backend.invitePreview(s.invite).then(setPreview).catch(() => {}); }, []);
  const go = async () => {
    setBusy(true); setError(null);
    const query = s.invite ? `?invite=${encodeURIComponent(s.invite)}` : s.code ? `?code=${encodeURIComponent(s.code)}` : '';
    try { await backend.signInWithGoogle(query + (isDemo ? `${query ? '&' : '?'}demo=1` : '')); } catch (e) { setError(friendly(e)); setBusy(false); }
  };
  return html`<main class="onboarding" id="main">
    <${Brand}>
      ${preview
        ? html`<p class="lead">Hi ${preview.person_name}! ${preview.inviter_name || 'Your family'} invited you to play with ${preview.family_name}.</p>`
        : html`<p class="lead">${s.code ? "You're invited to your family's daily puzzles." : 'Three little puzzles a day, with your family.'}</p>`}
    </${Brand}>
    <ul class="game-preview" aria-label="Today's games">
      ${BASE_GAMES.map((g) => html`<li class=${`g-${g.id}`}><span class="game-icon"><${Icon} name=${g.icon} /></span>
        <strong>${g.title}</strong><small>${g.pitch}</small></li>`)}
    </ul>
    <div class="signin-actions">
      <button class="gsi-button" onClick=${go} disabled=${busy}>
        <span class="gsi-logo"><${GoogleLogo} /></span>
        <span class="gsi-text">${busy ? 'Opening Google…' : 'Continue with Google'}</span>
      </button>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <p class="fine-print">Google only signs you in, so you can pick up on any phone. In the family you're the name you choose.
        ${' '}<a href="../privacy.html">Privacy</a></p>
    </div>
  </main>`;
}

function Join() {
  const s = useStore();
  const meta = s.user?.user_metadata || {};
  const [name, setName] = useState(s.me?.name || meta.given_name || firstName(meta.full_name || meta.name || ''));
  const [code, setCode] = useState(s.code);
  const [homes, setHomes] = useState(null);
  const [home, setHome] = useState('new');
  const [homeName, setHomeName] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { if (s.invite) backend.invitePreview(s.invite).then(setPreview).catch(() => {}); }, []);
  const lookUp = async (c = code) => {
    if (!c.trim()) return;
    setBusy(true); setError(null);
    try { const list = await backend.households(c); setHomes(list); setHome('new'); } catch (e) { setError(friendly(e)); }
    setBusy(false);
  };
  useEffect(() => { if (s.code && !s.invite) lookUp(s.code); }, []);

  const run = async (action) => {
    setBusy(true); setError(null);
    try {
      const personId = await action();
      if (personId !== false) return joined(personId);
      setError('That invite link has expired or was already used. Ask for a new one, or use the family code.');
    } catch (e) { setError(friendly(e)); }
    setBusy(false);
  };
  const accept = () => run(() => backend.acceptInvite(s.invite));
  // Already signed in and in a group: an invite link joins straight away.
  useEffect(() => { if (s.adding && s.invite) accept(); }, []);
  const signOut = async () => { await backend.signOut(); set({ phase: 'signin', user: null }); };
  const footer = s.adding
    ? html`<button class="btn text" onClick=${cancelJoin}>Back to ${s.family?.name || 'my group'}</button>`
    : html`<${SignedInAs} onSignOut=${signOut} />`;

  if (s.starting) return html`<${StartGroup} />`;

  if (s.invite) {
    return html`<main class="onboarding" id="main">
      <${Brand}><p class="lead">${preview ? `Welcome, ${preview.person_name}! ${preview.family_name} is waiting.` : 'Welcome! Your group is waiting.'}</p></${Brand}>
      <div class="signin-actions">
        <button class="btn filled wide big" disabled=${busy} onClick=${accept}>
          ${busy ? 'Joining…' : preview ? `Join as ${preview.person_name}` : 'Join the group'}</button>
        ${error && html`<p class="error" role="alert">${error}</p>`}
        ${footer}
      </div>
    </main>`;
  }

  return html`<main class="onboarding join" id="main">
    <${Brand}><p class="lead">${s.adding ? 'Join another group with the code from your invite.' : 'Almost there. Tell your family who you are.'}</p></${Brand}>
    <form class="join-form" onSubmit=${(e) => { e.preventDefault(); if (!homes) return lookUp(); run(() => backend.joinWithCode(code, name, home === 'new' ? null : home, homeName || `${firstName(name)}'s`)); }}>
      <label class="field"><span>Your name</span>
        <input value=${name} onInput=${(e) => setName(e.currentTarget.value)} autocomplete="given-name" required maxlength="60" /></label>
      ${!s.code && html`<label class="field"><span>Family code</span>
        <input value=${code} onInput=${(e) => { setCode(e.currentTarget.value.toUpperCase()); setHomes(null); }}
          autocapitalize="characters" autocomplete="off" required placeholder="From your invite link" /></label>`}
      ${homes && html`<fieldset class="field homes">
        <legend>Where do you live?</legend>
        ${homes.map((h) => html`<label class="radio-row"><input type="radio" name="home" checked=${home === h.id} onChange=${() => setHome(h.id)} />
          <span><strong>${h.name}</strong>${h.kids.length ? html`<small>with ${h.kids.join(', ')}</small>` : ''}</span></label>`)}
        <label class="radio-row"><input type="radio" name="home" checked=${home === 'new'} onChange=${() => setHome('new')} />
          <span><strong>A home of my own</strong></span></label>
        ${home === 'new' && html`<input class="inline-input" aria-label="Name of your home" value=${homeName} placeholder=${`${firstName(name) || 'My'}'s`}
          onInput=${(e) => setHomeName(e.currentTarget.value)} maxlength="60" />`}
      </fieldset>`}
      <button class="btn filled wide big" type="submit" disabled=${busy || !name.trim() || !code.trim()}>
        ${homes ? 'Join and play' : 'Next'}</button>
      ${error && html`<p class="error" role="alert">${error}</p>`}
    </form>
    ${!s.code && html`<div class="or-start">
      <span class="muted">No code?</span>
      <button class="btn outlined wide" onClick=${() => set({ starting: true })}><${Icon} name="add" /> Start a new group</button>
    </div>`}
    ${footer}
  </main>`;
}

const START_EMOJI = ['🏡', '❤️', '🎓', '🎉', '⚽️', '☕️', '🌻', '🎲'];

/** Starting a group of my own: what it's called and who I am in it. I'm its organizer. */
function StartGroup() {
  const s = useStore();
  const meta = s.user?.user_metadata || {};
  const [name, setName] = useState(s.me?.name || meta.given_name || firstName(meta.full_name || meta.name || ''));
  const [group, setGroup] = useState('');
  const [emoji, setEmoji] = useState('🏡');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const start = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await created(await backend.createGroup({ groupName: group, myName: name, emoji })); } catch (err) { setError(friendly(err)); setBusy(false); }
  };
  const back = () => set({ starting: false });
  return html`<main class="onboarding join" id="main">
    <${Brand}><p class="lead">Start a group for your family or friends. You'll get a link to invite them.</p></${Brand}>
    <form class="join-form" onSubmit=${start}>
      <label class="field"><span>Your name</span>
        <input value=${name} onInput=${(e) => setName(e.currentTarget.value)} autocomplete="given-name" required maxlength="60" /></label>
      <label class="field"><span>Group name</span>
        <input value=${group} onInput=${(e) => setGroup(e.currentTarget.value)} required maxlength="40" placeholder="The Millers, College Friends…" /></label>
      <fieldset class="field emoji-pick"><legend>Pick an emoji</legend>
        <div class="emoji-row">${START_EMOJI.map((x) => html`<button type="button" class=${`emoji-choice ${emoji === x ? 'on' : ''}`}
            aria-pressed=${emoji === x} aria-label=${x} onClick=${() => setEmoji(x)}>${x}</button>`)}</div>
      </fieldset>
      <button class="btn filled wide big" type="submit" disabled=${busy || !name.trim() || !group.trim()}>${busy ? 'Starting…' : 'Start the group'}</button>
      ${error && html`<p class="error" role="alert">${error}</p>`}
    </form>
    <button class="btn text" onClick=${back}>${s.adding ? 'Back' : 'I have a code from an invite'}</button>
    ${s.adding && html`<button class="btn text" onClick=${() => { back(); cancelJoin(); }}>Back to ${s.family?.name || 'my group'}</button>`}
  </main>`;
}

const inviteLink = (family) => `https://raymondborkowski.github.io/kin-chat/join.html?code=${encodeURIComponent(family?.join_code || '')}`;

/** Invite people: the group's link and code, to share or copy. Opens by itself right after starting a group. */
function InviteSheet() {
  const s = useStore();
  const [toastView, toast] = useToast();
  const f = s.family;
  if (!s.inviting || !f) return null;
  const link = inviteLink(f);
  const message = `Come play the daily puzzles with ${f.name} on Kin-Chat! ${link}`;
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: `Join ${f.name} on Kin-Chat`, text: message }); return; }
      await navigator.clipboard.writeText(message); toast('Invite copied. Paste it in a text or chat.');
    } catch { /* closed the share sheet */ }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { toast(link); } };
  return html`<${Sheet} open=${true} onClose=${() => set({ inviting: false })} title="Invite people" done="Done">
    <div class="invite-sheet">
      <span class="invite-emoji" aria-hidden="true">${groupEmoji(f)}</span>
      <h2 class="sheet-title">Invite people to ${f.name}</h2>
      <p class="muted">Anyone with the link can join: iPhone users get the app, everyone else plays right in their browser.</p>
      ${f.join_code ? html`<p class="invite-code" aria-label=${`Group code ${f.join_code.split('').join(' ')}`}>${f.join_code}</p>
        <button class="btn filled big wide" onClick=${share}><${Icon} name="share" size=${20} /> Share invite</button>
        <button class="btn outlined wide" onClick=${copy}>Copy link</button>`
        : html`<p class="muted">This group's code isn't available. Ask its organizer for an invite.</p>`}
    </div>
    ${toastView}
  </${Sheet}>`;
}

const SignedInAs = ({ onSignOut }) => html`<p class="fine-print">Signed in as ${state.user?.email || 'you'}.
  <button class="link" onClick=${onSignOut}>Use another account</button></p>`;

// ---------------------------------------------------------------------------------------------
// Today

function gameState(id) {
  const s = state;
  if (!s.puzzles[id]) return { status: 'missing', line: 'Not ready yet' };
  if (id === 'word') {
    const r = myWord();
    if (r) return { status: 'done', line: r.solved ? `Solved in ${r.guesses} · +${wordPoints(r)}` : 'Missed it · +0', points: wordPoints(r), grid: r.grid };
    const n = local.get(`word.${s.today}.${s.me.id}`, []).length;
    return n ? { status: 'midway', line: `${6 - n} ${6 - n === 1 ? 'guess' : 'guesses'} left` } : { status: 'fresh' };
  }
  const x = extra(id);
  if (x) {
    const r = myDaily(id);
    if (r) return { status: 'done', line: `${x.done(r, s.puzzles[id])} · +${r.score}`, points: r.score };
    return x.tile(s.puzzles[id]) || { status: 'fresh' };
  }
  if (id === 'groups') {
    const r = myDaily('groups');
    if (r) return { status: 'done', line: `${groupsSummary(r.detail).line} · +${r.score}`, points: r.score, grid: r.detail };
    const p = groupsProgress(s.puzzles.groups);
    if (!p.guesses.length) return { status: 'fresh' };
    return { status: 'midway', line: p.found.length ? `${p.found.length} of 4 groups` : `${4 - p.mistakes} mistake${4 - p.mistakes === 1 ? '' : 's'} left` };
  }
  const r = myDaily('closest');
  if (r) return { status: 'done', line: `Guessed ${closestFormat(Number(r.detail), s.puzzles.closest.question)} · +${r.score}`, points: r.score };
  return closestTyped() ? { status: 'midway', line: 'Answer typed, not locked' } : { status: 'fresh' };
}

/** Days in a row I've played at least one of the group's games. */
function myStreak() {
  const s = state;
  const on = gamesOn();
  const days = new Set([
    ...(on.includes('word') ? s.word.filter((r) => r.person_id === s.me.id).map((r) => r.day) : []),
    ...s.daily.filter((r) => r.person_id === s.me.id && on.includes(r.game)).map((r) => r.day),
  ]);
  let day = days.has(s.today) ? s.today : addDays(s.today, -1);
  let n = 0;
  while (days.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

/** Today's board across every game the group has on: points and games played, never grids or answers. */
function todayBoard() {
  const s = state;
  const on = gamesOn();
  const rows = new Map();
  const add = (id, points) => {
    const row = rows.get(id) || { id, points: 0, played: 0 };
    row.points += points; row.played++;
    rows.set(id, row);
  };
  if (on.includes('word')) for (const r of boardWord().filter((r) => r.day === s.today)) add(r.person_id, wordPoints(r));
  for (const r of boardDaily().filter((r) => r.day === s.today)) add(r.person_id, r.score || 0);
  const list = [...rows.values()].sort((a, b) => b.points - a.points || b.played - a.played || nameOf(a.id).localeCompare(nameOf(b.id)));
  list.forEach((r, i) => { const p = list[i - 1]; r.rank = p && p.points === r.points && p.played === r.played ? p.rank : i + 1; });
  return list;
}

/** The game to play next: anything half-done first, then the first not started, in the group's order. */
const nextGame = (plan) => plan.find((g) => g.state.status === 'midway') || plan.find((g) => g.state.status === 'fresh');

function ProgressRow({ plan }) {
  const done = plan.filter((g) => g.state.status === 'done').length;
  const points = plan.reduce((t, g) => t + (g.state.status === 'done' ? g.state.points || 0 : 0), 0);
  const streak = myStreak();
  return html`<section class="card progress-card" aria-label=${`${done} of ${plan.length} done today, ${points} points`}>
    <span class="progress-ring" style=${`--p:${plan.length ? done / plan.length : 0}`} aria-hidden="true"><span>${done}/${plan.length}</span></span>
    <span class="progress-text">
      <strong>${done === plan.length ? 'All done today!' : `${done} of ${plan.length} done today`}</strong>
      <span class="progress-meta">
        ${streak > 0 ? html`<span class="streak">🔥 ${streak} ${streak === 1 ? 'day' : 'days'} in a row</span>`
          : html`<span class=${points ? 'pts' : ''}>${points ? `⭐ ${points} ${points === 1 ? 'point' : 'points'} today` : 'Play one to start a streak'}</span>`}
      </span>
    </span>
    <${Countdown} label="New games in" seconds=${false} />
  </section>`;
}

function UpNext({ game, st }) {
  const number = state.puzzles[game.id]?.number;
  const midway = st.status === 'midway';
  return html`<section class=${`card up-next g-${game.id}`} aria-labelledby="up-next-title">
    <div class="up-next-head">
      <span class="game-icon big"><${GameIcon} game=${game} size=${game.emoji ? 34 : 30} /></span>
      <span>
        <span class="eyebrow up-next-eyebrow">${midway ? 'Pick up where you left off' : 'Up next'}</span>
        <h2 id="up-next-title">${game.title}${number != null && html` <small>No. ${number}</small>`}</h2>
      </span>
    </div>
    <p class="muted">${midway ? st.line : game.pitch}</p>
    <button class="btn filled big wide game-btn" onClick=${() => openGame(game.id)}>${midway ? 'Continue' : 'Play'}</button>
  </section>`;
}

function AllDone({ plan }) {
  const board = todayBoard();
  const mine = board.find((r) => r.id === state.me.id);
  const points = plan.reduce((t, g) => t + (g.state.points || 0), 0);
  const place = mine && board.length > 1 ? (mine.rank === 1 ? 'Top of the group today' : `${ordinal(mine.rank)} of ${board.length} in the group today`) : null;
  return html`<section class="card all-done" aria-labelledby="all-done-title">
    <span class="all-done-mark" aria-hidden="true"><${Icon} name="check" size=${36} /></span>
    <h2 id="all-done-title">All ${plan.length} done</h2>
    <p class="muted">${place ? `${place}. ` : ''}New puzzles at midnight.</p>
    <p class="all-done-points" aria-label=${`${points} points today`}>+${points}</p>
    <button class="btn outlined wide" onClick=${() => openTab('league')}>See the League</button>
  </section>`;
}

function GameRow({ game, st }) {
  const number = state.puzzles[game.id]?.number;
  const cta = { fresh: 'Play', midway: 'Continue', done: 'Results', missing: 'Soon' }[st.status];
  const line = st.status === 'done' ? st.line.replace(/ · \+\d+$/, '') : st.line || game.pitch;
  return html`<li class=${`game-row g-${game.id} ${st.status}`}>
    <button onClick=${() => st.status !== 'missing' && openGame(game.id)} disabled=${st.status === 'missing'}
        aria-label=${`${game.title}${number ? `, No. ${number}` : ''}. ${line}${st.status === 'done' ? `. ${st.points} points` : ''}. ${cta}`}>
      <span class="game-icon"><${GameIcon} game=${game} /></span>
      <span class="game-text"><strong>${game.title}</strong><span>${line}</span></span>
      ${st.status === 'done'
        ? html`<span class="row-points">+${st.points}<span class="done-mark"><${Icon} name="check" size=${20} /></span></span>`
        : html`<span class="cta">${cta}</span>`}
    </button>
  </li>`;
}

/** One person's game today, as the board shows it once I've played that game myself. */
function resultDetail(id, row) {
  const s = state;
  if (id === 'word') return html`<${MiniGrid} grid=${row.grid} size=${5} /><span class="guess">${row.solved ? `${row.guesses}/6` : 'X/6'}</span>`;
  if (id === 'groups') return html`<${MiniGrid} grid=${row.detail} kind="groups" size=${5} />`;
  if (id === 'closest') return html`<span class="detail-line">Guessed ${closestFormat(Number(row.detail), s.puzzles.closest?.question || { scoring: 'relative' })}</span>`;
  const x = extra(id);
  return x?.cell?.(row, s.puzzles[id]) || html`<span class="detail-line">${x?.done(row, s.puzzles[id]) || 'Finished'}</span>`;
}

/** Tapped open under someone's row: each of their games today. Covered until I've played that game. */
function PersonDay({ id }) {
  const s = state;
  const isMe = id === s.me.id;
  return html`<div class="person-day">
    ${groupGames().map((g) => {
      const row = g.id === 'word' ? leagueWord().find((r) => r.person_id === id && r.day === s.today)
        : leagueDaily().find((r) => r.person_id === id && r.day === s.today && r.game === g.id);
      const iPlayed = isMe || gameState(g.id).status === 'done';
      const points = row ? (g.id === 'word' ? wordPoints(row) : row.score) : null;
      const Line = row && iPlayed ? 'button' : 'div';
      return html`<${Line} class=${`person-game g-${g.id} ${Line === 'button' ? 'tappable' : ''}`} key=${g.id}
          onClick=${Line === 'button' ? () => openTheirGame(id, g.id, s.today) : null}
          aria-label=${Line === 'button' ? `See ${isMe ? 'your' : `${nameOf(id)}'s`} ${g.title}` : null}>
        <span class="game-icon tiny"><${GameIcon} game=${g} size=${14} /></span>
        <span class="person-game-name">${g.short || g.title}</span>
        <span class="person-game-detail">${!row ? html`<span class="muted small">Not yet</span>`
          : iPlayed ? resultDetail(g.id, row) : html`<span class="muted small">🙈 Play it to see</span>`}</span>
        ${row && iPlayed && html`<span class="person-game-points">+${points}</span>`}
        ${Line === 'button' && html`<span class="go" aria-hidden="true">›</span>`}
      </${Line}>`;
    })}
    ${!isMe && html`<button class="btn text vs-link" onClick=${() => openPerson(id)}>You vs ${nameOf(id)} ›</button>`}
  </div>`;
}

function GroupTodayBoard() {
  const s = useStore();
  const [open, setOpen] = useState(null);
  const board = todayBoard();
  const games = groupGames().length;
  // Anyone with a result today has played, even a game whose scores I can't see yet.
  const played = new Set([...board.map((r) => r.id), ...[...leagueWord(), ...leagueDaily()].filter((r) => r.day === s.today).map((r) => r.person_id)]);
  const others = [...played].filter((id) => id !== s.me.id && person(id));
  const locked = groupGames().filter((g) => !finishedToday(g.id)
    && (g.id === 'word' ? leagueWord() : leagueDaily().filter((r) => r.game === g.id)).some((r) => r.day === s.today && r.person_id !== s.me.id));
  const since = addDays(s.today, -14);
  const recent = new Set([...boardWord(), ...boardDaily()].filter((r) => r.day >= since && r.day < s.today).map((r) => r.person_id));
  const waiting = [...recent].filter((id) => !played.has(id) && id !== s.me.id && person(id));
  const medal = (rank) => ['🥇', '🥈', '🥉'][rank - 1];
  return html`<section class="card group-board" aria-labelledby="group-board-title">
    <div class="card-head">
      <h2 id="group-board-title" class="card-title">The group today</h2>
      <button class="btn text" onClick=${() => openTab('league')}>League</button>
    </div>
    ${!board.length && html`<p class="muted">${locked.length ? 'Finish a game to see how everyone did on it.' : "Nobody's played yet today. Be the first."}</p>
      ${others.length > 0 && html`<p class="played-who"><span class="avatar-row">${others.slice(0, 4).map((id) => html`<${Avatar} person=${person(id)} size=${28} key=${id} />`)}</span>
        ${others.slice(0, 3).map(nameOf).join(', ')}${others.length > 3 ? ` and ${others.length - 3} more` : ''} ${others.length === 1 ? 'has' : 'have'} played</p>`}`}
    <ol class="list">
      ${board.map((r) => html`<li class=${`board-entry ${r.id === s.me.id ? 'me' : ''}`} key=${r.id}>
        <button class="list-row board-toggle" aria-expanded=${open === r.id} onClick=${() => setOpen(open === r.id ? null : r.id)}>
          <span class="rank" aria-label=${`Rank ${r.rank}`}>${medal(r.rank) || r.rank}</span>
          <span class="avatar-wrap"><${Avatar} person=${person(r.id)} size=${38} />${r.rank === 1 && r.points > 0 && html`<span class="crown" aria-hidden="true">👑</span>`}</span>
          <span class="list-text"><strong>${nameOf(r.id)}</strong><small>${r.played} of ${games} ${games === 1 ? 'game' : 'games'}</small></span>
          <span class="list-trailing big-points">${r.points}<small>${r.points === 1 ? 'pt' : 'pts'}</small></span>
          <span class=${`chev ${open === r.id ? 'up' : ''}`} aria-hidden="true"><${Icon} name="expand" size=${20} /></span>
        </button>
        ${open === r.id && html`<${PersonDay} id=${r.id} />`}
      </li>`)}
    </ol>
    ${waiting.length > 0 && html`<p class="muted small still-to-play">Still to play: ${waiting.slice(0, 3).map(nameOf).join(', ')}${waiting.length > 3 ? ` and ${waiting.length - 3} more` : ''}</p>`}
    ${board.length > 0 && html`<p class="fine-print">Tap someone to see their games.${locked.length ? ` Scores from ${locked.map((g) => g.title).join(', ')} show once you've finished ${locked.length === 1 ? 'it' : 'them'}.` : ''}</p>`}
  </section>`;
}

function Today() {
  const s = useStore();
  const [picking, setPicking] = useState(false);
  const date = dayDate(s.today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const plan = groupGames().map((g) => ({ game: g, state: gameState(g.id) }));
  const next = nextGame(plan);
  const rest = plan.filter((g) => g !== next);
  return html`<main class="tab-page" id="main">
    <header class="page-head">
      <button class="group-chip" aria-haspopup="dialog" aria-label=${`${s.family?.name}. Switch group`} onClick=${() => setPicking(true)}>
        <span aria-hidden="true">${groupEmoji(s.family)}</span><span class="group-chip-name">${s.family?.name || 'Your group'}</span>
        <${Icon} name="expand" size=${20} />
      </button>
      <button class="icon-btn invite-btn" aria-label=${`Invite people to ${s.family?.name || 'this group'}`} onClick=${() => set({ inviting: true })}>
        <${Icon} name="group" size=${22} /></button>
      <h1>Today</h1>
      <p class="muted">${date}</p>
    </header>
    <${InstallOffer} />
    <${ProgressRow} plan=${plan} />
    ${next ? html`<${UpNext} game=${next.game} st=${next.state} key=${next.game.id} />` : plan.length > 0 && html`<${AllDone} plan=${plan} />`}
    <${AlertsNudge} played=${plan.some((g) => g.state.status === 'done')} />
    ${rest.length > 0 && html`<section aria-labelledby="games-title">
      <h2 id="games-title" class="section-title">${next ? 'Also today' : "Today's games"}</h2>
      <ul class="game-rows card flush">${rest.map((g) => html`<${GameRow} game=${g.game} st=${g.state} key=${g.game.id} />`)}</ul>
    </section>`}
    <${GroupTodayBoard} />
    <${GroupPicker} open=${picking} onClose=${() => setPicking(false)} />
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// Groups: the picker sheet and group settings

const gamesLabel = (family) => GAMES.filter((g) => (family.games || []).includes(g.id)).map((g) => g.title).join(' · ');

function GroupPicker({ open, onClose }) {
  const s = useStore();
  const pick = (id) => { onClose(); switchGroup(id); };
  const then = (go) => () => { onClose(); go(); };
  return html`<${Sheet} open=${open} onClose=${onClose} title="Your groups" done=${null}>
    <h2 class="sheet-title">Your groups</h2>
    <ul class="group-list">
      ${s.groups.map(({ family }) => {
        const active = family.id === s.family?.id;
        return html`<li key=${family.id}>
          <button class=${`group-row ${active ? 'active' : ''}`} aria-current=${active ? 'true' : null} onClick=${() => pick(family.id)}>
            <span class="avatar" style="--size:44px" aria-hidden="true">${groupEmoji(family)}</span>
            <span class="list-text"><strong>${family.name}</strong><small>${gamesLabel(family)}</small></span>
            ${active && html`<span class="group-check"><${Icon} name="check" label="Current group" /></span>`}
          </button>
        </li>`;
      })}
    </ul>
    <div class="menu-list">
      <button class="menu-row" onClick=${then(() => set({ inviting: true }))}>
        <${Icon} name="share" /><span>Invite people to ${s.family?.name || 'this group'}</span></button>
      <button class="menu-row" onClick=${then(() => set({ phase: 'join', adding: true, starting: true }))}>
        <${Icon} name="add" /><span>Start a new group</span></button>
      <button class="menu-row" onClick=${then(() => set({ phase: 'join', adding: true }))}>
        <${Icon} name="group" /><span>Join another group with a code</span></button>
      <button class="menu-row" onClick=${then(openSettings)}>
        <${Icon} name="settings" /><span>Group settings</span></button>
    </div>
  </${Sheet}>`;
}

const EMOJI = ['👪', '🏡', '🎓', '⚽️', '🌻', '🎲', '☕️', '🎉'];

function GroupSettings() {
  const s = useStore();
  const f = s.family;
  const organizer = isOrganizer();
  const [name, setName] = useState(f.name);
  const [emoji, setEmoji] = useState(f.emoji || '');
  const [games, setGames] = useState(gamesOn());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [toastView, toast] = useToast();
  const only = s.groups.length < 2;
  const changed = name.trim() !== f.name || emoji.trim() !== (f.emoji || '') || games.join() !== gamesOn().join();
  const toggle = (id) => setGames(GAMES.map((g) => g.id).filter((g) => (g === id) !== games.includes(g)));
  const organizerName = person(f.organizer_id) && firstName(person(f.organizer_id).name);

  const attempt = async (work) => {
    setBusy(true); setError(null);
    try { await work(); } catch (e) { setError(friendly(e)); }
    setBusy(false);
  };
  const save = () => attempt(async () => {
    await backend.updateGroup(f.id, { name: name.trim(), emoji: emoji.trim(), games });
    await reloadGroups();
    toast('Saved');
  });
  const leave = () => attempt(async () => {
    await backend.leaveGroup(f.id);
    closeGame();
    await reloadGroups(null);
  });

  return html`<div class="game settings-page">
    <header class="game-bar">
      <button class="icon-btn" onClick=${closeGame} aria-label="Back"><${Icon} name="back" /></button>
      <div class="game-bar-title"><h1>Group settings</h1><p>${groupEmoji(f)} ${f.name}</p></div>
      <span class="icon-btn-spacer"></span>
    </header>
    <main class="settings-body" id="main">
      <section class="card" aria-labelledby="group-title">
        <h2 id="group-title" class="card-title">Name and emoji</h2>
        ${!organizer && html`<p class="muted small note">Only the group's organizer${organizerName ? `, ${organizerName},` : ''} can change these.</p>`}
        <div class="group-identity">
          <label class="field emoji-field"><span>Emoji</span>
            <input value=${emoji} onInput=${(e) => setEmoji(e.currentTarget.value)} maxlength="16" disabled=${!organizer} /></label>
          <label class="field"><span>Name</span>
            <input value=${name} onInput=${(e) => setName(e.currentTarget.value)} maxlength="60" required disabled=${!organizer} /></label>
        </div>
        ${organizer && html`<div class="emoji-choices" role="group" aria-label="Pick an emoji">
          ${EMOJI.map((e) => html`<button class=${`emoji-choice ${e === emoji ? 'on' : ''}`} aria-pressed=${e === emoji} onClick=${() => setEmoji(e)}>${e}</button>`)}
        </div>`}
      </section>
      <section class="card" aria-labelledby="games-title">
        <h2 id="games-title" class="card-title">Daily games</h2>
        <p class="muted small note">A game that's off leaves this group's Today and League. Keep at least one on.</p>
        <div class="game-toggles">
          ${GAMES.map((g) => {
            const on = games.includes(g.id);
            return html`<label class=${`switch-row g-${g.id}`} key=${g.id}>
              <span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span>
              <span><strong>${g.title}</strong><small>${g.pitch}</small></span>
              <input type="checkbox" role="switch" class="switch" checked=${on} onChange=${() => toggle(g.id)}
                disabled=${!organizer || (on && games.length === 1)} />
            </label>`;
          })}
        </div>
      </section>
      ${organizer && html`<button class="btn filled wide" disabled=${busy || !changed || !name.trim()} onClick=${save}>Save changes</button>`}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <section class="card" aria-labelledby="leave-title">
        <h2 id="leave-title" class="card-title">Leave group</h2>
        <p class="muted small">${only
          ? "This is your only group, so you can't leave it. To leave Kin-Chat altogether, delete your account in the app."
          : "You'll leave its league, and your results there go with you. You can join again with the group's code."}</p>
        <button class="btn outlined danger-outline" disabled=${only || busy} onClick=${() => setLeaving(true)}>
          <${Icon} name="logout" size=${18} /> Leave ${f.name}</button>
        ${leaving && html`<div class="confirm" role="alertdialog" aria-labelledby="leave-confirm-title">
          <h3 id="leave-confirm-title">Leave ${f.name}?</h3>
          <div class="button-row start">
            <button class="btn filled danger" disabled=${busy} onClick=${leave}>Leave group</button>
            <button class="btn text" onClick=${() => setLeaving(false)}>Cancel</button>
          </div>
        </div>`}
      </section>
    </main>
    ${toastView}
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// League

function League() {
  const s = useStore();
  const rows = standings(boardWord(), boardDaily(), s.today);
  const start = weekStart(s.today);
  const fmt = (k) => dayDate(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const perGame = groupGames().map((g) => {
    const list = g.id === 'word'
      ? boardWord().filter((r) => r.day === s.today).map((r) => ({ id: r.person_id, points: wordPoints(r) }))
      : boardDaily().filter((r) => r.day === s.today && r.game === g.id).map((r) => ({ id: r.person_id, points: r.score }));
    return { ...g, list: list.sort((a, b) => b.points - a.points || nameOf(a.id).localeCompare(nameOf(b.id))) };
  });
  const medal = (rank) => ['🥇', '🥈', '🥉'][rank - 1];
  return html`<main class="tab-page" id="main">
    <header class="page-head">
      <p class="eyebrow">${groupEmoji(s.family)} ${s.family?.name} · ${fmt(start)} – ${fmt(addDays(start, 6))}</p>
      <h1>League</h1>
      <p class="muted">Every game counts, up to 6 points each a day. A new week starts Monday.</p>
    </header>
    <section class="card standings" aria-labelledby="week-title">
      <h2 id="week-title" class="card-title">This week</h2>
      ${!rows.length && html`<p class="muted">No games yet this week. Play one to get on the board.</p>`}
      <ol class="list">
        ${rows.map((r) => html`<li class=${`list-row tappable ${r.person_id === s.me.id ? 'me' : ''}`} key=${r.person_id}
            role="button" tabindex="0" onClick=${() => openPerson(r.person_id)} onKeyDown=${(e) => e.key === 'Enter' && openPerson(r.person_id)}>
          <span class="rank" aria-label=${`Rank ${r.rank}`}>${rows.length > 1 && medal(r.rank) && r.rank < rows.length ? medal(r.rank) : r.rank}</span>
          <${Avatar} person=${person(r.person_id)} size=${36} />
          <span class="list-text"><strong>${nameOf(r.person_id)}</strong><small>${r.played} ${r.played === 1 ? 'game' : 'games'}</small></span>
          <span class="list-trailing big-points">${r.points}<small>pts</small></span>
        </li>`)}
      </ol>
      <${LeagueShare} rows=${rows} />
    </section>
    <h2 class="section-title">Today</h2>
    <div class="per-game">
      ${perGame.map((g) => html`<section class=${`card mini-league g-${g.id}`} aria-label=${`${g.title} today`}>
        <h3><span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span>${g.title}</h3>
        ${!finishedToday(g.id) ? html`<p class="muted small">🙈 Finish today's ${g.title} to see the board.</p>`
          : g.list.length ? html`<ul class="list compact">${g.list.map((e) => html`<li class=${`list-row tappable ${e.id === s.me.id ? 'me' : ''}`}
            role="button" tabindex="0" onClick=${() => canSee(g.id, e.id, s.today) && openTheirGame(e.id, g.id, s.today)}>
            <${Avatar} person=${person(e.id)} size=${28} /><span class="list-text"><strong>${nameOf(e.id)}</strong></span>
            <span class="list-trailing">+${e.points}</span></li>`)}</ul>`
          : html`<p class="muted small">Nobody yet</p>`}
      </section>`)}
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// Someone's game, and a person's page

/** Today's games show once I've played them; past days and my own are always open. */
const canSee = (game, personId, day) => personId === state.me.id || day < state.today || gameState(game).status === 'done';

const resultRow = (personId, game, day) => (game === 'word'
  ? [...state.word, ...(state.myWords || [])].find((r) => r.person_id === personId && r.day === day)
  : state.daily.find((r) => r.person_id === personId && r.day === day && r.game === game));

const pointsOf = (game, row) => (game === 'word' ? wordPoints(row) : row.score || 0);
const gameInfo = (id) => GAMES.find((g) => g.id === id);

const puzzleCache = new Map();
function usePuzzles(day) {
  const [puzzles, setPuzzles] = useState(() => (day === state.today ? state.puzzles : puzzleCache.get(day)));
  useEffect(() => {
    if (day === state.today) { setPuzzles(state.puzzles); return; }
    if (puzzleCache.has(day)) { setPuzzles(puzzleCache.get(day)); return; }
    backend.puzzles(day).then((p) => { puzzleCache.set(day, p); setPuzzles(p); }).catch(() => setPuzzles({}));
  }, [day]);
  return puzzles;
}

function PlayBlock({ personId, game, day, puzzles }) {
  const row = resultRow(personId, game, day);
  const isMe = personId === state.me.id;
  const Play = PLAYS[game];
  return html`<section class="play-block" aria-label=${`${isMe ? 'Your' : `${nameOf(personId)}'s`} game`}>
    <header class="play-head">
      <${Avatar} person=${person(personId)} size=${32} />
      <strong>${isMe ? 'You' : nameOf(personId)}</strong>
      ${row && html`<span class="points-pill">+${pointsOf(game, row)}</span>`}
    </header>
    ${row ? html`<${Play} row=${row} play=${playOf(row)} puzzle=${puzzles?.[game]} mine=${isMe} />`
      : html`<p class="muted small">${isMe ? "You didn't play this one." : "Didn't play this one."}</p>`}
  </section>`;
}

/** Their game, and mine beside it when I played it too: the head-to-head for one game. */
function TheirGameSheet() {
  const s = useStore();
  const t = s.theirGame;
  const puzzles = usePuzzles(t?.day || s.today);
  if (!t) return null;
  const g = gameInfo(t.game);
  const isMe = t.personId === s.me.id;
  const visible = canSee(t.game, t.personId, t.day);
  const when = t.day === s.today ? 'Today' : dayDate(t.day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const showMine = !isMe && resultRow(s.me.id, t.game, t.day);
  return html`<${Sheet} open=${true} onClose=${closeTheirGame} title=${`${g?.title}`} done="Done">
    <div class=${`their-game g-${t.game}`}>
      <div class="their-game-title">
        <span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span>
        <span><strong>${g?.title}</strong>${puzzles?.[t.game]?.number != null && html` <small>No. ${puzzles[t.game].number}</small>`}<br /><small class="muted">${when}</small></span>
      </div>
      ${!visible ? html`<p class="muted">Play today's ${g?.title} first. Then you'll see how ${nameOf(t.personId)} did.</p>
          <button class="btn filled wide" onClick=${() => { closeTheirGame(); openGame(t.game); }}>Play ${g?.title}</button>`
        : html`<${PlayBlock} personId=${t.personId} game=${t.game} day=${t.day} puzzles=${puzzles} />
          ${showMine && html`<${PlayBlock} personId=${s.me.id} game=${t.game} day=${t.day} puzzles=${puzzles} />`}`}
    </div>
  </${Sheet}>`;
}

/** You vs them: the last two weeks, a row per day, each game tappable to see both games. */
function PersonSheet() {
  const s = useStore();
  const id = s.personPage;
  if (!id) return null;
  const isMe = id === s.me.id;
  const on = gamesOn();
  const days = Array.from({ length: 14 }, (_, i) => addDays(s.today, -i));
  const rows = days.map((day) => ({
    day,
    games: on.map((game) => ({ game, theirs: resultRow(id, game, day), mine: resultRow(s.me.id, game, day) }))
      .filter((x) => x.theirs || x.mine),
  })).filter((d) => d.games.length);
  let won = 0, lost = 0;
  for (const d of rows) for (const x of d.games) {
    if (!x.theirs || !x.mine || isMe) continue;
    const a = pointsOf(x.game, x.mine), b = pointsOf(x.game, x.theirs);
    if (a > b) won++; else if (b > a) lost++;
  }
  const label = (day) => (day === s.today ? 'Today' : dayDate(day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }));
  return html`<${Sheet} open=${true} onClose=${closePerson} title=${isMe ? 'Your games' : `You vs ${nameOf(id)}`} done="Done">
    <div class="person-page">
      <header class="person-head">
        <${Avatar} person=${person(id)} size=${56} />
        <h2 class="sheet-title">${isMe ? 'Your games' : `You vs ${nameOf(id)}`}</h2>
        ${!isMe && html`<p class="vs-record"><span><strong>${won}</strong> – <strong>${lost}</strong></span><small>games won, last two weeks</small></p>`}
      </header>
      ${!rows.length && html`<p class="muted">No games in the last two weeks.</p>`}
      ${rows.map((d, i) => html`<section class="vs-day" key=${d.day}>
        <h3><span>${label(d.day)}</span>${i === 0 && !isMe && html`<span class="vs-cols" aria-hidden="true"><span>You</span><span>${nameOf(id)}</span><span></span></span>`}</h3>
        <ul class="vs-games">
          ${d.games.map((x) => {
            const g = gameInfo(x.game);
            const open = x.theirs && canSee(x.game, id, d.day);
            const a = x.mine && pointsOf(x.game, x.mine), b = x.theirs && pointsOf(x.game, x.theirs);
            return html`<li key=${x.game}>
              <button class=${`vs-game g-${x.game}`} disabled=${!open} onClick=${() => openTheirGame(id, x.game, d.day)}
                  aria-label=${`${g?.title}: ${isMe ? '' : `you ${x.mine ? a : 'didn\'t play'}, ${nameOf(id)} `}${x.theirs ? b : 'didn\'t play'}${open ? '' : '. Play it to see'}`}>
                <span class="game-icon tiny"><${GameIcon} game=${g} size=${14} /></span>
                <span class="vs-name">${g?.short || g?.title}</span>
                ${!isMe && html`<span class=${`vs-pts ${x.mine && (!x.theirs || a > b) ? 'win' : ''}`}>${x.mine ? a : '–'}</span>`}
                <span class=${`vs-pts ${x.theirs && (isMe || !x.mine || b > a) ? 'win' : ''}`}>${x.theirs ? b : '–'}</span>
                <span class="go" aria-hidden="true">${open ? '›' : '🙈'}</span>
              </button>
            </li>`;
          })}
        </ul>
      </section>`)}
      ${!isMe && rows.length > 0 && html`<p class="fine-print">Left is you, right is ${nameOf(id)}. Tap a game to see both games.</p>`}
    </div>
  </${Sheet}>`;
}

// ---------------------------------------------------------------------------------------------
// Me

function Me() {
  const s = useStore();
  const [confirming, setConfirming] = useState(false);
  const stats = wordStats(s.myWords, s.today);
  const week = standings(s.word, s.daily, s.today).find((r) => r.person_id === s.me.id);
  const maxDist = Math.max(1, ...stats.dist);
  const signOut = async () => {
    await forgetAlerts();
    await backend.signOut();
    location.href = location.pathname + (isDemo ? '?demo=1' : '');
  };
  return html`<main class="tab-page" id="main">
    <header class="me-head">
      <${Avatar} person=${s.me} size=${72} />
      <div><h1>${s.me.name}</h1><p class="muted">${s.family?.name || ''}</p></div>
    </header>
    <section class="stat-tiles" aria-label="This week">
      <div class="stat"><strong>${week?.points || 0}</strong><span>points this week</span></div>
      <div class="stat"><strong>${week?.played || 0}</strong><span>games this week</span></div>
    </section>
    <section class="card" aria-labelledby="word-stats-title">
      <h2 id="word-stats-title" class="card-title">Daily Word</h2>
      <div class="stat-row">
        <div><strong>${stats.played}</strong><span>Played</span></div>
        <div><strong>${stats.winRate}</strong><span>Win %</span></div>
        <div><strong>${stats.current}</strong><span>Streak</span></div>
        <div><strong>${stats.max}</strong><span>Best</span></div>
      </div>
      <h3 class="sub-title">Guesses</h3>
      <ol class="distribution">
        ${stats.dist.map((n, i) => html`<li><span>${i + 1}</span>
          <span class=${`bar ${n ? '' : 'zero'}`} style=${`--w:${Math.max(8, (n / maxDist) * 100)}%`}><span>${n}</span></span></li>`)}
      </ol>
    </section>
    <${InstallCard} />
    <${AlertsCard} />
    <${BlockedPeople} />
    <section class="card account" aria-labelledby="account-title">
      <h2 id="account-title" class="card-title">Account</h2>
      <p class="muted">${isDemo ? 'Demo family, on this device only.' : `Signed in with Google as ${s.user?.email || 'you'}.`}</p>
      <p class="muted small">Your results are saved to your family, so you can sign in on any phone and pick up where you left off.
        Games you've started but not finished stay on this device.</p>
      <button class="btn outlined" onClick=${() => setConfirming(true)}><${Icon} name="logout" size=${18} /> Sign out</button>
      ${confirming && html`<div class="confirm" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text">
        <h3 id="confirm-title">Sign out of Kin-Chat?</h3>
        <p id="confirm-text" class="muted small">You'll need to continue with the same Google account to get back into your family.
          Anything not yet saved on this device (an unfinished game) is only here.</p>
        <div class="button-row start">
          <button class="btn filled danger" onClick=${signOut}>Sign out</button>
          <button class="btn text" onClick=${() => setConfirming(false)}>Cancel</button>
        </div>
      </div>`}
    </section>
    <p class="fine-print center">Kin-Chat for the web · <a href="../privacy.html">Privacy</a> · <a href="../terms.html">Terms</a></p>
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// Shell

const TABS = [
  { id: 'today', label: 'Today', icon: 'home' },
  { id: 'chat', label: 'Chat', Glyph: ChatTabIcon, a11y: chatTabLabel },
  { id: 'league', label: 'League', icon: 'trophy' },
  { id: 'me', label: 'Me', icon: 'person' },
];

function NavBar() {
  const s = useStore();
  return html`<nav class="nav-bar" aria-label="Main">
    ${TABS.map((t) => html`<button class=${`nav-item ${s.tab === t.id ? 'active' : ''}`} aria-current=${s.tab === t.id ? 'page' : null}
        aria-label=${t.a11y ? t.a11y() : null} onClick=${() => openTab(t.id)}>
      <span class="nav-indicator">${t.Glyph ? html`<${t.Glyph} />` : html`<${Icon} name=${t.icon} />`}</span><span class="nav-label">${t.label}</span>
    </button>`)}
  </nav>`;
}

function App() {
  const s = useStore();
  useChatSync();
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') { refresh(); flushUnsaved(); } };
    document.addEventListener('visibilitychange', again);
    addEventListener('focus', again);
    addEventListener('online', again);
    return () => { document.removeEventListener('visibilitychange', again); removeEventListener('focus', again); removeEventListener('online', again); };
  }, []);
  useEffect(() => { if (s.phase === 'ready') followPendingLink(); }, [s.phase]);

  if (s.phase === 'loading') return html`<div class="splash" aria-busy="true"><img src="icons/icon-192.png" alt="Kin-Chat" width="72" height="72" /><span class="spinner" aria-hidden="true"></span></div>`;
  if (s.phase === 'signin') return html`<${SignIn} />`;
  if (s.phase === 'join') return html`<${Join} />`;
  if (s.phase === 'error') return html`<main class="onboarding" id="main"><${Brand}><p class="error" role="alert">${s.error}</p></${Brand}>
    <button class="btn filled" onClick=${() => { set({ phase: 'loading' }); boot(); }}>Try again</button></main>`;

  if (s.game === 'settings') return html`<${GroupSettings} key=${s.family.id} />`;
  const games = { word: WordGame, groups: GroupsGame, closest: ClosestGame, ...Object.fromEntries(EXTRA_GAMES.map((x) => [x.id, x.Game])) };
  // Someone's game and a person's page open over a game's results too.
  if (s.game && s.puzzles[s.game]) return html`<${games[s.game]} key=${s.game + s.today} /><${PersonSheet} /><${TheirGameSheet} />`;
  const Page = { today: Today, chat: Chat, league: League, me: Me }[s.tab];
  return html`<div class="shell">${isDemo && html`<p class="demo-banner">Demo family · nothing here is saved to Kin-Chat</p>`}<${Page} /><${NavBar} />
    <${PersonSheet} /><${TheirGameSheet} /><${InviteSheet} /></div>`;
}

render(html`<${App} />`, document.getElementById('app'));
boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
