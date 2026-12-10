import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BagTag } from '@/components/bag-tag';
import { GameCard } from '@/components/cards';
import { GameRow } from '@/components/profile';
import { useToast } from '@/components/toast';
import { Avatar, Button, IconButton, Row, SectionHeader, T, styles as ui } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { useFriends } from '@/data/friends';
import { isPast, ME, myGames, useStore } from '@/data/store';
import { shareMyProfile } from '@/lib/invite';

/**
 * Your profile: who you are as a golfer, your next games, the people you play with and the rounds
 * you've played. Settings live one tap away behind the gear, so this page stays about you.
 */
export default function Profile() {
  const insets = useSafeAreaInsets();
  const { state, me } = useStore();
  const friends = useFriends();
  const toast = useToast();
  if (!me) return null;

  const share = async () => {
    if ((await shareMyProfile(me)) === 'copied') toast('Your profile link is copied. Paste it to your golf friends.', { icon: 'link' });
  };

  const games = myGames(state);
  const upcoming = games.filter((g) => !isPast(g)).sort((a, b) => a.teeTime.localeCompare(b.teeTime));
  const past = games.filter(isPast).sort((a, b) => b.teeTime.localeCompare(a.teeTime));
  const pals = friends.friends.map((id) => state.golfers[id]).filter(Boolean);

  return (
    <View style={ui.screen}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
        <View style={[ui.contentWidth, ui.padded]}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.lg }}>
            <T variant="display" accessibilityRole="header">Profile</T>
            <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings' as never)} />
          </Row>

          <BagTag golfer={me} self onPhoto={() => router.push('/profile/edit')} />

          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Button title="Edit profile" kind="ghost" icon="create-outline" size="md" onPress={() => router.push('/profile/edit')} style={{ flex: 1 }} />
            <Button title="Share profile" icon="share-outline" size="md" onPress={share} style={{ flex: 1 }} />
          </Row>

          {me.bio ? (
            <View style={s.bio}>
              <T variant="body">{me.bio}</T>
            </View>
          ) : (
            <Pressable onPress={() => router.push('/profile/edit')} accessibilityRole="button" style={({ pressed }) => [s.bio, s.bioEmpty, pressed && ui.pressed]}>
              <T variant="body" color={colors.textMuted}>Add a line about your golf: where you play, when, and what you’re after.</T>
            </Pressable>
          )}

          <SectionHeader title="Up next" action={upcoming.length ? 'My season' : undefined} onAction={() => router.push('/season')} />
          {upcoming.length === 0 ? (
            <View style={s.empty}>
              <View style={s.emptyIcon}><Ionicons name="golf-outline" size={20} color={colors.ink} /></View>
              <T variant="bodyStrong" style={{ marginTop: space.md }}>No games booked</T>
              <T variant="small" color={colors.textMuted} style={{ marginTop: 2 }}>Join a game near you, or host one and let golfers ask to join.</T>
              <Row gap={space.sm} style={{ marginTop: space.lg }}>
                <Button title="Find a game" size="md" onPress={() => router.push('/?cat=games' as never)} style={{ flex: 1 }} />
                <Button title="Host a game" kind="ghost" icon="add" size="md" onPress={() => router.push('/post/game')} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            upcoming.slice(0, 3).map((g) => <GameCard key={g.id} game={g} compact />)
          )}

          <SectionHeader title={pals.length ? `Friends · ${pals.length}` : 'Friends'} action={pals.length ? 'See all' : undefined} onAction={() => router.push('/friends')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.xl }} contentContainerStyle={{ gap: space.lg, paddingHorizontal: space.xl }}>
            {pals.map((g) => (
              <Pressable key={g.id} onPress={() => router.push(`/golfer/${g.id}`)} accessibilityRole="button" accessibilityLabel={`${g.firstName} ${g.lastName}, friend`} style={({ pressed }) => [s.pal, pressed && ui.pressed]}>
                <Avatar golfer={g} size={60} />
                <T variant="smallStrong" numberOfLines={1} style={{ marginTop: 6 }}>{g.firstName}</T>
              </Pressable>
            ))}
            <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Invite golf friends to PlusFore" style={({ pressed }) => [s.pal, pressed && ui.pressed]}>
              <View style={s.invite}><Ionicons name="person-add-outline" size={22} color={colors.sageDeep} /></View>
              <T variant="smallStrong" color={colors.sageDeep} numberOfLines={1} style={{ marginTop: 6 }}>Invite</T>
            </Pressable>
          </ScrollView>

          {past.length > 0 ? (
            <>
              <SectionHeader title="Played" action={past.length > 5 ? 'My season' : undefined} onAction={() => router.push('/season')} />
              <View style={ui.panel}>
                {past.slice(0, 5).map((g, i) => (
                  <View key={g.id} style={i > 0 ? ui.panelDivider : undefined}>
                    <GameRow game={g} note={g.hostId === ME ? 'Hosted' : `with ${state.golfers[g.hostId]?.firstName}`} />
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <Pressable onPress={() => router.push('/settings' as never)} accessibilityRole="button" accessibilityLabel="Settings. Location, privacy, notifications and your account" style={({ pressed }) => [s.settings, pressed && ui.pressed]}>
            <Ionicons name="settings-outline" size={20} color={colors.text} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="bodyStrong">Settings</T>
              <T variant="small" color={colors.textMuted} numberOfLines={1}>Location, privacy and your account</T>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  bio: { marginTop: space.lg },
  bioEmpty: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  empty: { padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  pal: { alignItems: 'center', width: 68 },
  invite: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accentBorder, backgroundColor: colors.accentSoft },
  settings: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, marginTop: space.xxxl, paddingHorizontal: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
});
