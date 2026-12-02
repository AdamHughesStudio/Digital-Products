import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';

import { ToggleRow } from '@/components/form';
import { useToast } from '@/components/toast';
import { Button, Screen, SectionHeader, T, TopBar, styles as ui } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { setNotificationPref, useNotificationPrefs, type NotificationPrefs } from '@/data/notification-prefs';
import { haptic } from '@/lib/haptics';
import { pushState, sendTestPush, turnOffPush, turnOnPush, type PushState } from '@/lib/push';

// the kinds the server sends today
const PUSH: { key: keyof NotificationPrefs; label: string; detail: string }[] = [
  { key: 'gameRequests', label: 'Game requests and replies', detail: 'Someone asks to join your game, or a host answers you' },
  { key: 'messages', label: 'Messages', detail: 'New messages from friends and game chats' },
  { key: 'friendRequests', label: 'Friend requests', detail: 'When a golfer adds you, or accepts your request' },
  { key: 'gameReminders', label: 'Game reminders', detail: 'The evening before a game you’re playing in' },
  { key: 'entriesOpening', label: 'Saved opens', detail: 'The evening before entries open, and two days before they close, when the club gives the dates' },
];

const COPY: Record<PushState, { title: string; body: string }> = {
  on: { title: 'Notifications are on', body: 'This phone will get PlusFore notifications on the lock screen.' },
  off: { title: 'Turn on notifications', body: 'Hear the moment someone asks to join your game, replies to you or messages you.' },
  blocked: { title: 'Notifications are blocked', body: blockedHelp() },
  'needs-home-screen': { title: 'Add PlusFore to your Home Screen', body: 'On iPhone, notifications work when PlusFore is opened from its Home Screen icon. In Safari tap Share, then Add to Home Screen.' },
  unsupported: {
    title: 'Not available here',
    body: Platform.OS === 'web' ? 'This browser can’t receive notifications. Open PlusFore from your Home Screen on an up to date iPhone.' : 'This version of the app can’t receive notifications.',
  },
};

/** Where to turn notifications back on, in the words of the phone or browser in hand */
function blockedHelp() {
  if (Platform.OS === 'ios') return 'Turn them back on in Settings, then PlusFore, then Notifications.';
  if (Platform.OS === 'android') return 'Turn them back on in Settings, then Apps, then PlusFore, then Notifications.';
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  // a Home Screen web app on iPhone is listed under Notifications in the iPhone's Settings
  if (/iPhone|iPad/.test(ua)) return 'Turn them back on in your iPhone’s Settings, then Notifications, then PlusFore.';
  return 'This browser has blocked them for PlusFore. Allow notifications in the browser’s site settings for this site, usually behind the icon next to the address.';
}

export default function NotificationSettings() {
  const prefs = useNotificationPrefs();
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const check = () => pushState().then(setState).catch(() => setState('unsupported'));
    check();
    // check again on coming back, in case notifications were allowed in Settings meanwhile
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  const turnOn = async () => {
    setBusy(true);
    try {
      const next = await turnOnPush();
      setState(next);
      if (next === 'on') {
        haptic.success();
        toast('Notifications are on', { icon: 'notifications' });
      }
    } catch {
      toast('Couldn’t turn on notifications', { icon: 'alert-circle' });
    }
    setBusy(false);
  };
  const turnOff = async () => {
    setState(await turnOffPush());
    toast('Notifications are off on this phone', { icon: 'notifications-off-outline' });
  };
  const test = async () => {
    setBusy(true);
    const r = await sendTestPush();
    setBusy(false);
    toast(r.ok ? 'Sent. It should arrive in a few seconds' : r.error ?? 'Couldn’t send', { icon: r.ok ? 'paper-plane' : 'alert-circle' });
  };

  const copy = state ? COPY[state] : null;
  // the choices below only matter once this phone can get notifications at all
  const muted = state === 'blocked' || state === 'unsupported' || state === 'needs-home-screen';

  return (
    <View style={ui.screen}>
      <TopBar title="Notifications" />
      <Screen>
        {copy ? (
          <View style={[s.card, state === 'on' && s.cardOn]}>
            <View style={s.icon}>
              <Ionicons name={state === 'on' ? 'notifications' : state === 'blocked' ? 'notifications-off' : 'notifications-outline'} size={20} color={colors.ink} />
            </View>
            <T variant="subheading" style={{ marginTop: space.md }}>{copy.title}</T>
            <T variant="small" color={colors.textMuted} style={{ marginTop: 4 }}>{copy.body}</T>
            {state === 'blocked' && Platform.OS !== 'web' ? <Button title="Open settings" icon="settings-outline" onPress={() => Linking.openSettings()} style={{ marginTop: space.lg }} /> : null}
            {state === 'off' ? <Button title="Turn on notifications" icon="notifications" loading={busy} onPress={turnOn} style={{ marginTop: space.lg }} /> : null}
            {state === 'on' ? (
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
                <Button title="Send a test" kind="dark" icon="paper-plane-outline" size="md" loading={busy} onPress={test} style={{ flex: 1 }} />
                <Button title="Turn off" kind="ghost" size="md" onPress={turnOff} style={{ flex: 1 }} />
              </View>
            ) : null}
          </View>
        ) : null}

        <SectionHeader title="What to tell me about" />
        <View
          style={[ui.panel, muted && s.muted]}
          pointerEvents={muted ? 'none' : 'auto'}
          accessibilityState={{ disabled: muted }}
          importantForAccessibility={muted ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={muted}>
          {PUSH.map((p, i) => (
            <View key={p.key} style={i > 0 ? ui.panelDivider : undefined}>
              <ToggleRow label={p.label} detail={p.detail} value={prefs[p.key]} onChange={(v) => setNotificationPref(p.key, v)} />
            </View>
          ))}
        </View>
        {muted ? (
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.sm }}>
            These apply once notifications are on.
          </T>
        ) : null}
      </Screen>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.mist, borderRadius: radius.lg, padding: space.xl, marginTop: space.lg },
  cardOn: { backgroundColor: colors.accentSoft },
  muted: { opacity: 0.45 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
