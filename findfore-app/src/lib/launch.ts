/**
 * Whether the launch animation has finished. A message shown while it plays would be hidden
 * behind it, so screens that open straight away (welcome after being signed out) wait for this.
 */
let done = false;
const waiting = new Set<() => void>();

export function launchFinished() {
  done = true;
  waiting.forEach((fn) => fn());
  waiting.clear();
}

/** Runs now if the launch animation has finished, otherwise as soon as it does. Returns a cancel. */
export function afterLaunch(fn: () => void) {
  if (done) {
    fn();
    return () => {};
  }
  waiting.add(fn);
  return () => {
    waiting.delete(fn);
  };
}
