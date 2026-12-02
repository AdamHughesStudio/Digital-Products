import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Row, T, styles as ui } from './ui';
import { colors, space } from '@/constants/theme';
import { haptic } from '@/lib/haptics';

/**
 * The first step of signing up, before any email is asked for: PlusFore's account is made as soon as
 * a sign in code is sent, so age has to be settled first. Anyone under 18 is told PlusFore is for
 * adults only; nothing is sent or saved about them, and this phone doesn't offer sign up again for a
 * day, so the answer can't simply be changed by going back.
 */
const UNDER_18_KEY = 'findfore:under-18-at';
const WAIT_MS = 24 * 60 * 60 * 1000;

/** Whether this phone said "under 18" in the last day */
export async function saidUnder18Recently() {
  const at = Number((await AsyncStorage.getItem(UNDER_18_KEY).catch(() => null)) ?? 0);
  return at > 0 && Date.now() - at < WAIT_MS;
}

export function AgeCheck({ onAdult, onBack, startUnder18 = false }: { onAdult: () => void; onBack: () => void; startUnder18?: boolean }) {
  const insets = useSafeAreaInsets();
  const [under18, setUnder18] = useState(startUnder18);

  const sayUnder18 = () => {
    haptic.select();
    AsyncStorage.setItem(UNDER_18_KEY, String(Date.now())).catch(() => {});
    setUnder18(true);
    // the page changes in place, so a screen reader is told what it now says
    AccessibilityInfo.announceForAccessibility('PlusFore is for over 18s only');
  };

  return (
    <View style={[ui.screen, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + space.md }]}>
      <View style={[ui.contentWidth, ui.padded]}>
        <Row>
          <IconButton icon="chevron-back" label="Back" onPress={onBack} />
        </Row>
      </View>
      <ScrollView contentContainerStyle={[ui.contentWidth, ui.padded, { flexGrow: 1 }]}>
        {under18 ? (
          <>
            <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Ionicons name="hand-left-outline" size={26} color={colors.ink} />
            </View>
            <T variant="display" accessibilityRole="header" style={{ marginTop: space.lg }}>PlusFore is for over 18s only</T>
            <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
              PlusFore is for adults, because golfers arrange to meet people they don’t know. We haven’t asked for or kept any of your details.
            </T>
            <T variant="body" color={colors.textMuted} style={{ marginTop: space.md }}>
              Your club and your national golf union are the best places to find games and competitions for junior golfers.
            </T>
          </>
        ) : (
          <>
            <T variant="display" accessibilityRole="header" style={{ marginTop: space.xl }}>Are you 18 or over?</T>
            <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
              PlusFore is for golfers aged 18 or over, because golfers arrange to meet people they don’t know.
            </T>
          </>
        )}
      </ScrollView>
      <View style={[ui.contentWidth, ui.padded, { gap: space.sm }]}>
        {under18 ? (
          <Button title="Back to the start" kind="secondary" onPress={onBack} />
        ) : (
          <>
            <Button title="I’m 18 or over" onPress={() => { haptic.select(); onAdult(); }} />
            <Button title="I’m under 18" kind="ghost" onPress={sayUnder18} />
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: space.xl },
});
