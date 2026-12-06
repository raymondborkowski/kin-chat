// Alerts on the web (Web Push): the same nudges the iPhone app gets, for Android and everyone else.
// Never asks on its own: only a tap on "Turn on alerts" (the Me tab, or the card on Today after a
// first game) asks the browser, which Android requires anyway. Also opens what an alert was about
// (?open=word:<day>, ?open=chat:<id>, plus ?group=) once the app has loaded.
import { html, useEffect } from '../vendor/preact-htm.js';
import { WEB_PUSH_PUBLIC_KEY } from './config.js';
import { state, set, useStore, backend, isDemo, local, openGame, openTab, switchGroup, gamesOn } from './state.js';
import { Icon } from './ui.js';

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * What this browser can do about alerts:
 * 'ok'       can turn them on (or they're on)
 * 'blocked'  the person said no; only the browser's site settings can undo that
 * 'ios-home' iPhone/iPad Safari: Web Push works only from the Home Screen app (iOS 16.4+)
 * 'ios-old'  on the Home Screen, but iOS is older than 16.4
 * null       not offered at all (no Web Push here, or the server isn't set up for it yet)
 */
export function alertsSupport() {
  if (isIOS && !standalone()) return 'ios-home';
  if (!canPush) return isIOS ? 'ios-old' : null;
  if (!isDemo && !WEB_PUSH_PUBLIC_KEY) return null;
  return Notification.permission === 'denied' ? 'blocked' : 'ok';
}

const DEMO_KEY = 'kin.demoAlerts';
const NUDGE_KEY = 'alerts.nudged';
const turnedOn = () => { local.set(NUDGE_KEY, true); set({ alerts: 'on', alertsNudged: true }); };

async function subscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

const keyBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (sub) => {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k), b = keyBytes(WEB_PUSH_PUBLIC_KEY);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

/** Reads whether alerts are on in this browser into state.alerts ('on' | 'off'). */
export async function checkAlerts() {
  if (alertsSupport() !== 'ok') return set({ alerts: 'off' });
  if (isDemo) return set({ alerts: local.get(DEMO_KEY, false) && Notification.permission === 'granted' ? 'on' : 'off' });
  const sub = Notification.permission === 'granted' ? await subscription().catch(() => null) : null;
  set({ alerts: sub ? 'on' : 'off' });
  // Already on: register again, which is harmless and picks up groups joined since (and a browser
  // that changed hands). The server only keeps the latest owner.
  if (sub && sameKey(sub)) backend.registerWebPush(sub).catch((e) => console.warn('register alerts failed', e));
}

/** Must run straight from a tap: browsers only show the permission prompt for a user gesture. */
export async function turnOnAlerts() {
  set({ alerts: 'busy', alertsError: null });
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return set({ alerts: 'off', alertsError: permission === 'denied' ? null : 'Alerts are still off. Tap Turn on and choose Allow.' });
    const reg = await navigator.serviceWorker.ready;
    if (isDemo) {
      local.set(DEMO_KEY, true);
      await reg.showNotification('Kin-Chat alerts are on', {
        body: "This is a test. You'll get one when your group plays.", icon: 'icons/icon-192.png', tag: 'demo-test',
        data: { url: `?demo=1&open=${encodeURIComponent(`word:${state.today}`)}` },
      });
      return turnedOn();
    }
    let sub = await reg.pushManager.getSubscription();
    // Made with an older server key: those can't be reused.
    if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(WEB_PUSH_PUBLIC_KEY) });
    await backend.registerWebPush(sub);
    turnedOn();
  } catch (e) {
    console.warn('turning on alerts failed', e);
    set({ alerts: 'off', alertsError: "Couldn't turn on alerts. Check your connection and try again." });
  }
}

export async function turnOffAlerts() {
  set({ alerts: 'busy', alertsError: null });
  try {
    if (isDemo) local.set(DEMO_KEY, null);
    else await forgetAlerts();
  } finally {
    set({ alerts: 'off' });
  }
}

/** This browser stops getting alerts (turning them off, or signing out). Best effort: never blocks. */
export async function forgetAlerts() {
  if (isDemo || !canPush) return;
  const sub = await subscription().catch(() => null);
  if (!sub) return;
  await backend.unregisterWebPush(sub.endpoint).catch((e) => console.warn('unregister alerts failed', e));
  await sub.unsubscribe().catch(() => {});
}

// ---------------------------------------------------------------------------------------------
// The Me tab's switch, and Today's one-time card.

function AlertsHelp({ support }) {
  if (support === 'ios-home') return html`<p class="muted small">On iPhone and iPad, alerts work once Kin-Chat is on your Home Screen:
    tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and open it from there.</p>`;
  if (support === 'ios-old') return html`<p class="muted small">Alerts need iOS 16.4 or later. Update your iPhone in Settings, General, Software Update.</p>`;
  if (support === 'blocked') return html`<p class="muted small">Alerts are blocked for this site. Allow notifications in your browser's site settings
    (the icon next to the address), then come back here.</p>`;
  return null;
}

export function AlertsCard() {
  const s = useStore();
  const support = alertsSupport();
  useEffect(() => { if (s.alerts === undefined) checkAlerts(); }, []);
  if (!support) return null;
  const on = s.alerts === 'on';
  return html`${support === 'ok'
      ? html`<label class="ios-row alerts-card">
          <span class="sq-icon" style="--tint:#FF383C" aria-hidden="true"><${Icon} name="bellFill" /></span>
          <span class="row-label">Alerts<small>${on ? 'This device gets a nudge when your group plays.' : 'Get a nudge on this device when your group plays.'}</small></span>
          <input type="checkbox" role="switch" class="switch" checked=${on} disabled=${s.alerts === 'busy'}
            aria-label="Alerts on this device" onChange=${() => (on ? turnOffAlerts() : turnOnAlerts())} />
        </label>`
      : html`<div class="ios-row alerts-card">
          <span class="sq-icon" style="--tint:#FF383C" aria-hidden="true"><${Icon} name="bellFill" /></span>
          <span class="row-label">Alerts</span><span class="row-value">Off</span></div>
        <div class="ios-sub"><${AlertsHelp} support=${support} /></div>`}
    ${s.alertsError && html`<div class="ios-sub"><p class="error small" role="alert">${s.alertsError}</p></div>`}`;
}

/** Once, after a first finished game: the moment someone sees why they'd want it. */
export function AlertsNudge({ played }) {
  const s = useStore();
  const support = alertsSupport();
  useEffect(() => { if (s.alerts === undefined) checkAlerts(); }, []);
  const dismissed = s.alertsNudged || local.get(NUDGE_KEY, false);
  if (!played || !support || support === 'blocked' || s.alerts === 'on' || s.alerts === undefined || dismissed) return null;
  const close = () => { local.set(NUDGE_KEY, true); set({ alertsNudged: true }); };
  return html`<section class="card install-card alerts-nudge" aria-labelledby="nudge-title">
    <span class="install-icon"><${Icon} name="bell" /></span>
    <div>
      <h2 id="nudge-title">Get a nudge when your group plays</h2>
      ${support === 'ok'
        ? html`<p class="muted">We'll let you know when someone finishes today's games. Turn it off any time on Me.</p>
          <button class="btn filled" disabled=${s.alerts === 'busy'} onClick=${turnOnAlerts}>Turn on alerts</button>
          ${s.alertsError && html`<p class="small" role="alert">${s.alertsError}</p>`}`
        : html`<${AlertsHelp} support=${support} />`}
    </div>
    <button class="icon-btn install-close" aria-label="Not now" onClick=${close}><${Icon} name="close" size=${20} /></button>
  </section>`;
}

// ---------------------------------------------------------------------------------------------
// Opening what an alert was about. The push function sends the iPhone app's link as ?open=
// ("word:<day>", "chat:<id>", "post:<id>"...) and the group as ?group=.

/** Pages that open a link kind themselves register here, e.g. linkRoutes.chat = (id) => ...; */
export const linkRoutes = {};

const fromSearch = (search) => {
  const q = new URLSearchParams(search);
  return q.get('open') || q.get('group') ? { open: q.get('open') || '', group: q.get('group') } : null;
};
// Read now: loading a group clears the address bar.
let pending = fromSearch(location.search);

export async function followLink({ open, group }) {
  if (group && group !== state.family?.id && state.groups.some((g) => g.family.id === group)) await switchGroup(group);
  const i = open.indexOf(':');
  const [kind, id] = i < 0 ? [open, ''] : [open.slice(0, i), open.slice(i + 1)];
  if (linkRoutes[kind]) return linkRoutes[kind](id);
  if (kind === 'chat') set({ openChat: id }); // for the chat page, when there is one
  if (kind === 'word' && (!id || id === state.today) && state.puzzles.word && gamesOn().includes('word')) return openGame('word');
  // Anything the web app has no page for (yet): Today.
  openTab('today');
}

/** Call once the app is ready: opens the link the app was launched with, if any. */
export function followPendingLink() {
  if (!pending || state.phase !== 'ready') return;
  const link = pending;
  pending = null;
  followLink(link).catch((e) => console.warn('open link failed', e));
}

// Tapping an alert while Kin-Chat is already open: the service worker focuses it and says what to open.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.kin !== 'open') return;
    pending = fromSearch(new URL(e.data.url, location.href).search);
    followPendingLink();
  });
}
