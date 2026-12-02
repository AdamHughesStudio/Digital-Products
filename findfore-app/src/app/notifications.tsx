import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, AvatarStack, EmptyState, Screen, T, TopBar, styles as ui, type IconName } from '@/components/ui';
import { colors, hair, hairline, radius, space } from '@/constants/theme';
import { useFriends } from '@/data/friends';
import { ME, useStore } from '@/data/store';
import type { AppNotification, Golfer, NotificationKind } from '@/data/types';
import { dayDiff, timeAgo } from '@/lib/format';

const ICONS: Record<NotificationKind, IconName> = {
  request_received: 'hand-right-outline',
  request_accepted: 'checkmark-circle-outline',
  request_declined: 'close-circle-outline',
  invited: 'mail-outline',
  match_found: 'sparkles-outline',
  message: 'chatbubble-outline',
  game_tomorrow: 'alarm-outline',
  space_available: 'flag-outline',
  friend_request: 'person-add-outline',
  friend_accepted: 'people-outline',
};

// unread notifications sit on a light sage tint, read ones on a plain card
const UNREAD_TINT = '#E4ECDF';

export default function Notifications() {
  const { state, markNotificationsRead } = useStore();
  const friends = useFriends();

  // friend requests still waiting for an answer, in a bar at the top
  const requests = useMemo(
    () => friends.incoming.map((r) => state.golfers[r.golferId]).filter((g): g is Golfer => !!g && g.id !== ME && !state.blockedIds.includes(g.id)),
    [friends.incoming, state.golfers, state.blockedIds],
  );

  // the bar stands in for friend request notifications, then today's and earlier ones below
  const groups = useMemo(() => {
    const now = new Date();
    const list = state.notifications.filter((n) => n.kind !== 'friend_request');
    const today = list.filter((n) => dayDiff(now, new Date(n.createdAt)) === 0);
    const earlier = list.filter((n) => dayDiff(now, new Date(n.createdAt)) !== 0);
    return [
      { title: 'Today', items: today },
      { title: 'Earlier', items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [state.notifications]);

  const unread = state.notifications.some((n) => !n.read);

  // mark as read when leaving, so new ones stay highlighted while the screen is open
  useEffect(() => () => markNotificationsRead(), [markNotificationsRead]);

  return (
    <View style={ui.screen}>
      <TopBar title="Notifications" right={unread ? <Pressable onPress={markNotificationsRead} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mark all notifications as read"><T variant="smallStrong" color={colors.sageDeep}>Read all</T></Pressable> : undefined} />
      <Screen>
        {requests.length > 0 ? <RequestsBar golfers={requests} /> : null}
        {groups.length === 0 ? (
          requests.length === 0 ? <EmptyState icon="notifications-outline" title="Nothing yet" body="Requests, invites, matches and reminders will appear here." /> : null
        ) : (
          groups.map((group) => (
            <View key={group.title}>
              <T variant="label" color={colors.textFaint} accessibilityRole="header" accessibilityLabel={group.title} style={s.section}>{group.title.toUpperCase()}</T>
              <View style={{ gap: space.sm }}>
                {group.items.map((n) => <NotificationRow key={n.id} n={n} />)}
              </View>
            </View>
          ))
        )}
      </Screen>
    </View>
  );
}

function RequestsBar({ golfers }: { golfers: Golfer[] }) {
  const count = golfers.length;
  const title = count === 1 ? `${golfers[0].firstName} wants to be friends` : `${count} friend requests`;
  const names = count === 1 ? 'Tap to accept or decline' : `${golfers.slice(0, 2).map((g) => g.firstName).join(', ')}${count > 2 ? ` +${count - 2}` : ''}`;
  return (
    <Pressable
      onPress={() => router.push('/friends')}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${names}. Open friend requests`}
      style={({ pressed }) => [s.bar, pressed && ui.pressed]}>
      <AvatarStack golfers={golfers.slice(0, 2)} size={38} ring={colors.surface} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="bodyStrong" numberOfLines={1}>{title}</T>
        <T variant="small" color={colors.textMuted} numberOfLines={1}>{names}</T>
      </View>
      <View style={s.count}>
        <T variant="smallStrong" color={colors.sageInk} tabular>{count}</T>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

function NotificationRow({ n }: { n: AppNotification }) {
  const { state } = useStore();
  const golfer = n.golferId ? state.golfers[n.golferId] : undefined;
  return (
    <Pressable
      onPress={() => n.href && router.push(n.href)}
      accessibilityRole="button"
      accessibilityLabel={`${n.read ? '' : 'New. '}${n.title}. ${n.body}. ${timeAgo(n.createdAt)}`}
      style={({ pressed }) => [s.row, n.read ? s.read : s.unread, pressed && ui.pressed]}>
      {golfer ? (
        <Avatar golfer={golfer} size={44} />
      ) : (
        <View style={s.icon}>
          <Ionicons name={ICONS[n.kind]} size={21} color={colors.sageDeep} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="bodyStrong">{n.title}</T>
        <T variant="small" color={colors.textMuted} style={{ marginTop: 2 }}>{n.body}</T>
      </View>
      <T variant="caption" color={n.read ? colors.textFaint : colors.textMuted} tabular style={{ paddingTop: 2 }}>{timeAgo(n.createdAt)}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    marginTop: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: hair,
    borderColor: hairline,
  },
  count: { minWidth: 30, height: 24, paddingHorizontal: 9, borderRadius: radius.pill, backgroundColor: UNREAD_TINT, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: space.xl, marginBottom: space.sm, letterSpacing: 0.8 },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', padding: space.md, paddingRight: space.lg, borderRadius: radius.lg },
  unread: { backgroundColor: UNREAD_TINT },
  read: { backgroundColor: colors.surface, borderWidth: hair, borderColor: hairline },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
