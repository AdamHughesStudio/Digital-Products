import { AccessibilityInfo } from 'react-native';

// The phone's Reduce Motion setting (prefers-reduced-motion on the web), kept up to date here so
// an animation can check it at the moment it starts
let reduced = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((on) => {
    reduced = on;
  })
  .catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
  reduced = on;
});

/** True when the golfer has asked for less motion */
export function prefersReducedMotion() {
  return reduced;
}
