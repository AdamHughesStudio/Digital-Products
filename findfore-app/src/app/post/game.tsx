import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ToggleRow } from '@/components/form';
import { TeeTimePicker, fmtMins } from '@/components/time-picker';
import { haptic } from '@/lib/haptics';
import { Button, Chip, ChipRow, Field, FormLabel, Row, Screen, Stepper, T, TopBar, styles as ui } from '@/components/ui';
import { colors, hair, hairline, radius, shadowSoft, space } from '@/constants/theme';
import { clubShortName, courseById, courses, gameCourseName, layoutsFor, searchCourses, useClubsVersion, type CourseResult } from '@/data/courses';
import { acceptedFor, useStore } from '@/data/store';
import { SuggestCourseSheet } from '@/components/suggest-course';
import { useToast } from '@/components/toast';
import type { Course, HandicapPreference } from '@/data/types';
import { newId } from '@/lib/social';
import { dayDiff, dayLabel, distanceMiles, handicapPrefLabel, longDate, milesLabel, monthLabel, placeLabel, priceLabel } from '@/lib/format';

const HCP: { label: string; value: HandicapPreference }[] = [
  { label: 'Any handicap', value: { kind: 'any' } },
  { label: 'Under 10', value: { kind: 'max', max: 10 } },
  { label: 'Under 18', value: { kind: 'max', max: 18 } },
  { label: 'Under 28', value: { kind: 'max', max: 28 } },
];
const STEPS = ['Where and when', 'Who and how much'];
const POST_FAILED = 'Couldn’t host your game. Check your signal and try again.';

/** Posting a game in two short steps, with a review before it goes live */
export default function PostGame() {
  // club and course arrive from a course page's Host a game button
  const params = useLocalSearchParams<{ member?: string; edit?: string; club?: string; course?: string }>();
  const { me, state, postGame, updateGame } = useStore();
  // editing an existing game starts from its current details
  const editing = params.edit ? state.games[params.edit] : undefined;
  const editTee = editing ? new Date(editing.teeTime) : undefined;
  const taken = editing ? acceptedFor(state, editing.id).length : 0;
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [member, setMember] = useState(editing ? !!editing.memberHost : params.member === '1');
  const [query, setQuery] = useState('');
  const [course, setCourseState] = useState<Course | null>(editing ? courseById(editing.courseId) ?? null : params.club ? courseById(params.club) ?? null : null);
  const [layout, setLayout] = useState<string | undefined>(editing ? editing.layout : params.club ? params.course : undefined);
  const [suggest, setSuggest] = useState<'club' | 'course' | null>(null);
  // a new club means choosing its course again
  const setCourse = (c: Course | null) => {
    setCourseState(c);
    setLayout(undefined);
  };
  const [dayOffset, setDayOffset] = useState(editTee ? Math.max(0, Math.min(20, dayDiff(editTee, new Date()))) : 1);
  const [teeMins, setTeeMins] = useState(editTee ? editTee.getHours() * 60 + editTee.getMinutes() : 10 * 60);
  const [spaces, setSpaces] = useState(editing?.spacesTotal ?? 1);
  const [cost, setCost] = useState(editing?.costPerGolfer !== undefined ? String(editing.costPerGolfer) : '');
  const [visitorFee, setVisitorFee] = useState(editing?.visitorFee !== undefined ? String(editing.visitorFee) : '');
  const [hcp, setHcp] = useState(editing ? Math.max(0, HCP.findIndex((h) => JSON.stringify(h.value) === JSON.stringify(editing.handicap))) : 0);
  const [description, setDescription] = useState(editing?.description ?? '');
  // posting waits for the account; the same id on every try means a retry never posts the game twice
  const [postId] = useState(newId);
  const [posting, setPosting] = useState(false);
  const [postFailed, setPostFailed] = useState(false);

  const days = useMemo(
    () =>
      Array.from({ length: 21 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return d;
      }),
    [],
  );

  const clubsVersion = useClubsVersion();
  // nearest clubs to start with; once typing, clubs and their courses, so "Gleneagles" offers each course
  const matches = useMemo((): CourseResult[] => {
    if (!me) return [];
    if (query.trim()) return searchCourses(query, me.location, 10);
    return courses
      .map((c) => ({ club: c, miles: distanceMiles(c, me.location) }))
      .sort((a, b) => a.miles - b.miles)
      .slice(0, 5);
  }, [query, me, clubsVersion]);

  if (!me) return null;

  const costNum = cost.trim() === '' ? undefined : Number(cost.replace('£', ''));
  const feeNum = visitorFee.trim() === '' ? course?.visitorFee : Number(visitorFee.replace('£', ''));
  const teeDate = new Date(days[dayOffset]);
  teeDate.setHours(Math.floor(teeMins / 60), teeMins % 60, 0, 0);
  const inPast = teeDate.getTime() < Date.now();
  const costOk = costNum === undefined || !Number.isNaN(costNum);
  const options = layoutsFor(course ?? undefined);
  const layoutOk = options.length === 0 || options.some((o) => o.name === layout);
  const chosenLayout = options.length ? layout : undefined;
  const stepOk = [!!course && layoutOk && !inPast, costOk][step];
  const last = step === STEPS.length - 1;

  const next = () => {
    if (!stepOk) return;
    haptic.select();
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const back = () => {
    if (step === 0) return router.canGoBack() ? router.back() : router.replace('/');
    setStep((s) => s - 1);
  };
  const submit = async () => {
    if (!course || !stepOk || posting) return;
    if (editing) {
      updateGame(editing.id, {
        courseId: course.id,
        layout: chosenLayout,
        teeTime: teeDate.toISOString(),
        spacesTotal: spaces,
        costPerGolfer: costNum,
        visitorFee: member ? feeNum : undefined,
        memberHost: member || undefined,
        handicap: HCP[hcp].value,
        description: description.trim(),
      });
      haptic.success();
      toast(taken ? 'Game updated. Everyone playing has been told.' : 'Game updated', { icon: 'checkmark-circle' });
      router.back();
      return;
    }
    setPosting(true);
    setPostFailed(false);
    const id = await postGame({
      courseId: course.id,
      layout: chosenLayout,
      teeTime: teeDate.toISOString(),
      spacesTotal: spaces,
      costPerGolfer: costNum,
      visitorFee: member ? feeNum : undefined,
      memberHost: member || undefined,
      handicap: HCP[hcp].value,
      description: description.trim(),
    }, postId);
    setPosting(false);
    // not saved: stay on the form with everything as typed, so they can try again
    if (!id) {
      haptic.warn();
      setPostFailed(true);
      toast(POST_FAILED, { icon: 'alert-circle-outline' });
      return;
    }
    haptic.success();
    router.replace(`/game/${id}?posted=1`);
  };

  return (
    <View style={ui.screen}>
      <TopBar title={editing ? 'Edit game' : 'Host a game'} onBack={back} />
      <View style={[ui.contentWidth, ui.padded]}>
        <Progress step={step} />
      </View>
      <Screen
        footer={
          <Row gap={space.sm}>
            {step > 0 ? <Button title="Back" kind="ghost" onPress={back} style={{ flex: 1 }} /> : null}
            <Button title={last ? (editing ? 'Save changes' : 'Host this game') : 'Continue'} icon={last ? 'checkmark' : undefined} disabled={!stepOk} loading={last && posting} onPress={last ? submit : next} style={{ flex: 2 }} />
          </Row>
        }>
        <T variant="caption" color={colors.textMuted} style={{ marginTop: space.lg }}>Step {step + 1} of {STEPS.length}</T>
        <T variant="title" accessibilityRole="header">{STEPS[step]}</T>

        {step === 0 ? (
          <>
            <FormLabel>Course</FormLabel>
            {course ? (
              <Pressable onPress={() => setCourse(null)} accessibilityRole="button" accessibilityLabel={`${course.name}. Change course`} style={[s.course, s.courseOn]}>
                <Ionicons name="flag" size={20} color={colors.sageDeep} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T variant="bodyStrong" numberOfLines={1}>{course.name}</T>
                  <T variant="small" color={colors.textMuted} numberOfLines={1}>{placeLabel(course)}</T>
                </View>
                <T variant="smallStrong" color={colors.sageInk}>Change</T>
              </Pressable>
            ) : null}
            {course && options.length ? (
              <>
                <FormLabel>Which course</FormLabel>
                <ChipRow>
                  {options.map((o) => (
                    <Chip key={o.name} label={o.holes && o.holes !== 18 ? `${o.name} · ${o.holes} holes` : o.name} selected={layout === o.name} onPress={() => { setLayout(o.name); haptic.select(); }} />
                  ))}
                </ChipRow>
                <Pressable onPress={() => setSuggest('course')} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: space.sm }}>
                  <T variant="small" color={colors.textMuted}>Missing a course? <T variant="smallStrong" color={colors.text}>Tell us</T></T>
                </Pressable>
              </>
            ) : null}
            {course ? null : (
              <>
                <Field value={query} onChangeText={setQuery} placeholder="Search for a course" accessibilityLabel="Search for a course by club or town" autoCorrect={false} />
                <View style={[ui.panel, { marginTop: space.sm }]}>
                  {matches.map(({ club: c, layout: l, miles }, i) => (
                    // picking a course fills in the club and the course in one go
                    <Pressable key={`${c.id}:${l?.name ?? ''}`} onPress={() => { setCourse(c); if (l) setLayout(l.name); setQuery(''); haptic.select(); }} accessibilityRole="button" accessibilityLabel={`${l ? `${clubShortName(c.name)}, ${l.name}${l.holes ? `, ${l.holes} holes` : ''}` : c.name}. ${c.town}, ${milesLabel(miles)}`} style={({ pressed }) => [ui.panelRow, i > 0 && ui.panelDivider, l && { paddingLeft: space.lg }, pressed && ui.pressed]}>
                      <Ionicons name={l ? 'flag' : 'flag-outline'} size={18} color={colors.text} />
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong" numberOfLines={1}>{l ? `${clubShortName(c.name)} · ${l.name}` : c.name}</T>
                        <T variant="caption" color={colors.textMuted}>{l?.holes ? `${l.holes} holes  ·  ` : ''}{c.town}  ·  {milesLabel(miles)}</T>
                      </View>
                    </Pressable>
                  ))}
                  {matches.length === 0 ? <T variant="small" color={colors.textMuted} style={{ paddingVertical: space.md }}>No clubs match “{query.trim()}”.</T> : null}
                </View>
                <Pressable onPress={() => setSuggest('club')} accessibilityRole="button" style={({ pressed }) => [s.suggest, pressed && ui.pressed]}>
                  <Ionicons name="add-circle-outline" size={20} color={colors.text} />
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong">Don’t see your course?</T>
                    <T variant="caption" color={colors.textMuted}>Tell us and we’ll add it</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                </Pressable>
              </>
            )}

            <FormLabel>Date</FormLabel>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
              {days.map((d, i) => {
                const on = i === dayOffset;
                return (
                  <Pressable key={i} onPress={() => { setDayOffset(i); haptic.select(); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={longDate(d)} style={[s.day, on && s.dayOn]}>
                    <T variant="caption" color={on ? colors.onInkMuted : colors.textMuted}>{i === 0 ? 'Today' : dayLabel(d)}</T>
                    <T variant="heading" tabular color={on ? colors.white : colors.text}>{d.getDate()}</T>
                    <T variant="caption" color={on ? colors.onInkMuted : colors.textFaint}>{monthLabel(d)}</T>
                  </Pressable>
                );
              })}
            </ScrollView>

            <FormLabel>Tee time</FormLabel>
            <TeeTimePicker value={teeMins} onChange={setTeeMins} />
            {inPast ? (
              <T variant="small" color={colors.danger} accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginTop: space.sm }}>That time has already passed today. Pick a later tee time or another day.</T>
            ) : null}
          </>
        ) : null}

        {step === 1 ? (
          <>
            <FormLabel>Spaces available</FormLabel>
            <Stepper value={spaces} min={Math.max(1, taken)} max={3} onChange={setSpaces} suffix={spaces === 1 ? 'golfer' : 'golfers'} />

            <FormLabel>Handicap preference</FormLabel>
            <ChipRow>
              {HCP.map((h, i) => (
                <Chip key={h.label} label={h.label} selected={hcp === i} onPress={() => setHcp(i)} />
              ))}
            </ChipRow>

            <View style={{ marginTop: space.lg }}>
              <ToggleRow label={course ? `I’m a member at ${course.name.replace(/ Golf (Club|Course|Links)$/i, '')}` : 'I’m a member at this club'} detail="Golfers will see your price is a members’ guest rate." value={member} onChange={setMember} />
            </View>

            <FormLabel optional>{member ? 'Guest rate per golfer' : 'Cost per golfer'}</FormLabel>
            <Field value={cost} onChangeText={setCost} accessibilityLabel={`${member ? 'Guest rate' : 'Cost'} per golfer in pounds, optional${costOk ? '' : '. Enter a number, such as 40'}`} placeholder="£ e.g. 40" keyboardType="decimal-pad" hint="Leave blank if you’d rather sort it on the day. Payment happens off the app." error={!costOk} />

            {member ? (
              <>
                <FormLabel optional>Standard visitor price</FormLabel>
                <Field value={visitorFee} onChangeText={setVisitorFee} accessibilityLabel="Standard visitor price in pounds, optional" placeholder={course?.visitorFee ? `£${course.visitorFee}` : '£'} keyboardType="decimal-pad" hint="Shown next to your guest rate so golfers can see the saving." />
                {costNum !== undefined && feeNum ? (
                  <Row gap={8} style={s.saving}>
                    <Ionicons name="pricetag" size={16} color={colors.ink} />
                    <T variant="smallStrong" color={colors.ink}>Guests pay {priceLabel(costNum)} instead of {priceLabel(feeNum)}</T>
                  </Row>
                ) : null}
              </>
            ) : null}

            <FormLabel optional>A note for golfers</FormLabel>
            <Field value={description} onChangeText={setDescription} accessibilityLabel="A note for golfers, optional" placeholder="Relaxed round, happy to play with anyone. Buggy optional." multiline maxLength={300} />

            <T variant="heading" accessibilityRole="header" style={{ marginTop: 28, marginBottom: space.md }}>Ready to post</T>
            <View style={s.review}>
              <ReviewRow icon="flag" text={course ? gameCourseName({ courseId: course.id, layout: chosenLayout }) ?? course.name : ''} sub={course ? placeLabel(course) : ''} onPress={() => setStep(0)} />
              <ReviewRow icon="calendar" text={`${longDate(teeDate)} at ${fmtMins(teeMins)}`} onPress={() => setStep(0)} divider />
              <ReviewRow icon="people" text={`${spaces} space${spaces === 1 ? '' : 's'}`} sub={handicapPrefLabel(HCP[hcp].value)} onPress={() => {}} divider />
              <ReviewRow icon="pricetag" text={priceLabel(costNum)} sub={costNum === undefined ? 'Sorted on the day' : member ? 'Members’ guest rate, paid at the club' : 'Per golfer, paid at the club'} onPress={() => {}} divider />
            </View>
            {postFailed ? (
              <T variant="small" color={colors.danger} accessibilityRole="alert" style={{ marginTop: space.md }}>{POST_FAILED}</T>
            ) : null}
          </>
        ) : null}
      </Screen>
      <SuggestCourseSheet visible={!!suggest} onClose={() => setSuggest(null)} club={suggest === 'course' ? course ?? undefined : undefined} initialName={suggest === 'club' ? query.trim() : undefined} />
    </View>
  );
}

function Progress({ step }: { step: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Hosting progress" accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1, text: `Step ${step + 1} of ${STEPS.length}` }} style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
      {STEPS.map((_, i) => (
        <View key={i} style={[s.bar, i <= step && s.barOn]} />
      ))}
    </View>
  );
}

function ReviewRow({ icon, text, sub, onPress, divider }: { icon: 'flag' | 'calendar' | 'people' | 'pricetag'; text: string; sub?: string; onPress: () => void; divider?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${text}${sub ? `, ${sub}` : ''}. Change`} style={({ pressed }) => [s.reviewRow, divider && s.reviewDivider, pressed && ui.pressed]}>
      <Ionicons name={`${icon}-outline`} size={20} color={colors.text} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="bodyStrong" tabular numberOfLines={1}>{text}</T>
        {sub ? <T variant="small" color={colors.textMuted} numberOfLines={1}>{sub}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.surfaceHigh },
  barOn: { backgroundColor: colors.sageDeep },
  course: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.md, borderRadius: radius.md },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.xs, marginTop: space.xs },
  // the course picked: a quiet tinted row, tapped to change it
  courseOn: { backgroundColor: colors.accentSoft, borderRadius: radius.md, paddingVertical: space.md },
  day: { width: 56, height: 68, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: hair, borderColor: colors.borderStrong, backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  saving: { marginTop: space.md, backgroundColor: colors.accent, borderRadius: radius.md, padding: space.md },
  review: { backgroundColor: colors.surface, borderRadius: radius.xl, paddingHorizontal: space.lg, borderWidth: hair, borderColor: hairline },
  reviewRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, minHeight: 56 },
  reviewDivider: { borderTopWidth: hair, borderTopColor: colors.borderStrong },
});
