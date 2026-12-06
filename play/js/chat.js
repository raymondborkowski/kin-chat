// The Chat tab: one chat per group, like the iPhone's (Kin/GroupChat.swift, Kin/ChatViews.swift). With several
// groups it opens on a list of them; with one it opens straight into that group's chat. Opening another
// group's chat brings that group into focus, so Today and the League follow.
import { linkRoutes } from './push.js';
import { html, useState, useEffect, useRef, useLayoutEffect } from '../vendor/preact-htm.js';
import { state, set, useStore, switchGroup, person, isDemo } from './state.js';
import { firstName } from './core.js';
import { Icon, Avatar, Sheet, MiniGrid, useToast, vibrate, tintFor } from './ui.js';
import {
  chat, start, stop, refreshAll, openedThread, closedThread, send, retry, unsend, react, report, setBlocked, setMuted,
  isBlocked, reactionsTo, typingPeople, typed, photoURL, preparePhoto, spoilerWord, mightSpoil, gameShare, preview,
  totalUnread, time, REACTIONS, REPORT_REASONS,
} from './chatStore.js';

const css = new URL('../css/chat.css', import.meta.url).href;
if (![...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === css)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = css;
  document.head.append(link);
}

// Material Symbols (Apache 2.0) the rest of the app doesn't use.
const GLYPHS = {
  chat: 'M4 3h11a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9.5L5 18.5V15H4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm16 4.2A3 3 0 0 1 23 10v6a3 3 0 0 1-3 3h-1v3.5L14.5 19H11a3 3 0 0 1-2.6-1.5l1.6-1.2h5a4 4 0 0 0 4-4z',
  send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
  more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  photo: 'M19 7v2.99s-1.99.01-2 0V7h-3s.01-1.99 0-2h3V2h2v3h3v2h-3zm-3 4V8h-3V5H5c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2v-8h-3zM5 19l3-4 2 3 3-4 4 5H5z',
  flag: 'M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z',
  block: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9C4.63 15.55 4 13.85 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1C19.37 8.45 20 10.15 20 12c0 4.42-3.58 8-8 8z',
  undo: 'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
  bellOff: 'M20 18.69 7.84 6.14 5.27 3.49 4 4.76l2.8 2.8v.01c-.52.99-.8 2.16-.8 3.42v5l-2 2v1h13.73l2 2L21 19.72l-1-1.03zM12 22c1.11 0 2-.89 2-2h-4c0 1.11.89 2 2 2zm6-7.32V11c0-3.08-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68c-.15.03-.29.08-.42.12-.1.03-.2.07-.3.11h-.01c-.01 0-.01 0-.02.01-.23.09-.46.2-.68.31 0 0-.01 0-.01.01L18 14.68z',
  bell: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  eyeOff: 'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z',
};
const Glyph = ({ name, size = 24 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d=${GLYPHS[name]} /></svg>`;

const me = () => state.me?.id;
const groupEmoji = (family) => family?.emoji || '👪';
const nameOf = (id) => firstName(person(id)?.name || 'Someone');
const coarse = () => matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------------------------------------
// Times, like Messages

const sameDay = (a, b) => a.toDateString() === b.toDateString();
const clock = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function listStamp(iso) {
  const d = new Date(iso), now = new Date(), y = new Date(now - 864e5);
  if (sameDay(d, now)) return clock(d);
  if (sameDay(d, y)) return 'Yesterday';
  if (now - d < 7 * 864e5) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { year: '2-digit', month: 'numeric', day: 'numeric' });
}
function headerStamp(iso) {
  const d = new Date(iso), now = new Date();
  if (sameDay(d, now)) return `Today ${clock(d)}`;
  if (sameDay(d, new Date(now - 864e5))) return `Yesterday ${clock(d)}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} at ${clock(d)}`;
}

// ---------------------------------------------------------------------------------------------
// Keeping the chat in step with the group in focus (mounted once, in App)

let lastRefresh = 0;
export function useChatSync() {
  const s = useStore();
  const key = s.phase === 'ready' && s.me ? s.family?.id : null;
  useEffect(() => {
    if (!key) return undefined;
    start(key);
    return () => { stop(); };
  }, [key]);
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 3000) return;
      lastRefresh = Date.now();
      refreshAll();
    };
    document.addEventListener('visibilitychange', again);
    addEventListener('focus', again);
    addEventListener('online', again);
    return () => { document.removeEventListener('visibilitychange', again); removeEventListener('focus', again); removeEventListener('online', again); };
  }, []);
}

/** The Chat tab's icon in the nav bar, with unread across every group's chat. */
export function ChatTabIcon() {
  useStore();
  const n = totalUnread();
  return html`<span class="chat-tab-icon"><${Glyph} name="chat" />
    ${n > 0 && html`<span class="chat-badge" aria-hidden="true">${n > 99 ? '99+' : n}</span>`}</span>`;
}

/** The Chat tab's name for screen readers, with its unread count. */
export const chatTabLabel = () => { const n = totalUnread(); return n ? `Chat, ${n} unread` : 'Chat'; };

// ---------------------------------------------------------------------------------------------
// Opening and closing a thread. Android's back button closes it.

function openThread(groupId) {
  history.pushState({ chat: 'thread' }, '');
  set({ chatThread: true });
  if (groupId !== state.family?.id) switchGroup(groupId, { tab: 'chat' });
}
function closeThread() {
  if (history.state?.chat) history.back();
  else set({ chatThread: false });
}
addEventListener('popstate', (e) => { if (state.chatThread && !e.state?.chat) set({ chatThread: false }); });

// An alert about a chat message opens that group's chat (the alert's link already switched to the group).
linkRoutes.chat = () => { set({ tab: 'chat' }); openThread(state.family?.id); };

export function Chat() {
  const s = useStore();
  const multi = s.groups.length > 1;
  return !multi || s.chatThread ? html`<${Thread} multi=${multi} key=${s.family?.id} />` : html`<${Inbox} />`;
}

// ---------------------------------------------------------------------------------------------
// The list: every group's chat, most recent first

function rows() {
  const word = spoilerWord();
  return state.groups.map((g) => {
    let last = null, who = '', mine = false, unread = 0, muted = false;
    if (g.family.id === chat.family) {
      const c = chat.conv;
      last = c?.last || null;
      mine = last?.author_id === me();
      who = last ? (mine ? 'You' : nameOf(last.author_id)) : '';
      unread = c?.unread || 0;
      muted = !!c?.muted;
    } else {
      const p = chat.previews[g.family.id];
      last = p?.last || null;
      mine = !!p?.mine;
      who = p ? (mine ? 'You' : p.author) : '';
      unread = p?.unread || 0;
      muted = !!p?.muted;
    }
    let line = 'No messages yet';
    if (last) {
      // Never today's answer before I've played it: that message stays veiled in the list too.
      const body = !mine && mightSpoil(last.text, word) ? "Might give away today's word 🙈" : preview(last);
      line = who ? `${who}: ${body}` : body;
    }
    return { group: g, last, line, unread, muted };
  }).sort((a, b) => time(b.last) - time(a.last));
}

function Inbox() {
  useStore();
  const list = rows();
  return html`<main class="tab-page chat-inbox" id="main">
    <header class="page-head"><div class="toolbar"><span></span>
      <button class="glass-circle accent" aria-label="Start a new group" onClick=${() => set({ phase: 'join', adding: true, starting: true })}><${Icon} name="add" size=${26} /></button>
    </div><h1>Chats</h1></header>
    <ul class="chat-rows" aria-label="Your groups' chats">
      ${list.map((r) => html`<li key=${r.group.family.id}>
        <button class="chat-row" onClick=${() => openThread(r.group.family.id)}
            aria-label=${`${r.group.family.name}${r.unread ? `, ${r.unread} unread` : ''}. ${r.line}`}>
          <span class="group-mark chat-mark" style=${`--tint:${tintFor(r.group.family.id)}`} aria-hidden="true">${groupEmoji(r.group.family)}</span>
          <span class="chat-row-text">
            <span class="chat-row-top">
              <strong>${r.group.family.name}</strong>
              ${r.muted && html`<span class="chat-muted" title="Alerts hidden"><${Glyph} name="bellOff" size=${14} /></span>`}
              ${r.last && html`<small class=${r.unread ? 'unread' : ''}>${listStamp(r.last.created_at)}</small>`}
            </span>
            <span class="chat-row-bottom">
              <span class="chat-row-preview">${r.line}</span>
              ${r.unread > 0 && html`<span class=${`chat-count ${r.muted ? 'muted' : ''}`}>${r.unread}</span>`}
            </span>
          </span>
          <span class="chevron" aria-hidden="true"><${Icon} name="chevronRight" size=${14} /></span>
        </button>
      </li>`)}
    </ul>
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// The thread

function Thread({ multi }) {
  const s = useStore();
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [sheet, setSheet] = useState(null); // { kind, message }
  const [revealed, setRevealed] = useState(() => new Set());
  const [viewing, setViewing] = useState(null);
  const [toastView, toast] = useToast();
  const listRef = useRef();
  const inputRef = useRef();
  const fileRef = useRef();
  const stick = useRef(true); // scrolled to the bottom: new messages keep it there
  const firstScroll = useRef(true);

  const c = chat.conv;
  const all = chat.messages;
  const list = (all || []).filter((m) => !isBlocked(m.author_id));
  const word = spoilerWord();
  const typing = typingPeople();
  const othersUnread = multi && Object.entries(chat.previews).some(([id, p]) => id !== chat.family && p.unread > 0 && !p.muted);
  const myLast = [...list].reverse().find((m) => m.author_id === me());

  // On screen: read receipts go out as messages arrive; leaving puts the keyboard state back.
  useEffect(() => {
    chat.open = true;
    openedThread();
    const vv = window.visualViewport;
    const fit = () => {
      const kb = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
      document.documentElement.style.setProperty('--chat-kb', `${kb}px`);
      if (stick.current) scrollToEnd();
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      chat.open = false;
      closedThread();
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      document.body.classList.remove('chat-typing');
    };
  }, []);

  const scrollToEnd = (smooth = false) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };
  // The latest message in view when the chat opens, when I send, and when one arrives while I'm at the bottom.
  const lastId = list.at(-1)?.id;
  useLayoutEffect(() => {
    if (!all) return;
    const mineJustNow = list.at(-1)?.author_id === me();
    if (firstScroll.current || stick.current || mineJustNow) scrollToEnd(!firstScroll.current);
    firstScroll.current = false;
  }, [lastId, !!all, typing.length]);

  const onScroll = (e) => {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const canSend = !!draft.trim() || !!photo;
  const submit = (e) => {
    e?.preventDefault();
    if (!canSend || !c) return;
    send(draft, { replyTo: replyTo?.id || null, photo });
    setDraft('');
    setReplyTo(null);
    setPhoto(null);
    stick.current = true;
    vibrate(6);
    if (inputRef.current) inputRef.current.style.height = '';
  };
  const onKeyDown = (e) => {
    // A computer's Enter sends (Shift+Enter for a new line); a phone's Enter is a new line.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse()) submit(e);
  };
  const onInput = (e) => {
    const el = e.currentTarget;
    setDraft(el.value);
    el.style.height = '';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
    if (el.value) typed();
  };
  const pickPhoto = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      const p = await preparePhoto(file);
      setPhoto({ ...p, url: await photoURL(p.name) });
      inputRef.current?.focus();
    } catch {
      toast("That photo couldn't be opened. Try another one.", 2600);
    }
  };
  // After the sheet has closed (a closing dialog hands focus back to whatever had it before).
  const startReply = (m) => { setSheet(null); setReplyTo(m); setTimeout(() => inputRef.current?.focus(), 60); };
  const showOriginal = (id) => {
    const el = listRef.current?.querySelector(`[data-id="${id}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.classList.add('flash');
    setTimeout(() => el?.classList.remove('flash'), 1200);
  };

  const status = (m) => {
    if (m.failed) return 'Not delivered. Tap to try again.';
    if (m.sending) return 'Sending…';
    const readers = Object.entries(c?.members || {}).filter(([id, at]) => id !== me() && Date.parse(at) >= time(m)).length;
    // Just "Read", never when: nobody should feel watched for taking their time to reply.
    return readers ? `Read by ${readers}` : 'Delivered';
  };

  let body;
  if (chat.failed) {
    body = html`<div class="chat-empty"><h2>Chat isn't loading</h2><p class="muted">Check your connection and try again.</p>
      <button class="btn filled" onClick=${() => start(chat.family)}>Try again</button></div>`;
  } else if (!c || !all) {
    body = html`<div class="chat-loading" aria-busy="true"><span class="spinner" aria-hidden="true"></span></div>`;
  } else {
    body = html`
      ${!list.length && html`<div class="chat-empty">
        <span class="avatar" style="--size:72px" aria-hidden="true">${groupEmoji(s.family)}</span>
        <h2>${s.family?.name}</h2><p class="muted">Nobody's said anything yet. Start it off.</p></div>`}
      ${list.map((m, i) => {
        const prev = list[i - 1], next = list[i + 1];
        const newSection = !prev || time(m) - time(prev) > 15 * 60000;
        const nextNewSection = !next || time(next) - time(m) > 15 * 60000;
        return html`
          ${newSection && html`<p class="chat-stamp">${headerStamp(m.created_at)}</p>`}
          <${MessageRow} key=${m.id} message=${m}
            replyTo=${m.reply_to ? (all.find((x) => x.id === m.reply_to) || { missing: true }) : null}
            showsName=${newSection || prev.author_id !== m.author_id}
            endsRun=${nextNewSection || next.author_id !== m.author_id}
            gap=${!newSection && prev.author_id !== m.author_id}
            status=${m === myLast ? status(m) : null}
            spoiler=${m.author_id !== me() && mightSpoil(m.text, word) && !revealed.has(m.id)}
            onReveal=${() => setRevealed(new Set([...revealed, m.id]))}
            onMenu=${() => setSheet({ kind: 'actions', message: m })}
            onWho=${() => setSheet({ kind: 'who', message: m })}
            onPhoto=${setViewing}
            onOriginal=${showOriginal} />`;
      })}
      ${typing.length > 0 && html`<div class="typing-row" aria-label=${`${nameOf(typing[0])} is typing`}>
        <${Avatar} person=${person(typing[0])} size=${30} /><span class="typing-bubble"><i></i><i></i><i></i></span></div>`}`;
  }

  return html`<main class="chat-thread" id="main">
    <header class="chat-head">
      ${multi ? html`<button class="icon-btn chat-back" onClick=${closeThread} aria-label=${`All chats${othersUnread ? ', unread in other groups' : ''}`}>
        <${Icon} name="back" />${othersUnread && html`<span class="chat-dot" aria-hidden="true"></span>`}</button>` : html`<span class="chat-head-pad"></span>`}
      <span class="avatar" style="--size:36px" aria-hidden="true">${groupEmoji(s.family)}</span>
      <span class="chat-head-title"><h1>${s.family?.name || 'Chat'}</h1>
        <small>${c?.muted ? 'Alerts hidden · ' : ''}${s.people.filter((p) => p.uses_app !== false && !p.in_memory).length} people</small></span>
      <button class="icon-btn" aria-label="Chat options" onClick=${() => setSheet({ kind: 'options' })}><${Glyph} name="more" /></button>
    </header>
    <div class="chat-scroll" ref=${listRef} onScroll=${onScroll} role="log" aria-live="polite" aria-label=${`${s.family?.name || 'Group'} chat`}>
      <div class="chat-list">${body}</div>
    </div>
    <form class="chat-composer" onSubmit=${submit}>
      ${replyTo && html`<div class="composer-reply">
        <span class="composer-reply-text"><strong>Replying to ${replyTo.author_id === me() ? 'yourself' : nameOf(replyTo.author_id)}</strong>
          <small>${preview(replyTo)}</small></span>
        <button type="button" class="icon-btn" aria-label="Cancel reply" onClick=${() => setReplyTo(null)}><${Icon} name="close" size=${20} /></button>
      </div>`}
      ${photo && html`<div class="composer-photo">
        <img src=${photo.url} alt="Photo to send" />
        <button type="button" class="icon-btn" aria-label="Remove photo" onClick=${() => setPhoto(null)}><${Icon} name="close" size=${18} /></button>
      </div>`}
      <div class="composer-row">
        <button type="button" class="icon-btn composer-add" aria-label="Add a photo" disabled=${!c} onClick=${() => fileRef.current.click()}><${Glyph} name="photo" /></button>
        <input type="file" accept="image/*" hidden ref=${fileRef} onChange=${pickPhoto} />
        <div class="composer-field">
          <textarea ref=${inputRef} rows="1" placeholder="Message" aria-label="Message" value=${draft} maxlength="4000"
            enterkeyhint=${coarse() ? 'enter' : 'send'}
            onInput=${onInput} onKeyDown=${onKeyDown}
            onFocus=${() => { document.body.classList.add('chat-typing'); stick.current = true; setTimeout(() => scrollToEnd(), 300); }}
            onBlur=${() => document.body.classList.remove('chat-typing')}></textarea>
          <button type="submit" class=${`send-btn ${canSend ? 'ready' : ''}`} aria-label="Send" disabled=${!canSend || !c}
            onPointerDown=${(e) => e.preventDefault()}><${Glyph} name="send" size=${20} /></button>
        </div>
      </div>
    </form>
    <${ThreadSheets} sheet=${sheet} setSheet=${setSheet} onReply=${startReply} toast=${toast} />
    ${viewing && html`<${PhotoViewer} url=${viewing} onClose=${() => setViewing(null)} />`}
    ${toastView}
  </main>`;
}

// ---------------------------------------------------------------------------------------------
// One message

const isJumbo = (text) => {
  if (!text) return false;
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text.trim())].map((x) => x.segment);
  return parts.length <= 3 && parts.every((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p));
};

/** Web links in a message, tappable. */
function Linked({ text }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return parts.map((p, i) => (i % 2
    ? html`<a href=${p} target="_blank" rel="noopener noreferrer nofollow">${p}</a>`
    : p));
}

function ChatPhoto({ name, onOpen }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    photoURL(name).then((u) => { if (!live) return; if (u) setUrl(u); else setFailed(true); }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [name]);
  if (failed) return html`<span class="chat-photo missing">Photo unavailable</span>`;
  return html`<button type="button" class="chat-photo" aria-label="Photo. Opens full screen." disabled=${!url} onClick=${() => onOpen(url)}>
    ${url ? html`<img src=${url} alt="" loading="lazy" />` : html`<span class="spinner" aria-hidden="true"></span>`}</button>`;
}

function GameCard({ share }) {
  return html`<div class="chat-game-card">
    <strong>${share.player ? `${share.player} · ` : ''}Daily Word No. ${share.number}</strong>
    <small>${share.score === 'X' ? 'Not this time' : `Solved in ${share.score}/6`}</small>
    <${MiniGrid} grid=${share.grid} size=${14} />
  </div>`;
}

function MessageRow({ message: m, replyTo, showsName, endsRun, gap, status, spoiler, onReveal, onMenu, onWho, onPhoto, onOriginal }) {
  const mine = m.author_id === me();
  const author = person(m.author_id);
  const reactions = reactionsTo(m.id);
  const share = !m.photo_path && gameShare(m.text);
  const pressTimer = useRef();
  const pressed = useRef(false);
  const startPress = (e) => {
    if (e.button > 0) return;
    pressed.current = false;
    const x = e.clientX, y = e.clientY;
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => { pressed.current = true; vibrate(10); onMenu(); }, 480);
    pressTimer.start = [x, y];
  };
  const movePress = (e) => {
    const [x, y] = pressTimer.start || [0, 0];
    if (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) clearTimeout(pressTimer.current);
  };
  const endPress = () => clearTimeout(pressTimer.current);
  // A long press shouldn't also tap whatever was under the finger.
  const guard = (e) => { if (pressed.current) { e.preventDefault(); e.stopPropagation(); pressed.current = false; } };

  let content;
  if (share?.kind === 'word') content = html`<${GameCard} share=${share} />`;
  else if (!m.photo_path && isJumbo(m.text)) content = html`<span class="jumbo">${m.text}</span>`;
  else {
    content = html`<div class=${`bubble ${mine ? 'mine' : ''} ${endsRun ? 'tail' : ''} ${m.photo_path ? 'has-photo' : ''}`}>
      ${m.photo_path && html`<${ChatPhoto} name=${m.photo_path} onOpen=${onPhoto} />`}
      ${m.text && (spoiler
        ? html`<button type="button" class="bubble-text veiled" onClick=${onReveal}
              aria-label="Might give away today's word. Tap to see it.">
            <span class="veil-text" aria-hidden="true">${m.text}</span>
            <span class="veil-label"><${Glyph} name="eyeOff" size=${16} /> Spoiler? Tap to reveal</span></button>`
        : html`<p class="bubble-text"><${Linked} text=${m.text} /></p>`)}
    </div>`;
  }

  return html`<div class=${`msg ${mine ? 'mine' : 'theirs'} ${gap ? 'gap' : ''} ${m.sending ? 'sending' : ''}`} data-id=${m.id}>
    ${showsName && !mine && html`<span class="msg-name">${author ? firstName(author.name) : 'Someone'}</span>`}
    <div class="msg-line">
      ${!mine && html`<span class="msg-avatar">${endsRun && html`<${Avatar} person=${author} size=${30} />`}</span>`}
      <div class="msg-stack">
        ${replyTo && html`<button type="button" class="msg-quote" onClick=${() => !replyTo.missing && onOriginal(replyTo.id)}>
          ${replyTo.missing ? 'Original message unavailable' : isBlocked(replyTo.author_id) ? 'Message hidden' : preview(replyTo)}</button>`}
        <div class=${`msg-body ${reactions.length ? 'has-reactions' : ''}`}
            onPointerDown=${startPress} onPointerMove=${movePress} onPointerUp=${endPress} onPointerCancel=${endPress} onPointerLeave=${endPress}
            onClickCapture=${guard}
            onContextMenu=${(e) => { e.preventDefault(); clearTimeout(pressTimer.current); onMenu(); }}>
          ${content}
          ${reactions.length > 0 && html`<button type="button" class="reaction-pill" onClick=${onWho}
              aria-label=${`${reactions.length} reaction${reactions.length === 1 ? '' : 's'}, see who`}>
            ${REACTIONS.filter((r) => reactions.some((x) => x.kind === r.kind)).map((r) => html`<span>${r.emoji}</span>`)}
            ${reactions.length > 1 && html`<small>${reactions.length}</small>`}</button>`}
        </div>
      </div>
      <button type="button" class="icon-btn msg-more" aria-label="Message options" onClick=${onMenu}><${Glyph} name="more" size=${18} /></button>
    </div>
    ${status && html`<button type="button" class=${`msg-status ${m.failed ? 'failed' : ''}`} disabled=${!m.failed} onClick=${() => retry(m)}>${status}</button>`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------
// Sheets: a message's actions, reporting, blocking, who reacted, the chat's options

function ThreadSheets({ sheet, setSheet, onReply, toast }) {
  useStore();
  // Only this sheet: a dialog's close event lands a moment late, maybe after the next sheet has opened.
  const close = () => setSheet((current) => (current === sheet ? null : current));
  const m = sheet?.message;
  if (!sheet) return null;
  const name = m ? nameOf(m.author_id) : '';

  if (sheet.kind === 'actions') {
    const mine = m.author_id === me();
    const current = chat.reactions.find((r) => r.target_id === m.id && r.person_id === me())?.kind;
    const copy = async () => { close(); try { await navigator.clipboard.writeText(m.text); toast('Copied'); } catch { toast("Couldn't copy"); } };
    return html`<${Sheet} open=${true} onClose=${close} title="Message options" done=${null} key="actions">
      <p class="sheet-quote">${preview(m)}</p>
      ${!m.sending && !m.failed && html`<div class="reaction-picker" role="group" aria-label="React">
        ${REACTIONS.map((r) => html`<button type="button" class=${current === r.kind ? 'on' : ''} aria-pressed=${current === r.kind}
            aria-label=${r.label} onClick=${() => { react(m.id, r.kind); vibrate(8); close(); }}>${r.emoji}</button>`)}
      </div>`}
      <div class="menu-list">
        <button class="menu-row" onClick=${() => onReply(m)}><${Glyph} name="reply" /><span>Reply</span></button>
        ${m.text && html`<button class="menu-row" onClick=${copy}><${Glyph} name="copy" /><span>Copy</span></button>`}
        ${mine
          ? html`<button class="menu-row danger" onClick=${() => { close(); unsend(m); }}><${Glyph} name="undo" /><span>Unsend</span></button>`
          : html`<button class="menu-row" onClick=${() => setSheet({ kind: 'report', message: m })}><${Glyph} name="flag" /><span>Report…</span></button>
            <button class="menu-row danger" onClick=${() => setSheet({ kind: 'block', message: m })}><${Glyph} name="block" /><span>Block ${name}…</span></button>`}
      </div>
    </${Sheet}>`;
  }

  if (sheet.kind === 'report') {
    return html`<${Sheet} open=${true} onClose=${close} title="Report this message" done=${null} key="report">
      <h2 class="sheet-title">Why are you reporting this message?</h2>
      <p class="muted">Kin-Chat reviews every report within 24 hours.</p>
      <div class="menu-list">
        ${REPORT_REASONS.map((reason) => html`<button class="menu-row" onClick=${() => { report(m, reason); setSheet({ kind: 'thanks', message: m }); }}>
          <span>${reason}</span></button>`)}
      </div>
      <button class="btn text" onClick=${close}>Cancel</button>
    </${Sheet}>`;
  }

  if (sheet.kind === 'thanks') {
    return html`<${Sheet} open=${true} onClose=${close} title="Thanks for telling us" done="OK" key="thanks">
      <h2 class="sheet-title">Thanks for telling us</h2>
      <p class="muted">We'll review it within 24 hours. You can also block ${name} from the menu on one of their messages.</p>
    </${Sheet}>`;
  }

  if (sheet.kind === 'block') {
    return html`<${Sheet} open=${true} onClose=${close} title=${`Block ${name}?`} done=${null} key="block">
      <h2 class="sheet-title">Block ${name}?</h2>
      <p class="muted">You won't see ${name}'s messages or reactions, and neither of you gets alerts from the other.
        They aren't told. Unblock any time from Me › Blocked People.</p>
      <button class="btn filled danger wide" onClick=${() => { setBlocked(m.author_id, true); close(); toast(`${name} is blocked`); }}>Block ${name}</button>
      <button class="btn text" onClick=${close}>Cancel</button>
    </${Sheet}>`;
  }

  if (sheet.kind === 'who') {
    const list = reactionsTo(m.id);
    return html`<${Sheet} open=${true} onClose=${close} title="Reactions" done="Done" key="who">
      <h2 class="sheet-title">Reactions</h2>
      <ul class="list">
        ${list.map((r) => html`<li class="list-row" key=${r.person_id}>
          <${Avatar} person=${person(r.person_id)} size=${36} />
          <span class="list-text"><strong>${r.person_id === me() ? 'You' : nameOf(r.person_id)}</strong></span>
          <span class="who-emoji" aria-label=${REACTIONS.find((x) => x.kind === r.kind)?.label}>${REACTIONS.find((x) => x.kind === r.kind)?.emoji}</span>
        </li>`)}
      </ul>
    </${Sheet}>`;
  }

  if (sheet.kind === 'options') {
    const muted = !!chat.conv?.muted;
    return html`<${Sheet} open=${true} onClose=${close} title="Chat options" done="Done" key="options">
      <h2 class="sheet-title">${state.family?.name} chat</h2>
      <label class="switch-row">
        <span><strong><${Glyph} name=${muted ? 'bellOff' : 'bell'} size=${18} /> Hide alerts</strong>
          <small>${muted ? "This chat's messages don't count on the Chat tab's badge." : 'Unread messages show on the Chat tab.'}</small></span>
        <input type="checkbox" class="switch" checked=${muted} disabled=${!chat.conv} onChange=${(e) => setMuted(e.currentTarget.checked)} />
      </label>
      ${isDemo && html`<p class="fine-print">Demo group: messages you send stay on this page until you reload.</p>`}
    </${Sheet}>`;
  }
  return null;
}

function PhotoViewer({ url, onClose }) {
  const ref = useRef();
  useEffect(() => { ref.current?.showModal(); }, []);
  return html`<dialog ref=${ref} class="photo-viewer" aria-label="Photo" onClose=${onClose} onClick=${() => ref.current.close()}>
    <img src=${url} alt="Photo from the chat" />
    <button class="icon-btn" aria-label="Close" onClick=${() => ref.current.close()}><${Icon} name="close" /></button>
  </dialog>`;
}

// ---------------------------------------------------------------------------------------------
// Me › Blocked People

export function BlockedPeople() {
  const s = useStore();
  const list = s.people.filter((p) => p.id !== s.me?.id && isBlocked(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  return html`<section class="ios-section blocked-card" aria-labelledby="blocked-title">
    <h2 id="blocked-title" class="ios-header">Blocked People</h2>
    <div class=${`ios-list ${list.length ? '' : 'no-icons'}`}>
      ${list.length
        ? list.map((p) => html`<div class="ios-row" key=${p.id}>
            <${Avatar} person=${p} size=${29} />
            <span class="row-label">${p.name}</span>
            <button class="btn text" onClick=${() => setBlocked(p.id, false)}>Unblock</button>
          </div>`)
        : html`<p class="ios-row plain muted">Nobody blocked</p>`}
    </div>
    <p class="ios-footer">${list.length
      ? "You don't see messages or reactions from people you've blocked, and neither of you gets alerts about the other. They aren't told."
      : 'You can block someone from the menu on one of their chat messages.'}</p>
  </section>`;
}
