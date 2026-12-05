// ?demo=1: each pretend group's chat, on this device only (Kin/Chat.swift loadDemo / loadFriendsDemo).
// Messages sent here are appended to this page's copy and forgotten on reload.
import { state } from './state.js';

const SEEDS = {
  'demo-family': (me, answer, number) => [
    ['demo-joan', "Who's bringing the rolls this year? 🥖", 190],
    ['demo-chris', "I can! King's Hawaiian or homemade?", 186],
    ['demo-joan', 'Homemade obviously', 185],
    [me, "I'll bring the green bean casserole", 120],
    ['demo-dave', "Can't wait to see everyone. The kids have been counting down", 42],
    ['demo-dave', 'Sunset from the cabin last night', 40, 'demo:sunset'],
    ['demo-chris', 'Same here! Lily made a paper chain', 38],
    ['demo-joan', `Daily Word No. ${number} · 3/6\n\n⬜️🟨⬜️⬜️⬜️\n🟩⬜️🟨⬜️🟨\n🟩🟩🟩🟩🟩`, 30],
    ['demo-chris', 'Happy Friday everyone 🎉', 12],
    ['demo-dave', `${answer}?! Took me five guesses 😅`, 6],
  ],
  'demo-college': (me, answer, number) => [
    ['demo-priya', 'Reunion weekend is officially on the calendar 🎓', 600],
    ['demo-alex', "I'll book the same diner as last time. For nostalgia.", 590],
    [me, 'Only if they still have the 2am pancakes', 585],
    ['demo-tom', `Daily Word No. ${number} · 5/6\n\n⬜️⬜️🟨⬜️⬜️\n🟨⬜️⬜️⬜️⬜️\n🟩⬜️🟨⬜️⬜️\n🟩🟩⬜️🟩🟩\n🟩🟩🟩🟩🟩`, 70],
    ['demo-priya', 'Three today. Thesis brain still works', 50],
    ['demo-alex', 'Closest Wins was rough. I was off by a century', 25],
  ],
};
const NAMES = { 'demo-joan': 'Joan', 'demo-chris': 'Chris', 'demo-dave': 'Dave', 'demo-priya': 'Priya', 'demo-tom': 'Tom', 'demo-alex': 'Alex' };

const chats = {}; // groupId -> { conv, messages, reactions }
const read = new Set(); // groups whose chat I've opened on this page

function seed(groupId, me) {
  if (chats[groupId]) return chats[groupId];
  const word = state.puzzles?.word;
  const answer = word?.answer ? word.answer[0] + word.answer.slice(1).toLowerCase() : 'Comfy';
  const lines = (SEEDS[groupId] || (() => []))(me, answer, word?.number ?? 1);
  const now = Date.now();
  const messages = lines.map(([author, text, minutes, photo], i) => ({
    id: `demo-msg-${groupId}-${i}`, conversation_id: `demo-chat-${groupId}`, family_id: groupId, author_id: author,
    text, photo_path: photo || null, reply_to: null, created_at: new Date(now - minutes * 60000).toISOString(),
  }));
  // Chris replies to Dave, so a quoted reply shows too.
  if (groupId === 'demo-family') messages[6].reply_to = messages[4].id;
  const reactions = groupId === 'demo-family'
    ? [
        { target_id: messages[5].id, person_id: 'demo-joan', kind: 'love' },
        { target_id: messages[5].id, person_id: me, kind: 'love' },
        { target_id: messages[5].id, person_id: 'demo-chris', kind: 'wow' },
        { target_id: messages[3].id, person_id: 'demo-joan', kind: 'cheers' },
      ]
    : [{ target_id: messages[2]?.id, person_id: 'demo-tom', kind: 'laugh' }].filter((r) => r.target_id);
  const half = new Date(now - 31 * 60000).toISOString();
  const members = Object.fromEntries([me, ...Object.keys(NAMES)].map((id) => [id, half]));
  const unread = messages.length ? Math.min(2, messages.filter((m) => m.author_id !== me).length) : 0;
  chats[groupId] = {
    conv: { id: `demo-chat-${groupId}`, muted: false, unread, members, last: messages.at(-1) || null },
    messages, reactions,
  };
  return chats[groupId];
}

const SUNSET = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1100">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9f43"/><stop offset=".7" stop-color="#ff5e8a"/></linearGradient></defs>
<rect width="900" height="1100" fill="url(#s)"/><circle cx="645" cy="465" r="85" fill="#fff" fill-opacity=".85"/>
<ellipse cx="250" cy="1070" rx="550" ry="450" fill="#5856d6" fill-opacity=".55"/><ellipse cx="800" cy="1130" rx="500" ry="450" fill="#5856d6" fill-opacity=".8"/>
<ellipse cx="400" cy="1250" rx="600" ry="450" fill="#3f3da8"/></svg>`)}`;

export const demoChat = {
  group(groupId, me) {
    const c = seed(groupId, me);
    if (read.has(groupId)) c.conv.unread = 0;
    return c;
  },
  /** The other groups' rows, from their own pretend chats. */
  previews(active, groups) {
    const out = {};
    for (const g of groups) {
      if (g.family.id === active) continue;
      const c = seed(g.family.id, g.me.id);
      const last = c.messages.at(-1) || null;
      out[g.family.id] = {
        conversationId: c.conv.id, last, mine: last?.author_id === g.me.id, author: NAMES[last?.author_id] || '',
        unread: read.has(g.family.id) ? 0 : c.conv.unread, muted: c.conv.muted,
      };
    }
    return out;
  },
  read(groupId) { read.add(groupId); if (chats[groupId]) chats[groupId].conv.unread = 0; },
  sent(groupId, m) { chats[groupId]?.messages.push(m); },
  unsent(groupId, id) { const c = chats[groupId]; if (c) c.messages = c.messages.filter((m) => m.id !== id); },
  reacted(groupId, reactions) { if (chats[groupId]) chats[groupId].reactions = reactions; },
  photo(name) { return name === 'demo:sunset' ? SUNSET : null; },
};
