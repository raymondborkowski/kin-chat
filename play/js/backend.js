// The live backend: Supabase, signed in with Google. The same tables and RPCs the iPhone app uses.
import { SUPABASE_URL, SUPABASE_KEY, REDIRECT_BASE } from './config.js';

let client;
let group = null;

/** The client, sending the active group as `x-kin-group` so writes and RPCs act as my person there.
    Rebuilt when the group changes; the sign-in is shared through the same storage key. */
async function supabase() {
  if (client) return client;
  const { createClient } = await import('../vendor/supabase.js');
  // Implicit flow: the session comes back in the URL's #fragment, so ?code= and ?invite= survive the trip.
  client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'kin.auth' },
    global: { headers: group ? { 'x-kin-group': group } : {} },
  });
  return client;
}

/** Turns server errors into something a grandparent can act on. */
export function friendly(error) {
  const text = String(error?.message || error || '');
  const known = [
    // Suggesting a game: the server's own words are already plain.
    [/already have a game waiting|said no to this game|already plays this game|suggestion is gone|only the person who suggested|new games need a yes/i, text],
    [/wrong code/i, "That family code didn't work. Check the link you were sent, or ask for a new one."],
    [/too many tries/i, 'Too many tries. Please wait an hour and try again.'],
    [/people_user_family_key|already in (this|that) group/i, "You're already in that group."],
    [/already in a family/i, "You're already in a family on this account."],
    [/only the group organizer/i, 'Only the group organizer can change this.'],
    [/keep at least one game/i, 'Keep at least one game on.'],
    [/name must be/i, 'Group names can be 1 to 60 characters.'],
    [/your only group/i, "This is your only group, so you can't leave it."],
    [/name required/i, 'Please add your name.'],
    [/already joined/i, text],
    [/provider is not enabled|unsupported provider/i, "Google sign-in isn't switched on yet. Please try again a little later."],
    [/fetch|network|load failed/i, "Couldn't reach Kin-Chat. Check your connection and try again."],
    [/JWT|token/i, 'Your sign-in expired. Please sign in again.'],
  ];
  return (known.find(([re]) => re.test(text)) || [null, 'Something went wrong. Please try again.'])[1];
}

const FAMILY = 'id, name, emoji, games, organizer_id, join_code';

function must({ data, error }) {
  if (error) throw error;
  return data;
}

export const live = {
  demo: false,

  /** The supabase-js client for the group in focus, for the chat (js/chatStore.js). Replaced on a group switch. */
  client() { return supabase(); },

  /** Points every later request at one group (or none). */
  setGroup(id) {
    if (id === group) return;
    group = id;
    client?.auth.stopAutoRefresh();
    client = null;
  },

  /** The signed-in user (after any Google redirect has been read from the URL), or null. */
  async user() {
    const sb = await supabase();
    const { data } = await sb.auth.getSession();
    if (location.hash.includes('access_token') || location.hash.includes('error')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    return data.session?.user ?? null;
  },

  /** Whether Google sign-in is switched on for the project, so we never send someone to an error page. */
  async googleEnabled() {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
      return (await res.json())?.external?.google === true;
    } catch { return true; }
  },

  async signInWithGoogle(query) {
    if (!(await this.googleEnabled())) throw new Error('provider is not enabled');
    const sb = await supabase();
    must(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: REDIRECT_BASE + query } }));
  },

  async signInWithApple(query) {
    const sb = await supabase();
    must(await sb.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: REDIRECT_BASE + query } }));
  },

  /** The ways I can sign in: 'apple', 'google'. */
  async signInMethods() {
    const sb = await supabase();
    const { data } = await sb.auth.getUserIdentities();
    return (data?.identities ?? []).map((i) => i.provider);
  },

  /** Adds Apple or Google to the account I'm signed in to (a trip to the provider and back). */
  async linkSignIn(provider) {
    const sb = await supabase();
    must(await sb.auth.linkIdentity({ provider, options: { redirectTo: REDIRECT_BASE + '?linked=' + provider } }));
  },

  async unlinkSignIn(provider) {
    const sb = await supabase();
    const { data } = await sb.auth.getUserIdentities();
    const all = data?.identities ?? [];
    if (all.length < 2) throw new Error('Keep at least one way to sign in.');
    const identity = all.find((i) => i.provider === provider);
    if (identity) must(await sb.auth.unlinkIdentity(identity));
    await sb.auth.refreshSession();
  },

  async signOut() {
    const sb = await supabase();
    await sb.auth.signOut();
  },

  /** "Hi Joan, Megan invited you to the Millers." Works before signing in. */
  async invitePreview(token) {
    const sb = await supabase();
    const rows = must(await sb.rpc('invite_preview', { p_token: token }));
    return rows?.[0] ?? null;
  },

  /** The homes behind a family code, for someone joining who wasn't added first. */
  async households(code) {
    const sb = await supabase();
    const rows = must(await sb.rpc('family_households', { code: code.trim() })) || [];
    const homes = [];
    for (const r of rows) {
      let home = homes.find((h) => h.id === r.household_id);
      if (!home) homes.push((home = { id: r.household_id, name: r.household, kids: [] }));
      if (r.kid_name) home.kids.push(r.kid_name);
    }
    return homes;
  },

  /** Returns my new person's id. */
  async joinWithCode(code, name, householdId, householdName) {
    const sb = await supabase();
    return must(await sb.rpc('join_family_as_new', {
      code: code.trim(), my_name: name.trim(),
      p_household_id: householdId || null, p_household_name: householdId ? null : householdName.trim(),
    }));
  },

  /** Starts a group with me in it (and its organizer); returns the new group's id. */
  async createGroup({ groupName, myName, emoji }) {
    const sb = await supabase();
    const first = myName.trim().split(/\s+/)[0];
    const familyId = must(await sb.rpc('create_family', { family_name: groupName.trim(), household_name: `${first}'s`, my_name: myName.trim() }));
    if (emoji) must(await sb.rpc('update_group', { p_family: familyId, p_name: null, p_emoji: emoji, p_games: null }));
    return familyId;
  },

  /** My new person's id, or false if the link expired or was used; throws for anything else. */
  async acceptInvite(token) {
    const sb = await supabase();
    return must(await sb.rpc('accept_invite', { p_token: token })) ?? false;
  },

  /** Every group I'm in, newest first: [{ me, family }]. Empty if I haven't joined one. */
  async memberships(user) {
    const sb = await supabase();
    const mine = must(await sb.from('people').select('id, family_id, name, emoji, joined_at')
      .eq('user_id', user.id).order('joined_at', { ascending: false })) || [];
    if (!mine.length) return [];
    const families = must(await sb.from('families').select(FAMILY).in('id', mine.map((p) => p.family_id))) || [];
    return mine
      .map((me) => ({ me, family: families.find((f) => f.id === me.family_id) }))
      .filter((m) => m.family);
  },

  async family(familyId) {
    const sb = await supabase();
    const [family, people] = await Promise.all([
      sb.from('families').select(FAMILY).eq('id', familyId).maybeSingle(),
      sb.from('people').select('id, name, emoji, role, leaderboards, in_memory, user_id, uses_app').eq('family_id', familyId),
    ]);
    return { family: must(family), people: must(people) || [] };
  },

  /** Organizer only. Leave a field undefined to keep it. */
  async updateGroup(familyId, { name, emoji, games }) {
    const sb = await supabase();
    must(await sb.rpc('update_group', { p_family: familyId, p_name: name ?? null, p_emoji: emoji ?? null, p_games: games ?? null }));
  },

  /** Game suggestions: every open one, and anything decided in the last 30 days (a "no" waits that long). */
  async suggestions(familyId) {
    const sb = await supabase();
    const since = new Date(Date.now() - 38 * 24 * 60 * 60 * 1000).toISOString();
    return must(await sb.from('game_suggestions').select('id, game, suggested_by, created_at, closes_at, status, yes, no, needed, decided_at')
      .eq('family_id', familyId).or(`status.eq.open,created_at.gte.${since}`).order('created_at', { ascending: false })) || [];
  },

  /** Suggests a game to the group (or says yes to it, if someone already has). Returns the suggestion's id. */
  async suggestGame(familyId, game) {
    const sb = await supabase();
    return must(await sb.rpc('suggest_game', { p_family: familyId, p_game: game }));
  },

  /** Yes or no; voting again changes it. Returns 'open', 'added', 'declined' or 'expired'. */
  async voteGame(suggestionId, yes) {
    const sb = await supabase();
    return must(await sb.rpc('vote_game', { p_suggestion: suggestionId, p_yes: yes }));
  },

  async withdrawSuggestion(suggestionId) {
    const sb = await supabase();
    must(await sb.rpc('withdraw_game_suggestion', { p_suggestion: suggestionId }));
  },

  async leaveGroup(familyId) {
    const sb = await supabase();
    must(await sb.rpc('leave_group', { p_family: familyId }));
  },

  /** Today's three puzzles from the shared schedule. */
  async puzzles(day) {
    const sb = await supabase();
    const rows = must(await sb.from('daily_puzzles').select('game, payload').eq('day', day)) || [];
    return Object.fromEntries(rows.map((r) => [r.game, r.payload]));
  },

  /** The group's results since `since`, plus all of my own Daily Words for streaks. */
  async results(since, meId, familyId) {
    const sb = await supabase();
    const [word, daily, mine] = await Promise.all([
      sb.from('word_results').select('person_id, day, guesses, solved, grid, play').eq('family_id', familyId).gte('day', since),
      sb.from('daily_results').select('person_id, day, game, score, detail, play').eq('family_id', familyId).gte('day', since),
      sb.from('word_results').select('person_id, day, guesses, solved, grid, play').eq('person_id', meId),
    ]);
    return { word: must(word) || [], daily: must(daily) || [], myWords: must(mine) || [] };
  },

  /** A finished game, once. If another device already saved this day, the first one stays. */
  async saveWord(row) {
    const sb = await supabase();
    must(await sb.from('word_results').upsert(row, { onConflict: 'person_id,day', ignoreDuplicates: true }));
  },

  async saveDaily(row) {
    const sb = await supabase();
    must(await sb.from('daily_results').upsert(row, { onConflict: 'person_id,day,game', ignoreDuplicates: true }));
  },

  /** Alerts on for this browser (a PushSubscription), in every group I'm in. */
  async registerWebPush(subscription) {
    const sb = await supabase();
    const { endpoint, keys } = subscription.toJSON();
    must(await sb.rpc('register_web_push', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth }));
  },

  async unregisterWebPush(endpoint) {
    const sb = await supabase();
    must(await sb.rpc('unregister_web_push', { p_endpoint: endpoint }));
  },
};
