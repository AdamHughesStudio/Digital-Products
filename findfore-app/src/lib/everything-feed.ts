/**
 * The Everything feed on Home: one long column that mixes games, opens and championships,
 * ranked by what's likely to matter to you, then carrying on further afield so it never runs dry.
 */

export type Rankable = { key: string; kind: 'game' | 'open' | 'national'; date: Date; miles?: number };

/** A ring of listings: the ones within your radius first, then wider and wider */
export type Tier<T extends Rankable> = { key: string; radius: number; title?: string; detail?: string; items: T[] };

/** Something other than a single card, dropped into the feed every so often */
export type Insert<T extends Rankable> = {
  key: string;
  style: 'mini' | 'champ' | 'list' | 'promoted';
  title: string;
  detail?: string;
  items: T[];
  action?: string;
  onAction?: () => void;
};

export type Entry<T extends Rankable> =
  | { type: 'item'; key: string; item: T }
  | { type: 'divider'; key: string; title: string; detail?: string }
  | { type: 'insert'; key: string; insert: Insert<T> };

const DAY = 86_400_000;

/**
 * How much a listing matters. The date leads, so the feed still reads broadly soonest first;
 * being close and the personal reasons in `boost` (a friend going, new this week) lift a listing
 * above others around the same time, but never above ones months sooner.
 */
export function scoreOf<T extends Rankable>(i: T, radius: number, now: number, boost: (i: T) => number) {
  const days = Math.max(0, (i.date.getTime() - now) / DAY);
  // halves about every eight days: a friend going (double) moves a listing up about a week,
  // so months ahead the feed stays in date order
  const soon = Math.exp(-days / 12);
  // championships have no distance of their own, so they sit in the middle
  const close = i.miles === undefined ? 0.4 : Math.max(0, 1 - i.miles / Math.max(radius, 1));
  return soon * (1 + 0.6 * close) * (1 + boost(i));
}

/**
 * Up to one game in every three cards, so games aren't buried under hundreds of opens. A game only
 * jumps the queue when it's in the same sort of timeframe as the competitions around it.
 */
function interleave<T extends Rankable>(ranked: T[], score: (i: T) => number) {
  const games = ranked.filter((i) => i.kind === 'game');
  const comps = ranked.filter((i) => i.kind !== 'game');
  const out: T[] = [];
  let g = 0;
  let c = 0;
  while (g < games.length || c < comps.length) {
    const gameTurn = out.length % 3 === 0;
    const pull = g < games.length && (c >= comps.length || score(games[g]) >= score(comps[c]) || (gameTurn && score(games[g]) >= 0.35 * score(comps[c])));
    out.push(pull ? games[g++] : comps[c++]);
  }
  return out;
}

/**
 * Lays out the whole feed. `inserts` go in after every few cards of the first ring, in order,
 * and any listing an insert shows is left out of the cards so nothing appears twice.
 */
export function layoutFeed<T extends Rankable>({
  tiers,
  inserts,
  boost,
  now = Date.now(),
  every = 6,
  firstAt = 3,
}: {
  tiers: Tier<T>[];
  inserts: Insert<T>[];
  boost: (i: T) => number;
  now?: number;
  every?: number;
  firstAt?: number;
}): Entry<T>[] {
  const out: Entry<T>[] = [];
  const seen = new Set<string>();
  const waiting = inserts.filter((x) => x.items.length > 0);
  waiting.forEach((x) => x.items.forEach((i) => seen.add(i.key)));

  tiers.forEach((tier, t) => {
    const fresh = tier.items.filter((i) => !seen.has(i.key));
    fresh.forEach((i) => seen.add(i.key));
    if (fresh.length === 0 && t > 0) return;
    const scored = new Map(fresh.map((i) => [i.key, scoreOf(i, tier.radius, now, boost)]));
    const score = (i: T) => scored.get(i.key)!;
    const ranked = interleave([...fresh].sort((a, b) => score(b) - score(a)), score);
    if (t > 0 && tier.title) out.push({ type: 'divider', key: `divider-${tier.key}`, title: tier.title, detail: tier.detail });
    ranked.forEach((item, n) => {
      out.push({ type: 'item', key: item.key, item });
      // the inserts only break up the first ring: further out, the dividers do that job
      if (t === 0 && waiting.length > 0 && n + 1 >= firstAt && (n + 1 - firstAt) % every === 0) {
        const x = waiting.shift()!;
        out.push({ type: 'insert', key: `insert-${x.key}`, insert: x });
      }
    });
    // a short first ring still gets its inserts, before the feed moves further out
    if (t === 0) while (waiting.length > 0) {
      const x = waiting.shift()!;
      out.push({ type: 'insert', key: `insert-${x.key}`, insert: x });
    }
  });
  return out;
}
