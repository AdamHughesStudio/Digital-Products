import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateRangePicker, rangeLabel } from '@/components/date-range';
import { FeedCard } from '@/components/feed-card';
import { GamesMap } from '@/components/games-map';
import type { MapArea } from '@/components/games-map.types';
import { InterestedStrip } from '@/components/interested-friends';
import { useToast } from '@/components/toast';
import { AvatarStack, Button, EmptyState, IconButton, Row, Sheet, T, styles as ui } from '@/components/ui';
import { colors, hair, hairline, radius, space } from '@/constants/theme';
import { CLUB_EVENTS, eventSummary, eventTitle, feeLabel, startLabel, type ClubEvent } from '@/data/club-events';
import { courseById, gameCourseName, courses, useClubsVersion } from '@/data/courses';
import { photoFor } from '@/data/course-photos';
import { addDays, toggleReminder, useReminders } from '@/data/events';
import { toggleSavedGame, useSavedGames } from '@/data/saved-games';
import { acceptedFor, spacesLeft, useStore } from '@/data/store';
import { findMyLocation, locationAnswer, refreshIfAllowed, useNearMe } from '@/lib/here';
import type { Course, Game } from '@/data/types';
import { dayDiff, distanceMiles, formatTime, isoDate, priceLabel, shortDate } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { openGames } from '@/lib/selectors';
import { shareLink } from '@/lib/share';

type Show = 'all' | 'weekend' | 'dates';
type Layer = 'games' | 'events' | 'clubs';
/** Most club pins to show at once, nearest first */
const MAX_CLUBS = 150;
/** Inside the area, optionally grown by a share of its size so pins don't pop in at the edges */
const inArea = (p: { lat: number; lng: number }, a: MapArea, grow = 0) => {
  const dLat = (a.north - a.south) * grow;
  const dLng = (a.east - a.west) * grow;
  return p.lat <= a.north + dLat && p.lat >= a.south - dLat && p.lng >= a.west - dLng && p.lng <= a.east + dLng;
};
const shortName = (name: string) => name.replace(/\s+(Golf\s+)?(Club|Course|Links|Centre)$/i, '').replace(/\s+Golf$/i, '');
type Snap = 'full' | 'half' | 'peek';

const SHOWS: { id: Show; label: string }[] = [
  { id: 'all', label: 'Any date' },
  { id: 'weekend', label: 'This weekend' },
  { id: 'dates', label: 'Select dates' },
];
/** Height of the floating Map button */
const MAP_PILL_H = 46;
/** How much of the results sheet is visible when it is tucked down */
const PEEK = 112;

/** Saturday or Sunday in the next 8 days */
const isWeekend = (d: Date) => (d.getDay() === 6 || d.getDay() === 0) && d.getTime() - Date.now() < 8 * 86400000;
/** Inside the chosen days: from the start day, up to and including the end day */
const inRange = (d: Date, from?: string, to?: string) => {
  const day = isoDate(d);
  return (!from || day >= from) && (!to || day <= to);
};
const whenLine = (d: Date, time?: string) => {
  const diff = dayDiff(d, new Date());
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : shortDate(d);
  return time ? `${day} · ${time}` : day;
};

/**
 * The map, with the results in a sheet over it: drag the sheet up for a full list, down to see
 * the whole map. Tapping a pin brings that listing to the top of the sheet.
 */
export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const params = useLocalSearchParams<{ focus?: string; show?: string; layer?: string }>();
  const [layer, setLayer] = useState<Layer>(params.layer === 'games' || params.layer === 'clubs' ? params.layer : 'events');
  const clubsVersion = useClubsVersion();
  const { state, me: profile } = useStore();
  const me = useNearMe(profile);
  // if you've already let PlusFore use your location, the map opens on where you are
  useEffect(() => {
    refreshIfAllowed();
  }, []);
  const toast = useToast();
  const savedGames = useSavedGames();
  const reminders = useReminders();
  // links that ask for the next seven days (show=week) open with that range already chosen
  const [show, setShow] = useState<Show>(params.show === 'weekend' ? 'weekend' : params.show === 'week' ? 'dates' : 'all');
  const [range, setRange] = useState<{ from?: string; to?: string }>(() =>
    params.show === 'week' ? { from: isoDate(new Date()), to: isoDate(new Date(Date.now() + 6 * 86400000)) } : {},
  );
  const [picking, setPicking] = useState(false);
  // a single tap picks one day; with no end chosen the range runs from that day on
  const pickedRange = show === 'dates' && (range.from || range.to);
  const [selected, setSelected] = useState<string | undefined>(params.focus);
  // what the golfer can see on the map; results follow it as they pan and pinch
  const [area, setArea] = useState<MapArea | null>(null);
  const list = useRef<ScrollView>(null);
  const [recenter, setRecenter] = useState(0);

  // ---------- the sheet ----------
  const topGap = insets.top + 128; // room for the search pill and chips above a fully open sheet
  const sheetH = H - topGap;
  const snaps: Record<Snap, number> = { full: 0, half: Math.round(sheetH * 0.52), peek: sheetH - PEEK - Math.max(insets.bottom, 8) };
  const [snap, setSnap] = useState<Snap>('half');
  const y = useRef(new Animated.Value(snaps.half)).current;
  const yNow = useRef(snaps.half);
  useEffect(() => {
    const id = y.addListener(({ value }) => (yNow.current = value));
    return () => y.removeListener(id);
  }, [y]);
  const goTo = (to: Snap) => {
    setSnap(to);
    Animated.spring(y, { toValue: snaps[to], useNativeDriver: false, damping: 26, stiffness: 260, mass: 0.9 }).start();
  };
  const start = useRef(0);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderGrant: () => {
        y.stopAnimation();
        start.current = yNow.current;
      },
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, Math.min(snapsRef.current.peek, start.current + g.dy))),
      onPanResponderRelease: (_, g) => {
        const s = snapsRef.current;
        // a tap on the handle moves one step; a flick follows its direction; otherwise snap to the nearest
        if (Math.abs(g.dy) < 4 && Math.abs(g.vy) < 0.1) return goToRef.current(snapRef.current === 'full' ? 'half' : snapRef.current === 'half' ? 'full' : 'half');
        const at = start.current + g.dy;
        const order: Snap[] = ['full', 'half', 'peek'];
        if (g.vy < -0.6) return goToRef.current(order[Math.max(0, order.findIndex((k) => s[k] >= at) - 1)] ?? 'full');
        if (g.vy > 0.6) return goToRef.current(order.find((k) => s[k] > at) ?? 'peek');
        const nearest = order.reduce((best, k) => (Math.abs(s[k] - at) < Math.abs(s[best] - at) ? k : best), 'half' as Snap);
        goToRef.current(nearest);
      },
    }),
  ).current;
  // the responder is made once, so it reads the latest values through refs
  const snapsRef = useRef(snaps);
  snapsRef.current = snaps;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  // ---------- results ----------
  const games = useMemo(() => {
    if (!me) return [] as { g: Game; c: Course; miles: number }[];
    return openGames(state)
      .filter((g) => (show === 'weekend' ? isWeekend(new Date(g.teeTime)) : show === 'dates' ? inRange(new Date(g.teeTime), range.from, range.to) : true))
      .filter((g) => courseById(g.courseId))
      .map((g) => ({ g, c: courseById(g.courseId)!, miles: distanceMiles(courseById(g.courseId)!, me.location) }))
      .filter((x) => (area ? inArea(x.c, area, 0.25) : x.miles <= Math.max(me.radiusMiles * 2, 40)))
      .sort((a, b) => a.g.teeTime.localeCompare(b.g.teeTime));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, me, show, range, area, clubsVersion]);

  const events = useMemo(() => {
    if (!me) return [] as { e: ClubEvent; c: Course; miles: number }[];
    return CLUB_EVENTS.filter((e) => courseById(e.courseId))
      .map((e) => ({ e, c: courseById(e.courseId)!, miles: distanceMiles(courseById(e.courseId)!, me.location) }))
      .filter((x) => (area ? inArea(x.c, area, 0.25) : x.miles <= Math.max(me.radiusMiles * 2, 40)))
      .filter((x) => (show === 'weekend' ? (() => { const d = addDays(x.e.playedIn); return d.getDay() === 0 || d.getDay() === 6; })() : show === 'dates' ? inRange(addDays(x.e.playedIn), range.from, range.to) : true))
      .sort((a, b) => a.e.playedIn - b.e.playedIn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, show, range, area, clubsVersion]);

  // clubs in view, nearest the middle of the map first; zoomed far out, only the nearest show
  const allClubs = useMemo(() => {
    if (!me) return [] as { c: Course; miles: number }[];
    const centre = area?.centre ?? me.location;
    return courses
      .filter((c) => (area ? inArea(c, area, 0.25) : distanceMiles(c, me.location) <= Math.max(me.radiusMiles * 2, 40)))
      .map((c) => ({ c, miles: distanceMiles(c, me.location), fromCentre: distanceMiles(c, centre) }))
      .sort((a, b) => a.fromCentre - b.fromCentre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, area, clubsVersion]);
  const clubs = allClubs.slice(0, MAX_CLUBS);

  const pins = useMemo(
    () =>
      layer === 'clubs'
        ? clubs.map(({ c }) => ({ id: c.id, lat: c.lat, lng: c.lng, label: shortName(c.name) }))
        : layer === 'events'
        ? events.map(({ e }) => {
            const c = courseById(e.courseId)!;
            return { id: e.id, lat: c.lat, lng: c.lng, label: e.fee !== undefined ? `£${Math.round(e.fee)}` : 'Open' };
          })
        : games.map(({ g }) => {
            const c = courseById(g.courseId)!;
            const p = priceLabel(g.costPerGolfer);
            return { id: g.id, lat: c.lat, lng: c.lng, label: p === 'Cost TBC' ? 'TBC' : p };
          }),
    [games, events, clubs, layer],
  );

  // the floating Map button over a fully open list: its height plus its gap from the foot, plus a margin
  const mapPillBottom = Math.max(insets.bottom, 12) + 16;
  const mapPillClear = mapPillBottom + MAP_PILL_H + space.xxl;

  if (!me) return null;
  const ids = layer === 'clubs' ? clubs.map((x) => x.c.id) : layer === 'events' ? events.map((x) => x.e.id) : games.map((x) => x.g.id);
  const active = selected && ids.includes(selected) ? selected : undefined;

  const select = (id: string) => {
    setSelected(id);
    haptic.select();
    if (snap === 'peek' || snap === 'full') goTo('half');
    list.current?.scrollTo({ y: 0, animated: true });
  };

  const share = async (title: string, path: string) => {
    if ((await shareLink(title, path)) === 'copied') toast('Link copied', { icon: 'link' });
  };

  // the list is what's actually on screen (pins also cover a margin, so they don't pop in);
  // the tapped pin's listing comes first
  const visible = <X extends { c: Course }>(xs: X[]) => (area ? xs.filter((x) => inArea(x.c, area)) : xs);
  const first = <X,>(xs: X[], id: (x: X) => string) => (active ? [...xs].sort((a, b) => Number(id(b) === active) - Number(id(a) === active)) : xs);
  const orderedGames = first(visible(games), (x) => x.g.id);
  const orderedEvents = first(visible(events), (x) => x.e.id);
  const orderedClubs = first(visible(clubs), (x) => x.c.id);
  const count = layer === 'clubs' ? orderedClubs.length : layer === 'events' ? orderedEvents.length : orderedGames.length;
  // zoomed far out, there are more clubs than is useful to show
  const moreClubs = layer === 'clubs' && allClubs.length > MAX_CLUBS;
  const noun = layer === 'clubs' ? (count === 1 ? 'club' : 'clubs') : layer === 'events' ? (count === 1 ? 'open' : 'opens') : count === 1 ? 'game' : 'games';

  return (
    <View style={s.screen}>
      <GamesMap me={me.location} radiusMiles={me.radiusMiles} pins={pins} noun={layer === 'clubs' ? 'clubs' : layer === 'events' ? 'opens' : 'games'} selectedId={active} onSelect={select} bottomInset={sheetH - snaps[snap === 'full' ? 'half' : snap]} topInset={topGap} onAreaChange={setArea} recenter={recenter} />

      {/* top: one search style pill, then the filters */}
      <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={s.pill}>
          <IconButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.back} />
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong" numberOfLines={1}>{layer === 'clubs' ? 'Clubs nearby' : layer === 'events' ? 'Opens nearby' : 'Games nearby'}</T>
            <T variant="small" color={colors.textMuted} numberOfLines={1}>Move the map to search</T>
          </View>
          <View style={s.segment} accessibilityRole="tablist">
            {(['games', 'events', 'clubs'] as const).map((k) => (
              <Pressable key={k} onPress={() => { setLayer(k); setSelected(undefined); haptic.select(); }} accessibilityRole="tab" accessibilityState={{ selected: layer === k }} accessibilityLabel={k === 'games' ? 'Games' : k === 'events' ? 'Club opens' : 'Golf clubs'} style={[s.segItem, layer === k && s.segOn]}>
                <Ionicons name={k === 'games' ? 'people' : k === 'events' ? 'trophy' : 'flag'} size={16} color={layer === k ? colors.white : colors.text} />
              </Pressable>
            ))}
          </View>
        </View>
        {layer !== 'clubs' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space.sm, marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
          {SHOWS.map((x) => {
            const on = x.id === 'dates' ? !!pickedRange : show === x.id;
            const label = x.id === 'dates' && pickedRange ? rangeLabel(range.from, range.to) : x.label;
            return (
              <Pressable
                key={x.id}
                onPress={() => {
                  haptic.select();
                  // Select dates opens the calendar; the filter applies once a day is picked
                  if (x.id === 'dates') setPicking(true);
                  else setShow(x.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={x.id === 'dates' ? (pickedRange ? `Dates: ${label}. Change dates` : 'Select dates') : x.label}
                style={({ pressed }) => [s.chip, s.chipRow, on && s.chipOn, pressed && ui.pressed]}>
                {x.id === 'dates' ? <Ionicons name="calendar-outline" size={14} color={on ? colors.white : colors.text} /> : null}
                <T variant="smallStrong" color={on ? colors.white : colors.text}>{label}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        ) : null}
      </View>

      {/* back to your own area, sitting just above the sheet in the bottom right corner of the map */}
      {snap !== 'full' ? (
        <Animated.View pointerEvents="box-none" style={[s.recentreWrap, { top: topGap - 56, transform: [{ translateY: y }] }]}>
          <Pressable
            onPress={async () => {
              haptic.select();
              setSelected(undefined);
              // like a maps app: the first tap asks to use your location, then it takes you to where you are
              if ((await locationAnswer()) !== 'denied') await findMyLocation();
              setRecenter((n) => n + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel={me.location.live ? 'Show where you are' : `Back to ${me.location.name}`}
            hitSlop={4}
            style={({ pressed }) => [s.recentre, pressed && { opacity: 0.7 }]}>
            <Ionicons name="navigate" size={18} color={colors.sageDeep} />
          </Pressable>
        </Animated.View>
      ) : null}

      {/* the results sheet */}
      <Animated.View style={[s.sheet, { top: topGap, height: sheetH, transform: [{ translateY: y }] }]}>
        <View {...pan.panHandlers} style={s.grab} accessibilityRole="adjustable" accessibilityLabel={`${count} ${noun}. Drag up for the full list`}>
          <View style={s.handle} />
          <T variant="subheading" style={{ marginTop: space.md }}>{moreClubs ? `${MAX_CLUBS}+ clubs` : `${count} ${noun}`}</T>
          {moreClubs ? <T variant="caption" color={colors.textMuted}>Showing those nearest the middle. Zoom in for more.</T> : null}
        </View>
        {count === 0 ? (
          layer === 'clubs' ? (
            <EmptyState icon="flag-outline" title="No clubs in this area" body="Move or zoom out the map to see more." />
          ) : layer === 'events' ? (
            <EmptyState icon="map-outline" title="No opens in this area" body="Try another date, or move the map to look further afield." />
          ) : (
            <EmptyState icon="map-outline" title="No games in this area" body="Move the map, try another date, or host your own game." action="Host a game" onAction={() => router.push('/post/game')} />
          )
        ) : (
          <ScrollView ref={list} scrollEnabled={snap !== 'peek'} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: (snap === 'full' ? mapPillClear : snaps[snap] + 120) }}>
            {layer === 'clubs'
              ? orderedClubs.map(({ c, miles }) => (
                  <Pressable
                    key={c.id}
                    onPress={() => router.push(`/club/${c.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.name}, ${c.town}, ${Math.max(1, Math.round(miles))} miles away`}
                    style={({ pressed }) => [s.clubRow, c.id === active && s.clubRowOn, pressed && ui.pressed]}
                  >
                    <Image source={photoFor(c.id)} style={s.clubThumb} contentFit="cover" transition={200} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong" numberOfLines={1}>{c.name}</T>
                      <T variant="small" color={colors.textMuted} numberOfLines={1}>
                        {c.town} · {Math.max(1, Math.round(miles))} mi{c.layouts && c.layouts.length > 1 ? ` · ${c.layouts.length} courses` : ''}
                      </T>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                  </Pressable>
                ))
              : layer === 'events'
              ? orderedEvents.map(({ e, miles }, idx) => {
                  const c = courseById(e.courseId);
                  const title = eventTitle(e);
                  const d = addDays(e.playedIn);
                  return (
                    <FeedCard
                      key={e.id}
                      course={c}
                      index={idx}
                      date={d}
                      isNew={e.listedDaysAgo <= 7}
                      kicker={`Club open${e.start ? ` · from ${e.start}` : ''}`}
                      title={title}
                      place={`${c?.name ?? ''} · ${Math.max(1, Math.round(miles))} mi away`}
                      price={e.fee !== undefined ? feeLabel(e) : undefined}
                      saved={reminders.includes(e.id)}
                      saveTo="My season"
                      onPress={() => router.push(`/open/${e.id}`)}
                      onSave={() => { const on = toggleReminder(e.id); haptic.select(); toast(on ? 'Saved to My season' : 'Removed from My season', { icon: on ? 'bookmark' : 'bookmark-outline' }); }}
                      onShare={() => share(`${title} at ${c?.name ?? 'a club near you'}`, `/open/${e.id}`)}
                      label={`${title} at ${c?.name}. ${whenLine(d, startLabel(e))}. ${feeLabel(e)}`}
                      footer={<InterestedStrip eventId={e.id} fallback={<T variant="small" color={colors.textMuted} numberOfLines={2}>{eventSummary(e)}</T>} />}
                    />
                  );
                })
              : orderedGames.map(({ g, miles }, idx) => {
                  const c = courseById(g.courseId);
                  const d = new Date(g.teeTime);
                  const players = [state.golfers[g.hostId], ...acceptedFor(state, g.id).map((r) => state.golfers[r.golferId])].filter(Boolean);
                  const left = spacesLeft(state, g);
                  const name = gameCourseName(g) ?? 'Golf course';
                  return (
                    <FeedCard
                      key={g.id}
                      course={c}
                      index={idx}
                      date={d}
                      kicker={`Game · ${formatTime(d)}${g.memberHost ? ' · Members’ guest rate' : ''}`}
                      title={name}
                      place={`${c?.town ?? ''} · ${Math.max(1, Math.round(miles))} mi away`}
                      price={priceLabel(g.costPerGolfer) === 'Cost TBC' ? 'TBC' : priceLabel(g.costPerGolfer)}
                      saved={savedGames.includes(g.id)}
                      onPress={() => router.push(`/game/${g.id}`)}
                      onSave={() => { const on = toggleSavedGame(g.id); haptic.select(); toast(on ? `Saved ${name}` : 'Removed from saved', { icon: on ? 'bookmark' : 'bookmark-outline' }); }}
                      onShare={() => share(`Game at ${name}`, `/game/${g.id}`)}
                      label={`Game at ${name}, ${whenLine(d, formatTime(d))}. ${left} space${left === 1 ? '' : 's'} left`}
                      footer={
                        <Row gap={space.sm}>
                          <AvatarStack golfers={players.slice(0, 3)} size={28} />
                          <T variant="smallStrong">{players.length} going</T>
                          <T variant="small" color={colors.textMuted}>· {left} space{left === 1 ? '' : 's'} left</T>
                        </Row>
                      }
                    />
                  );
                })}
          </ScrollView>
        )}
      </Animated.View>

      {/* choose a range of days, as when booking a stay */}
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Select dates">
        <DateRangePicker from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
        <Row gap={space.sm} style={{ marginTop: space.lg }}>
          <Button
            title="Clear"
            kind="secondary"
            size="md"
            style={{ flex: 1 }}
            disabled={!range.from && !range.to}
            onPress={() => {
              setRange({});
              if (show === 'dates') setShow('all');
            }}
          />
          <Button
            title={range.from ? 'Apply' : 'Done'}
            label={range.from ? `Show ${rangeLabel(range.from, range.to ?? range.from)}` : 'Done'}
            size="md"
            style={{ flex: 2 }}
            onPress={() => {
              // only a start day chosen: show just that day
              if (range.from && !range.to) setRange({ from: range.from, to: range.from });
              if (range.from) setShow('dates');
              setPicking(false);
            }}
          />
        </Row>
      </Sheet>

      {/* with the list fully open, a quick way back to the map */}
      {snap === 'full' ? (
        <View pointerEvents="box-none" style={[s.mapWrap, { bottom: mapPillBottom }]}>
          <Pressable onPress={() => goTo('peek')} accessibilityRole="button" accessibilityLabel="Show the map" style={({ pressed }) => [s.mapPill, pressed && ui.pressed]}>
            <Ionicons name="map-outline" size={18} color={colors.white} />
            <T variant="bodyStrong" color={colors.onInk}>Map</T>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  recentreWrap: { position: 'absolute', right: 16, zIndex: 1 },
  recentre: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: hair, borderColor: hairline, shadowColor: '#0F1A14', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  screen: { flex: 1, backgroundColor: colors.mist, overflow: 'hidden' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg, zIndex: 3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: 6, paddingLeft: 6, paddingRight: 6, shadowColor: '#0F1A14', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  back: { borderWidth: 0, shadowOpacity: 0, backgroundColor: 'transparent' },
  segment: { flexDirection: 'row', backgroundColor: colors.mist, borderRadius: radius.sm, padding: 2 },
  segItem: { width: 38, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.ink },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: colors.surface, shadowColor: '#0F1A14', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  chipOn: { backgroundColor: colors.ink },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sheet: { position: 'absolute', left: 0, right: 0, backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, zIndex: 2, shadowColor: '#0F1A14', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: -6 }, elevation: 12 },
  grab: { alignItems: 'center', paddingTop: 10, paddingBottom: space.md, cursor: 'grab', userSelect: 'none', touchAction: 'none' } as object,
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  clubRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: radius.lg },
  clubRowOn: { backgroundColor: colors.mist },
  clubThumb: { width: 56, height: 56, borderRadius: 14, backgroundColor: colors.sage },
  mapWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 4 },
  mapPill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: MAP_PILL_H, paddingHorizontal: 22, borderRadius: radius.pill, backgroundColor: colors.ink, shadowColor: '#0F1A14', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
});
