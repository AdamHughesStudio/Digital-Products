import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ALERTS_LIVE, AlertsSheet } from '@/components/alerts';
import { HowItWorksSteps } from '@/components/how-it-works';
import { useToast } from '@/components/toast';
import { Avatar, Button, Row, Screen, SectionHeader, Sheet, T, TopBar, styles as ui, type IconName } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { SITE_HOST, SITE_URL } from '@/constants/site';
import { useAlerts } from '@/data/events';
import { useStore } from '@/data/store';
import { clearAccount } from '@/lib/account';
import { useSession } from '@/lib/cloud';
import { shareMyProfile } from '@/lib/invite';
import { supabase } from '@/lib/supabase';

function confirm(title: string, body: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) onYes();
    return;
  }
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Continue', style: 'destructive', onPress: onYes },
  ]);
}

/**
 * Settings, reached from the gear on your profile: the things you change now and then, kept off the
 * profile itself so that page can be about you and your golf.
 */
export default function Settings() {
  const { state, me, unblock, resetDemo } = useStore();
  const alerts = useAlerts();
  const toast = useToast();
  const session = useSession();
  const [help, setHelp] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [accountSheet, setAccountSheet] = useState<'signout' | 'delete' | null>(null);
  const [leaving, setLeaving] = useState(false);
  // Privacy settings opens this page with ?delete=1 to go straight to deleting the account
  const { delete: deleteParam } = useLocalSearchParams<{ delete?: string }>();
  const sheet = accountSheet ?? (deleteParam === '1' ? 'delete' : null);
  const closeSheet = () => {
    setAccountSheet(null);
    if (deleteParam) router.setParams({ delete: undefined });
  };
  // admins see a way into the competition leads to check
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (!session) return;
    let live = true;
    supabase.rpc('is_admin').then(({ data }) => live && setIsAdmin(data === true));
    return () => {
      live = false;
    };
  }, [session]);
  if (!me) return null;

  const invite = async () => {
    if ((await shareMyProfile(me)) === 'copied') toast('Your profile link is copied. Paste it to your golf friends.', { icon: 'link' });
  };
  const blocked = state.blockedIds.map((id) => state.golfers[id]).filter(Boolean);

  return (
    <View style={ui.screen}>
      <TopBar title="Settings" />
      <Screen>
        <SectionHeader title="Your golf" />
        <View style={ui.panel}>
          <SettingRow icon="navigate-outline" label="Location and radius" value={`${me.location.name}, ${me.radiusMiles} miles`} onPress={() => router.push('/profile/edit')} />
          <SettingRow divider icon="eye-outline" label="Privacy" value="What golfers see, and your location" onPress={() => router.push('/settings/privacy' as never)} />
          <SettingRow divider icon="notifications-outline" label="Notifications" onPress={() => router.push('/settings/notifications')} />
          {ALERTS_LIVE ? (
            <SettingRow divider icon="mail-unread-outline" label="Event alerts" value={alerts.length ? `${alerts.length} alert${alerts.length === 1 ? '' : 's'} emailing you new events` : 'Get emailed when new events match a search'} onPress={() => setAlertsOpen(true)} />
          ) : null}
        </View>

        <SectionHeader title="PlusFore" />
        <View style={ui.panel}>
          <SettingRow icon="person-add-outline" label="Invite friends" value={`${SITE_HOST}/u/${me.username}`} onPress={invite} />
          <SettingRow divider icon="help-circle-outline" label="How PlusFore works" onPress={() => setHelp(true)} />
          <SettingRow divider icon="chatbox-ellipses-outline" label="Help and support" value={`${SITE_HOST}/support`} onPress={() => Linking.openURL(`${SITE_URL}/support`).catch(() => {})} />
          <SettingRow divider icon="document-text-outline" label="Terms of use" onPress={() => router.push('/legal/terms' as never)} />
          <SettingRow divider icon="lock-closed-outline" label="Privacy policy" onPress={() => router.push('/legal/privacy' as never)} />
        </View>

        {session && isAdmin ? (
          <>
            <SectionHeader title="Admin" />
            <View style={ui.panel}>
              <SettingRow icon="shield-checkmark-outline" label="Competition leads" value="Check and publish competitions" onPress={() => router.push('/admin/leads')} />
              <SettingRow divider icon="flag-outline" label="Reports" value="Golfers reported by other golfers" onPress={() => router.push('/admin/reports' as never)} />
            </View>
          </>
        ) : null}

        {blocked.length > 0 ? (
          <>
            <SectionHeader title="Blocked golfers" />
            <View style={ui.panel}>
              {blocked.map((g, i) => (
                <Row key={g.id} gap={space.md} style={[ui.panelRow, i > 0 && ui.panelDivider]}>
                  <Avatar golfer={g} size={40} />
                  <T variant="bodyStrong" style={{ flex: 1 }}>{g.firstName} {g.lastName}</T>
                  <Button title="Unblock" label={`Unblock ${g.firstName}`} kind="ghost" size="sm" onPress={() => unblock(g.id)} />
                </Row>
              ))}
            </View>
          </>
        ) : null}

        <SectionHeader title="Account" />
        <View style={ui.panel}>
          <SettingRow icon="log-out-outline" label="Sign out" onPress={() => setAccountSheet('signout')} />
          <SettingRow divider danger icon="trash-outline" label="Delete account" value="Removes your profile, games and messages" onPress={() => setAccountSheet('delete')} />
        </View>

        {session ? null : (
          <View style={s.demo}>
            <T variant="caption" color={colors.textFaint}>
              You’re trying PlusFore with demo golfers and games. Nothing is shared with anyone until you sign up.
            </T>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              style={({ pressed }) => [{ alignSelf: 'flex-start', marginTop: space.sm }, pressed && ui.pressed]}
              onPress={() =>
                confirm('Start again?', 'This clears your profile, posts and messages and restores the demo.', () => {
                  resetDemo();
                  router.replace('/welcome');
                })
              }>
              <T variant="smallStrong" color={colors.sageDeep}>Start again</T>
            </Pressable>
          </View>
        )}
      </Screen>

      <AlertsSheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} />
      <Sheet visible={sheet !== null} onClose={closeSheet} title={sheet === 'delete' ? 'Delete your account?' : 'Sign out?'}>
        <T variant="body" color={colors.textMuted}>
          {sheet === 'delete'
            ? 'Your profile, games, friends and messages are removed for good, and golfers can no longer find you. This can’t be undone.'
            : session
              ? 'Your profile stays safe online. Sign back in any time with your email.'
              : 'You’re using the demo profile, so signing out clears it and takes you back to the start.'}
        </T>
        <Row gap={space.sm} style={{ marginTop: space.xl }}>
          <Button title="Not now" kind="ghost" onPress={closeSheet} style={{ flex: 1 }} />
          <Button
            title={sheet === 'delete' ? 'Delete' : 'Sign out'}
            kind="danger"
            loading={leaving}
            onPress={async () => {
              setLeaving(true);
              const r = await clearAccount(resetDemo, sheet ?? 'signout');
              setLeaving(false);
              if (!r.ok) toast(r.error, { icon: 'alert-circle-outline' });
              else closeSheet();
            }}
            style={{ flex: 1 }}
          />
        </Row>
      </Sheet>
      <Sheet visible={help} onClose={() => setHelp(false)} title="How PlusFore works">
        <HowItWorksSteps />
        <Button title="Got it" onPress={() => setHelp(false)} style={{ marginTop: space.xl }} />
      </Sheet>
    </View>
  );
}

function SettingRow({ icon, label, value, onPress, divider, danger }: { icon: IconName; label: string; value?: string; onPress: () => void; divider?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${label}. ${value}` : label} style={({ pressed }) => [ui.panelRow, divider && ui.panelDivider, pressed && ui.pressed]}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.text} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="bodyStrong" color={danger ? colors.danger : undefined} numberOfLines={1}>{label}</T>
        {value ? <T variant="small" color={colors.textMuted} numberOfLines={2}>{value}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  demo: { marginTop: space.xxxl },
});
