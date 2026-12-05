// Kin-Chat's daily games on the web: sign in, join a group, then Today, League and Me (and switch groups).
import { html, render, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import {
  wordPoints, wordStats, standings, groupsSummary, closestFormat, firstName, dayDate, weekStart, addDays,
} from './core.js';
import {
  state, set, useStore, boot, refresh, flushUnsaved, joined, cancelJoin, switchGroup, reloadGroups, backend, isDemo, local,
  person, nameOf, leagueWord, leagueDaily, myWord, myDaily, openGame, closeGame, openTab, openSettings, gamesOn, isOrganizer,
  openTheirGame, closeTheirGame, openPerson, closePerson, openPersonDay, closePersonDay, playOf, boardWord, boardDaily, finishedToday, created,
  voters, addSolo, removeSolo, openSuggestions, declinedUntil, suggestGame, voteGame, withdrawSuggestion, swapGame, openMoreGames,
} from './state.js';
import { friendly } from './backend.js';
import { APPLE_WEB } from './config.js';
import { Icon, GoogleLogo, Avatar, Countdown, Sheet, useToast } from './ui.js';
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
        : html`<p class="lead">${s.code ? "You're invited to your family's daily puzzles." : 'Three little puzzles a day, with your family.'}</p>`}
    </${Brand}>
    <ul class="game-preview" aria-label="Today's games">
      ${BASE_GAMES.map((g) => html`<li class=${`g-${g.id}`}><span class="game-icon"><${Icon} name=${g.icon} /></span>
        <strong>${g.title}</strong><small>${g.pitch}</small></li>`)}
    </ul>
    <div class="signin-actions">
      ${methods.map((m) => html`<${SignInButton} provider=${m} busy=${busy === m} disabled=${!!busy} onClick=${() => go(m)} />`)}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <p class="fine-print">${methods.length > 1 ? 'Apple or Google' : 'Google'} only signs you in, so you can pick up on any phone. In the family you're the name you choose.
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
  return html`<section class="card" aria-labelledby="signin-title">
    <h2 id="signin-title" class="card-title">Sign-in</h2>
    <ul class="signin-methods">
      ${['apple', 'google'].map((p) => html`<li>
        <span class="signin-name">${p === 'apple' ? html`<${AppleLogo} />` : html`<${GoogleLogo} />`} ${name(p)}</span>
        ${methods.includes(p)
          ? html`<span class="linked">✓ Linked</span>
              ${methods.length > 1 && html`<button class="btn text small" disabled=${busy} onClick=${() => act(() => backend.unlinkSignIn(p))}>Unlink</button>`}`
          : html`<span class="muted">Not linked</span>`}
      </li>`)}
    </ul>
    ${choices.filter((p) => !methods.includes(p)).map((p) => html`<${SignInButton} provider=${p} label=${`Link ${name(p)}`}
      disabled=${busy || isDemo} onClick=${() => act(() => backend.linkSignIn(p))} />`)}
    <p class="muted small">Link both and you can sign in with either one, on any phone or computer.</p>
    ${message && html`<p class="small" role="status">${message}</p>`}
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
    // The Daily Word keeps its guesses under my account, like word.js (guessesKey).
    const n = local.get(`word.${s.today}.${s.user.id}`, []).length;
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

/** "Joan played", "Joan and Chris played", "Joan, Chris and 2 others played". Names only, never scores. */
function playedLine(ids) {
  const names = ids.map(nameOf);
  return `${names.length <= 3 ? andList(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`} played`;
}

/** "A", "A and B", "A, B and C". */
const andList = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const pointsWord = (n) => `${n} ${n === 1 ? 'point' : 'points'}`;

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
          : html`<span class=${points ? 'pts' : ''}>${points ? `⭐ ${pointsWord(points)} today` : 'Play one to start a streak'}</span>`}
      </span>
    </span>
    <${Countdown} label="New games in" seconds=${false} />
  </section>`;
}

/** One of today's games: what it is, where I am with it, who else has played, and one big button. */
function GameRow({ game, st, next, note, children }) {
  const missing = st.status === 'missing';
  const cta = { fresh: 'Play', midway: 'Continue', done: 'See results', missing: 'Soon' }[st.status];
  const status = {
    fresh: 'Not started', midway: st.line || 'In progress', done: `Done · ${pointsWord(st.points || 0)}`, missing: 'Not ready yet',
  }[st.status];
  const others = note ? [] : othersPlayed(game.id);
  return html`<li class=${`game-row g-${game.id} ${st.status} ${next ? 'next' : ''}`}>
    <button class="game-row-btn" onClick=${() => !missing && openGame(game.id)} disabled=${missing}>
      <span class="game-icon"><${GameIcon} game=${game} /></span>
      <span class="game-text">
        ${next && html`<span class="next-badge">Next</span>`}
        <strong>${game.title}</strong>
        <span class="game-status">${status}</span>
        ${others.length > 0 && html`<span class="played-by">
          <span class="avatar-row" aria-hidden="true">${others.slice(0, 4).map((id) => html`<${Avatar} person=${person(id)} size=${26} key=${id} />`)}</span>
          <span>${playedLine(others)}</span>
        </span>`}
        ${note && html`<span class="played-by solo-note">${note}</span>`}
      </span>
      <span class="cta">${cta}</span>
    </button>
    ${children}
  </li>`;
}

/** The group today: everyone who's played, best first. Tap someone for their page. */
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
  const name = s.family?.name || 'Your group';
  return html`<section class="card group-board" aria-labelledby="group-board-title">
    <div class="card-head">
      <h2 id="group-board-title" class="card-title">${name} today</h2>
      <button class="btn text" onClick=${() => openTab('league')}>League</button>
    </div>
    ${!board.length && html`<p class="muted">Nobody's played yet today. Be the first.</p>`}
    <ol class="list">
      ${board.map((r) => html`<li key=${r.id}>
        <button class=${`list-row board-person ${r.id === s.me.id ? 'me' : ''}`} onClick=${() => openPersonDay(r.id)}>
          <span class="rank" aria-label=${scored ? `Rank ${r.rank}` : null}>${!scored ? '' : r.points > 0 ? medal(r.rank) || r.rank : r.rank}</span>
          <span class="avatar-wrap"><${Avatar} person=${person(r.id)} size=${44} />${r.rank === 1 && r.points > 0 && html`<span class="crown" aria-hidden="true">👑</span>`}</span>
          <span class="list-text"><strong>${nameOf(r.id)}</strong><small>${r.played} of ${games.length} ${games.length === 1 ? 'game' : 'games'}</small></span>
          <span class="list-trailing big-points">${r.points}<small>${r.points === 1 ? 'pt' : 'pts'}</small></span>
          <span class="go" aria-hidden="true">›</span>
        </button>
      </li>`)}
    </ol>
    ${waiting.length > 0 && html`<div class="still-to-play">
      <h3 class="sub-title">Still to play</h3>
      <ul class="waiting">${waiting.map((p) => html`<li key=${p.id}><${Avatar} person=${p} size=${32} /><span>${firstName(p.name)}</span></li>`)}</ul>
    </div>`}
    ${board.length > 0 && html`<p class="fine-print">Tap someone to see their games.${locked.length
      ? ` Points count only games you've finished. Finish ${andList(locked.map((g) => g.title))} to see everyone's.` : ''}</p>`}
  </section>`;
}

function Today() {
  const s = useStore();
  const date = dayDate(s.today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const plan = groupGames().map((g) => ({ game: g, state: gameState(g.id) }));
  const next = plan.find((g) => g.state.status === 'fresh' || g.state.status === 'midway');
  return html`<main class="tab-page" id="main">
    <${GroupBar} />
    <header class="page-head">
      <h1>Today</h1>
      <p class="muted">${date}</p>
    </header>
    <${InstallOffer} />
    <${ProgressRow} plan=${plan} />
    <${AlertsNudge} played=${plan.some((g) => g.state.status === 'done')} />
    <${VoteCards} />
    <section aria-labelledby="games-title">
      <h2 id="games-title" class="section-title">Today's games</h2>
      <ul class="game-rows">${plan.map((g) => html`<${GameRow} game=${g.game} st=${g.state} next=${g === next} key=${g.game.id} />`)}</ul>
      <${AddGameRow} />
    </section>
    <${JustForYou} />
    <${GroupTodayBoard} />
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// New games: a game joins the group when most of it says yes. Anyone can play any game on their own.

/** The games this group doesn't play, in their usual order. */
const otherGames = () => GAMES.filter((g) => !gamesOn().includes(g.id));
const groupName = () => state.family?.name || 'your group';
const longDate = (d) => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const openFor = (game) => openSuggestions().find((x) => x.game === game);
const myVote = (x) => (x.yes.includes(state.me.id) ? 'yes' : x.no.includes(state.me.id) ? 'no' : null);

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

/** Suggesting one game to the group, or where its suggestion stands: votes, "said no", or one already waiting. */
function SuggestControls({ game, onAdded, label }) {
  const s = useStore();
  const { busy, run, errorView } = useAction();
  const name = groupName();
  const suggestLabel = label || `Suggest to ${name}`;
  const added = (status) => { if (status === 'added') onAdded?.(game); };
  const x = openFor(game);
  const declined = !x && declinedUntil(game);
  const waiting = !x && openSuggestions().find((o) => o.suggested_by === s.me.id);
  let body;
  if (x) {
    const vote = myVote(x);
    const mine = x.suggested_by === s.me.id;
    body = html`<p class="suggest-status">Suggested by ${mine ? 'you' : nameOf(x.suggested_by)} · ${x.yes.length} of ${x.needed} yes</p>
      ${vote === 'yes'
        ? html`<p class="suggest-note">You said yes · waiting for the group</p>
          ${mine && html`<button class="btn text" disabled=${busy} onClick=${run(() => withdrawSuggestion(x.id))}>Take it back</button>`}`
        : html`${vote === 'no' && html`<p class="suggest-note">You said no thanks.</p>`}
          <div class="button-row start">
            <button class="btn filled" disabled=${busy} onClick=${run(async () => added(await voteGame(x.id, true)))}>Vote yes</button>
            ${vote !== 'no' && html`<button class="btn outlined" disabled=${busy} onClick=${run(() => voteGame(x.id, false))}>No thanks</button>`}
          </div>`}`;
  } else if (declined) {
    body = html`<p class="suggest-note">The group said no on ${longDate(declined.on)}. You can suggest it again after ${longDate(declined.until)}.</p>
      <button class="btn filled big wide" disabled>${suggestLabel}</button>`;
  } else if (waiting) {
    body = html`<button class="btn filled big wide" disabled>${suggestLabel}</button>
      <p class="suggest-note">You already have ${gameInfo(waiting.game)?.title || 'a game'} waiting for the group. Once they've decided, you can suggest another.</p>`;
  } else {
    body = html`<button class="btn filled big wide" disabled=${busy} onClick=${run(async () => added(await suggestGame(game)))}>
      ${busy ? 'Suggesting…' : suggestLabel}</button>`;
  }
  return html`<div class="suggest-controls">${body}${errorView}</div>`;
}

/** Today, under the games: the way to every other game. Gone once the group plays them all. */
function AddGameRow() {
  useStore();
  const n = otherGames().length;
  if (!n) return null;
  return html`<button class="add-game-row" onClick=${openMoreGames}>
    <span class="add-game-plus" aria-hidden="true">＋</span>
    <span class="add-game-text"><strong>Add a game</strong>
      <span>${n} more ${n === 1 ? 'game' : 'games'} to try. Play one on your own, or suggest it to ${groupName()}.</span></span>
    <span class="go" aria-hidden="true">›</span>
  </button>`;
}

/** More games: every game the group doesn't play, each to play alone or suggest to the group. */
function MoreGames() {
  const s = useStore();
  // Games the group took on while this page was open: they stay, saying so.
  const [added, setAdded] = useState([]);
  const name = groupName();
  const list = GAMES.filter((g) => !gamesOn().includes(g.id) || added.includes(g.id));
  return html`<div class="game settings-page more-games">
    <header class="game-bar">
      <button class="icon-btn" onClick=${closeGame} aria-label="Back"><${Icon} name="back" /></button>
      <div class="game-bar-title"><h1>More games</h1><p>${groupEmoji(s.family)} ${name}</p></div>
      <span class="icon-btn-spacer"></span>
    </header>
    <main class="settings-body" id="main">
      <p class="more-intro">A game joins ${name} when most of the group says yes. You can always play any game on your own.</p>
      ${!list.length && html`<p class="muted">${name} already plays every game.</p>`}
      ${list.map((g) => {
        const ready = !!s.puzzles[g.id];
        const on = gamesOn().includes(g.id);
        return html`<section class=${`card more-card g-${g.id}`} key=${g.id} aria-labelledby=${`more-${g.id}`}>
          <div class="more-head">
            <span class="game-icon"><${GameIcon} game=${g} /></span>
            <span class="more-text"><h2 id=${`more-${g.id}`}>${g.title}</h2><p>${g.pitch}</p></span>
          </div>
          ${on
            ? html`<p class="suggest-added"><${Icon} name="check" size=${22} /> Added to ${name}. It's in Today's games now.</p>
              <button class="btn filled big wide" disabled=${!ready} onClick=${() => swapGame(g.id)}>Play ${g.title}</button>`
            : html`<button class="btn outlined big wide" disabled=${!ready} onClick=${() => playAlone(g.id)}>${ready ? 'Play on my own' : 'Not ready yet'}</button>
              <${SuggestControls} game=${g.id} onAdded=${(id) => setAdded((a) => [...a, id])} />`}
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
    <div class="more-head">
      <span class="game-icon"><${GameIcon} game=${g} /></span>
      <span class="more-text">
        <h3 id=${`vote-${x.id}`}>🗳 ${mine ? `You suggested ${g.title}` : `${nameOf(x.suggested_by)} wants to add ${g.title}`}</h3>
        <p>${g.pitch}</p>
      </span>
    </div>
    <p class="vote-count">${x.yes.length} of ${x.needed} said yes</p>
    ${mine ? html`<p class="suggest-note">Waiting for the group</p>
        <button class="btn text" disabled=${busy} onClick=${run(() => withdrawSuggestion(x.id))}>Take it back</button>`
      : vote && !changing ? html`<p class="suggest-note">You said ${vote} · <button class="link" onClick=${() => setChanging(true)}>Change</button></p>`
      : html`<div class="vote-buttons">
          <button class="btn filled big" disabled=${busy} onClick=${cast(true)}>Add it</button>
          <button class="btn outlined big" disabled=${busy} onClick=${cast(false)}>No thanks</button>
        </div>`}
    ${errorView}
  </section>`;
}

/** Games I play on my own (and any the group doesn't play that I've finished today): mine only, never the group's. */
function JustForYou() {
  const s = useStore();
  const list = GAMES.filter((g) => !gamesOn().includes(g.id) && s.puzzles[g.id] && (s.solo.includes(g.id) || finishedToday(g.id)));
  if (!list.length) return null;
  const note = `Just for you. Doesn't count in ${groupName()}.`;
  return html`<section aria-labelledby="solo-title">
    <h2 id="solo-title" class="section-title">Just for you</h2>
    <ul class="game-rows">${list.map((g) => html`<${GameRow} game=${g} st=${gameState(g.id)} note=${note} key=${g.id}>
      ${s.solo.includes(g.id) && !finishedToday(g.id)
        && html`<button class="btn text solo-remove" onClick=${() => removeSolo(g.id)} aria-label=${`Remove ${g.title} from Just for you`}>Remove</button>`}
    </${GameRow}>`)}</ul>
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// Groups: the bar at the top of Today and League, the picker sheet and group settings

/**
 * In more than one group: a row of big buttons, one per group, to switch with a tap, then "＋ Groups".
 * In just one: its name, plainly, and an Invite button.
 */
function GroupBar() {
  const s = useStore();
  const [picking, setPicking] = useState(false);
  const bar = useRef();
  const f = s.family;
  // The current group in view, without moving the page itself.
  useEffect(() => {
    const on = bar.current?.querySelector('[aria-current]');
    if (on) bar.current.scrollLeft = on.offsetLeft - 16; // .group-bar is position: relative
  }, [f?.id]);
  const sheet = html`<${GroupPicker} open=${picking} onClose=${() => setPicking(false)} />`;
  if (s.groups.length < 2) {
    return html`<div class="group-head">
      <p class="group-head-name"><span aria-hidden="true">${groupEmoji(f)}</span> ${f?.name || 'Your group'}</p>
      <button class="btn outlined" onClick=${() => set({ inviting: true })}><${Icon} name="share" size=${20} /> Invite</button>
    </div>`;
  }
  return html`<nav class="group-bar" aria-label="Your groups" ref=${bar}>
    ${s.groups.map(({ family }) => {
      const active = family.id === f?.id;
      return html`<button key=${family.id} class=${`group-pill ${active ? 'active' : ''}`} aria-current=${active ? 'true' : null}
          onClick=${() => switchGroup(family.id, { tab: s.tab })}>
        <span aria-hidden="true">${groupEmoji(family)}</span><span>${family.name}</span>
      </button>`;
    })}
    <button class="group-pill more" aria-haspopup="dialog" onClick=${() => setPicking(true)}>＋ Groups</button>
    ${sheet}
  </nav>`;
}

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
  // A game that's off, turned on in a group of several: suggested to the group instead.
  const [offer, setOffer] = useState(null);
  const [toastView, toast] = useToast();
  const only = s.groups.length < 2;
  const many = voters() > 1;
  const changed = name.trim() !== f.name || emoji.trim() !== (f.emoji || '') || games.join() !== gamesOn().join();
  const toggle = (id, e) => {
    if (!games.includes(id) && (many || !organizer)) {
      e.currentTarget.checked = false;
      setOffer(offer === id ? null : id);
      return;
    }
    setGames(GAMES.map((g) => g.id).filter((g) => (g === id) !== games.includes(g)));
  };
  const onAdded = (id) => {
    setGames((list) => GAMES.map((g) => g.id).filter((g) => g === id || list.includes(g)));
    setOffer(null);
    toast(`Added to ${f.name}`);
  };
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
        <p class="muted small note">A game that's off leaves this group's Today and League. Keep at least one on.${many
          ? ' A new game joins when most of the group says yes.' : ''}</p>
        <div class="game-toggles">
          ${GAMES.map((g) => {
            const on = games.includes(g.id);
            const waiting = !on && openFor(g.id);
            return html`<div key=${g.id}>
              <label class=${`switch-row g-${g.id}`}>
                <span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span>
                <span><strong>${g.title}</strong><small>${g.pitch}</small>
                  ${waiting && offer !== g.id && html`<small class="switch-note">Suggested · ${waiting.yes.length} of ${waiting.needed} said yes</small>`}</span>
                <input type="checkbox" role="switch" class="switch" checked=${on} onChange=${(e) => toggle(g.id, e)}
                  aria-expanded=${!on && many ? String(offer === g.id) : null}
                  disabled=${on ? !organizer || games.length === 1 : !organizer && !many} />
              </label>
              ${offer === g.id && html`<div class="suggest-offer">
                <p>New games join ${f.name} when most of the group says yes. Suggest it, and everyone can vote on Today.</p>
                <${SuggestControls} game=${g.id} label="Suggest to the group" onAdded=${onAdded} />
              </div>`}
            </div>`;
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
    <${GroupBar} />
    <header class="page-head">
      <p class="eyebrow">${fmt(start)} – ${fmt(addDays(start, 6))}</p>
      <h1>League</h1>
      <p class="muted">Every game counts, up to 6 points each a day. A new week starts Monday.</p>
    </header>
    <section class="card standings" aria-labelledby="week-title">
      <h2 id="week-title" class="card-title">This week</h2>
      ${!rows.length && html`<p class="muted">No games yet this week. Play one to get on the board.</p>`}
      <ol class="list">
        ${rows.map((r) => html`<li key=${r.person_id}>
          <button class=${`list-row board-person ${r.person_id === s.me.id ? 'me' : ''}`} onClick=${() => openPersonDay(r.person_id)}>
            <span class="rank" aria-label=${`Rank ${r.rank}`}>${rows.length > 1 && medal(r.rank) && r.rank < rows.length ? medal(r.rank) : r.rank}</span>
            <${Avatar} person=${person(r.person_id)} size=${44} />
            <span class="list-text"><strong>${nameOf(r.person_id)}</strong><small>${r.played} ${r.played === 1 ? 'game' : 'games'} this week</small></span>
            <span class="list-trailing big-points">${r.points}<small>pts</small></span>
            <span class="go" aria-hidden="true">›</span>
          </button>
        </li>`)}
      </ol>
      <${LeagueShare} rows=${rows} />
    </section>
    <h2 class="section-title">Today</h2>
    <div class="per-game">
      ${perGame.map((g) => html`<section class=${`card mini-league g-${g.id}`} aria-label=${`${g.title} today`}>
        <h3><span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span>${g.title}</h3>
        ${!finishedToday(g.id) ? html`<p class="muted">Finish today's ${g.title} to see the board.</p>`
          : g.list.length ? html`<ul class="list compact">${g.list.map((e) => html`<li key=${e.id}>
            <button class=${`list-row board-person ${e.id === s.me.id ? 'me' : ''}`} onClick=${() => openTheirGame(e.id, g.id, s.today)}
                aria-label=${`See ${e.id === s.me.id ? 'your' : `${nameOf(e.id)}'s`} ${g.title}: ${pointsWord(e.points)}`}>
              <${Avatar} person=${person(e.id)} size=${32} /><span class="list-text"><strong>${nameOf(e.id)}</strong></span>
              <span class="list-trailing">+${e.points}</span><span class="go" aria-hidden="true">›</span>
            </button></li>`)}</ul>`
          : html`<p class="muted">Nobody yet</p>`}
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

/** A full page's top bar: a labelled Back button. */
const PageBar = ({ onBack }) => html`<header class="page-bar">
  <button class="btn text back-btn" onClick=${onBack}><${Icon} name="back" size=${22} /> Back</button>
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
        <${Avatar} person=${p} size=${72} />
        <h1 class="page-title">${p?.name || name}${isMe ? ' (you)' : ''}</h1>
        <p class="person-today">Today: ${played} of ${games.length} ${games.length === 1 ? 'game' : 'games'}${seen ? ` · ${pointsWord(points)}` : ''}</p>
      </header>
      ${games.map(({ g, row, open }) => {
        const Play = PLAYS[g.id];
        return html`<section class=${`card person-game-card g-${g.id}`} key=${g.id} aria-labelledby=${`pg-${g.id}`}>
          <h2 class="pg-title" id=${`pg-${g.id}`}>
            <span class="game-icon small"><${GameIcon} game=${g} size=${18} /></span><span>${g.title}</span>
            ${row && open && html`<span class="points-pill">${pointsWord(pointsOf(g.id, row))}</span>`}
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
      <header class="person-head">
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
                <span class="game-icon tiny"><${GameIcon} game=${g} size=${14} /></span>
                <span class="vs-name">${g?.short || g?.title}</span>
                ${!isMe && html`<span class=${`vs-pts ${x.mine && (!x.theirs || a > b) ? 'win' : ''}`}>${x.mine ? a : '–'}</span>`}
                <span class=${`vs-pts ${x.theirs && (isMe || !x.mine || b > a) ? 'win' : ''}`}>${x.theirs ? b : '–'}</span>
                <span class="go" aria-hidden="true">${open ? '›' : ''}</span>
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

/** Every game the group has on, in order: today, and the last two weeks. */
function MyGames() {
  const s = useStore();
  const since = addDays(s.today, -13);
  const games = groupGames();
  return html`<section class="card" aria-labelledby="my-games-title">
    <h2 id="my-games-title" class="card-title">Your games</h2>
    <ul class="my-games">
      ${games.map((g) => {
        const mine = (g.id === 'word' ? s.myWords : s.daily.filter((r) => r.person_id === s.me.id && r.game === g.id)).filter((r) => r.day >= since);
        const points = mine.reduce((t, r) => t + pointsOf(g.id, r), 0);
        const best = Math.max(0, ...mine.map((r) => pointsOf(g.id, r)));
        const st = gameState(g.id);
        const today = st.status === 'done' ? `Done · ${pointsWord(st.points || 0)}` : st.status === 'midway' ? 'In progress' : 'Not played yet';
        return html`<li class=${`my-game g-${g.id}`} key=${g.id}>
          <span class="game-icon"><${GameIcon} game=${g} /></span>
          <span class="my-game-text">
            <strong>${g.title}</strong>
            <span>Today: ${today}</span>
            <span>${mine.length ? `Last 2 weeks: played ${mine.length} · ${pointsWord(points)} · best ${best}` : 'Last 2 weeks: not played yet'}</span>
          </span>
        </li>`;
      })}
    </ul>
    <p class="my-games-note">Your group plays ${games.length} ${games.length === 1 ? 'game' : 'games'}.
      ${' '}<button class="link" onClick=${openSettings}>Change which in Group settings</button>.</p>
  </section>`;
}

/** Groups, from Me too: the same sheet as "＋ Groups" (start, join, invite, settings). */
function MyGroups() {
  const s = useStore();
  const [picking, setPicking] = useState(false);
  const n = s.groups.length;
  return html`<section class="card" aria-labelledby="my-groups-title">
    <h2 id="my-groups-title" class="card-title">Your groups</h2>
    <p class="muted">${n > 1 ? `You're in ${n} groups.` : `You're in ${s.family?.name || 'one group'}.`} Invite people, start or join another group, or change settings.</p>
    <button class="btn outlined my-groups-btn" aria-haspopup="dialog" onClick=${() => setPicking(true)}><${Icon} name="group" size=${20} /> Groups</button>
    <${GroupPicker} open=${picking} onClose=${() => setPicking(false)} />
  </section>`;
}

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
    <${MyGames} />
    ${gamesOn().includes('word') && html`<section class="card" aria-labelledby="word-stats-title">
      <h2 id="word-stats-title" class="card-title">Daily Word: your record</h2>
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
    </section>`}
    <${MyGroups} />
    <${InstallCard} />
    <${AlertsCard} />
    <${BlockedPeople} />
    <${SignInMethods} />
    <section class="card account" aria-labelledby="account-title">
      <h2 id="account-title" class="card-title">Account</h2>
      <p class="muted">${isDemo ? 'Demo family, on this device only.' : `Signed in as ${s.user?.email || 'you'}.`}</p>
      <p class="muted small">Your results are saved to your family, so you can sign in on any phone and pick up where you left off.
        Games you've started but not finished stay on this device.</p>
      <button class="btn outlined" onClick=${() => setConfirming(true)}><${Icon} name="logout" size=${18} /> Sign out</button>
      ${confirming && html`<div class="confirm" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text">
        <h3 id="confirm-title">Sign out of Kin-Chat?</h3>
        <p id="confirm-text" class="muted small">You'll need to sign in with the same Apple or Google account to get back into your family.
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
  if (s.game === 'more') return html`<${MoreGames} key=${s.family.id} />`;
  const games = { word: WordGame, groups: GroupsGame, closest: ClosestGame, ...Object.fromEntries(EXTRA_GAMES.map((x) => [x.id, x.Game])) };
  // Someone's game and a person's page open over a game's results too.
  if (s.game && s.puzzles[s.game]) return html`<${games[s.game]} key=${s.game + s.today} /><${TheirGameSheet} />`;
  // A person's page, and You vs them over it: full pages, each with Back.
  if (s.personPage) return html`<${VsPage} key=${s.personPage} /><${TheirGameSheet} />`;
  if (s.personDay && person(s.personDay)) return html`<${PersonDayPage} key=${s.personDay} /><${TheirGameSheet} />`;
  const Page = { today: Today, chat: Chat, league: League, me: Me }[s.tab];
  return html`<div class="shell">${isDemo && html`<p class="demo-banner">Demo family · nothing here is saved to Kin-Chat</p>`}<${Page} /><${NavBar} />
    <${TheirGameSheet} /><${InviteSheet} /></div>`;
}

render(html`<${App} />`, document.getElementById('app'));
boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
