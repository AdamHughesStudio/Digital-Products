import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, T } from './ui';
import { colors, fonts, hair, radius, space, tabularNums } from '@/constants/theme';
import { courses } from '@/data/courses';
import { useFriends } from '@/data/friends';
import type { Golfer } from '@/data/types';
import { NO_HANDICAP, displayName, handicapLabel } from '@/lib/format';

/**
 * A golfer's bag tag: the forest card every member carries on their bag, with the handicap as the
 * number that matters, and the home club, games played and friends underneath. The punched eyelet at
 * the top is what makes it a tag rather than another card. Used on your own profile.
 */
export function BagTag({ golfer, self, onPhoto }: { golfer: Golfer; self?: boolean; onPhoto?: () => void }) {
  const noHcp = golfer.handicap >= NO_HANDICAP;
  const mine = useFriends().friends.length;
  const friends = self ? mine : golfer.friendCount ?? 0;
  const club = golfer.homeClub && (self || golfer.showHomeClub) ? golfer.homeClub : undefined;
  const clubId = club ? courses.find((c) => c.name === club)?.id : undefined;

  const photo = <Avatar golfer={golfer} size={64} />;
  return (
    <View style={s.tag}>
      {/* the eyelet the tag hangs from */}
      <View style={s.eyelet} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />

      <View style={s.top}>
        {onPhoto ? (
          <Pressable onPress={onPhoto} accessibilityRole="button" accessibilityLabel="Change your photo" style={({ pressed }) => pressed && { opacity: 0.8 }}>
            {photo}
          </Pressable>
        ) : (
          photo
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="title" color={colors.onInk} accessibilityRole="header" numberOfLines={2}>{displayName(golfer, self)}</T>
          <T variant="small" color={colors.onInkMuted} selectable numberOfLines={1}>@{golfer.username} · {golfer.location.name}</T>
        </View>
      </View>

      <View style={s.middle} accessible accessibilityLabel={noHcp ? 'No handicap yet' : `Handicap index ${handicapLabel(golfer.handicap)}${golfer.handicapVerified ? ', verified' : ''}`}>
        <Text style={s.hcp} maxFontSizeMultiplier={1.3}>{noHcp ? 'New' : handicapLabel(golfer.handicap)}</Text>
        <View style={{ flex: 1, minWidth: 0, paddingBottom: 9 }}>
          <T variant="smallStrong" color={colors.onInk}>{noHcp ? 'No handicap yet' : 'Handicap index'}</T>
          {golfer.handicapVerified && !noHcp ? (
            <View style={s.verified}>
              <Ionicons name="checkmark-circle" size={14} color={colors.accent} />
              <T variant="caption" color={colors.accent}>Verified</T>
            </View>
          ) : null}
        </View>
      </View>

      {club ? (
        <Pressable
          disabled={!clubId}
          onPress={() => clubId && router.push(`/club/${clubId}`)}
          accessibilityRole="button"
          accessibilityLabel={`Home club, ${club}`}
          style={({ pressed }) => [s.club, pressed && { opacity: 0.7 }]}>
          <Ionicons name="flag" size={15} color={colors.accent} />
          <T variant="smallStrong" color={colors.onInk} numberOfLines={2} style={{ flex: 1 }}>{club}</T>
          {clubId ? <Ionicons name="chevron-forward" size={14} color={colors.onInkMuted} /> : null}
        </Pressable>
      ) : null}

      <View style={s.facts}>
        <Fact value={String(golfer.gamesPlayed)} label={golfer.gamesPlayed === 1 ? 'Game played' : 'Games played'} />
        <Fact value={String(friends)} label={friends === 1 ? 'Friend' : 'Friends'} />
        <Fact value={String(golfer.memberSince)} label="Member since" />
      </View>
    </View>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={s.factValue} maxFontSizeMultiplier={1.4}>{value}</Text>
      <T variant="caption" color={colors.onInkMuted} numberOfLines={1}>{label}</T>
    </View>
  );
}

const EYELET = 14;

const s = StyleSheet.create({
  tag: {
    backgroundColor: colors.ink,
    borderRadius: radius.panel,
    paddingHorizontal: space.xl,
    paddingTop: space.xxxl,
    paddingBottom: space.xl,
    shadowColor: '#0F1A14',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  // a hole punched through the tag, the page showing through, with a hairline ring like a metal grommet
  eyelet: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    width: EYELET,
    height: EYELET,
    borderRadius: EYELET / 2,
    backgroundColor: colors.page,
    borderWidth: 2,
    borderColor: colors.inkHigh,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  middle: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginTop: space.xl },
  hcp: { fontFamily: fonts.display, fontSize: 56, lineHeight: 60, letterSpacing: -1.5, color: colors.accent, ...tabularNums },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  club: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, minHeight: 44, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.inkRaised },
  facts: { flexDirection: 'row', gap: space.md, marginTop: space.lg, paddingTop: space.lg, borderTopWidth: hair, borderTopColor: colors.inkBorder },
  factValue: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, color: colors.onInk, ...tabularNums },
});
