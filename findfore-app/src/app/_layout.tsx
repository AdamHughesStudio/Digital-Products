import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { DefaultTheme, router, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearAccount, isClearingAccount } from '@/lib/account';
import { afterLaunch, launchFinished } from '@/lib/launch';
import { fetchMyProfile, golferPatch, useSession } from '@/lib/cloud';
import { supabase } from '@/lib/supabase';
import { linkPhoneToAccount, onNotificationTap, registerServiceWorker, setIconBadge } from '@/lib/push';
import { fetchPrefsCloud, fetchSnapshot, onCloudError, onSyncRequested, savePrefsCloud, setCloudUser, subscribeLive, toLocalMessage, type ChatIds } from '@/lib/social';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors, radius, space } from '@/constants/theme';
import { LaunchSplash } from '@/components/launch-splash';
import { MatchNoticeProvider } from '@/components/match-notice';
import { PhotoCropProvider } from '@/components/photo-cropper';
import { PhotoGate } from '@/components/photo-gate';
import { TermsGate } from '@/components/terms-gate';
import { SharedBottomNav } from '@/components/bottom-nav';
import { ToastProvider, useToast } from '@/components/toast';
import { loadCompetitions } from '@/data/club-events';
import { remindersNow, setRemindersFromAccount } from '@/data/events';
import { setFriendSaves } from '@/data/interest';
import { fetchSavedCloud, uploadLocalSavesOnce } from '@/lib/saved-cloud';
import { loadClubs } from '@/data/courses';
import { addMatchedFriends, cloudFriendsNow, mergeCloudFriends, useFriends } from '@/data/friends';
import { applyAccountPrefs, loadedNotificationPrefs, useNotificationPrefs } from '@/data/notification-prefs';
import { findMyLocation, locationAnswer, refreshIfAllowed } from '@/lib/here';
import { actionNeeded, directChatId, gameChatId, ME, referencedGolfers, StoreProvider, totalUnread, useStore } from '@/data/store';

SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.page, card: colors.page, primary: colors.ink, text: colors.text, border: colors.border },
};

function AppStack() {
  const { ready } = useStore();
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  const loaded = ready && fontsLoaded;
  const [splashDone, setSplashDone] = useState(false);
  const finishSplash = useCallback(() => {
    setSplashDone(true);
    launchFinished();
  }, []);

  // our animated splash takes over from the native one straight away
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    // ready to receive push notifications on the web app
    registerServiceWorker();
    // every golf club in the UK and Ireland, from the phone's copy first
    loadClubs();
    // the opens clubs have published, in place of the preview listings
    loadCompetitions();
    // if you've already let PlusFore use your location, start from where you are (never asks here)
    refreshIfAllowed();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {loaded ? <AppRoutes /> : null}
      {loaded ? <SharedBottomNav /> : null}
      {loaded ? <PhotoGate /> : null}
      {loaded ? <TermsGate /> : null}
      <CloudSync routesReady={loaded} />
      <AskLocationOnce />
      {!splashDone ? <LaunchSplash ready={loaded} onDone={finishSplash} /> : null}
    </View>
  );
}

/** The safety net check: often while live updates are down, rarely while they're flowing */
const SYNC_EVERY = 30000;
const SYNC_EVERY_LIVE = 120000;
const CHAT_IDS: ChatIds = { ME, gameChatId, directChatId };

/**
 * Keeps the phone in step with the account: the profile once per sign in, and real golfers, games,
 * requests, friends and messages on opening, on coming back to the app, and straight after any
 * change. New messages arrive live, and any change to games, requests or friends prompts a reload,
 * so the regular check is only a safety net: every 2 minutes while live updates are connected,
 * every 30 seconds while they aren't.
 */
/**
 * Members who joined before sign up asked about location get the phone's own prompt once, after
 * the launch animation, so "near you" can start from where they are. New members are asked during
 * sign up instead, and nobody is asked twice.
 */
const LOCATION_ASKED = 'findfore:location-asked';
function AskLocationOnce() {
  const { me } = useStore();
  const hasMe = !!me;
  useEffect(() => {
    if (!hasMe) return;
    return afterLaunch(async () => {
      if ((await AsyncStorage.getItem(LOCATION_ASKED).catch(() => null)) === '1') return;
      if ((await locationAnswer()) !== 'undetermined') return;
      await AsyncStorage.setItem(LOCATION_ASKED, '1').catch(() => {});
      await findMyLocation();
    });
  }, [hasMe]);
  return null;
}

function CloudSync({ routesReady }: { routesReady: boolean }) {
  const { ready, me, state, updateProfile, mergeCloud, receiveCloudMessage, resetDemo } = useStore();
  const prefs = useNotificationPrefs();
  const friends = useFriends();
  const toast = useToast();
  const session = useSession();
  const profileSynced = useRef<string | null>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const lastSync = useRef(0);
  const liveUp = useRef(false);
  const liveDropped = useRef(false);
  // what the sync needs from the phone without restarting on every change
  const stateRef = useRef(state);
  const meRef = useRef(me);
  useEffect(() => {
    stateRef.current = state;
    meRef.current = me;
  }, [state, me]);
  const hasMe = !!me;
  const id = session?.user.id ?? null;

  // on the apps, tapping a notification opens the page it's about
  useEffect(() => onNotificationTap((url) => router.push(url as never)), []);

  useEffect(() => {
    setCloudUser(id);
    // this phone's notifications go to whoever is signed in
    if (id) linkPhoneToAccount();
  }, [id]);

  // Notification switches: on signing in, the account's saved choices come to this phone first, so a
  // new phone never overwrites them with everything on. The phone's own choices only go up when the
  // account has none yet, or when the golfer changes something. The server checks them before sending.
  const prefsReadyFor = useRef<string | null>(null);
  const prefsSent = useRef<string | null>(null);
  useEffect(() => {
    prefsReadyFor.current = null;
    if (!id) return;
    let live = true;
    (async () => {
      const saved = await fetchPrefsCloud();
      if (!live) return;
      if (saved) {
        prefsSent.current = JSON.stringify(await applyAccountPrefs(saved));
      } else {
        const local = await loadedNotificationPrefs();
        prefsSent.current = JSON.stringify(local);
        // null is an account with nothing saved; undefined is offline, when nothing is sent until a change
        if (saved === null) await savePrefsCloud(local);
      }
      if (live) prefsReadyFor.current = id;
    })();
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id || prefsReadyFor.current !== id) return;
    const json = JSON.stringify(prefs);
    if (json === prefsSent.current) return;
    const t = setTimeout(() => {
      prefsSent.current = json;
      savePrefsCloud(prefs);
    }, 500);
    return () => clearTimeout(t);
  }, [id, prefs]);

  // a host accepting a golfer into a game makes them friends (the server does it for real accounts)
  useEffect(() => {
    if (ready && hasMe) addMatchedFriends(state);
  }, [ready, hasMe, state.requests]); // eslint-disable-line react-hooks/exhaustive-deps

  // the number on the Home Screen icon matches what's waiting in the app
  const badge = hasMe ? totalUnread(state) + actionNeeded(state).length + friends.incoming.length : 0;
  useEffect(() => setIconBadge(badge), [badge]);

  useEffect(() => {
    if (!ready || !hasMe || !id || profileSynced.current === id) return;
    profileSynced.current = id;
    fetchMyProfile().then((r) => {
      if (r.ok && r.value) updateProfile(golferPatch(r.value));
    });
  }, [ready, hasMe, id, updateProfile]);

  const sync = useCallback(async () => {
    if (!ready || !hasMe || !id) return;
    // one at a time; a request made mid sync runs once more afterwards
    if (busy.current) return void (again.current = true);
    busy.current = true;
    lastSync.current = Date.now();
    try {
      const where = meRef.current?.location;
      const snap = await fetchSnapshot(CHAT_IDS, {
        near: where && Number.isFinite(where.lat) && Number.isFinite(where.lng) ? { lat: where.lat, lng: where.lng } : undefined,
        keep: referencedGolfers(stateRef.current),
      });
      if (snap) {
        mergeCloud(snap, cloudFriendsNow());
        mergeCloudFriends(snap.friends);
      }
      // saved competitions: yours follow you between phones, and friends' show as interested
      await uploadLocalSavesOnce(id, await remindersNow());
      const saves = await fetchSavedCloud();
      if (saves) {
        setRemindersFromAccount(saves.filter((r) => r.user_id === id).map((r) => r.event_id));
        setFriendSaves(saves, id);
      }
    } catch {
      // offline or a blip: the next sync catches up
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        setTimeout(sync, 0);
      }
    }
  }, [ready, hasMe, id, mergeCloud]);

  useEffect(() => {
    if (!ready || !hasMe || !id) return;
    sync();
    let soon: ReturnType<typeof setTimeout> | undefined;
    const off = onSyncRequested(() => {
      clearTimeout(soon);
      soon = setTimeout(sync, 250);
    });
    const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
    // checks every 30 seconds whether a safety net sync is due; any other sync puts it back
    const timer = setInterval(() => {
      if (visible() && Date.now() - lastSync.current >= (liveUp.current ? SYNC_EVERY_LIVE : SYNC_EVERY) - 1000) sync();
    }, SYNC_EVERY);
    const onShow = () => visible() && sync();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onShow);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => {
      off();
      clearTimeout(soon);
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow);
      sub.remove();
    };
  }, [ready, hasMe, id, sync]);

  useEffect(() => {
    if (!ready || !hasMe || !id) return;
    return subscribeLive(
      (row) => {
        const m = toLocalMessage(row, CHAT_IDS);
        if (m) receiveCloudMessage(m.message, m.gameId, m.other);
      },
      (connected) => {
        // back after a drop: catch up on anything missed while it was down
        if (connected && liveDropped.current) sync();
        liveDropped.current = !connected && (liveUp.current || liveDropped.current);
        liveUp.current = connected;
      },
    );
  }, [ready, hasMe, id, receiveCloudMessage, sync]);

  useEffect(() => onCloudError((m) => toast(m, { icon: 'alert-circle-outline' })), [toast]);

  // The session can end without anyone tapping Sign out: it expired, the account was suspended, or
  // they signed out on another device. The profile on this phone then goes too, just as on signing
  // out, and they're asked to log in again. 'missing' is a phone opened with no saved session at all.
  const [lost, setLost] = useState<{ kind: 'signedout' | 'missing'; n: number } | null>(null);
  const lostHandled = useRef(0);
  useEffect(() => {
    let n = 0;
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT' && !isClearingAccount()) setLost({ kind: 'signedout', n: ++n });
      else if (event === 'INITIAL_SESSION' && !s) setLost({ kind: 'missing', n: ++n });
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const synced = !!state.cloudSyncedAt;
  useEffect(() => {
    // waits for the profile saved on the phone, and the screens, to load before deciding anything
    if (!lost || !routesReady || lostHandled.current === lost.n) return;
    lostHandled.current = lost.n;
    if (!hasMe) return;
    (async () => {
      if (lost.kind === 'missing') {
        // only a profile that was on an account, and only when no session is saved at all: being
        // offline also opens with no session, but then the saved one is still there for later
        if (!synced) return;
        const keys = await AsyncStorage.getAllKeys().catch(() => null);
        if (!keys || keys.some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))) return;
      }
      await clearAccount(resetDemo, 'lost');
    })();
  }, [lost, routesReady, hasMe, synced, resetDemo]);
  return null;
}

function AppRoutes() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
      <Stack.Screen name="post/game" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="profile/edit" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.page }}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <StoreProvider>
            <ToastProvider>
              <PhotoCropProvider>
                <MatchNoticeProvider>
                  <StatusBar style="dark" />
                  <AppStack />
                </MatchNoticeProvider>
              </PhotoCropProvider>
            </ToastProvider>
          </StoreProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Shown in place of the app if a screen crashes while drawing, instead of a blank or red screen.
 * Plain parts only (no providers), as whatever failed may be one of them.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const goHome = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.assign('/');
      return;
    }
    retry();
    setTimeout(() => {
      try {
        router.replace('/');
      } catch {
        // the app is starting again; Try again still works
      }
    }, 0);
  };
  return (
    <View style={eb.page} accessibilityRole="alert">
      <View style={eb.badge}>
        <Ionicons name="golf-outline" size={30} color={colors.onInk} />
      </View>
      <Text style={eb.title}>Something went wrong</Text>
      <Text style={eb.body}>This screen didn’t load properly. Your games, messages and saved events are safe.</Text>
      <Pressable onPress={retry} accessibilityRole="button" style={({ pressed }) => [eb.btn, eb.primary, pressed && { opacity: 0.85 }]}>
        <Text style={[eb.btnText, { color: colors.onInk }]}>Try again</Text>
      </Pressable>
      <Pressable onPress={goHome} accessibilityRole="button" style={({ pressed }) => [eb.btn, eb.secondary, pressed && { opacity: 0.85 }]}>
        <Text style={[eb.btnText, { color: colors.text }]}>Go to home</Text>
      </Pressable>
    </View>
  );
}

const eb = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, backgroundColor: colors.page },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, marginBottom: space.xl },
  title: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22, color: colors.text, textAlign: 'center' },
  body: { fontFamily: 'PlusJakartaSans_400Regular', fontSize: 16, lineHeight: 23, color: colors.textMuted, textAlign: 'center', marginTop: space.sm, marginBottom: space.xxl, maxWidth: 340 },
  btn: { alignSelf: 'stretch', maxWidth: 340, width: '100%', height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  primary: { backgroundColor: colors.ink },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  btnText: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 16 },
});
