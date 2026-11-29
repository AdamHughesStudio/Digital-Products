import { setStatusBarColour } from '@/lib/status-bar';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { T } from './ui';
import { BALL_MS, BALL_REST_X, BALL_SAMPLES, BALL_SIZE, BALL_WEB_START } from '@/constants/ball-bounce';
import { MARK_CREAM, MARK_F, MARK_PLUS, MARK_RATIO, MARK_SAGE, MARK_VIEWBOX } from '@/constants/brand-mark';
import { colors } from '@/constants/theme';

// Same size and position as the web boot splash in public/index.html, so the hand over is seamless
const F_W = 112;
const F_H = F_W / MARK_RATIO;

// The mark and the wordmark below it read as one group (as in the brand lockup), so the mark sits this far above true centre
const LIFT = 34;

const native = Platform.OS !== 'web';

/**
 * On the web the phone's status bar takes its colour from the page: the theme colour on older
 * browsers, the page background on newer iPhones. Both stay forest green during the splash and
 * switch to the app's light ivory once it has dissolved.
 */
function setThemeColour(colour: string) {
  setStatusBarColour(colour);
}
const useDriver = native;

/**
 * Launch animation. The F rises and the plus slides in beside it, then a golf ball bounces in and
 * rolls to rest under the F (on the web the page has already started this). The plus breathes
 * while the app loads, then the wordmark appears and the mark swells slightly as the screen
 * dissolves into the app.
 */

// On native the ball drops in as the plus is settling
const BALL_NATIVE_DELAY = 740;

/** On the web, how far through the page's ball animation it is now (0 to 1) */
function webBallProgress() {
  const now = typeof performance !== 'undefined' ? performance.now() : BALL_WEB_START + BALL_MS;
  return Math.min(1, Math.max(0, (now - BALL_WEB_START) / BALL_MS));
}
export function LaunchSplash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [reduced, setReduced] = useState<boolean | null>(null);
  const mountedAt = useRef(Date.now());

  // on the web the boot splash has already played the entrance
  const stem = useRef(new Animated.Value(native ? 0 : 1)).current;
  const tri = useRef(new Animated.Value(native ? 0 : 1)).current;
  const ball = useRef(new Animated.Value(native ? 0 : webBallProgress())).current;
  const nudge = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const shoot = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const loop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduced)
      .catch(() => setReduced(false));
  }, []);

  // entrance on native, then a gentle forward nudge while loading
  useEffect(() => {
    if (reduced === null) return;
    if (reduced) {
      stem.setValue(1);
      tri.setValue(1);
      ball.setValue(1);
      return;
    }
    // the ball moves at a steady pace through its sampled motion, so it can pick up part way on the web
    const roll = (from: number) =>
      Animated.timing(ball, { toValue: 1, duration: (1 - from) * BALL_MS, easing: Easing.linear, useNativeDriver: useDriver });
    let entrance: Animated.CompositeAnimation;
    if (native) {
      entrance = Animated.sequence([
        Animated.timing(stem, { toValue: 1, duration: 960, easing: Easing.out(Easing.cubic), useNativeDriver: useDriver }),
        Animated.parallel([
          Animated.timing(tri, { toValue: 1, duration: 960, easing: Easing.out(Easing.back(1.6)), useNativeDriver: useDriver }),
          Animated.sequence([Animated.delay(BALL_NATIVE_DELAY), roll(0)]),
        ]),
      ]);
    } else {
      // carry on from wherever the page's ball has got to (or wait for it to start)
      const now = typeof performance !== 'undefined' ? performance.now() : BALL_WEB_START + BALL_MS;
      const from = webBallProgress();
      ball.setValue(from);
      entrance = from >= 1 ? Animated.delay(0) : Animated.sequence([Animated.delay(Math.max(0, BALL_WEB_START - now)), roll(from)]);
    }
    entrance.start(() => {
      loop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(nudge, { toValue: 1, duration: 840, easing: Easing.inOut(Easing.quad), useNativeDriver: useDriver }),
          Animated.timing(nudge, { toValue: 0, duration: 840, easing: Easing.inOut(Easing.quad), useNativeDriver: useDriver }),
          Animated.delay(1120),
        ]),
      );
      loop.current.start();
    });
    return () => loop.current?.stop();
  }, [reduced, stem, tri, ball, nudge]);

  // once the app is ready: wordmark in, hold, mark swells, dissolve
  useEffect(() => {
    if (!ready || reduced === null) return;
    // let the entrance finish first (on the web, time since the page started loading)
    const elapsed = native ? Date.now() - mountedAt.current : typeof performance !== 'undefined' ? performance.now() : 1000;
    // and the ball to come to rest, plus a short beat so freshly loaded fonts are applied before the wordmark appears
    const ballDone = native ? 960 + BALL_NATIVE_DELAY + BALL_MS : BALL_WEB_START + BALL_MS;
    const wait = Math.max(180, ballDone + 80 - elapsed);
    const t = setTimeout(() => {
      loop.current?.stop();
      if (reduced) {
        Animated.sequence([Animated.delay(500), Animated.timing(fade, { toValue: 0, duration: 500, useNativeDriver: useDriver })]).start(() => {
          setThemeColour(colors.page);
          onDone();
        });
        return;
      }
      Animated.sequence([
        Animated.parallel([
          Animated.timing(nudge, { toValue: 0, duration: 300, useNativeDriver: useDriver }),
          Animated.timing(word, { toValue: 1, duration: 640, easing: Easing.out(Easing.cubic), useNativeDriver: useDriver }),
        ]),
        // hold on the finished logo (840ms at the new pace, plus a half second pause) before leaving
        Animated.delay(840 + 500),
        Animated.parallel([
          Animated.timing(shoot, { toValue: 1, duration: 640, easing: Easing.in(Easing.cubic), useNativeDriver: useDriver }),
          Animated.sequence([
            Animated.delay(240),
            Animated.timing(fade, { toValue: 0, duration: 680, easing: Easing.out(Easing.quad), useNativeDriver: useDriver }),
          ]),
        ]),
      ]).start(() => {
        setThemeColour(colors.page);
        onDone();
      });
    }, wait);
    return () => clearTimeout(t);
  }, [ready, reduced, nudge, word, shoot, fade, onDone]);

  const scale = shoot.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  const along = (outputRange: number[]) => ball.interpolate({ inputRange: BALL_SAMPLES.input, outputRange });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.root, { opacity: fade }]} accessibilityLabel="PlusFore is loading" accessibilityRole="progressbar">
      <StatusBar style="light" />
      <Animated.View style={[s.mark, { transform: [{ scale }] }]}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { opacity: stem, transform: [{ translateY: stem.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] },
          ]}>
          <Svg width={F_W} height={F_H} viewBox={MARK_VIEWBOX}>
            <Path fill={MARK_CREAM} d={MARK_F} />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: tri,
              transform: [
                {
                  // in from the left, then a small step back and forth while loading (away from the F, never into it)
                  translateX: Animated.add(tri.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }), nudge.interpolate({ inputRange: [0, 1], outputRange: [0, -6] })),
                },
              ],
            },
          ]}>
          <Svg width={F_W} height={F_H} viewBox={MARK_VIEWBOX}>
            <Path fill={MARK_SAGE} d={MARK_PLUS} />
          </Svg>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            s.ball,
            {
              opacity: along(BALL_SAMPLES.opacity),
              transform: [
                { translateX: along(BALL_SAMPLES.x) },
                { translateY: along(BALL_SAMPLES.y) },
                { scaleX: along(BALL_SAMPLES.scaleX) },
                { scaleY: along(BALL_SAMPLES.scaleY) },
              ],
            },
          ]}
        />
      </Animated.View>

      <Animated.View
        style={[
          s.words,
          { opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] },
        ]}>
        <Image source={require('@/assets/images/logo-light.png')} style={s.logo} contentFit="contain" accessible={false} />
        <T variant="small" color={colors.onInkMuted} style={{ marginTop: 10 }}>Find your next game of golf.</T>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingBottom: LIFT * 2, zIndex: 100 },
  // in the lockup the mark sits a touch right of the word's centre; marginLeft moves it half this much
  mark: { width: F_W, height: F_H, marginLeft: 11 },
  // resting on the mark's baseline, in the space under the F's arm
  ball: {
    position: 'absolute',
    left: BALL_REST_X - BALL_SIZE / 2,
    top: F_H - BALL_SIZE,
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    backgroundColor: MARK_CREAM,
  },
  words: { position: 'absolute', top: '50%', marginTop: F_H / 2 + 8 - LIFT, left: 0, right: 0, alignItems: 'center' },
  logo: { width: 168, height: 31 },
});
