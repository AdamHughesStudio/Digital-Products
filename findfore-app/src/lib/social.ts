import { useEffect, useRef } from 'react';

import { apiUrl } from '@/constants/site';
import { gameCourseName } from '@/data/courses';
import type { Game, Gif, Golfer, HandicapPreference, JoinRequest, Message } from '@/data/types';
import { fromRow, type ProfileRow } from '@/lib/cloud';
import { supabase } from '@/lib/supabase';

/**
 * Friends and shared games. The app keeps working from its on-phone state; this loads the real
 * golfers, games and requests from the account into it, and sends changes back. Anything with a
 * uuid for an id is real; the demo golfers and games keep their short ids.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCloudId = (id: string | undefined | null) => !!id && UUID.test(id);

export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ---------- who is signed in ----------

let myCloudId: string | null = null;
/** Set by the sync as people sign in and out. The store reads it to decide where a change goes. */
export function setCloudUser(id: string | null) {
  myCloudId = id;
}
export const cloudUser = () => myCloudId;

// ---------- small event hub: ask for a refresh, report failures ----------

type Listener<T> = (v: T) => void;
const syncListeners = new Set<Listener<void>>();
const errorListeners = new Set<Listener<string>>();

export function onSyncRequested(fn: () => void) {
  syncListeners.add(fn);
  return () => void syncListeners.delete(fn);
}
export function requestSync() {
  syncListeners.forEach((fn) => fn());
}
export function onCloudError(fn: (message: string) => void) {
  errorListeners.add(fn);
  return () => void errorListeners.delete(fn);
}

function friendlyError(message?: string) {
  if (!message) return 'That didn’t go through. Try again.';
  if (/fetch|network/i.test(message)) return 'No connection, so that didn’t go through.';
  return message;
}

/**
 * Run a change against the account, then reload so the phone matches what the server decided.
 * Resolves true if the account took the change. Quiet leaves telling the golfer to the caller.
 */
async function send(run: () => PromiseLike<{ error: { message: string } | null }>, quiet = false) {
  let ok = false;
  try {
    const { error } = await run();
    if (error && !quiet) errorListeners.forEach((fn) => fn(friendlyError(error.message)));
    ok = !error;
  } catch (e) {
    if (!quiet) errorListeners.forEach((fn) => fn(friendlyError((e as Error)?.message)));
  }
  requestSync();
  return ok;
}

// ---------- loading ----------

interface GameRow {
  id: string;
  host_id: string;
  course_id: string;
  layout: string | null;
  tee_time: string;
  spaces_total: number;
  cost_per_golfer: number | string | null;
  visitor_fee: number | string | null;
  member_host: boolean;
  handicap: HandicapPreference | null;
  description: string;
  cancelled: boolean;
  created_at: string;
}

interface RequestRow {
  id: string;
  game_id: string;
  golfer_id: string;
  kind: 'request' | 'invite';
  status: JoinRequest['status'];
  message: string | null;
  created_at: string;
  removed_at?: string | null;
}

interface FriendshipRow {
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted';
  note: string | null;
  created_at: string;
}

export interface CloudFriends {
  friends: string[];
  incoming: { golferId: string; createdAt: string; note?: string }[];
  outgoing: string[];
}

export interface CloudSnapshot {
  golfers: Golfer[];
  games: Game[];
  requests: JoinRequest[];
  friends: CloudFriends;
  messages: Message[];
  /** Direct chats that have messages, so they show in the inbox */
  directChats: { id: string; other: string }[];
  /** How far each golfer has read each conversation, for unread counts and "Seen" */
  reads: { conversationId: string; golferId: string; at: string; clearedAt?: string }[];
  /** Golfers this account has blocked; missing if they couldn't be read */
  blocked?: string[];
}

/** How the phone names conversations; passed in so this file doesn't depend on the store */
export interface ChatIds {
  ME: string;
  gameChatId: (gameId: string) => string;
  directChatId: (a: string, b: string) => string;
}

export interface MessageRow {
  id: string;
  sender_id: string;
  game_id: string | null;
  dm_low: string | null;
  dm_high: string | null;
  body: string;
  created_at: string;
  conv: string;
  gif?: Gif | null;
  mentions?: string[] | null;
  reply_to?: string | null;
}

/** A message from the account as the phone keeps it, plus which conversation it belongs to */
export function toLocalMessage(r: MessageRow, ids: ChatIds): { message: Message; gameId?: string; other?: string } | null {
  const me = myCloudId;
  if (!me) return null;
  const sender = r.sender_id === me ? ids.ME : r.sender_id;
  const gif = r.gif && typeof r.gif.url === 'string' ? { gif: { url: r.gif.url, width: Number(r.gif.width), height: Number(r.gif.height) } } : {};
  const extra = {
    ...gif,
    ...(r.mentions?.length ? { mentions: r.mentions.map((id) => (id === me ? ids.ME : id)) } : {}),
    ...(r.reply_to ? { replyTo: r.reply_to } : {}),
  };
  if (r.game_id) {
    return { message: { id: r.id, conversationId: ids.gameChatId(r.game_id), senderId: sender, body: r.body, createdAt: r.created_at, ...extra }, gameId: r.game_id };
  }
  const other = r.dm_low === me ? r.dm_high : r.dm_low;
  if (!other) return null;
  return { message: { id: r.id, conversationId: ids.directChatId(ids.ME, other), senderId: sender, body: r.body, createdAt: r.created_at, ...extra }, other };
}

/** The account's key for a conversation on the phone, or null if it isn't a real one */
export function cloudConvKey(c: { gameId?: string; participantIds: string[] } | undefined, ME: string): string | null {
  const me = myCloudId;
  if (!c || !me) return null;
  if (c.gameId) return isCloudId(c.gameId) ? `game:${c.gameId}` : null;
  const other = c.participantIds.find((p) => p !== ME);
  if (!other || !isCloudId(other)) return null;
  const [low, high] = [me, other].sort();
  return `dm:${low}:${high}`;
}

/** The local id for a cloud golfer: the signed in golfer is always 'me' on the phone */
const local = (id: string, me: string, ME: string) => (id === me ? ME : id);
const num = (v: number | string | null) => (v === null || v === undefined ? undefined : Number(v));

const DAY = 86400000;
/** Games anyone can see are loaded from this far back; older ones only if I was in them */
const RECENT_DAYS = 14;
/** My own games are kept this far back, for past games on my profile and "played together" */
const MINE_DAYS = 60;
/** "Golfers near you" and the friends suggestions draw on this many of the nearest golfers */
const NEARBY = 200;

/** Split a long list of ids into lists short enough for one request's address */
function chunks<T>(list: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// golfers found by search or a profile link, kept on the phone through reloads (most recent last)
const pinned = new Set<string>();
function pinGolfers(ids: string[]) {
  ids.forEach((id) => {
    pinned.delete(id);
    pinned.add(id);
  });
  while (pinned.size > 200) pinned.delete(pinned.values().next().value as string);
}

interface Stats {
  friends: Map<string, number>;
  /** Missing if the account couldn't count them (games played is then counted from loaded games) */
  games?: Map<string, number>;
}

/** Friends and games played for these golfers, from golfer_stats; friend_counts if that isn't there yet */
async function fetchStats(ids: string[]): Promise<Stats> {
  if (!ids.length) return { friends: new Map(), games: new Map() };
  const all = await Promise.all(chunks(ids, 500).map((c) => supabase.rpc('golfer_stats', { ids: c })));
  if (all.every((r) => !r.error)) {
    const rows = all.flatMap((r) => (r.data ?? []) as { golfer: string; friends: number; games: number }[]);
    return { friends: new Map(rows.map((r) => [r.golfer, r.friends])), games: new Map(rows.map((r) => [r.golfer, r.games])) };
  }
  const counts = await supabase.rpc('friend_counts');
  return { friends: new Map(((counts.data ?? []) as { golfer: string; friends: number }[]).map((r) => [r.golfer, r.friends])) };
}

function toGolfer(p: ProfileRow, stats: Stats): Golfer {
  return { id: p.id, gamesPlayed: stats.games?.get(p.id) ?? 0, friendCount: stats.friends.get(p.id) ?? 0, ...fromRow(p) };
}

export interface SnapshotOptions {
  /** Where the golfer is, for the golfers nearest them */
  near?: { lat: number; lng: number };
  /** Golfers the phone still refers to (saved, blocked, in a chat or a notification), so they stay loaded */
  keep?: string[];
}

/**
 * Everything the phone shows from the account, kept to what it needs: games from the last fortnight
 * on (and my own from the last two months), the requests in those games, the golfers in them, my
 * friends and chats, and the golfers nearest me. Messages are only ever the ones in my own chats.
 */
export async function fetchSnapshot(ids: ChatIds, opts: SnapshotOptions = {}): Promise<CloudSnapshot | null> {
  const { ME } = ids;
  const me = myCloudId;
  if (!me) return null;
  const recentFrom = new Date(Date.now() - RECENT_DAYS * DAY).toISOString();
  const mineFrom = new Date(Date.now() - MINE_DAYS * DAY).toISOString();
  const nearby = async () => {
    if (opts.near) {
      const r = await supabase.rpc('nearby_golfers', { lat: opts.near.lat, lng: opts.near.lng, lim: NEARBY });
      if (!r.error) return r;
    }
    // no location, or the account doesn't have nearby_golfers yet: the newest golfers instead
    return supabase.from('golfer_profiles').select('*').neq('id', me).order('created_at', { ascending: false }).limit(NEARBY);
  };
  const [games, myOlderHosted, myOlderJoined, friendships, messages, reads, reactions, blocks, near] = await Promise.all([
    supabase.from('games').select('*').gte('tee_time', recentFrom).order('tee_time').limit(1000),
    supabase.from('games').select('*').eq('host_id', me).gte('tee_time', mineFrom).lt('tee_time', recentFrom),
    supabase.from('game_requests').select('games!inner(*)').eq('golfer_id', me).eq('status', 'accepted').gte('games.tee_time', mineFrom).lt('games.tee_time', recentFrom),
    supabase.from('friendships').select('*'),
    // the account only ever returns messages from chats I'm in
    supabase.from('messages').select('*').order('created_at', { ascending: false }).limit(3000),
    supabase.from('conversation_reads').select('*'),
    supabase.from('message_reactions').select('message_id,user_id,emoji').not('emoji', 'is', null).order('created_at', { ascending: false }).limit(5000),
    supabase.from('blocks').select('blocked').eq('blocker', me),
    nearby(),
  ]);
  // my older games are a nicety for past rounds, so the rest still loads without them
  const failed = games.error ?? friendships.error ?? messages.error ?? reads.error ?? near.error;
  if (failed) throw new Error(failed.message);

  const byId = new Map<string, GameRow>();
  [
    ...((myOlderHosted.data ?? []) as GameRow[]),
    ...((myOlderJoined.data ?? []) as unknown as { games: GameRow | GameRow[] | null }[]).flatMap((r) => (Array.isArray(r.games) ? r.games : r.games ? [r.games] : [])),
    ...((games.data ?? []) as GameRow[]),
  ].forEach((g) => byId.set(g.id, g));
  const gameRows = [...byId.values()].sort((a, b) => a.tee_time.localeCompare(b.tee_time));

  // the requests in just those games
  const requestParts = await Promise.all(chunks(gameRows.map((g) => g.id)).map((c) => supabase.from('game_requests').select('*').in('game_id', c)));
  const requestFailed = requestParts.find((r) => r.error)?.error;
  if (requestFailed) throw new Error(requestFailed.message);
  const requestRows = requestParts.flatMap((r) => (r.data ?? []) as RequestRow[]);

  // the golfers in them, my friends and chats, anyone the phone still shows, and those nearest me
  const friendshipRows = (friendships.data ?? []) as FriendshipRow[];
  const messageRows = (messages.data ?? []) as MessageRow[];
  const blockedIds = blocks.error ? undefined : ((blocks.data ?? []) as { blocked: string }[]).map((b) => b.blocked);
  const nearRows = ((near.data ?? []) as ProfileRow[]).filter((p) => p.id !== me);
  const have = new Set(nearRows.map((p) => p.id));
  const wanted = new Set<string>([
    ...gameRows.map((g) => g.host_id),
    ...requestRows.map((r) => r.golfer_id),
    ...friendshipRows.flatMap((f) => [f.requester, f.addressee]),
    ...messageRows.flatMap((m) => [m.sender_id, m.dm_low, m.dm_high]).filter((x): x is string => !!x),
    ...(blockedIds ?? []),
    ...(opts.keep ?? []),
    ...pinned,
  ]);
  const missing = [...wanted].filter((id) => id !== me && isCloudId(id) && !have.has(id));
  const profileIds = [...have, ...missing];
  const [profileParts, stats] = await Promise.all([
    Promise.all(chunks(missing).map((c) => supabase.from('golfer_profiles').select('*').in('id', c))),
    fetchStats(profileIds),
  ]);
  const profileFailed = profileParts.find((r) => r.error)?.error;
  if (profileFailed) throw new Error(profileFailed.message);
  const profileRows = [...nearRows, ...profileParts.flatMap((r) => (r.data ?? []) as ProfileRow[])];

  // reactions by message; a missing table just means none yet
  const reactionsBy = new Map<string, Record<string, string>>();
  ((reactions.data ?? []) as { message_id: string; user_id: string; emoji: string }[]).forEach((r) => {
    const who = local(r.user_id, me, ME);
    reactionsBy.set(r.message_id, { ...reactionsBy.get(r.message_id), [who]: r.emoji });
  });
  // my reactions still on their way to the account win over the copy just loaded
  pendingReactions.forEach((emoji, messageId) => {
    const all = { ...reactionsBy.get(messageId) };
    if (emoji) all[ME] = emoji;
    else delete all[ME];
    reactionsBy.set(messageId, all);
  });

  const mapped = messageRows.map((r) => {
    const m = toLocalMessage(r, ids);
    const reacted = reactionsBy.get(r.id);
    if (m && reacted && Object.keys(reacted).length) m.message.reactions = reacted;
    return m;
  });
  const msgs = mapped.filter((x) => x !== null);
  const directChats = new Map<string, string>();
  msgs.forEach((m) => m.other && directChats.set(m.message.conversationId, m.other));
  const convByKey = new Map<string, string>();
  messageRows.forEach((r, i) => {
    const m = mapped[i];
    if (m) convByKey.set(r.conv, m.message.conversationId);
  });
  // a game chat with no messages yet still needs its key matched
  gameRows.forEach((g) => convByKey.set(`game:${g.id}`, ids.gameChatId(g.id)));

  const isPastGame = (g: GameRow) => new Date(g.tee_time).getTime() < Date.now() && !g.cancelled;
  const golfers: Golfer[] = profileRows
    .filter((p) => p.id !== me)
    .map((p) => {
      const golfer = toGolfer(p, stats);
      // without counts from the account, count the games loaded here, as before
      if (!stats.games) {
        golfer.gamesPlayed = gameRows.filter((g) => isPastGame(g) && (g.host_id === p.id || requestRows.some((r) => r.game_id === g.id && r.golfer_id === p.id && r.status === 'accepted'))).length;
      }
      return golfer;
    });

  return {
    blocked: blockedIds,
    golfers,
    games: gameRows.map((g) => ({
      id: g.id,
      hostId: local(g.host_id, me, ME),
      courseId: g.course_id,
      layout: g.layout ?? undefined,
      teeTime: g.tee_time,
      spacesTotal: g.spaces_total,
      costPerGolfer: num(g.cost_per_golfer),
      visitorFee: num(g.visitor_fee),
      memberHost: g.member_host || undefined,
      handicap: g.handicap ?? { kind: 'any' },
      description: g.description,
      createdAt: g.created_at,
      cancelled: g.cancelled || undefined,
    })),
    requests: requestRows.map((r) => ({
      id: r.id,
      gameId: r.game_id,
      golferId: local(r.golfer_id, me, ME),
      kind: r.kind,
      status: r.status,
      message: r.message ?? undefined,
      createdAt: r.created_at,
      removedAt: r.removed_at ?? undefined,
    })),
    friends: {
      friends: friendshipRows.filter((f) => f.status === 'accepted').map((f) => (f.requester === me ? f.addressee : f.requester)),
      incoming: friendshipRows
        .filter((f) => f.status === 'pending' && f.addressee === me)
        .map((f) => ({ golferId: f.requester, createdAt: f.created_at, note: f.note ?? undefined })),
      outgoing: friendshipRows.filter((f) => f.status === 'pending' && f.requester === me).map((f) => f.addressee),
    },
    messages: msgs.map((m) => m.message).reverse(),
    directChats: [...directChats].map(([id, other]) => ({ id, other })),
    reads: ((reads.data ?? []) as { user_id: string; conv: string; last_read_at: string; cleared_at: string | null }[])
      .filter((r) => convByKey.has(r.conv))
      .map((r) => ({
        conversationId: convByKey.get(r.conv)!,
        golferId: r.user_id === me ? ME : r.user_id,
        at: r.last_read_at,
        clearedAt: r.user_id === me ? r.cleared_at ?? undefined : undefined,
      })),
  };
}

// ---------- finding golfers the phone hasn't loaded ----------

/** Golfers from the account, with their counts, kept on the phone through later reloads */
async function lookedUp(rows: ProfileRow[]): Promise<Golfer[]> {
  const me = myCloudId;
  const list = rows.filter((p) => p.id !== me);
  if (!list.length) return [];
  pinGolfers(list.map((p) => p.id));
  const stats = await fetchStats(list.map((p) => p.id)).catch((): Stats => ({ friends: new Map() }));
  return list.map((p) => toGolfer(p, stats));
}

/**
 * Search every golfer on PlusFore by username, name or home club, as each golfer lets others see
 * them (a hidden surname matches only its initial; a hidden club not at all). Leaves out me and
 * anyone either of us has blocked. Null when the account couldn't be asked.
 */
export async function searchGolfersCloud(query: string, limit = 20): Promise<Golfer[] | null> {
  const q = query.trim();
  if (!myCloudId || q.replace(/^@/, '').length < 2) return [];
  try {
    const { data, error } = await supabase.rpc('search_golfers', { q, lim: limit });
    if (error) return null;
    return await lookedUp((data ?? []) as ProfileRow[]);
  } catch {
    return null;
  }
}

/** The golfer with this username: null if there's no one, undefined if the account couldn't be asked */
export async function golferByUsernameCloud(handle: string): Promise<Golfer | null | undefined> {
  if (!myCloudId) return undefined;
  try {
    const { data, error } = await supabase.rpc('golfer_by_username', { handle });
    if (error) return undefined;
    const [g] = await lookedUp((data ?? []) as ProfileRow[]);
    return g ?? null;
  } catch {
    return undefined;
  }
}

// ---------- games ----------

type GameFields = Pick<Game, 'courseId' | 'layout' | 'teeTime' | 'spacesTotal' | 'costPerGolfer' | 'visitorFee' | 'memberHost' | 'handicap' | 'description'>;

function gameRow(g: Partial<GameFields>) {
  const row: Record<string, unknown> = {};
  if (g.courseId !== undefined) {
    row.course_id = g.courseId;
    row.layout = g.layout ?? null;
    // what notifications call the game, e.g. "Hilton Park · Allander"
    row.course_name = gameCourseName({ courseId: g.courseId, layout: g.layout }) ?? null;
  }
  if (g.teeTime !== undefined) row.tee_time = g.teeTime;
  if (g.spacesTotal !== undefined) row.spaces_total = g.spacesTotal;
  if ('costPerGolfer' in g) row.cost_per_golfer = g.costPerGolfer ?? null;
  if ('visitorFee' in g) row.visitor_fee = g.visitorFee ?? null;
  if ('memberHost' in g) row.member_host = !!g.memberHost;
  if (g.handicap !== undefined) row.handicap = g.handicap;
  if (g.description !== undefined) row.description = g.description;
  return row;
}

/** Resolves true once the game is on the account. Trying again with the same id is safe: one that already got there counts as posted. */
export const postGameCloud = (id: string, g: GameFields) =>
  send(async () => {
    const r = await supabase.from('games').insert({ id, ...gameRow(g) });
    return r.error?.code === '23505' ? { error: null } : r;
  }, true);
export const updateGameCloud = (id: string, patch: Partial<GameFields>) => send(() => supabase.from('games').update(gameRow(patch)).eq('id', id));
export const cancelGameCloud = (id: string) => send(() => supabase.rpc('cancel_game', { game: id }));

// ---------- requests and invites ----------

export const requestToJoinCloud = (gameId: string, requestId: string, note?: string) =>
  send(() => supabase.rpc('request_to_join', { game: gameId, request_id: requestId, note: note ?? null }));
export const inviteCloud = (gameId: string, golferId: string, requestId: string) =>
  send(() => supabase.rpc('invite_to_game', { game: gameId, golfer: golferId, request_id: requestId }));
export const respondCloud = (requestId: string, accept: boolean) => send(() => supabase.rpc('respond_to_request', { request: requestId, accept }));
export const withdrawCloud = (requestId: string) => send(() => supabase.rpc('withdraw_request', { request: requestId }));
export const restoreCloud = (requestId: string) => send(() => supabase.rpc('restore_request', { request: requestId }));
/** The host takes a confirmed player out of their game */
export const removeFromGameCloud = (requestId: string) => send(() => supabase.rpc('remove_from_game', { request: requestId }));

// ---------- friends ----------

/** Sends a request, or accepts theirs if they've already asked */
export const sendFriendCloud = (golferId: string, note?: string) => send(() => supabase.rpc('send_friend_request', { target: golferId, note: note ?? null }));
export const acceptFriendCloud = sendFriendCloud;
/** Decline, cancel or unfriend: whichever way round, the friendship row goes */
export const endFriendCloud = (golferId: string) => {
  if (!isCloudId(golferId) || !isCloudId(myCloudId)) return Promise.resolve();
  return send(() => supabase.from('friendships').delete().or(`and(requester.eq.${myCloudId},addressee.eq.${golferId}),and(requester.eq.${golferId},addressee.eq.${myCloudId})`));
};

// ---------- messages ----------

/** Messages sent from this phone that the account hasn't confirmed yet, kept through reloads */
const unconfirmed = new Set<string>();
export const isUnconfirmed = (id: string) => unconfirmed.has(id);

/** Resolves true once the account has the message */
export function sendMessageCloud(id: string, key: string, body: string, gif?: Gif, mentions?: string[], replyTo?: string) {
  const me = myCloudId;
  if (!me) return Promise.resolve(false);
  const row: Record<string, unknown> = { id, body };
  if (gif) row.gif = gif;
  // only real golfers can be told they were mentioned
  const real = (mentions ?? []).filter(isCloudId);
  if (real.length) row.mentions = real;
  if (isCloudId(replyTo)) row.reply_to = replyTo;
  if (key.startsWith('game:')) row.game_id = key.slice(5);
  else {
    const [low, high] = key.slice(3).split(':');
    row.dm_low = low;
    row.dm_high = high;
  }
  unconfirmed.add(id);
  return send(() => supabase.from('messages').insert(row)).finally(() => unconfirmed.delete(id));
}

// reactions sent from this phone that the account hasn't confirmed yet, kept through reloads
const pendingReactions = new Map<string, string | null>();

/** React to a message, or take my reaction off with null. One reaction each; a new one swaps it. */
export function reactCloud(messageId: string, emoji: string | null) {
  const me = myCloudId;
  if (!me) return Promise.resolve();
  pendingReactions.set(messageId, emoji);
  return send(() =>
    supabase.from('message_reactions').upsert({ message_id: messageId, user_id: me, emoji, created_at: new Date().toISOString() }, { onConflict: 'message_id,user_id' }),
  ).finally(() => {
    if (pendingReactions.get(messageId) === emoji) pendingReactions.delete(messageId);
  });
}

// one write per conversation every few seconds is plenty for read receipts
const lastReadWrite = new Map<string, number>();
const readTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function markReadCloud(key: string) {
  const me = myCloudId;
  if (!me) return;
  const write = () => {
    lastReadWrite.set(key, Date.now());
    supabase
      .from('conversation_reads')
      .upsert({ user_id: me, conv: key, last_read_at: new Date().toISOString() }, { onConflict: 'user_id,conv' })
      .then(() => {});
  };
  const wait = 3000 - (Date.now() - (lastReadWrite.get(key) ?? 0));
  if (wait <= 0) return write();
  if (!readTimers.has(key)) readTimers.set(key, setTimeout(() => {
    readTimers.delete(key);
    write();
  }, wait));
}

// ---------- live updates ----------

/**
 * Listens for new messages and for any change to games, requests, friends, read receipts or reactions.
 * Messages are handed over straight away; everything else asks for a reload. The database only
 * sends what this golfer is allowed to see.
 */
export function subscribeLive(onMessage: (row: MessageRow) => void, onConnected?: (connected: boolean) => void) {
  const channel = supabase.channel(`live-${myCloudId}`);
  channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => onMessage(p.new as MessageRow));
  ['games', 'game_requests', 'friendships', 'conversation_reads', 'message_reactions'].forEach((table) =>
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => requestSync()),
  );
  // whether live updates are flowing, so the safety net check can wait longer while they are
  channel.subscribe((status) => onConnected?.(status === 'SUBSCRIBED'));
  return () => {
    onConnected?.(false);
    supabase.removeChannel(channel);
  };
}

/** "Typing…" between phones in a conversation. Returns a function to call as the golfer types. */
export function useTypingChannel(key: string | null, onTyping: (golferId: string) => void) {
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSent = useRef(0);
  const handler = useRef(onTyping);
  handler.current = onTyping;
  useEffect(() => {
    if (!key) return;
    const channel = supabase.channel(`typing-${key}`, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
      const who = (payload as { who?: string })?.who;
      if (who && isCloudId(who) && who !== myCloudId) handler.current(who);
    });
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [key]);
  return () => {
    if (!channelRef.current || !myCloudId || Date.now() - lastSent.current < 2500) return;
    lastSent.current = Date.now();
    channelRef.current.send({ type: 'broadcast', event: 'typing', payload: { who: myCloudId } });
  };
}

// ---------- GIFs ----------

export interface GifResult extends Gif {
  id: string;
  /** A smaller copy for the picker grid */
  preview: string;
  title?: string;
}

let gifsOn: Promise<boolean> | null = null;
/** Whether GIFs are switched on: the server has a KLIPY key and someone is signed in */
export function gifsEnabled(): Promise<boolean> {
  if (!myCloudId) return Promise.resolve(false);
  gifsOn =
    gifsOn ??
    fetch(apiUrl('/api/gifs?check=1'))
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((j: { enabled?: boolean }) => !!j.enabled)
      .catch(() => false);
  return gifsOn;
}

/** Trending GIFs, or a search when there's a query */
export async function fetchGifs(query: string, page = 1): Promise<{ gifs: GifResult[]; more: boolean }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in to send GIFs');
  const params = new URLSearchParams({ page: String(page) });
  if (query.trim()) params.set('q', query.trim());
  const res = await fetch(apiUrl(`/api/gifs?${params}`), { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Couldn’t load GIFs. Try again.');
  return { gifs: body.gifs ?? [], more: !!body.more };
}

// ---------- mutual friends ----------

/** The friends I share with another golfer. The account only ever names golfers who are my friends. */
export async function fetchMutualFriendsCloud(golferId: string): Promise<string[]> {
  if (!myCloudId || !isCloudId(golferId)) return [];
  const { data, error } = await supabase.rpc('mutual_friends', { other: golferId });
  if (error || !Array.isArray(data)) return [];
  return (data as (string | { mutual_friends: string })[]).map((r) => (typeof r === 'string' ? r : r.mutual_friends));
}

// ---------- notification settings ----------

/**
 * The notification switches saved on the account: an object, null when the account has none yet,
 * or undefined when it couldn't be read (offline), so nothing is overwritten by mistake.
 */
export async function fetchPrefsCloud(): Promise<Record<string, unknown> | null | undefined> {
  const me = myCloudId;
  if (!me) return undefined;
  try {
    const { data, error } = await supabase.from('notification_prefs').select('prefs').eq('user_id', me).maybeSingle();
    if (error) return undefined;
    const prefs = (data as { prefs?: unknown } | null)?.prefs;
    return prefs && typeof prefs === 'object' ? (prefs as Record<string, unknown>) : null;
  } catch {
    return undefined;
  }
}

/** Copy the golfer's notification switches to the account, where the server checks them */
export async function savePrefsCloud(prefs: object) {
  const me = myCloudId;
  if (!me) return;
  await supabase.from('notification_prefs').upsert({ user_id: me, prefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
}

/**
 * Delete a chat from this golfer's list on every device, or bring it back (at null). The other
 * golfers keep their copy, and a new message brings the chat back with just that message.
 */
export async function clearChatCloud(key: string, at: string | null) {
  const me = myCloudId;
  if (!me) return;
  const row: Record<string, unknown> = { user_id: me, conv: key, cleared_at: at };
  if (at) row.last_read_at = at;
  await supabase.from('conversation_reads').upsert(row, { onConflict: 'user_id,conv' });
}

// ---------- blocks and reports ----------

/** Block a golfer on the account: ends any friendship and stops requests between you */
export function blockCloud(golferId: string) {
  return send(() => supabase.rpc('block_golfer', { target: golferId }));
}

export function unblockCloud(golferId: string) {
  return send(() => supabase.rpc('unblock_golfer', { target: golferId }));
}

/** Send a report to PlusFore, where an admin is told and reviews it */
export function reportCloud(golferId: string, reason: string, note?: string) {
  return send(() => supabase.from('reports').insert({ reported: golferId, reason, note: note ?? null }));
}

// ---------- after-round feedback ----------

export interface FeedbackRow {
  gameId: string;
  golferId: string;
  showedUp?: boolean;
  thumbs?: 'up' | 'down';
}

/** Feedback that can go to the account: about a real golfer, in a real game, with something said */
export const feedbackForAccount = (r: FeedbackRow) =>
  isCloudId(r.gameId) && isCloudId(r.golferId) && r.golferId !== myCloudId && (r.showedUp !== undefined || !!r.thumbs);

/**
 * Keep a round's feedback privately on the account: only its author and PlusFore's admins can read
 * it, never the golfer it is about. Written once; a repeat send changes nothing. Quiet, because the
 * copy on the phone is already saved, and it doesn't ask for a reload.
 *
 * Each row goes on its own, so one the account refuses can't hold up the rest. Resolves with the
 * rows that are finished with: saved, or refused for good (the game or golfer has gone, or they
 * didn't play together). Anything else, such as no connection, is left to try again later.
 */
export async function sendFeedbackCloud(rows: FeedbackRow[]): Promise<FeedbackRow[]> {
  const me = myCloudId;
  if (!me) return [];
  const done = await Promise.all(
    rows.filter(feedbackForAccount).map(async (r) => {
      try {
        const { error } = await supabase
          .from('round_feedback')
          .upsert(
            { author: me, subject: r.golferId, game_id: r.gameId, showed_up: r.showedUp ?? null, thumbs: r.thumbs ?? null },
            { onConflict: 'author,game_id,subject', ignoreDuplicates: true },
          );
        // 23xxx: the game or golfer is gone or the row breaks a rule; 42501: not played together
        const final = !error || /^23/.test(error.code ?? '') || error.code === '42501';
        return final ? r : null;
      } catch {
        return null;
      }
    }),
  );
  return done.filter((r) => r !== null);
}
