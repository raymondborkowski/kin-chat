// Kin-Chat's daily games on the web: sign in, join a group, then Today, League and Me (and switch groups).
import { html, render, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import {
  wordPoints, wordStats, standings, groupsSummary, closestFormat, firstName, dayDate, weekStart, addDays, weekday, msToMidnight,
} from './core.js';
import {
  state, set, useStore, boot, refresh, flushUnsaved, joined, cancelJoin, switchGroup, reloadGroups, backend, isDemo, local,
  person, nameOf, onLeaderboards, leagueWord, leagueDaily, myWord, myDaily, openGame, closeGame, openTab, openSettings, gamesOn, isOrganizer,
  openTheirGame, closeTheirGame, openPerson, closePerson, openPersonDay, closePersonDay, playOf, boardWord, boardDaily, finishedToday, created,
  voters, addSolo, removeSolo, openSuggestions, declinedUntil, suggestGame, voteGame, withdrawSuggestion, swapGame, openMoreGames,
} from './state.js';
import { friendly } from './backend.js';
import { APPLE_WEB } from './config.js';
import { Icon, GoogleLogo, Avatar, Sheet, useToast, useNow, tintFor } from './ui.js';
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
 * the moment they're most likely to want it. Closing it leaves a small row on Today.
 */
function InstallSheet({ open, onClose, kind }) {
  const [steps, setSteps] = useState(false);
  const showSteps = steps || kind !== 'prompt';
  return html`<${Sheet} open=${open} onClose=${onClose} title="Add Kin-Chat to your Home Screen" done=${null}>
    <div class="install-sheet">
      <img src="icons/icon-192.png" width="60" height="60" alt="" class="install-app-icon" />
      <h2 class="sheet-title">Put Kin-Chat on your Home Screen</h2>
      <p class="muted">Today's puzzles in one tap, full screen, like any other app. No app store needed.</p>
      ${showSteps
        ? html`<${InstallSteps} kind=${kind === 'prompt' ? 'menu' : kind} /><button class="btn filled big wide" onClick=${onClose}>Done</button>`
        : html`<button class="btn filled big wide" onClick=${async () => { if (await install()) onClose(); else setSteps(true); }}>
            Add to Home Screen</button>`}
      <button class="btn text" onClick=${onClose}>Not now</button>
    </div>
  </${Sheet}>`;
}

/** A small row on Today until it's installed or closed. */
function InstallBanner({ onSteps }) {
  const s = useStore();
  const [hidden, setHidden] = useState(() => local.get('install.dismissed', false));
  const kind = installKind(s);
  if (!kind || hidden) return null;
  return html`<section class="install-banner" aria-label="Add Kin-Chat to your Home Screen">
    <img src="icons/icon-192.png" width="36" height="36" alt="" />
    <span class="install-banner-text"><strong>Add to Home Screen</strong><small>One tap, like an app</small></span>
    <button class="btn filled" onClick=${() => (kind === 'prompt' ? startInstall(onSteps) : onSteps())}>Add</button>
    <button class="icon-btn" aria-label="Not now" onClick=${() => { local.set('install.dismissed', true); setHidden(true); }}><${Icon} name="xmark" size=${16} /></button>
  </section>`;
}

/** On Me, a row in Settings until it's installed. */
function InstallRow() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const kind = installKind(s);
  if (!kind) return null;
  return html`<button class="ios-row" onClick=${() => (kind === 'prompt' ? startInstall(() => setOpen(true)) : setOpen(true))}>
      <span class="sq-icon" style="--tint:#34C759"><${Icon} name="install" /></span>
      <span class="row-label">Add to Home Screen</span><span class="chevron"><${Icon} name="chevronRight" size=${14} /></span>
    </button>
    <${InstallSheet} open=${open} onClose=${() => setOpen(false)} kind=${kind} />`;
}

/** Today's install offer: the sheet once, by itself, then the small row. */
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
/** Each game's mark, as the iPhone's SF Symbols. */
const SYMBOL = {
  word: 'textbox', groups: 'squares', closest: 'scope', order: 'listNumber', emoji: 'smile', ladder: 'stairs',
  truths: 'seal', scramble: 'shuffle', rare: 'diamond', twelve: 'twelve', hotcold: 'globe', zoom: 'zoomIn',
};
/** A game's symbol, or the emoji an unknown game brings. */
const GameIcon = ({ game, size = 20 }) => (SYMBOL[game.id]
  ? html`<${Icon} name=${SYMBOL[game.id]} size=${size} />`
  : html`<span class="emoji-icon" aria-hidden="true" style=${`font-size:${size}px`}>${game.emoji}</span>`);
/** The game's rounded square: a white symbol on its color, or the color's wash once I've finished it. */
const GameMark = ({ game, done, size }) => html`<span class=${`game-icon g-${game.id} ${size || ''} ${done ? 'done' : ''}`} aria-hidden="true">
  <${GameIcon} game=${game} /></span>`;
/** The games this group has on, in their usual order. */
const groupGames = () => GAMES.filter((g) => gamesOn().includes(g.id));
const groupEmoji = (family) => family?.emoji || '👪';
/** A group's mark: its emoji, or its first letter. */
const groupMark = (family) => family?.emoji || (family?.name || '?').trim().charAt(0).toUpperCase();

function SignIn() {
  const s = useStore();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(s.error);
  useEffect(() => { if (s.invite) backend.invitePreview(s.invite).then(setPreview).catch(() => {}); }, []);
  const go = async (provider) => {
    setBusy(provider); setError(null);
    const query = s.invite ? `?invite=${encodeURIComponent(s.invite)}` : s.code ? `?code=${encodeURIComponent(s.code)}` : '';
    const full = query + (isDemo ? `${query ? '&' : '?'}demo=1` : '');
    try { await (provider === 'apple' ? backend.signInWithApple(full) : backend.signInWithGoogle(full)); } catch (e) { setError(friendly(e)); setBusy(false); }
  };
  const methods = signInChoices();
  return html`<main class="onboarding" id="main">
    <${Brand}>
      ${preview
        ? html`<p class="lead">Hi ${preview.person_name}! ${preview.inviter_name || 'Your family'} invited you to play with ${preview.family_name}.</p>`
        : html`<p class="lead">${s.code ? "You're invited to your group's daily puzzles." : 'Three little puzzles a day, with your people.'}</p>`}
    </${Brand}>
    <ul class="game-preview" aria-label="Today's games">
      ${BASE_GAMES.map((g) => html`<li class=${`g-${g.id}`}><${GameMark} game=${g} />
        <strong>${g.title}</strong><small>${g.pitch}</small></li>`)}
    </ul>
    <div class="signin-actions">
      ${methods.map((m) => html`<${SignInButton} provider=${m} busy=${busy === m} disabled=${!!busy} onClick=${() => go(m)} />`)}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <p class="fine-print">${methods.length > 1 ? 'Apple or Google' : 'Google'} only signs you in, so you can pick up on any phone. In your group you're the name you choose.
        ${' '}<a href="../privacy.html">Privacy</a></p>
    </div>
  </main>`;
}

/** Apple devices get Sign in with Apple first, then Google; Android gets Google; anything else gets both. */
const onAndroid = () => /Android/i.test(navigator.userAgent);
const onApple = () => /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
function signInChoices() {
  if (!APPLE_WEB || onAndroid()) return ['google'];
  return onApple() ? ['apple', 'google'] : ['google', 'apple'];
}

const AppleLogo = () => html`<svg viewBox="0 0 17 20" width="17" height="20" aria-hidden="true"><path fill="currentColor"
  d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1 7.4c-1.9 3.3-.5 8.2 1.4 10.9.9 1.3 2 2.8 3.4 2.7 1.4-.1 1.9-.9 3.5-.9s2.1.9 3.5.9c1.5 0 2.4-1.3 3.3-2.7 1-1.5 1.5-3 1.5-3.1-.1 0-2.9-1.1-3-4.6zM11.4 2.9c.8-.9 1.3-2.2 1.1-3.4-1.1 0-2.4.7-3.2 1.6-.7.8-1.3 2.1-1.2 3.3 1.2.1 2.5-.6 3.3-1.5z"/></svg>`;

/** One big sign-in button, in each provider's own style. */
function SignInButton({ provider, busy, disabled, onClick, label }) {
  if (provider === 'apple') {
    return html`<button class="apple-button" onClick=${onClick} disabled=${disabled}>
      <${AppleLogo} /><span>${busy ? 'Opening Apple…' : label || 'Continue with Apple'}</span></button>`;
  }
  return html`<button class="gsi-button" onClick=${onClick} disabled=${disabled}>
    <span class="gsi-logo"><${GoogleLogo} /></span>
    <span class="gsi-text">${busy ? 'Opening Google…' : label || 'Continue with Google'}</span></button>`;
}

/** Me › Sign-in: Apple and Google on one account, so either one gets you in. */
function SignInMethods() {
  const s = useStore();
  const [methods, setMethods] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => backend.signInMethods().then(setMethods).catch(() => setMethods([]));
  useEffect(() => {
    if (isDemo) return setMethods(['google']);
    load();
    const linked = new URLSearchParams(location.search).get('linked');
    if (linked) {
      setMessage(`${linked === 'apple' ? 'Apple' : 'Google'} is linked. You can sign in with either one now.`);
      history.replaceState(history.state, '', location.pathname + location.search.replace(/[?&]linked=\w+/, ''));
    }
  }, []);
  if (!methods) return null;
  const choices = signInChoices();
  const name = (p) => (p === 'apple' ? 'Apple' : 'Google');
  const act = async (work) => {
    setBusy(true); setMessage(null);
    try { await work(); await load(); } catch (e) { setMessage(friendly(e)); }
    setBusy(false);
  };
  return html`<section class="ios-section" aria-labelledby="signin-title">
    <h2 id="signin-title" class="ios-header">Sign-In: Apple and Google</h2>
    <div class="ios-list">
      ${['apple', 'google'].map((p) => html`<div class="ios-row signin-method" key=${p}>
        <span class="sq-icon" style=${`--tint:${p === 'apple' ? '#000' : '#fff'}`}>${p === 'apple' ? html`<${AppleLogo} />` : html`<${GoogleLogo} />`}</span>
        <span class="row-label">${name(p)}</span>
        ${methods.includes(p)
          ? html`${methods.length > 1 && html`<button class="btn text" disabled=${busy} onClick=${() => act(() => backend.unlinkSignIn(p))}>Unlink</button>`}
              <span class="linked">Linked</span>`
          : choices.includes(p)
            ? html`<button class="btn text" disabled=${busy || isDemo} onClick=${() => act(() => backend.linkSignIn(p))}>Link ${name(p)}</button>`
            : html`<span class="row-value">Not linked</span>`}
      </div>`)}
    </div>
    <p class="ios-footer">Link both and you can sign in with either one, on any phone or computer.</p>
    ${message && html`<p class="ios-footer" role="status">${message}</p>`}
  </section>`;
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
      setError('That invite link has expired or was already used. Ask for a new one, or use the group code.');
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
    <${Brand}><p class="lead">${s.adding ? 'Join another group with the code from your invite.' : 'Almost there. Tell your group who you are.'}</p></${Brand}>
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
// Shared pieces drawn like the iPhone's

/** The large-title header: the toolbar row (something on the left, glass circles on the right), then the title. */
function LargeTitle({ title, subtitle, leading, trailing }) {
  return html`<header class="page-head">
    <div class="toolbar">${leading || html`<span></span>`}<div class="toolbar-end">${trailing}</div></div>
    <h1>${title}</h1>
    ${subtitle && html`<p class="subtitle">${subtitle}</p>`}
  </header>`;
}

const InviteButton = () => html`<button class="glass-circle accent" aria-label="Invite people" onClick=${() => set({ inviting: true })}>
  <${Icon} name="personAdd" size=${24} /></button>`;

/** In one group: its name as a glass capsule in the toolbar, opening the groups sheet. */
function GroupCapsule() {
  const s = useStore();
  const f = s.family;
  return html`<button class="group-capsule glass" aria-haspopup="dialog" aria-label=${`${f?.name || 'Your group'}, current group`}
      onClick=${() => set({ picking: true })}>
    <span aria-hidden="true">${groupMark(f)}</span><span class="name">${f?.name || 'Your group'}</span>
    <${Icon} name="chevronDown" size=${12} />
  </button>`;
}

const chevron = html`<span class="chevron" aria-hidden="true"><${Icon} name="chevronRight" size=${14} /></span>`;

// ---------------------------------------------------------------------------------------------
// Today

/** Where I am with one game today. `line` says it in a few words; the points are shown beside it. */
function gameState(id) {
  const s = state;
  if (!s.puzzles[id]) return { status: 'missing', line: 'Not ready yet' };
  if (id === 'word') {
    const r = myWord();
    if (r) return remember(id, { status: 'done', line: r.solved ? `Solved in ${r.guesses}` : 'Not today', points: wordPoints(r), grid: r.grid });
    // The Daily Word keeps its guesses under my account, like word.js (guessesKey).
    const n = local.get(`word.${s.today}.${s.user.id}`, []).length;
    return n ? { status: 'midway', line: `Guess ${n + 1} of 6` } : { status: 'fresh' };
  }
  const x = extra(id);
  if (x) {
    const r = myDaily(id);
    if (r) return remember(id, { status: 'done', line: x.done(r, s.puzzles[id]), points: r.score });
    return x.tile(s.puzzles[id]) || { status: 'fresh' };
  }
  if (id === 'groups') {
    const r = myDaily('groups');
    if (r) return remember(id, { status: 'done', line: groupsSummary(r.detail).line, points: r.score, grid: r.detail });
    const p = groupsProgress(s.puzzles.groups);
    if (!p.guesses.length) return { status: 'fresh' };
    return { status: 'midway', line: p.found.length ? `${p.found.length} of 4 groups` : `${4 - p.mistakes} mistake${4 - p.mistakes === 1 ? '' : 's'} left` };
  }
  const r = myDaily('closest');
  if (r) return remember(id, { status: 'done', line: `Guessed ${closestFormat(Number(r.detail), s.puzzles.closest.question)}`, points: r.score });
  return closestTyped() ? { status: 'midway', line: 'Answer typed, not locked' } : { status: 'fresh' };
}

/** My finished games today, from whichever group they were played in, for "All my games". */
const doneKey = () => `done.${state.today}.${state.user?.id}`;
function remember(id, st) {
  const all = local.get(doneKey(), {});
  if (all[id]?.points !== st.points || all[id]?.line !== st.line) local.set(doneKey(), { ...all, [id]: { line: st.line, points: st.points } });
  return st;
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

/** Today's board across every game the group has on: who's played how many, and points from the games I've finished. */
function todayBoard() {
  const s = state;
  const rows = new Map();
  const row = (id) => rows.get(id) || rows.set(id, { id, points: 0, played: 0 }).get(id);
  const today = (list) => list.filter((r) => r.day === s.today && person(r.person_id));
  for (const r of today([...leagueWord(), ...leagueDaily()])) row(r.person_id).played++;
  for (const r of today(boardWord())) row(r.person_id).points += wordPoints(r);
  for (const r of today(boardDaily())) row(r.person_id).points += r.score || 0;
  const list = [...rows.values()].sort((a, b) => b.points - a.points || b.played - a.played || nameOf(a.id).localeCompare(nameOf(b.id)));
  list.forEach((r, i) => { const p = list[i - 1]; r.rank = p && p.points === r.points && p.played === r.played ? p.rank : i + 1; });
  return list;
}

/** Someone's result for a game today, or undefined. */
const todayRow = (personId, game) => (game === 'word' ? leagueWord() : leagueDaily().filter((r) => r.game === game))
  .find((r) => r.person_id === personId && r.day === state.today);

/** The others who've played a game today, in the group's usual order of people. */
const othersPlayed = (game) => state.people.filter((p) => p.id !== state.me.id && todayRow(p.id, game)).map((p) => p.id);

/** "A", "A and B", "A, B and C". */
const andList = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const pointsWord = (n) => `${n} ${n === 1 ? 'point' : 'points'}`;
const pts = (n) => `${n} ${n === 1 ? 'pt' : 'pts'}`;

/** What a row says under a game's name: its pitch, where I am, or how I did. */
const detailOf = (game, st) => ({
  fresh: game.pitch, midway: st.line || 'In progress', done: `${st.line} · ${pts(st.points || 0)}`, missing: 'Not ready yet',
}[st.status]);

function TodayCountdown() {
  const now = useNow(30000);
  const left = Math.floor(msToMidnight(now) / 1000);
  const text = left >= 3600 ? `${Math.floor(left / 3600)}h ${Math.floor((left % 3600) / 60)}m` : `${Math.floor(left / 60)}m`;
  return html`<span class="countdown-small" aria-label=${`New puzzles in ${text}`}><small>New games in</small><strong>${text}</strong></span>`;
}

/** "1 of 3 done today", my streak, and when new puzzles arrive. */
function ProgressRow({ plan }) {
  const done = plan.filter((g) => g.state.status === 'done').length;
  const points = plan.reduce((t, g) => t + (g.state.status === 'done' ? g.state.points || 0 : 0), 0);
  const streak = myStreak();
  const frac = plan.length ? done / plan.length : 0;
  const c = 2 * Math.PI * 18.5;
  return html`<section class="card progress-card" aria-label=${`${done} of ${plan.length} done today, ${points} points`}>
    <span class="ring" aria-hidden="true">
      <svg viewBox="0 0 42 42" width="42" height="42"><circle class="track" cx="21" cy="21" r="18.5" />
        ${frac > 0 && html`<circle class="arc" cx="21" cy="21" r="18.5" stroke-dasharray=${c} stroke-dashoffset=${c * (1 - frac)} />`}</svg>
      <span>${done}/${plan.length}</span>
    </span>
    <span class="progress-text">
      <strong>${done === plan.length ? 'All done today!' : `${done} of ${plan.length} done today`}</strong>
      ${streak > 0 ? html`<span class="progress-meta streak"><${Icon} name="flame" size=${13} />${streak} ${streak === 1 ? 'day' : 'days'} in a row</span>`
        : points > 0 ? html`<span class="progress-meta pts"><${Icon} name="star" size=${13} />${pointsWord(points)} today</span>`
        : html`<span class="progress-meta"><${Icon} name="flame" size=${13} />Play one to start a streak</span>`}
    </span>
    <${TodayCountdown} />
  </section>`;
}

/** One game in the list: its mark, name, where I am, who's played it (or which of my groups play it), and Play. */
function GameRow({ game, st, next, groups }) {
  const missing = st.status === 'missing';
  const done = st.status === 'done';
  const others = groups ? [] : othersPlayed(game.id).map(person);
  const detail = detailOf(game, st);
  return html`<li class=${`game-row g-${game.id} ${st.status} ${next ? 'next' : ''}`}>
    <button class="game-row-btn" onClick=${() => !missing && openGame(game.id)} disabled=${missing}
        aria-label=${`${game.title}${next ? ', next up' : ''}. ${detail}`}>
      <${GameMark} game=${game} done=${done} />
      <span class="game-text">
        <span class="game-title"><strong>${game.title}</strong>${next && html`<span class="next-badge">NEXT</span>`}</span>
        <span class="game-detail">${detail}</span>
        ${groups?.length > 0 && html`<span class="game-extra"><span class="marks">${groups.map(groupMark).join(' ')}</span>
          ${groups.length === 1 ? groups[0].name : `${groups.length} groups`}</span>`}
        ${others.length > 0 && html`<span class="game-extra">${others.slice(0, 3).map((p) => html`<${Avatar} person=${p} size=${14} key=${p.id} />`)}
          <span>${others.length} played</span></span>`}
      </span>
      ${done ? html`<span class="done-mark"><${Icon} name="check" size=${24} /></span>`
        : html`<span class="cta">${missing ? 'Soon' : st.status === 'midway' ? 'Continue' : 'Play'}</span>`}
    </button>
  </li>`;
}

/** Every game any of my groups plays, with where I am in it (here, or in another group today). */
function allPlan() {
  const mine = new Set(state.groups.flatMap((g) => g.family.games || []));
  const elsewhere = local.get(doneKey(), {});
  return GAMES.filter((g) => mine.has(g.id) || gamesOn().includes(g.id)).map((g) => {
    const here = gameState(g.id);
    const there = elsewhere[g.id];
    return { game: g, state: here.status === 'fresh' && there ? { status: 'done', ...there } : here };
  });
}

const groupsPlaying = (id) => state.groups.map((g) => g.family).filter((f) => (f.games || []).includes(id));

/** "The Millers'", "Joan's". */
const possessive = (name) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/** Today's games, one card: this group's, or (in more than one group) every game from all my groups together. */
function TodayGames({ plan }) {
  const s = useStore();
  const f = s.family;
  const multi = s.groups.length > 1;
  const showingAll = multi && s.allGroups;
  const rows = showingAll ? allPlan() : plan;
  const next = rows.find((g) => g.state.status === 'midway') || rows.find((g) => g.state.status === 'fresh');
  const pick = (all) => { local.set('today.allGroups', all); set({ allGroups: all }); };
  return html`<section class="games-section" aria-labelledby="games-title">
    <div class="section-head">
      <h2 id="games-title">${showingAll ? 'All my games' : `${groupMark(f)} ${possessive(f?.name || 'Your group')} games`}</h2>
      ${showingAll && html`<small>${rows.filter((g) => g.state.status === 'done').length} of ${rows.length} done</small>`}
    </div>
    ${multi && html`<div class="segmented" role="group" aria-label="Show">
      <button aria-pressed=${!showingAll} onClick=${() => pick(false)}>${f?.name || 'This group'}</button>
      <button aria-pressed=${showingAll} onClick=${() => pick(true)}>All my games</button>
    </div>`}
    <div class="list-card">
      <ul class="game-rows">${rows.map((g) => html`<${GameRow} game=${g.game} st=${g.state} next=${g === next} key=${g.game.id}
        groups=${showingAll ? groupsPlaying(g.game.id) : null} />`)}</ul>
      <${AddGameRow} />
    </div>
  </section>`;
}

/** The group today: everyone who's played, best first, then who's still to play. Tap someone for their page. */
function GroupTodayBoard() {
  const s = useStore();
  const board = todayBoard();
  const games = groupGames();
  const played = new Set(board.map((r) => r.id));
  // Others have played a game I haven't finished: their points for it wait until I have.
  const locked = games.filter((g) => !finishedToday(g.id) && othersPlayed(g.id).length);
  const since = addDays(s.today, -14);
  const recent = new Set([...leagueWord(), ...leagueDaily()].filter((r) => r.day >= since && r.day < s.today).map((r) => r.person_id));
  const waiting = s.people.filter((p) => recent.has(p.id) && !played.has(p.id) && p.id !== s.me.id);
  const medal = (rank) => ['🥇', '🥈', '🥉'][rank - 1];
  // Ranks mean something once anyone has points I can see.
  const scored = board.some((r) => r.points > 0);
  const name = s.family?.name || 'The group';
  return html`<section class="games-section group-board" aria-labelledby="group-board-title">
    <div class="section-head">
      <h2 id="group-board-title">${name} today</h2>
      <button class="btn text" onClick=${() => openTab('league')}>League</button>
    </div>
    <div class="board-card">
      ${!board.length && html`<div class="board-empty"><p>Nobody's played yet today. Be the first.</p></div>`}
      <ol class="list">
        ${board.map((r) => html`<li key=${r.id}>
          <button class=${`board-row board-person ${r.id === s.me.id ? 'me' : ''}`} onClick=${() => openPersonDay(r.id)}>
            <span class="board-rank" aria-label=${scored ? `Rank ${r.rank}` : null}>${!scored ? '' : r.points > 0 ? medal(r.rank) || r.rank : r.rank}</span>
            <span class="avatar-wrap"><${Avatar} person=${person(r.id)} size=${32} />${r.rank === 1 && r.points > 0 && html`<span class="crown" aria-hidden="true">👑</span>`}</span>
            <span class="list-text"><strong>${nameOf(r.id)}</strong><small>${r.played} of ${games.length} ${games.length === 1 ? 'game' : 'games'}</small></span>
            <span class="board-points">${r.points}<small>${r.points === 1 ? 'pt' : 'pts'}</small></span>
            ${chevron}
          </button>
        </li>`)}
        ${waiting.map((p) => html`<li key=${p.id}><div class="board-row waiting">
          <span class="board-rank"></span><${Avatar} person=${p} size=${32} />
          <span class="list-text"><strong>${firstName(p.name)}</strong><small>Still to play</small></span>
        </div></li>`)}
      </ol>
    </div>
    ${locked.length > 0 && board.length > 0 && html`<p class="board-note"><${Icon} name="eyeSlash" size=${14} />
      Scores from ${andList(locked.map((g) => g.title))} show once you've finished ${locked.length === 1 ? 'it' : 'them'}.</p>`}
  </section>`;
}

function Today() {
  const s = useStore();
  const date = dayDate(s.today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const plan = groupGames().map((g) => ({ game: g, state: gameState(g.id) }));
  return html`<main class="tab-page" id="main">
    <${LargeTitle} title="Today" subtitle=${date} leading=${s.groups.length < 2 && html`<${GroupCapsule} />`} trailing=${html`<${InviteButton} />`} />
    ${s.groups.length > 1 && html`<${GroupBar} />`}
    <${ProgressRow} plan=${plan} />
    <${AlertsNudge} played=${plan.some((g) => g.state.status === 'done')} />
    <${VoteCards} />
    <${TodayGames} plan=${plan} />
    <${JustForYou} />
    <${InstallOffer} />
    <${GroupTodayBoard} />
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// New games: a game joins the group when most of it says yes. Anyone can play any game on their own.

/** The games this group doesn't play, in their usual order. */
const otherGames = () => GAMES.filter((g) => !gamesOn().includes(g.id));
const groupName = () => state.family?.name || 'your group';
const longDate = (d) => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const shortDate = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const openFor = (game) => openSuggestions().find((x) => x.game === game);
const myVote = (x) => (x.yes.includes(state.me.id) ? 'yes' : x.no.includes(state.me.id) ? 'no' : null);
const alone = () => voters() <= 1;

/** A game for me alone: onto my "Just for you" list, and straight into it. */
function playAlone(id) {
  addSolo(id);
  swapGame(id);
}

/** Runs one action at a time, keeping the server's message if it says no. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = (work) => async () => {
    setBusy(true); setError(null);
    try { await work(); } catch (e) { setError(friendly(e)); }
    setBusy(false);
  };
  return { busy, run, errorView: error && html`<p class="error" role="alert">${error}</p>` };
}

/**
 * Suggesting one game to the group, or where its suggestion stands: votes, "said no", or one already waiting.
 * `lead` goes first in the row of buttons (More Games' Play button).
 */
function SuggestControls({ game, onAdded, label, lead }) {
  const s = useStore();
  const { busy, run, errorView } = useAction();
  const name = groupName();
  const suggestLabel = label || (alone() ? `Add to ${name}` : `Suggest to ${name}`);
  const added = (status) => { if (status === 'added') onAdded?.(game); };
  const x = openFor(game);
  const declined = !x && declinedUntil(game);
  const waiting = !x && !alone() && openSuggestions().find((o) => o.suggested_by === s.me.id);
  let status = null;
  let action;
  let after = null;
  if (x) {
    const vote = myVote(x);
    const mine = x.suggested_by === s.me.id;
    status = html`<p class="suggest-status"><${Icon} name="handRaised" size=${18} />
      <span>Suggested by ${mine ? 'you' : nameOf(x.suggested_by)} · ${x.yes.length} of ${x.needed} said yes${vote === 'yes' && !mine ? ' (you too)' : ''}</span></p>`;
    action = html`<button class="btn outlined suggest-btn" disabled=${busy || vote === 'yes'} onClick=${run(async () => added(await voteGame(x.id, true)))}>
        ${vote === 'yes' ? 'You said yes' : 'Vote yes'}</button>`;
    if (mine) after = html`<button class="btn text" disabled=${busy} onClick=${run(() => withdrawSuggestion(x.id))}>Take it back</button>`;
  } else {
    if (declined) status = html`<p class="suggest-note">The group said no on ${longDate(declined.on)}. You can suggest it again after ${longDate(declined.until)}.</p>`;
    action = html`<button class="btn outlined suggest-btn" disabled=${busy || !!declined || !!waiting} onClick=${run(async () => added(await suggestGame(game)))}>
      ${busy ? 'Suggesting…' : suggestLabel}</button>`;
  }
  return html`<div class="suggest-controls">${status}<div class="more-buttons">${lead}${action}</div>${after}${errorView}</div>`;
}

/** Today, under the games: the way to every other game. Gone once the group plays them all. */
function AddGameRow() {
  useStore();
  const n = otherGames().length;
  if (!n) return null;
  return html`<button class="add-game-row" onClick=${openMoreGames}>
    <span class="add-plus" aria-hidden="true"><${Icon} name="add" size=${20} /></span>
    <span class="add-game-text"><strong>Add a game</strong><span>${n} more to try, or suggest to the group</span></span>
    ${chevron}
  </button>`;
}

/** More games: every game the group doesn't play, each to play alone or suggest to the group. */
function MoreGames() {
  const s = useStore();
  // Games the group took on while this page was open: they stay, saying so.
  const [added, setAdded] = useState([]);
  const name = groupName();
  const list = GAMES.filter((g) => !gamesOn().includes(g.id) || added.includes(g.id));
  const waiting = !alone() && openSuggestions().find((o) => o.suggested_by === s.me.id);
  const waitingGame = waiting && gameInfo(waiting.game);
  return html`<div class="game settings-page more-games">
    <header class="nav-page-bar">
      <span></span>
      <button class="done-btn glass" onClick=${closeGame}>Done</button>
    </header>
    <main class="settings-body tight" id="main">
      <h1 class="large-title">More Games</h1>
      <p class="more-intro">${alone()
        ? `You're the only one in ${name} so far, so a game you add joins right away. You can also play any game on your own.`
        : `A game joins ${name} when most of the group says yes. You can always play any game on your own.`}</p>
      ${waitingGame && html`<p class=${`more-waiting g-${waitingGame.id}`}><${Icon} name="clock" size=${20} />
        <span>You suggested ${waitingGame.title}. You can suggest another game once the group decides.</span></p>`}
      ${!list.length && html`<p class="muted">${name} plays every game there is.</p>`}
      ${list.map((g) => {
        const ready = !!s.puzzles[g.id];
        const on = gamesOn().includes(g.id);
        const solo = s.solo.includes(g.id);
        const play = html`<button class="btn filled" disabled=${!ready} onClick=${() => (on ? swapGame(g.id) : playAlone(g.id))}>
          <${Icon} name="playFill" size=${16} /> ${!ready ? 'Not ready yet' : on || solo ? 'Play' : 'Play on my own'}</button>`;
        return html`<section class=${`more-card g-${g.id}`} key=${g.id} aria-labelledby=${`more-${g.id}`}>
          <div class="more-head">
            <${GameMark} game=${g} />
            <span class="more-text"><h2 id=${`more-${g.id}`}>${g.title}</h2><p>${g.pitch}</p></span>
          </div>
          ${g.how && html`<p class="more-how">${g.how}</p>`}
          ${on
            ? html`<p class="suggest-added"><${Icon} name="check" size=${20} /> Added to ${name}. It's in Today's games now.</p>
              <div class="more-buttons">${play}</div>`
            : html`${solo && !openFor(g.id) && !declinedUntil(g.id) && html`<p class="suggest-note">On your Today, just for you</p>`}
              <${SuggestControls} game=${g.id} lead=${play} onAdded=${(id) => setAdded((a) => [...a, id])} />
              ${solo && html`<button class="btn text" onClick=${() => removeSolo(g.id)}>Remove from my Today</button>`}`}
        </section>`;
      })}
    </main>
  </div>`;
}

/** Today, at the top of the games: a card for each game someone wants the group to add. */
function VoteCards() {
  const s = useStore();
  const [toastView, toast] = useToast();
  const name = groupName();
  const list = openSuggestions().filter((x) => gameInfo(x.game) && !gamesOn().includes(x.game));
  const onAdded = (g) => toast(`Added! Everyone in ${name} can play ${g.title} now.`, 4000);
  return html`${list.map((x) => html`<${VoteCard} x=${x} me=${s.me.id} onAdded=${onAdded} key=${x.id} />`)}${toastView}`;
}

/** "Joan wants to add a game": what it is, how many said yes, and Add it / No thanks. */
function VoteCard({ x, me, onAdded }) {
  const [changing, setChanging] = useState(false);
  const { busy, run, errorView } = useAction();
  const g = gameInfo(x.game);
  const mine = x.suggested_by === me;
  const vote = myVote(x);
  const cast = (yes) => run(async () => {
    const status = await voteGame(x.id, yes);
    setChanging(false);
    if (status === 'added') onAdded(g);
  });
  return html`<section class=${`card vote-card g-${g.id}`} aria-labelledby=${`vote-${x.id}`}>
    <div class="vote-head">
      <${GameMark} game=${g} />
      <span>
        <span class="vote-who">${mine ? 'You suggested a new game' : `${nameOf(x.suggested_by)} wants to add a game`}</span>
        <strong class="vote-game" id=${`vote-${x.id}`}>${g.title}</strong>
      </span>
    </div>
    <div class="vote-bar" aria-hidden="true">${Array.from({ length: Math.max(x.needed, 1) }, (_, i) => html`<i class=${i < x.yes.length ? 'yes' : ''}></i>`)}</div>
    <p class="vote-count">${x.yes.length} of ${x.needed} said yes · until ${shortDate(new Date(x.closes_at))}</p>
    ${mine ? html`<p class="vote-note">Waiting for the group. It's added once ${x.needed} people say yes.</p>
        <button class="btn text muted-text" disabled=${busy} onClick=${run(() => withdrawSuggestion(x.id))}>Take it back</button>`
      : vote && !changing ? html`<div class="vote-row">
          <span class=${`vote-said ${vote === 'yes' ? 'yes' : ''}`}><${Icon} name=${vote === 'yes' ? 'check' : 'close'} size=${16} /> You said ${vote}</span>
          <button class="btn text" onClick=${() => setChanging(true)}>Change</button></div>`
      : html`<div class="vote-buttons">
          <button class="btn filled" disabled=${busy} onClick=${cast(true)}>Add it</button>
          <button class="btn outlined" disabled=${busy} onClick=${cast(false)}>No thanks</button>
        </div>`}
    ${!mine && html`<button class="try-alone" onClick=${() => playAlone(g.id)}><${Icon} name="play" size=${15} /> Try it on your own first</button>`}
    ${errorView}
  </section>`;
}

/** Games I play on my own: a shelf of tiles, mine only, never the group's. */
function JustForYou() {
  const s = useStore();
  const showingAll = s.groups.length > 1 && s.allGroups;
  const inMyGroups = new Set(s.groups.flatMap((g) => g.family.games || []));
  const list = GAMES.filter((g) => !gamesOn().includes(g.id) && s.puzzles[g.id] && (s.solo.includes(g.id) || finishedToday(g.id)))
    .filter((g) => !(showingAll && inMyGroups.has(g.id)));
  if (!list.length) return null;
  return html`<section class="games-section" aria-labelledby="solo-title">
    <div class="section-head"><h2 id="solo-title">Just for you</h2><small>Doesn't count in ${groupName()}</small></div>
    <ul class="shelf">${list.map((g) => {
      const st = gameState(g.id);
      const done = st.status === 'done';
      return html`<li class=${`g-${g.id}`} key=${g.id}>
        <button class=${`tile-card ${done ? 'done' : ''}`} onClick=${() => openGame(g.id)} aria-label=${`${g.title}. ${detailOf(g, st)}`}>
          <span class="tile-top"><${GameMark} game=${g} done=${done} />${done && html`<span class="done-mark"><${Icon} name="check" size=${20} /></span>`}</span>
          <strong>${g.title}</strong>
          <span class="game-detail">${detailOf(g, st)}</span>
          <span class="cta">${done ? 'See result' : st.status === 'midway' ? 'Continue' : 'Play'}</span>
        </button>
        ${s.solo.includes(g.id) && !done
          && html`<button class="solo-remove" onClick=${() => removeSolo(g.id)} aria-label=${`Remove ${g.title} from Just for you`}>Remove</button>`}
      </li>`;
    })}</ul>
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// Groups: chips at the top of Today and League, the groups sheet and group settings

/** In more than one group: a chip per group (the current one filled with its color), then More. */
function GroupBar() {
  const s = useStore();
  const bar = useRef();
  const f = s.family;
  // The current group in view, without moving the page itself.
  useEffect(() => {
    const on = bar.current?.querySelector('[aria-current]');
    if (on) bar.current.scrollLeft = on.offsetLeft - bar.current.offsetLeft - 20;
  }, [f?.id]);
  return html`<nav class="group-bar" aria-label="Your groups" ref=${bar}>
    ${s.groups.map(({ family }) => {
      const active = family.id === f?.id;
      return html`<button key=${family.id} class=${`group-pill ${active ? 'active' : 'glass'}`} aria-current=${active ? 'true' : null}
          style=${`--tint:${tintFor(family.id)}`} onClick=${() => switchGroup(family.id, { tab: s.tab })}>
        <span class="mark" aria-hidden="true">${groupMark(family)}</span><span class="name">${family.name}</span>
        ${active && html`<${Icon} name="checkmark" size=${15} />`}
      </button>`;
    })}
    <button class="group-pill more glass" aria-haspopup="dialog" aria-label="More group options" onClick=${() => set({ picking: true })}>
      <${Icon} name="ellipsis" size=${20} /><span>More</span></button>
  </nav>`;
}

const gamesLabel = (family) => GAMES.filter((g) => (family.games || []).includes(g.id)).map((g) => g.title).join(' · ');

function GroupPicker() {
  const s = useStore();
  const onClose = () => set({ picking: false });
  const pick = (id) => { onClose(); switchGroup(id, { tab: s.tab }); };
  const then = (go) => () => { onClose(); go(); };
  return html`<${Sheet} open=${!!s.picking} onClose=${onClose} title="Your groups" done=${null}>
    <h2 class="sheet-title">Your groups</h2>
    <ul class="group-list">
      ${s.groups.map(({ family }) => {
        const active = family.id === s.family?.id;
        return html`<li key=${family.id}>
          <button class="group-row" aria-current=${active ? 'true' : null} onClick=${() => pick(family.id)}>
            <span class="group-mark" style=${`--tint:${tintFor(family.id)}`} aria-hidden="true">${groupMark(family)}</span>
            <span class="list-text"><strong>${family.name}</strong><small>${gamesLabel(family)}</small></span>
            ${active && html`<span class="group-check"><${Icon} name="checkmark" size=${20} label="Current group" /></span>`}
          </button>
        </li>`;
      })}
    </ul>
    <div class="menu-list">
      <button class="menu-row" onClick=${then(() => set({ inviting: true }))}>
        <${Icon} name="personAdd" /><span>Invite people to ${s.family?.name || 'this group'}</span></button>
      <button class="menu-row" onClick=${then(() => set({ phase: 'join', adding: true, starting: true }))}>
        <${Icon} name="add" /><span>Start a new group</span></button>
      <button class="menu-row" onClick=${then(() => set({ phase: 'join', adding: true }))}>
        <${Icon} name="group" /><span>Join another group with a code</span></button>
      <button class="menu-row" onClick=${then(openSettings)}>
        <${Icon} name="settings" /><span>Group settings</span></button>
    </div>
  </${Sheet}>`;
}

const EMOJI = ['🏡', '🎓', '🌈', '❤️', '⭐️', '🔥', '🎉', '☕️', '🍕', '🌮', '⚽️', '🏀', '🎮', '🎲', '🧩', '📚',
  '🎸', '🎨', '🏖️', '⛰️', '🏕️', '🚲', '🐶', '🌻'];

/** A settings row's square icon. */
const SquareIcon = ({ icon, tint }) => html`<span class="sq-icon" style=${`--tint:${tint}`} aria-hidden="true"><${Icon} name=${icon} /></span>`;

/** The group's settings: name and emoji, its games, invites, and leaving. Changes save as they're made. */
function GroupSettings() {
  const s = useStore();
  const f = s.family;
  const organizer = isOrganizer();
  const [name, setName] = useState(f.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [toastView, toast] = useToast();
  const only = s.groups.length < 2;
  const games = gamesOn();
  const organizerName = person(f.organizer_id) && firstName(person(f.organizer_id).name);
  const onlyOrganizer = `Only ${organizerName ? `${organizerName}, ` : ''}the organizer${organizerName ? ',' : ''}`;

  const attempt = async (work) => {
    setBusy(true); setError(null);
    try { await work(); } catch (e) { setError(friendly(e)); }
    setBusy(false);
  };
  const save = (patch) => attempt(async () => {
    await backend.updateGroup(f.id, { name: f.name, emoji: f.emoji || '', games, ...patch });
    await reloadGroups();
    toast('Saved');
  });
  const saveName = () => { if (name.trim() && name.trim() !== f.name) save({ name: name.trim() }); };
  const toggle = (id) => save({ games: GAMES.map((g) => g.id).filter((g) => (g === id) !== games.includes(g)) });
  const leave = () => attempt(async () => {
    await backend.leaveGroup(f.id);
    closeGame();
    await reloadGroups(null);
  });
  const emoji = f.emoji || '';

  return html`<div class="game settings-page">
    <header class="nav-page-bar">
      <button class="glass-circle" onClick=${closeGame} aria-label="Back"><${Icon} name="chevronLeft" size=${22} /></button>
      <h1 class="center-title">Group Settings</h1>
    </header>
    <main class="settings-body" id="main">
      <section class="ios-section" aria-labelledby="group-title">
        <h2 id="group-title" class="ios-header">Group</h2>
        <div class="ios-list">
          <div class="group-identity">
            <span class="group-avatar" style=${`--tint:${tintFor(f.id)}`} aria-hidden="true">${groupMark(f)}</span>
            ${organizer
              ? html`<input aria-label="Group name" value=${name} maxlength="60" required onInput=${(e) => setName(e.currentTarget.value)}
                  onBlur=${saveName} onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />`
              : html`<span class="group-name">${f.name}</span>`}
          </div>
          ${organizer && html`<div class="emoji-grid" role="group" aria-label="Pick an emoji">
            ${['', ...EMOJI].map((e) => html`<button class=${`emoji-choice ${e === emoji ? 'on' : ''}`} aria-pressed=${e === emoji}
                aria-label=${e || 'No emoji'} disabled=${busy} onClick=${() => e !== emoji && save({ emoji: e })}>
              ${e || html`<${Icon} name="noEmoji" size=${22} />`}</button>`)}
          </div>`}
        </div>
        ${!organizer && html`<p class="ios-footer">${onlyOrganizer} can change the name and emoji.</p>`}
      </section>
      <section class="ios-section" aria-labelledby="games-title">
        <h2 id="games-title" class="ios-header">Daily Games</h2>
        <div class="ios-list">
          ${GAMES.filter((g) => games.includes(g.id)).map((g) => html`<label class=${`ios-row switch-row g-${g.id}`} key=${g.id}>
            <${GameMark} game=${g} size="small" />
            <span class="row-label">${g.title}</span>
            <input type="checkbox" role="switch" class="switch" checked=${true} onChange=${() => toggle(g.id)}
              disabled=${busy || !organizer || games.length === 1} aria-label=${g.title} />
          </label>`)}
          ${otherGames().length > 0 && html`<button class="ios-row" onClick=${openMoreGames}>
            <${SquareIcon} icon="add" tint="var(--accent)" /><span class="row-label">Add a Game…</span></button>`}
        </div>
        <div class="ios-footer">
          <p>${alone() ? "Games you add join right away while you're the only one here." : "Anyone can suggest a game. It's added once most of the group says yes."}</p>
          ${!organizer ? html`<p>${onlyOrganizer} can turn games off.</p>` : games.length === 1 && html`<p>Keep at least one game on.</p>`}
        </div>
      </section>
      <section class="ios-section" aria-label="Invite">
        <div class="ios-list">
          <button class="ios-row" onClick=${() => set({ inviting: true })}>
            <${SquareIcon} icon="personAdd" tint="var(--accent)" /><span class="row-label">Invite to ${f.name}</span></button>
        </div>
      </section>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <section class="ios-section" aria-label="Leave group">
        <div class="ios-list no-icons">
          <button class="ios-row danger" disabled=${only || busy} onClick=${() => setLeaving(true)}>Leave ${f.name}</button>
          ${leaving && html`<div class="confirm" role="alertdialog" aria-labelledby="leave-confirm-title">
            <h3 id="leave-confirm-title">Leave ${f.name}?</h3>
            <p class="muted small">You'll leave its league, and your results there go with you. You can join again with the group's code.</p>
            <div class="button-row start">
              <button class="btn filled danger" disabled=${busy} onClick=${leave}>Leave Group</button>
              <button class="btn text" onClick=${() => setLeaving(false)}>Cancel</button>
            </div>
          </div>`}
        </div>
        <p class="ios-footer">${only
          ? "This is your only group, so you can't leave it. To leave Kin-Chat altogether, delete your account in the app."
          : "You'll leave its league, and your results there go with you. You can join again with the group's code."}</p>
      </section>
    </main>
    ${toastView}
    <${InviteSheet} />
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// League

const PERIODS = [['today', 'Today'], ['week', 'This week'], ['all', 'All time']];
const ALL_TIME_MINIMUM = 5;
const MEDAL = ['#F5B829', '#9EA8B8', '#C7804D'];
const ordinal = (n) => ['1st', '2nd', '3rd'][n - 1] || `${n}th`;

/** Every result I can see in the league, as { person, day, game, points }. */
const entriesOf = (word, daily) => [
  ...word.map((r) => ({ id: r.person_id, day: r.day, game: 'word', points: wordPoints(r) })),
  ...daily.map((r) => ({ id: r.person_id, day: r.day, game: r.game, points: r.score || 0 })),
].filter((e) => gamesOn().includes(e.game) && person(e.id));

/** A ranked board for one game (null for all) over a period: points, or (all time) points per game after five games. */
function leagueRows(entries, game, period, today) {
  const start = period === 'today' ? today : period === 'week' ? weekStart(today) : '';
  const by = new Map();
  for (const e of entries) {
    if ((game && e.game !== game) || e.day < start || e.day > today) continue;
    const r = by.get(e.id) || { id: e.id, points: 0, played: 0 };
    r.points += e.points; r.played++;
    by.set(e.id, r);
  }
  const rows = [...by.values()].map((r) => ({ ...r, needs: period === 'all' ? Math.max(0, ALL_TIME_MINIMUM - r.played) : 0, avg: r.played ? r.points / r.played : 0 }));
  if (period !== 'all') {
    rows.sort((a, b) => b.points - a.points || a.played - b.played);
    rows.forEach((r, i) => { r.rank = i && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1; });
    return rows;
  }
  rows.sort((a, b) => (!a.needs !== !b.needs ? (a.needs ? 1 : -1) : a.needs ? a.needs - b.needs || b.points - a.points : b.avg - a.avg || b.points - a.points));
  rows.forEach((r, i) => { r.rank = r.needs ? 0 : i && rows[i - 1].avg === r.avg && !rows[i - 1].needs ? rows[i - 1].rank : i + 1; });
  return rows;
}

const avgText = (n) => (Math.round(n * 10) / 10).toFixed(1);
function Score({ row, period }) {
  const allTime = period === 'all' && !row.needs;
  return html`<span class="score">${allTime ? avgText(row.avg) : row.points}<small>${allTime ? 'avg' : row.points === 1 ? 'pt' : 'pts'}</small></span>`;
}

function caption(row, period) {
  if (period === 'all') return row.needs ? `${row.needs} more ${row.needs === 1 ? 'game' : 'games'} to be ranked` : `${row.played} games · ${avgText(row.avg)} avg`;
  return `${row.played} ${row.played === 1 ? 'game' : 'games'}${period === 'week' ? ` · ${avgText(row.avg)} avg` : ''}`;
}

const GAME_RULES = {
  word: 'Daily Word: 6 points for a first-try solve, down to 1 for six tries. A miss is 0.',
  groups: 'Four Groups: a perfect solve is 6, less 1 for each mistake. Not solved, you keep 1 point a group found, up to 2.',
  closest: 'Closest Wins: points by how close you were. Within 2% is 6, within 50% is 1. Years: exact is 6, within 35 years is 1.',
};
const PERIOD_RULES = {
  today: "Today's board shows points only. Answers and guesses stay hidden until you've played.",
  week: 'Weeks run Monday to Sunday.',
  all: `All time ranks by average points per game, after ${ALL_TIME_MINIMUM} games, so everyone has a fair shot.`,
};

/** Last week's #1, if anyone played. */
function lastWeekWinner() {
  const start = addDays(weekStart(state.today), -7);
  const rows = standings(boardWord(), boardDaily(), addDays(start, 6));
  return rows.find((r) => r.rank === 1 && r.points > 0);
}

function WinnerBanner({ row }) {
  const isMe = row.person_id === state.me.id;
  return html`<section class="winner-banner" aria-label="Last week">
    <span class="avatar-wrap"><${Avatar} person=${person(row.person_id)} size=${48} /><span class="crown" aria-hidden="true">👑</span></span>
    <span><strong>${isMe ? 'You won last week 👑' : `${nameOf(row.person_id)} won last week 👑`}</strong>
      <span class="muted">${row.points} points from ${row.played} game${row.played === 1 ? '' : 's'}${isMe ? '. Defend the crown!' : '. Your move.'}</span></span>
  </section>`;
}

function League() {
  const s = useStore();
  const [game, setGame] = useState(null);
  const [period, setPeriod] = useState('week');
  const [allTime, setAllTime] = useState(null);
  const games = groupGames();
  useEffect(() => { if (game && !gamesOn().includes(game)) setGame(null); }, [s.family?.id]);
  // All time needs every result, not just the last two weeks: fetched when it's first asked for.
  useEffect(() => {
    if (period !== 'all' || allTime?.family === s.family.id) return;
    backend.results('2000-01-01', s.me.id, s.family.id).then((r) => setAllTime({ family: s.family.id, ...r })).catch(() => {});
  }, [period, s.family?.id]);
  const week = standings(boardWord(), boardDaily(), s.today);
  const open = (rows) => rows.filter((r) => r.day !== s.today || finishedToday(r.game || 'word') || r.person_id === s.me.id);
  const source = period === 'all' && allTime?.family === s.family.id
    ? entriesOf(open(allTime.word.filter((r) => onLeaderboards(r.person_id))), open(allTime.daily.filter((r) => onLeaderboards(r.person_id))))
    : entriesOf(boardWord(), boardDaily());
  const rows = leagueRows(source, game, period, s.today);
  const ranked = rows.filter((r) => !r.needs);
  const podium = ranked.slice(0, 3);
  const rest = rows.filter((r) => !podium.includes(r));
  const locked = period === 'today' && game && !finishedToday(game);
  const winner = lastWeekWinner();
  const fmt = (k) => dayDate(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const start = weekStart(s.today);
  const span = period === 'today' ? weekday(s.today) : period === 'week' ? `${fmt(start)} – ${fmt(addDays(start, 6))}` : 'All time';
  const g = game && gameInfo(game);
  const openRow = (id) => (period === 'today' && game ? openTheirGame(id, game, s.today) : openPersonDay(id));
  const slots = podium.length === 1 ? [null, podium[0], null] : podium.length === 2 ? [podium[1], podium[0], null] : [podium[1], podium[0], podium[2]];
  const height = (rank) => (rank === 1 ? 92 : rank === 2 ? 66 : 48);
  return html`<main class="tab-page" id="main">
    <${LargeTitle} title="League" trailing=${html`<${LeagueShare} rows=${week} circle=${true} />`} />
    ${s.groups.length > 1 && html`<${GroupBar} />`}
    ${winner && html`<${WinnerBanner} row=${winner} />`}
    <section class="league-board" aria-labelledby="board-title">
      <div class="league-title"><h2 id="board-title">Leaderboard</h2><span>${span}</span></div>
      <div class="chip-row" role="group" aria-label="Game">
        <button class="game-chip all glass" aria-pressed=${!game} onClick=${() => setGame(null)}><${Icon} name="trophyFill" />All</button>
        ${games.map((x) => html`<button key=${x.id} class=${`game-chip glass g-${x.id}`} aria-pressed=${game === x.id} onClick=${() => setGame(x.id)}>
          <${GameIcon} game=${x} size=${17} />${x.title}</button>`)}
      </div>
      <div class="segmented" role="group" aria-label="Period">
        ${PERIODS.map(([id, label]) => html`<button key=${id} aria-pressed=${period === id} onClick=${() => setPeriod(id)}>${label}</button>`)}
      </div>
      ${locked ? html`<div class="league-empty"><span class="big" aria-hidden="true">🔒</span>
          <strong>Finish today's ${g.title} to see the board</strong>
          <p>Scores stay hidden until you've played, so nobody gives the answer away.</p>
          <button class=${`btn filled g-${game}`} style="--btn-tint:var(--game)" onClick=${() => openGame(game)}>Play ${g.title}</button></div>`
        : !rows.length ? html`<div class="league-empty"><span class="big" aria-hidden="true">🏁</span>
          <strong>No scores yet</strong><p>Go first and set the bar.</p></div>`
        : html`${podium.length > 0 && html`<div class="podium">
            ${slots.map((r, i) => (!r ? html`<span key=${`empty${i}`}></span>` : html`<button key=${r.id} class=${`pedestal ${r.id === s.me.id ? 'me' : ''}`}
                style=${`--medal:${MEDAL[Math.min(r.rank, 3) - 1]}`} onClick=${() => openRow(r.id)}
                aria-label=${`${nameOf(r.id)}, ${ordinal(r.rank)}, ${period === 'all' ? `${avgText(r.avg)} average` : pointsWord(r.points)}`}>
              <span class="avatar-wrap"><${Avatar} person=${person(r.id)} size=${r.rank === 1 ? 64 : 52} />${r.rank === 1 && html`<span class="crown" aria-hidden="true">👑</span>`}</span>
              <span class="pedestal-name">${nameOf(r.id)}</span>
              <${Score} row=${r} period=${period} />
              <span class="step" style=${`--h:${height(r.rank)}px`} aria-hidden="true">${ordinal(r.rank)}</span>
            </button>`))}
          </div>`}
          ${rest.length > 0 && html`<ol class="league-list">${rest.map((r) => html`<li key=${r.id}>
            <button class=${`league-row board-person ${r.id === s.me.id ? 'me' : ''}`} onClick=${() => openRow(r.id)}>
              <span class="board-rank">${r.needs ? '–' : r.rank}</span>
              <span class=${r.needs ? 'unranked' : ''}><${Avatar} person=${person(r.id)} size=${42} /></span>
              <span class="list-text"><strong>${nameOf(r.id)}</strong><small>${caption(r, period)}</small></span>
              <${Score} row=${r} period=${period} />
            </button></li>`)}</ol>`}`}
    </section>
    <div class="league-rules">
      <p>${game ? GAME_RULES[game] || `${g.title}: up to 6 points a day.` : 'Each game the group plays is worth up to 6 points a day.'}</p>
      <p>${PERIOD_RULES[period]}</p>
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
        <${GameMark} game=${g} size="small" />
        <span><strong>${g?.title}</strong>${puzzles?.[t.game]?.number != null && html` <small>No. ${puzzles[t.game].number}</small>`}<br /><small class="muted">${when}</small></span>
      </div>
      ${!visible ? html`<p class="muted">Play today's ${g?.title} first. Then you'll see how ${nameOf(t.personId)} did.</p>
          <button class="btn filled wide" onClick=${() => { closeTheirGame(); openGame(t.game); }}>Play ${g?.title}</button>`
        : html`<${PlayBlock} personId=${t.personId} game=${t.game} day=${t.day} puzzles=${puzzles} />
          ${showMine && html`<${PlayBlock} personId=${s.me.id} game=${t.game} day=${t.day} puzzles=${puzzles} />`}`}
    </div>
  </${Sheet}>`;
}

/** A pushed page's top bar: a glass back circle. */
const PageBar = ({ onBack, title }) => html`<header class="nav-page-bar">
  <button class="glass-circle" onClick=${onBack} aria-label="Back"><${Icon} name="chevronLeft" size=${22} /></button>
  ${title && html`<span class="center-title">${title}</span>`}
</header>`;

/** One person's day: each of the group's games, their actual game where I can see it. */
function PersonDayPage() {
  const s = useStore();
  const id = s.personDay;
  const isMe = id === s.me.id;
  const p = person(id);
  const games = groupGames().map((g) => ({ g, row: todayRow(id, g.id), open: isMe || finishedToday(g.id) }));
  const played = games.filter((x) => x.row).length;
  const points = games.reduce((t, x) => t + (x.row && x.open ? pointsOf(x.g.id, x.row) : 0), 0);
  const name = isMe ? 'You' : nameOf(id);
  // Points only from games I can see; none at all while every game they played is still covered.
  const seen = games.some((x) => x.row && x.open) || !played;
  return html`<div class="game page">
    <${PageBar} onBack=${closePersonDay} />
    <main class="page-body" id="main">
      <header class="person-head">
        <${Avatar} person=${p} size=${64} />
        <div>
          <h1 class="page-title">${p?.name || name}${isMe ? ' (you)' : ''}</h1>
          <p class="person-today">Today: ${played} of ${games.length} ${games.length === 1 ? 'game' : 'games'}${seen ? html` · <b>${pointsWord(points)}</b>` : ''}</p>
        </div>
      </header>
      ${games.map(({ g, row, open }) => {
        const Play = PLAYS[g.id];
        return html`<section class=${`card person-game-card g-${g.id}`} key=${g.id} aria-labelledby=${`pg-${g.id}`}>
          <h2 class="pg-title" id=${`pg-${g.id}`}>
            <${GameMark} game=${g} size="big" /><span>${g.title}</span>
            ${row && open && html`<span class="pg-points">+${pointsOf(g.id, row)}</span>`}
          </h2>
          ${!row ? html`<p class="pg-status">Not played yet</p>
              ${isMe && s.puzzles[g.id] && html`<button class="btn filled wide" onClick=${() => openGame(g.id)}>Play ${g.title}</button>`}`
            : !open ? html`<p class="pg-status">Played · finish yours to see how ${name === 'You' ? 'you' : name} did</p>
              <button class="btn filled wide" onClick=${() => openGame(g.id)}>Play ${g.title}</button>`
            : html`<${Play} row=${row} play=${playOf(row)} puzzle=${s.puzzles[g.id]} mine=${isMe} />`}
        </section>`;
      })}
      <button class="btn outlined big wide" onClick=${() => openPerson(id)}>${isMe ? 'Your past games' : `You vs ${name}: past games`}</button>
    </main>
  </div>`;
}

/** You vs them: the last two weeks, a row per day, each game tappable to see both games. */
function VsPage() {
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
  return html`<div class="game page">
    <${PageBar} onBack=${closePerson} />
    <main class="page-body person-page" id="main">
      <header class="person-head centered">
        <${Avatar} person=${person(id)} size=${56} />
        <h1 class="page-title">${isMe ? 'Your past games' : `You vs ${nameOf(id)}`}</h1>
        ${!isMe && html`<p class="vs-record"><span><strong>${won}</strong> – <strong>${lost}</strong></span><small>games won and lost, last two weeks</small></p>`}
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
                <${GameMark} game=${g} size="tiny" />
                <span class="vs-name">${g?.short || g?.title}</span>
                ${!isMe && html`<span class=${`vs-pts ${x.mine && (!x.theirs || a > b) ? 'win' : ''}`}>${x.mine ? a : '–'}</span>`}
                <span class=${`vs-pts ${x.theirs && (isMe || !x.mine || b > a) ? 'win' : ''}`}>${x.theirs ? b : '–'}</span>
                <span class="go" aria-hidden="true">${open ? html`<${Icon} name="chevronRight" size=${14} />` : ''}</span>
              </button>
            </li>`;
          })}
        </ul>
      </section>`)}
      ${!isMe && rows.length > 0 && html`<p class="fine-print">Left is you, right is ${nameOf(id)}. Tap a game to see both games.</p>`}
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// Me

/** Every game together: this week, my best week, all my points, and this week split by game. */
function AllGamesCard() {
  const s = useStore();
  const entries = entriesOf([...s.myWords, ...s.word.filter((r) => r.person_id === s.me.id)]
    .filter((r, i, all) => all.findIndex((x) => x.day === r.day) === i), s.daily.filter((r) => r.person_id === s.me.id));
  const weeks = new Map();
  for (const e of entries) weeks.set(weekStart(e.day), (weeks.get(weekStart(e.day)) || 0) + e.points);
  const thisWeek = weeks.get(weekStart(s.today)) || 0;
  const best = Math.max(0, ...weeks.values());
  const total = entries.reduce((t, e) => t + e.points, 0);
  const split = groupGames().map((g) => ({ g, n: entries.filter((e) => e.game === g.id && weekStart(e.day) === weekStart(s.today)).reduce((t, e) => t + e.points, 0) }))
    .filter((x) => x.n > 0);
  return html`<section class="stat-card all" aria-label="All games">
    <h3 class="stat-card-head"><${Icon} name="trophyFill" size=${24} />All games</h3>
    <div class="stat-grid">
      <div><strong>${thisWeek}</strong><span>This week</span></div>
      <div><strong>${best}</strong><span>Best week</span></div>
      <div><strong>${total}</strong><span>Total points</span></div>
    </div>
    ${split.length > 0 && html`<div class="week-bar" aria-hidden="true">${split.map(({ g, n }) => html`<i class=${`g-${g.id}`} style=${`--n:${n}`}></i>`)}</div>
      <div class="week-legend">${split.map(({ g, n }) => html`<span class=${`g-${g.id}`}><i></i>${g.short || g.title} ${n}</span>`)}</div>`}
  </section>`;
}

/** One game: its mark and name, then a few big numbers. */
function GameStatsCard({ game }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  let stats;
  if (game.id === 'word') {
    const w = wordStats(s.myWords, s.today);
    const pts = s.myWords.map(wordPoints);
    stats = w.played ? [[w.played, 'Played'], [`${w.winRate}%`, 'Solved'], [w.current, 'Streak'], [w.max, 'Best streak'],
      [avgText(pts.length ? pts.reduce((a, b) => a + b, 0) / pts.length : 0), 'Avg points']] : [];
  } else {
    const mine = s.daily.filter((r) => r.person_id === s.me.id && r.game === game.id).map((r) => r.score || 0);
    const total = mine.reduce((a, b) => a + b, 0);
    stats = mine.length ? [[mine.length, 'Played'], [total, 'Total points'], [avgText(total / mine.length), 'Avg points'], [Math.max(...mine), 'Best']] : [];
  }
  const w = game.id === 'word' && wordStats(s.myWords, s.today);
  const maxDist = w ? Math.max(1, ...w.dist) : 1;
  return html`<button class=${`stat-card g-${game.id}`} aria-expanded=${game.id === 'word' ? String(open) : null}
      onClick=${() => (game.id === 'word' ? setOpen(!open) : openPersonDay(s.me.id))}>
    <span class="stat-card-head"><${GameMark} game=${game} />${game.title}${chevron}</span>
    ${stats.length ? html`<span class="stat-grid">${stats.map(([v, l]) => html`<span><strong>${v}</strong><span>${l}</span></span>`)}</span>`
      : html`<span class="muted">Not played yet. Find it on Today.</span>`}
    ${open && w && html`<ol class="distribution" aria-label="Guesses">
      ${w.dist.map((n, i) => html`<li><span>${i + 1}</span>
        <span class=${`bar ${n ? '' : 'zero'}`} style=${`--w:${Math.max(8, (n / maxDist) * 100)}%`}><span>${n}</span></span></li>`)}
    </ol>`}
  </button>`;
}

function Me() {
  const s = useStore();
  const [confirming, setConfirming] = useState(false);
  const stats = wordStats(s.myWords, s.today);
  const played = s.myWords.length + s.daily.filter((r) => r.person_id === s.me.id).length;
  const signOut = async () => {
    await forgetAlerts();
    await backend.signOut();
    location.href = location.pathname + (isDemo ? '?demo=1' : '');
  };
  const games = groupGames();
  const f = s.family;
  return html`<main class="tab-page me-page" id="main">
    <${LargeTitle} title="Me" />
    <header class="me-head">
      <${Avatar} person=${s.me} size=${96} />
      <h2>${s.me.name}</h2>
      <p><${Icon} name="flame" size=${16} />${played} played · ${Math.max(stats.current, myStreak())} day streak</p>
    </header>
    <section class="ios-section" aria-labelledby="my-games-title">
      <h2 id="my-games-title" class="ios-header">Your games</h2>
      <div>
        <${AllGamesCard} />
        ${games.map((g) => html`<${GameStatsCard} game=${g} key=${g.id} />`)}
      </div>
      <p class="ios-footer">Your group plays ${games.length} ${games.length === 1 ? 'game' : 'games'}. Change which in Group Settings below.</p>
    </section>
    <section class="ios-section" aria-labelledby="settings-title">
      <h2 id="settings-title" class="ios-header">Settings</h2>
      <div class="ios-list">
        <button class="ios-row" onClick=${openSettings} aria-label=${`Group, ${f?.name}`}>
          <span class="sq-icon emoji-mark" style=${`--tint:${tintFor(f?.id)}`} aria-hidden="true">${groupMark(f)}</span>
          <span class="row-label">Group</span><span class="row-value">${f?.name}</span>${chevron}
        </button>
        <button class="ios-row" onClick=${() => set({ picking: true })}>
          <${SquareIcon} icon="group" tint="#0088FF" /><span class="row-label">Your Groups</span>
          <span class="row-value">${s.groups.length}</span>${chevron}
        </button>
        <${AlertsCard} />
        <${InstallRow} />
      </div>
    </section>
    <${BlockedPeople} />
    <${SignInMethods} />
    <section class="ios-section" aria-labelledby="account-title">
      <h2 id="account-title" class="ios-header">Account</h2>
      <div class="ios-list no-icons">
        <button class="ios-row action" onClick=${() => setConfirming(true)}>Sign Out</button>
        ${confirming && html`<div class="confirm" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text">
          <h3 id="confirm-title">Sign out of Kin-Chat?</h3>
          <p id="confirm-text" class="muted small">You'll need to sign in with the same Apple or Google account to get back into your groups.
            Anything not yet saved on this device (an unfinished game) is only here.</p>
          <div class="button-row start">
            <button class="btn filled danger" onClick=${signOut}>Sign Out</button>
            <button class="btn text" onClick=${() => setConfirming(false)}>Cancel</button>
          </div>
        </div>`}
      </div>
      <p class="ios-footer">${isDemo ? 'Demo group, on this device only.' : `Signed in as ${s.user?.email || 'you'}.`} Your results are saved to your group,
        so you can sign in on any phone and pick up where you left off. Games you've started but not finished stay on this device.</p>
    </section>
    <p class="me-foot">Kin-Chat for the web · <a href="../privacy.html">Privacy</a> · <a href="../terms.html">Terms</a></p>
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// Shell

const TABS = [
  { id: 'today', label: 'Today', icon: 'apps' },
  { id: 'chat', label: 'Chat', Glyph: ChatTabIcon, a11y: chatTabLabel },
  { id: 'league', label: 'League', icon: 'trophyFill' },
  { id: 'me', label: 'Me', icon: 'personCircle' },
];

function NavBar() {
  const s = useStore();
  return html`<nav class="nav-bar glass" aria-label="Main">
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
  if (s.game === 'more') return html`<${MoreGames} key=${s.family.id} />`;
  const games = { word: WordGame, groups: GroupsGame, closest: ClosestGame, ...Object.fromEntries(EXTRA_GAMES.map((x) => [x.id, x.Game])) };
  // Someone's game and a person's page open over a game's results too.
  if (s.game && s.puzzles[s.game]) return html`<${games[s.game]} key=${s.game + s.today} /><${TheirGameSheet} />`;
  // A person's page, and You vs them over it: full pages, each with Back.
  if (s.personPage) return html`<${VsPage} key=${s.personPage} /><${TheirGameSheet} />`;
  if (s.personDay && person(s.personDay)) return html`<${PersonDayPage} key=${s.personDay} /><${TheirGameSheet} />`;
  const Page = { today: Today, chat: Chat, league: League, me: Me }[s.tab];
  return html`<div class="shell">${isDemo && html`<p class="demo-banner">Demo group · nothing here is saved to Kin-Chat</p>`}<${Page} /><${NavBar} />
    <${TheirGameSheet} /><${InviteSheet} /><${GroupPicker} /></div>`;
}

set({ allGroups: local.get('today.allGroups', false) });
render(html`<${App} />`, document.getElementById('app'));
boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // A home-screen app is rarely fully closed, so look for a new version whenever it comes back on screen,
  // and switch to it as soon as it's ready: straight away, or once I'm out of a game (progress is saved).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let pending = false;
  const reloadWhenFree = () => {
    if (state.game || state.personDay || state.personPage || state.theirGame) return;
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || pending) return;
    pending = true;
    reloadWhenFree();
    window.addEventListener('popstate', () => setTimeout(reloadWhenFree, 300));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadWhenFree(); });
  });
}
