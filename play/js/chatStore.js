// The group chat's data: each group has one chat everyone in it is in (the iPhone's Chat tab, Kin/Chat.swift
// and Kin/GroupChat.swift). Same tables, RPCs and realtime events as the phone:
//   start_conversation('family') makes the group's chat once and returns it; my_conversations() gives its
//   unread count, mute and read receipts; messages are read and written directly (RLS: members only);
//   conversation_members holds my read time and mute; reactions, reports and blocks are the shared tables.
// The thread's messages load when it opens; my other groups' rows come from a few small reads (refreshInbox).
import { state, set, isDemo, backend, myWord, gamesOn, local } from './state.js';
import { demoChat } from './chatDemo.js';

export const REACTIONS = [
  { kind: 'love', label: 'Love', emoji: '❤️' },
  { kind: 'laugh', label: 'Haha', emoji: '😆' },
  { kind: 'wow', label: 'Wow', emoji: '✨' },
  { kind: 'hug', label: 'Hug', emoji: '🤗' },
  { kind: 'cheers', label: 'Cheers', emoji: '👏' },
];

/** Kin/Moderation.swift ReportReason, word for word: the text is what the review team reads. */
export const REPORT_REASONS = ['Inappropriate or offensive', 'Harassment or bullying', 'Spam', 'Something else'];

export const chat = {
  family: null, // the group whose chat is loaded
  conv: null, // { id, muted, unread, members: { personId: lastReadISO }, last }
  messages: null, // the open thread's messages, oldest first; null until loaded
  reactions: [], // { target_id, person_id, kind } for the loaded messages
  previews: {}, // my other groups' chats: groupId -> { conversationId, last, author, mine, unread, muted }
  typing: {}, // personId -> until (ms)
  open: false, // the thread is on screen
  failed: false,
};

const notify = () => set({ chatTick: (state.chatTick || 0) + 1 });
const me = () => state.me?.id;
const iso = () => new Date().toISOString();
export const time = (m) => Date.parse(m?.created_at) || 0;
const uuid = () => crypto.randomUUID();

// ---------------------------------------------------------------------------------------------
// Blocks: kept on this device for instant effect (like the phone's UserDefaults) and synced to `blocks`.

let blocked = new Set(local.get('kin.blocked', []));
export const isBlocked = (id) => blocked.has(id);
export const blockedIds = () => [...blocked];
function saveBlocked(set_) {
  blocked = set_;
  local.set('kin.blocked', [...blocked]);
  notify();
}

// ---------------------------------------------------------------------------------------------
// Spoilers (Kin/GroupChat.swift spoilerWord, mightSpoil)

/** Today's answer while I haven't played it yet, so a message giving it away stays veiled. */
export function spoilerWord() {
  if (!gamesOn().includes('word') || myWord()) return null;
  return state.puzzles?.word?.answer?.toLowerCase() || null;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Says `word` as a word of its own, in any case. Game shares never do. */
export const mightSpoil = (text, word) =>
  !!word && !!text && !gameShare(text) && new RegExp(`\\b${escapeRe(word)}\\b`, 'i').test(text);

/** A Daily Word result shared into the chat (Kin/GameCards.swift GameShare), or null. */
export function gameShare(text) {
  if (!text) return null;
  const bingo = 'BINGO! 🎉 at ';
  if (text.startsWith(bingo)) return { kind: 'bingo', gathering: text.slice(bingo.length) };
  const parts = text.split('\n\n');
  if (parts.length !== 2) return null;
  const m = parts[0].match(/^(?:(.+) · )?Daily Word No\. (\d+) · ([1-6X])\/6$/);
  if (!m) return null;
  const rows = parts[1].split('\n');
  const ok = rows.length >= 1 && rows.length <= 6
    && rows.every((r) => { const sq = [...r.replace(/️/g, '')]; return sq.length === 5 && sq.every((c) => '🟩🟨⬜⬛'.includes(c)); });
  return ok ? { kind: 'word', player: m[1] || null, number: Number(m[2]), score: m[3], grid: parts[1] } : null;
}

/** One line for the chat list and reply quotes. */
export function preview(m) {
  if (!m) return '';
  if (!m.text) return 'Photo';
  const share = gameShare(m.text);
  if (share?.kind === 'word') return `${share.player ? `${share.player}'s ` : ''}Daily Word · ${share.score === 'X' ? 'not this time' : `solved in ${share.score}`}`;
  if (share?.kind === 'bingo') return `BINGO! at ${share.gathering}`;
  return m.text;
}

// ---------------------------------------------------------------------------------------------
// Loading

let generation = 0;
let client = null; // the supabase client the live channels were opened on (a group switch replaces it)
let channels = [];
let typingChannel = null;
let inboxTimer = null;
let lastTypingSent = 0;

function must({ data, error, count }) {
  if (error) throw error;
  return count ?? data;
}

/** A group came into focus (or the app opened): its chat, live, and my other groups' rows. */
export async function start(familyId) {
  const gen = ++generation;
  Object.assign(chat, { family: familyId, conv: null, messages: null, reactions: [], typing: {}, failed: false });
  notify();
  if (isDemo) {
    const { conv, messages, reactions } = demoChat.group(familyId, me());
    Object.assign(chat, { conv, messages, reactions, previews: demoChat.previews(familyId, state.groups) });
    if (chat.open) markRead();
    return notify();
  }
  try {
    client = await backend.client();
    const id = must(await client.rpc('start_conversation', { p_kind: 'family' }));
    if (gen !== generation) return;
    chat.convId = id;
    await refreshConversation(gen);
    loadBlocks(gen);
    listen(familyId, gen);
    if (chat.open) await openedThread();
    refreshInbox();
  } catch (e) {
    console.warn('chat failed', e);
    if (gen === generation) { chat.failed = true; notify(); }
  }
}

/** Closes the group's live channels, on the client that opened them. */
export async function stop() {
  generation++;
  clearTimeout(inboxTimer);
  const owner = client;
  const old = [...channels, typingChannel].filter(Boolean);
  channels = [];
  typingChannel = null;
  for (const c of old) await owner?.removeChannel(c).catch(() => {});
}

/** The group's chat from my_conversations: unread, mute, last message, who has read up to when. */
async function refreshConversation(gen = generation) {
  if (isDemo || !chat.convId) return;
  const rows = must(await client.rpc('my_conversations')) || [];
  if (gen !== generation) return;
  const r = rows.find((x) => x.id === chat.convId);
  if (!r) throw new Error('group chat missing');
  chat.conv = {
    id: r.id,
    muted: !!r.muted,
    unread: r.unread || 0,
    members: Object.fromEntries((r.members || []).map((m) => [m.person_id, m.last_read_at])),
    last: r.last ? { ...r.last, conversation_id: r.id } : null,
  };
  notify();
}

async function loadMessages(gen = generation) {
  if (isDemo || !chat.conv) return;
  const rows = must(await client.from('messages').select('*').eq('conversation_id', chat.conv.id)
    .order('created_at', { ascending: false }).limit(300)) || [];
  if (gen !== generation) return;
  const fetched = rows.reverse();
  const pending = (chat.messages || []).filter((m) => (m.sending || m.failed) && !fetched.some((f) => f.id === m.id));
  chat.messages = [...fetched, ...pending];
  notify();
  await loadReactions(gen);
}

/** Reactions aren't live (not in the realtime publication); they're read with the messages. */
async function loadReactions(gen = generation) {
  if (isDemo || !chat.messages?.length) return;
  const ids = chat.messages.filter((m) => !m.sending && !m.failed).map((m) => m.id);
  const all = [];
  for (let i = 0; i < ids.length; i += 100) {
    all.push(...(must(await client.from('reactions').select('target_id, person_id, kind').in('target_id', ids.slice(i, i + 100))) || []));
  }
  if (gen !== generation) return;
  chat.reactions = all;
  notify();
}

/** My blocks in this group; the server's list wins, as on the phone. */
async function loadBlocks(gen) {
  try {
    const rows = must(await client.from('blocks').select('blocked_id'));
    if (gen === generation) saveBlocked(new Set(rows.map((r) => r.blocked_id)));
  } catch (e) { console.warn('blocks failed', e); }
}

function listen(familyId, gen) {
  if (gen !== generation) return;
  const filter = `family_id=eq.${familyId}`;
  const live = client.channel(`web-chat-${familyId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter }, (p) => received(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter }, (p) => readReceipt(p.new))
    .subscribe();
  // No filter: every message I can read, in all my groups, so the other groups' rows stay current.
  const inbox = client.channel(`web-chat-inbox-${familyId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
      if (Object.values(chat.previews).some((x) => x.conversationId === p.new?.conversation_id)) {
        clearTimeout(inboxTimer);
        inboxTimer = setTimeout(refreshInbox, 400);
      }
    })
    .subscribe();
  channels = [live, inbox];
}

/** Typing goes over a private channel per chat that only its members can join. */
function listenForTyping() {
  if (isDemo || typingChannel || !chat.conv || !client) return;
  typingChannel = client.channel(`typing:${chat.conv.id}`, { config: { private: true } })
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const p = payload?.payload || payload;
      if (!p || p.conversation_id !== chat.conv?.id || p.person_id === me()) return;
      chat.typing[p.person_id] = Date.now() + 5000;
      notify();
      setTimeout(() => { if ((chat.typing[p.person_id] || 0) <= Date.now()) { delete chat.typing[p.person_id]; notify(); } }, 5200);
    })
    .subscribe();
}

export const typingPeople = () => Object.entries(chat.typing).filter(([id, until]) => until > Date.now() && !isBlocked(id)).map(([id]) => id);

/** Tells the others I'm typing, at most every 3 seconds. */
export function typed() {
  if (isDemo || !typingChannel || Date.now() - lastTypingSent < 3000) return;
  lastTypingSent = Date.now();
  typingChannel.send({ type: 'broadcast', event: 'typing', payload: { conversation_id: chat.conv.id, person_id: me() } }).catch(() => {});
}

function received(m) {
  if (!m || m.conversation_id !== chat.conv?.id) return; // the phone's other chats in this group
  if (chat.messages) {
    const i = chat.messages.findIndex((x) => x.id === m.id);
    if (i >= 0) chat.messages[i] = m; else chat.messages.push(m);
    chat.messages.sort((a, b) => time(a) - time(b));
  }
  delete chat.typing[m.author_id];
  chat.conv.last = m;
  if (m.author_id !== me()) {
    if (chat.open && document.visibilityState === 'visible') markRead();
    else chat.conv.unread++;
  }
  notify();
}

function readReceipt(r) {
  if (!r || r.conversation_id !== chat.conv?.id) return;
  chat.conv.members[r.person_id] = r.last_read_at;
  notify();
}

/** My other groups' chats: each one's latest message and what I haven't read there (ChatStore.refreshInbox). */
export async function refreshInbox() {
  if (isDemo) { chat.previews = demoChat.previews(chat.family, state.groups); return notify(); }
  const gen = generation;
  const others = state.groups.filter((g) => g.family.id !== chat.family);
  if (!others.length || !client) { chat.previews = {}; return notify(); }
  try {
    const chats = must(await client.from('conversations').select('id, family_id').eq('kind', 'family').in('family_id', others.map((g) => g.family.id))) || [];
    const chatOf = Object.fromEntries(chats.map((c) => [c.family_id, c.id]));
    const reads = chats.length ? must(await client.from('conversation_members').select('conversation_id, person_id, last_read_at, muted')
      .in('conversation_id', chats.map((c) => c.id)).in('person_id', others.map((g) => g.me.id))) || [] : [];
    const result = {};
    await Promise.all(others.map(async (g) => {
      const id = chatOf[g.family.id];
      const p = { conversationId: id || null, last: null, author: '', mine: false, unread: 0, muted: false };
      result[g.family.id] = p;
      if (!id) return;
      const read = reads.find((r) => r.conversation_id === id);
      p.muted = !!read?.muted;
      p.last = (must(await client.from('messages').select('*').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1)) || [])[0] || null;
      if (!p.last) return;
      p.mine = p.last.author_id === g.me.id;
      if (!p.mine) {
        const who = (must(await client.from('people').select('name').eq('id', p.last.author_id)) || [])[0];
        p.author = (who?.name || '').trim().split(/\s+/)[0];
      }
      let q = client.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', id).neq('author_id', g.me.id);
      if (read?.last_read_at) q = q.gt('created_at', read.last_read_at);
      p.unread = must(await q) || 0;
    }));
    if (gen !== generation) return;
    chat.previews = result;
    notify();
  } catch (e) { console.warn('chat list failed', e); }
}

/** Coming back to the app: whatever the live channels might have missed. */
export async function refreshAll() {
  if (!chat.family || isDemo) return;
  const gen = generation;
  try {
    if (!chat.conv) return start(chat.family);
    await refreshConversation(gen);
    if (chat.open) { await loadMessages(gen); if (chat.conv?.unread) markRead(); }
    refreshInbox();
  } catch (e) { console.warn('chat refresh failed', e); }
}

// ---------------------------------------------------------------------------------------------
// The thread

export async function openedThread() {
  if (!chat.conv) return;
  listenForTyping();
  markRead();
  if (isDemo) return;
  try { await loadMessages(); } catch (e) { console.warn('messages failed', e); }
}

export async function closedThread() {
  if (typingChannel) { const c = typingChannel; typingChannel = null; await client?.removeChannel(c).catch(() => {}); }
}

export async function markRead() {
  const c = chat.conv;
  if (!c || !me()) return;
  const now = iso();
  c.unread = 0;
  c.members[me()] = now;
  notify();
  if (isDemo) return demoChat.read(chat.family);
  try {
    must(await client.from('conversation_members').upsert(
      { conversation_id: c.id, person_id: me(), family_id: chat.family, last_read_at: now },
      { onConflict: 'conversation_id,person_id' },
    ));
  } catch (e) { console.warn('mark read failed', e); }
}

export async function setMuted(muted) {
  const c = chat.conv;
  if (!c) return;
  c.muted = muted;
  notify();
  if (isDemo) return;
  try {
    must(await client.from('conversation_members').upsert(
      { conversation_id: c.id, person_id: me(), family_id: chat.family, muted },
      { onConflict: 'conversation_id,person_id' },
    ));
  } catch (e) { console.warn('mute failed', e); }
}

// Photos: the chat's own folder (members only), falling back to the group's folder where older ones lived.
const photoCache = new Map();
export const chatPath = (name, conv, family) => `${family}/chat/${conv}/${name}`;

export async function photoURL(name, conv = chat.conv?.id, family = chat.family) {
  if (!name) return null;
  if (photoCache.has(name)) return photoCache.get(name);
  const url = isDemo ? demoChat.photo(name) : (async () => {
    const bucket = (await backend.client()).storage.from('media');
    let res = await bucket.download(chatPath(name, conv, family));
    if (res.error) res = await bucket.download(`${family}/${name}`);
    return res.data ? URL.createObjectURL(res.data) : null;
  })();
  photoCache.set(name, url);
  const done = await url;
  if (!done) photoCache.delete(name);
  return done;
}

/** A photo from this device, made into a fresh JPEG at most 1600px: no location or other metadata
    survives the redraw (the phone's Storage.saveImage and MediaScrub). */
export async function preparePhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('photo'))), 'image/jpeg', 0.82));
  const name = `photo-${uuid().toUpperCase()}.jpg`;
  photoCache.set(name, Promise.resolve(URL.createObjectURL(blob)));
  return { name, blob };
}

const blobs = new Map(); // photos waiting to upload, by file name

export async function send(text, { replyTo = null, photo = null } = {}) {
  const c = chat.conv;
  const trimmed = text.trim();
  if (!c || (!trimmed && !photo)) return;
  if (photo) blobs.set(photo.name, photo.blob);
  const m = {
    id: uuid(), conversation_id: c.id, family_id: chat.family, author_id: me(), text: trimmed,
    photo_path: photo?.name || null, reply_to: replyTo, created_at: iso(), sending: !isDemo,
  };
  chat.messages = [...(chat.messages || []), m];
  c.last = m;
  c.members[me()] = m.created_at;
  notify();
  if (isDemo) return demoChat.sent(chat.family, m);
  await deliver(m);
}

export function retry(m) {
  Object.assign(m, { failed: false, sending: true });
  notify();
  return deliver(m);
}

async function deliver(m) {
  try {
    const blob = m.photo_path && blobs.get(m.photo_path);
    if (blob) {
      must(await client.storage.from('media').upload(chatPath(m.photo_path, m.conversation_id, m.family_id), blob, { contentType: 'image/jpeg', upsert: true }));
      blobs.delete(m.photo_path);
    }
    const row = { id: m.id, conversation_id: m.conversation_id, family_id: m.family_id, author_id: m.author_id, text: m.text, created_at: m.created_at };
    if (m.photo_path) row.photo_path = m.photo_path;
    if (m.reply_to) row.reply_to = m.reply_to;
    must(await client.from('messages').upsert(row, { onConflict: 'id' }));
    m.sending = false;
  } catch (e) {
    console.warn('send failed', e);
    Object.assign(m, { sending: false, failed: true });
  }
  chat.messages = [...chat.messages];
  notify();
}

export async function unsend(m) {
  chat.messages = chat.messages.filter((x) => x.id !== m.id);
  if (chat.conv?.last?.id === m.id) chat.conv.last = chat.messages.at(-1) || null;
  notify();
  if (isDemo) return demoChat.unsent(chat.family, m.id);
  try {
    must(await client.from('messages').delete().eq('id', m.id));
    await refreshConversation();
  } catch (e) { console.warn('unsend failed', e); }
}

// ---------------------------------------------------------------------------------------------
// Reactions, reports and blocks

export const reactionsTo = (id) => chat.reactions.filter((r) => r.target_id === id && !isBlocked(r.person_id));

/** Picking your current reaction again takes it back; picking another swaps it (FamilyStore.react). */
export async function react(target, kind) {
  const mine = chat.reactions.find((r) => r.target_id === target && r.person_id === me());
  chat.reactions = chat.reactions.filter((r) => r !== mine);
  const removing = mine?.kind === kind;
  if (!removing) chat.reactions.push({ target_id: target, person_id: me(), kind });
  notify();
  if (isDemo) return demoChat.reacted(chat.family, chat.reactions);
  try {
    if (removing) must(await client.from('reactions').delete().eq('target_id', target).eq('person_id', me()));
    else {
      must(await client.from('reactions').upsert(
        { target_id: target, person_id: me(), family_id: chat.family, kind, created_at: iso() },
        { onConflict: 'target_id,person_id' },
      ));
    }
  } catch (e) {
    console.warn('reaction failed', e);
    loadReactions();
  }
}

export async function report(m, reason) {
  if (isDemo) return;
  try {
    must(await client.from('reports').insert({
      family_id: chat.family, reporter_id: me(), target_id: m.id, target_kind: 'message', target_person_id: m.author_id, reason,
    }));
  } catch (e) { console.warn('report failed', e); }
}

export async function setBlocked(id, on) {
  const next = new Set(blocked);
  if (on) next.add(id); else next.delete(id);
  saveBlocked(next);
  if (isDemo) return;
  try {
    const sb = await backend.client();
    if (on) {
      must(await sb.from('blocks').upsert({ person_id: me(), blocked_id: id, family_id: state.family.id },
        { onConflict: 'person_id,blocked_id' }));
    } else {
      must(await sb.from('blocks').delete().eq('person_id', me()).eq('blocked_id', id));
    }
  } catch (e) { console.warn('block failed', e); }
}

// ---------------------------------------------------------------------------------------------
// Badges

/** The group in focus, unless its alerts are hidden. */
export const groupUnread = () => (chat.conv && !chat.conv.muted ? chat.conv.unread : 0);
/** The Chat tab's badge: unread across every group's chat. */
export const totalUnread = () => groupUnread()
  + Object.entries(chat.previews).filter(([id, p]) => id !== chat.family && !p.muted).reduce((t, [, p]) => t + (p.unread || 0), 0);
