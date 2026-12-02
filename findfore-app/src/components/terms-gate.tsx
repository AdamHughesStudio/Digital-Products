import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToast } from './toast';
import { Button, T, styles as ui } from './ui';
import { colors, space } from '@/constants/theme';
import { useStore } from '@/data/store';
import { clearAccount } from '@/lib/account';
import { useSession } from '@/lib/cloud';
import { haptic } from '@/lib/haptics';
import { acceptTerms, hasAcceptedTerms } from '@/lib/terms';

/**
 * A full page that a signed in golfer has to answer before using the app, whenever they haven't
 * agreed to this version of the terms: everyone who joined before agreeing was part of sign up, and
 * everyone again when the terms change. It can't be swiped away. It asks them to confirm they're 18
 * or over; anyone under 18 is told PlusFore is for adults only and can delete their account. New
 * members confirm on the email screen, so they never see this.
 */
export function TermsGate() {
  const session = useSession();
  const { me, resetDemo } = useStore();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [needed, setNeeded] = useState(false);
  const [under18, setUnder18] = useState(false);
  const [busy, setBusy] = useState(false);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) {
      setNeeded(false);
      setUnder18(false);
      return;
    }
    let live = true;
    hasAcceptedTerms().then((ok) => live && setNeeded(ok === false));
    return () => {
      live = false;
    };
  }, [userId]);

  // reading the terms or the policy opens them over the top; the page is back when they return
  if (!needed || !session || !me || pathname.startsWith('/welcome') || pathname.startsWith('/legal')) return null;

  const agree = async () => {
    setBusy(true);
    const ok = await acceptTerms();
    setBusy(false);
    if (!ok) return toast('Couldn’t save that. Check your signal and try again.', { icon: 'alert-circle-outline' });
    haptic.success();
    setNeeded(false);
  };

  const deleteAndLeave = async () => {
    setBusy(true);
    const r = await clearAccount(resetDemo, 'delete');
    setBusy(false);
    if (!r.ok) return toast(r.error, { icon: 'alert-circle-outline' });
    setUnder18(false);
    setNeeded(false);
    router.replace('/welcome' as never);
  };

  const pad = { paddingTop: insets.top + space.xxl, paddingBottom: Math.max(insets.bottom, 16) + space.md };

  if (under18) {
    return (
      <View style={[StyleSheet.absoluteFill, s.screen, pad]} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={[ui.contentWidth, ui.padded, { flexGrow: 1 }]}>
          <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="hand-left-outline" size={26} color={colors.ink} />
          </View>
          <T variant="display" accessibilityRole="header" style={{ marginTop: space.lg }}>PlusFore is for over 18s only</T>
          <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
            PlusFore is for adults, because golfers arrange to meet people they don’t know. If you’re under 18, you can’t use it, so please delete your account. We’ll remove your profile, photo, games and messages.
          </T>
          <T variant="body" color={colors.textMuted} style={{ marginTop: space.md }}>
            Your club and your national golf union are the best places to find games and competitions for junior golfers.
          </T>
        </ScrollView>
        <View style={[ui.contentWidth, ui.padded, { gap: space.sm }]}>
          <Button title="Delete my account" kind="danger" loading={busy} onPress={deleteAndLeave} />
          <Button title="Go back, I tapped this by mistake" kind="ghost" disabled={busy} onPress={() => setUnder18(false)} />
        </View>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, s.screen, pad]} accessibilityViewIsModal>
      <ScrollView contentContainerStyle={[ui.contentWidth, ui.padded, { flexGrow: 1 }]}>
        <T variant="display" accessibilityRole="header">Before you carry on</T>
        <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
          PlusFore is for golfers aged 18 or over. Please confirm your age and agree to our terms of use and privacy policy. They set out how golfers treat each other here, and how we look after your information.
        </T>
        <View style={{ gap: space.md, marginTop: space.lg }}>
          <Pressable onPress={() => router.push('/legal/terms' as never)} accessibilityRole="link" style={s.link}>
            <T variant="bodyStrong" style={{ textDecorationLine: 'underline' }}>Read the terms of use</T>
          </Pressable>
          <Pressable onPress={() => router.push('/legal/privacy' as never)} accessibilityRole="link" style={s.link}>
            <T variant="bodyStrong" style={{ textDecorationLine: 'underline' }}>Read the privacy policy</T>
          </Pressable>
        </View>
        <T variant="small" color={colors.textMuted} style={{ marginTop: space.lg }}>
          We don’t allow abuse, harassment or objectionable content. You can report or block any golfer, and we act on every report.
        </T>
      </ScrollView>
      <View style={[ui.contentWidth, ui.padded, { gap: space.sm }]}>
        <Button title="I’m 18 or over and agree" loading={busy} onPress={agree} />
        <Button title="I’m under 18" kind="ghost" disabled={busy} onPress={() => { haptic.select(); setUnder18(true); AccessibilityInfo.announceForAccessibility('PlusFore is for over 18s only'); }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // above everything else in the app, including the photo prompt
  screen: { backgroundColor: colors.page, zIndex: 60 },
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
