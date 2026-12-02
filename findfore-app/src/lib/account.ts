import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { resetEntered, resetReminders } from '@/data/events';
import { resetSavedGames } from '@/data/saved-games';
import { deleteCloudAccount, signOutCloud, type CloudResult } from '@/lib/cloud';
import { unlinkPhoneFromAccount } from '@/lib/push';

// true while this phone is signing out on purpose, so the sign out isn't mistaken for a lost session
let clearing = false;
export const isClearingAccount = () => clearing;

/**
 * Sign out, delete the account, or tidy up after the session ended by itself ('lost'). Either way every PlusFore key on this phone is cleared and
 * the app starts again from the welcome screen. Deleting also removes the account online.
 */
export async function clearAccount(resetDemo: () => void, mode: 'signout' | 'delete' | 'lost' = 'signout'): Promise<CloudResult> {
  clearing = true;
  try {
    if (mode === 'delete') {
      // nothing is unlinked first, so a delete that fails leaves notifications working. Once it
      // succeeds the account's phones go with it on the server (they are deleted along with the profile).
      const r = await deleteCloudAccount();
      if (!r.ok) return r;
    } else {
      // this phone stops getting the account's notifications
      await unlinkPhoneFromAccount();
      await signOutCloud();
    }
  } finally {
    clearing = false;
  }
  try {
    // storage keys keep their original findfore prefix, so nobody's phone loses its data in the rename
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('findfore') || k.startsWith('sb-'));
    await AsyncStorage.multiRemove(keys);
  } catch {
    // nothing stored
  }
  resetDemo();
  // lists kept outside the main state are emptied too, so the next account on this phone starts clean
  resetSavedGames();
  resetEntered();
  resetReminders();
  // a session that ended by itself is explained on the welcome screen
  const to = mode === 'lost' ? '/welcome?signedout=1' : '/welcome';
  // the web app reloads so every on-device store starts empty too
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.replace(to);
  else router.replace(to as never);
  return { ok: true, value: undefined };
}
