import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState, TopBar, styles as ui } from '@/components/ui';
import { colors } from '@/constants/theme';
import { ME, useStore } from '@/data/store';
import { cloudUser } from '@/lib/social';

/** plusfore/u/username: someone's shared profile link */
export default function ProfileLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { state, me } = useStore();
  const handle = (username ?? '').toLowerCase().replace(/^@/, '');
  // not signed in yet: sign up or log in, then come straight back to this profile
  if (!me) return <Redirect href={`/welcome?next=${encodeURIComponent(`/u/${handle}`)}`} />;
  const g = Object.values(state.golfers).find((x) => x.username === handle);
  if (g) return <Redirect href={g.id === ME ? '/profile' : `/golfer/${g.id}`} />;
  // just signed in: real golfers arrive with the first sync, so wait for it before saying no one matches
  if (!state.cloudSyncedAt && cloudUser()) {
    return (
      <View style={ui.screen}>
        <TopBar />
        <ActivityIndicator color={colors.textMuted} style={{ marginTop: 48 }} />
      </View>
    );
  }
  return (
    <View style={ui.screen}>
      <TopBar />
      <EmptyState icon="person-outline" title={`No one is @${handle} yet`} body="They may have changed their username. Try searching for them by name." action="Find golfers" onAction={() => router.replace('/friends')} />
    </View>
  );
}
