import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useToast } from './toast';
import { Button, styles as ui } from './ui';
import { colors, fonts, radius } from '@/constants/theme';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  friendStatus,
  removeFriend,
  restoreFriend,
  sendFriendRequest,
  useFriends,
} from '@/data/friends';
import type { Golfer } from '@/data/types';
import { haptic } from '@/lib/haptics';

/**
 * One button for every stage of a friendship: Add friend, Requested (tap to cancel),
 * Accept (they asked you) and Friends (tap to remove, with undo).
 */
export function FriendButton({ golfer, size = 'sm', style, compact, noIcon, iconOnly }: { golfer: Golfer; size?: 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle>; compact?: boolean; noIcon?: boolean; /** when already friends, a small round tick that removes the friend on tap */ iconOnly?: boolean }) {
  const friends = useFriends();
  const toast = useToast();
  const status = friendStatus(friends, golfer.id);
  const name = golfer.firstName;

  if (status === 'friend') {
    const remove = () => {
      removeFriend(golfer.id);
      toast(`${name} removed from your friends`, { icon: 'person-remove-outline', action: { label: 'Undo', onPress: () => restoreFriend(golfer.id) } });
    };
    if (iconOnly) {
      return (
        <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Friends with ${name}. Remove friend`} style={({ pressed }) => [s.round, pressed && ui.pressed, style]}>
          <Ionicons name="checkmark-circle" size={26} color={colors.sageDeep} />
        </Pressable>
      );
    }
    if (compact) return <Pill title="Friends" label={`Friends with ${name}. Remove friend`} icon={noIcon ? undefined : 'checkmark-circle'} kind="ghost" style={style} onPress={remove} />;
    return (
      <Button
        title="Friends"
        label={`Friends with ${name}. Remove friend`}
        icon={noIcon ? undefined : 'checkmark-circle'}
        kind="ghost"
        size={size}
        style={style}
        onPress={remove}
      />
    );
  }
  if (status === 'requested') {
    const cancel = () => {
      cancelFriendRequest(golfer.id);
      toast(`Request to ${name} cancelled`, { icon: 'close-circle-outline' });
    };
    if (compact) return <Pill title="Sent" label={`Friend request sent to ${name}. Cancel request`} icon={noIcon ? undefined : 'time-outline'} kind="ghost" style={style} onPress={cancel} />;
    return (
      <Button
        title="Requested"
        label={`Friend request sent to ${name}. Cancel request`}
        icon={noIcon ? undefined : 'time-outline'}
        kind="ghost"
        size={size}
        style={style}
        onPress={cancel}
      />
    );
  }
  if (status === 'incoming') {
    const accept = () => {
      acceptFriendRequest(golfer.id);
      haptic.success();
      toast(`You and ${name} are now friends`, { icon: 'people' });
    };
    if (compact) return <Pill title="Accept" label={`Accept ${name}’s friend request`} icon={noIcon ? undefined : 'person-add'} kind="primary" style={style} onPress={accept} />;
    return <Button title="Accept" label={`Accept ${name}’s friend request`} icon={noIcon ? undefined : 'person-add'} size={size} style={style} onPress={accept} />;
  }
  const add = () => {
    sendFriendRequest(golfer.id);
    haptic.success();
    toast(`Friend request sent to ${name}`, { icon: 'paper-plane-outline' });
  };
  if (compact) return <Pill title="Add" label={`Add ${name} as a friend`} icon={noIcon ? undefined : 'person-add-outline'} kind="secondary" style={style} onPress={add} />;
  return <Button title="Add friend" label={`Add ${name} as a friend`} icon={noIcon ? undefined : 'person-add-outline'} kind="dark" size={size} style={style} onPress={add} />;
}

/**
 * The compact button in a list row: drawn as a small 32pt pill like Button size sm, inside a 44pt
 * tall tap area. Padding rather than hitSlop, because the web ignores hitSlop.
 */
function Pill({ title, label, icon, kind, style, onPress }: { title: string; label: string; icon?: React.ComponentProps<typeof Ionicons>['name']; kind: 'primary' | 'secondary' | 'ghost'; style?: StyleProp<ViewStyle>; onPress: () => void }) {
  const fg = kind === 'primary' ? colors.onInk : colors.text;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.pillHit, pressed && ui.pressed, style]}>
      <View style={[s.pill, kind === 'primary' && { backgroundColor: colors.sageDeep }, kind === 'secondary' && { backgroundColor: colors.bg }, kind === 'ghost' && { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
        {icon ? <Ionicons name={icon} size={16} color={fg} /> : null}
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[s.pillText, { color: fg }]}>{title}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  round: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  pillHit: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: 'transparent' },
  pillText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, letterSpacing: -0.2 },
});
