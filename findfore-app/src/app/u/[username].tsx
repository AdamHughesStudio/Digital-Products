import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState, TopBar, styles as ui } from '@/components/ui';
import { colors } from '@/constants/theme';
import { ME, useStore } from '@/data/store';
import { cloudUser, golferByUsernameCloud } from '@/lib/social';

/** plusfore/u/username: someone's shared profile link */
export default function ProfileLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { state, me, addCloudGolfers } = useStore();
  const handle = (username ?? '').toLowerCase().replace(/^@/, '');
  const g = me ? Object.values(state.golfers).find((x) => x.username?.toLowerCase() === handle) : undefined;
  const signedIn = !!me && !!cloudUser();
  // not on the phone: ask the account, which knows every golfer. null is no one; undefined is couldn't ask.
  const [lookup, setLookup] = useState<{ handle: string; found: boolean | undefined } | null>(null);
  useEffect(() => {
    if (!signedIn || g || !handle) return;
    let live = true;
    golferByUsernameCloud(handle).then((found) => {
      if (!live) return;
      if (found) addCloudGolfers([found]);
      setLookup({ handle, found: found === undefined ? undefined : !!found });
    });
    return () => {
      live = false;
    };
  }, [signedIn, g, handle, addCloudGolfers]);

  // not signed in yet: sign up or log in, then come straight back to this profile
  if (!me) return <Redirect href={`/welcome?next=${encodeURIComponent(`/u/${handle}`)}`} />;
  if (g) return <Redirect href={g.id === ME ? '/profile' : `/golfer/${g.id}`} />;
  // still asking the account (or the golfer it found is on its way into the list)
  const asking = signedIn && (lookup?.handle !== handle || lookup.found === true);
  // just signed in: real golfers arrive with the first sync, so wait for it before saying no one matches
  if (asking || (!state.cloudSyncedAt && cloudUser())) {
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
      {lookup?.found === undefined && signedIn ? (
        <EmptyState icon="cloud-offline-outline" title={`Couldn’t look up @${handle}`} body="Check your connection and try the link again, or search for them by name." action="Find golfers" onAction={() => router.replace('/friends')} />
      ) : (
        <EmptyState icon="person-outline" title={`No one is @${handle} yet`} body="They may have changed their username. Try searching for them by name." action="Find golfers" onAction={() => router.replace('/friends')} />
      )}
    </View>
  );
}
