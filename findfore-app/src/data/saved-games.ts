import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { cloudUser, isCloudId } from '@/lib/social';
import { supabase } from '@/lib/supabase';

/**
 * A list of ids kept on this phone, and on the account when someone is signed in. Works like saved
 * competitions: the first time an account syncs on a phone, anything saved here before signing in
 * is added to the account; after that the account is the record. Changes go to the account as they
 * happen, and ones still on their way win over a sync that lands meanwhile. Ids the account can't
 * hold (cloudOnly and not a real id, such as demo games) stay on the phone only.
 */
export function createAccountList(key: string, table: string, column: string, cloudOnly = false) {
  let ids: string[] = [];
  let loading: Promise<void> | null = null;
  // once the account has said what's saved, the copy on the phone no longer decides
  let fromAccount = false;
  let syncing: Promise<void> | null = null;
  const pending = new Map<string, boolean>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const onAccount = (id: string) => !cloudOnly || isCloudId(id);

  function set(next: string[]) {
    ids = next;
    AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
    emit();
  }

  function load() {
    loading ??= (async () => {
      try {
        const raw = await AsyncStorage.getItem(key);
        const v: unknown = raw ? JSON.parse(raw) : null;
        if (Array.isArray(v) && !fromAccount) {
          ids = v.filter((x): x is string => typeof x === 'string');
          emit();
        }
      } catch {
        // start with none
      }
    })();
    return loading;
  }

  function write(id: string, on: boolean) {
    const me = cloudUser();
    if (!me || !onAccount(id)) return;
    pending.set(id, on);
    const done = () => {
      if (pending.get(id) === on) pending.delete(id);
    };
    const run = on
      ? supabase.from(table).upsert({ user_id: me, [column]: id }, { onConflict: `user_id,${column}`, ignoreDuplicates: true })
      : supabase.from(table).delete().eq('user_id', me).eq(column, id);
    run.then(done, done);
  }

  /** Add or remove an id; returns whether it is now in the list */
  function toggle(id: string) {
    const on = !ids.includes(id);
    set(on ? [...ids, id] : ids.filter((x) => x !== id));
    write(id, on);
    return on;
  }

  async function syncOnce(me: string) {
    await load();
    const uploaded = `${key}:uploaded:${me}`;
    if (!(await AsyncStorage.getItem(uploaded).catch(() => '1'))) {
      const local = ids.filter(onAccount);
      if (local.length) {
        const { error } = await supabase.from(table).upsert(
          local.map((id) => ({ user_id: me, [column]: id })),
          { onConflict: `user_id,${column}`, ignoreDuplicates: true },
        );
        if (error) return;
      }
      await AsyncStorage.setItem(uploaded, '1').catch(() => {});
    }
    const { data, error } = await supabase.from(table).select(column).eq('user_id', me).limit(5000);
    // signed out or someone else signed in while this was loading
    if (error || cloudUser() !== me) return;
    const account = new Set(((data ?? []) as unknown as Record<string, string>[]).map((r) => r[column]));
    pending.forEach((on, id) => (on ? account.add(id) : account.delete(id)));
    const next = [...ids.filter((id) => !onAccount(id)), ...account];
    fromAccount = true;
    if (next.length === ids.length && next.every((id) => ids.includes(id))) return;
    set(next);
  }

  /** Bring the list up to date with the signed in account. Quiet: offline just waits for the next sync. */
  function sync() {
    const me = cloudUser();
    if (!me || syncing) return syncing ?? Promise.resolve();
    syncing = syncOnce(me)
      .catch(() => {})
      .finally(() => {
        syncing = null;
      });
    return syncing;
  }

  /** Forget everything in memory, after signing out (storage is cleared separately) */
  function reset() {
    ids = [];
    loading = null;
    fromAccount = false;
    pending.clear();
    emit();
  }

  function use() {
    useEffect(() => {
      load();
    }, []);
    return useSyncExternalStore(
      (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      () => ids,
      () => ids,
    );
  }

  return { get: () => ids, toggle, sync, reset, use };
}

/** Games you have hearted on Home to come back to. On this phone, and on the account when signed in. */
const savedGames = createAccountList('findfore:savedGames', 'saved_games', 'game_id', true);

export const useSavedGames = savedGames.use;
export const toggleSavedGame = savedGames.toggle;
export const syncSavedGames = savedGames.sync;
export const resetSavedGames = savedGames.reset;
