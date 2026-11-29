// The golf ball in the launch animation: it drops in from the right, bounces three times (each
// lower and quicker, like a real ball) and rolls to rest under the arm of the F. The web boot
// splash in public/index.html plays the same motion as CSS keyframes, made by
// scripts/ball-keyframes.py from these numbers, so the two must change together.

export const BALL_MS = 870;
/** On the web the page starts the ball this long after it begins loading */
export const BALL_WEB_START = 1350;
/** Ball size, and where it comes to rest within the mark (px from the mark's left and bottom) */
export const BALL_SIZE = 8;
export const BALL_REST_X = 74;

const DROP = 22; // starts this far above the ground (px)
const FIRST_FALL = 240; // ms
const HOPS = [
  { height: 10, ms: 320 },
  { height: 4, ms: 200 },
  { height: 1.2, ms: 110 },
];
const ROLL = 58; // starts this far right of where it rests (px)
const SQUASH = [
  { at: 240, amount: 0.2 },
  { at: 560, amount: 0.1 },
  { at: 760, amount: 0.04 },
];
const SQUASH_MS = 30;

/** Height above the ground (px, negative is up), distance right of its resting place, opacity and squash at time t (ms) */
export function ballAt(t: number) {
  let y = 0;
  if (t < FIRST_FALL) {
    const s = t / FIRST_FALL;
    y = -DROP * (1 - s * s);
  } else {
    let start = FIRST_FALL;
    for (const hop of HOPS) {
      if (t < start + hop.ms) {
        const s = (t - start) / hop.ms;
        y = -hop.height * 4 * s * (1 - s);
        break;
      }
      start += hop.ms;
    }
  }
  const left = 1 - Math.min(1, t / BALL_MS);
  const x = ROLL * left * left;
  const opacity = Math.min(1, t / 90);
  let squash = 0;
  for (const q of SQUASH) squash = Math.max(squash, q.amount * Math.max(0, 1 - Math.abs(t - q.at) / SQUASH_MS));
  return { x, y, opacity, scaleY: 1 - squash, scaleX: 1 + squash * 0.7 };
}

/** The motion sampled every 10ms, for Animated interpolation of one 0 to 1 progress value */
export const BALL_SAMPLES = (() => {
  const steps = Math.round(BALL_MS / 10);
  const input: number[] = [];
  const x: number[] = [];
  const y: number[] = [];
  const opacity: number[] = [];
  const scaleX: number[] = [];
  const scaleY: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const b = ballAt((i / steps) * BALL_MS);
    input.push(i / steps);
    x.push(b.x);
    // React Native squashes from the centre, so lower the ball to keep it on the ground
    y.push(b.y + ((1 - b.scaleY) * BALL_SIZE) / 2);
    opacity.push(b.opacity);
    scaleX.push(b.scaleX);
    scaleY.push(b.scaleY);
  }
  return { input, x, y, opacity, scaleX, scaleY };
})();
