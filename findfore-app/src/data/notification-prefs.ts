import AsyncStorage from '@react-native-async-storage/async-storage';

import { createLocalStore } from './local-store';

/** Which notifications someone wants. Kept on the phone and copied to the account, where the server checks it before sending */
export interface NotificationPrefs {
  gameRequests: boolean;
  messages: boolean;
  friendRequests: boolean;
  gameReminders: boolean;
  entriesOpening: boolean;
  friendsInterested: boolean;
  weeklyEmail: boolean;
}

const KEY = 'findfore:notification-prefs';
const DEFAULTS: NotificationPrefs = {
  gameRequests: true,
  messages: true,
  friendRequests: true,
  gameReminders: true,
  entriesOpening: true,
  friendsInterested: true,
  weeklyEmail: false,
};

const store = createLocalStore<NotificationPrefs>(KEY, DEFAULTS);

export const useNotificationPrefs = store.use;
export const notificationPrefsNow = store.get;
export function setNotificationPref(key: keyof NotificationPrefs, on: boolean) {
  store.set({ ...store.get(), [key]: on });
}

/** The phone's saved switches, once they have been read from storage (so defaults are never mistaken for choices) */
export async function loadedNotificationPrefs(): Promise<NotificationPrefs> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) };
  } catch {
    // fall back to what's in memory
  }
  return store.get();
}

/** Use the switches saved on the account on this phone too. Anything the account doesn't mention keeps its default. */
export async function applyAccountPrefs(saved: Record<string, unknown>) {
  // reading storage first means the phone's own copy has finished loading and can't land on top of these
  await loadedNotificationPrefs();
  const next = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof NotificationPrefs)[]) {
    if (typeof saved[k] === 'boolean') next[k] = saved[k] as boolean;
  }
  store.set(next);
  return next;
}
