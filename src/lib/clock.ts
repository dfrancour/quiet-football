type Listener = () => void;

const TICK_MS = 1_000;

interface Subscriber {
  listener: Listener;
  everyMs: number;
  notifiedAt: number;
}

const subscribers = new Set<Subscriber>();
let snapshot: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let timerMs: number | null = null;

/** Longer between ticks than this, and the machine was asleep. */
const ASLEEP_MS = 5_000;

/** How long after a return the page counts as only just back. */
const JUST_BACK_MS = 30_000;

/**
 * When nobody was watching: the page hidden, or the machine asleep, which
 * may come with no event and shows only as a gap between ticks. In order,
 * never overlapping; the last is open while the page is away.
 */
let away: { from: number; to: number | null }[] = [];
let returnedAt = Number.NEGATIVE_INFINITY;
const returnListeners = new Set<Listener>();

/** Brings `away` up to `now`; true if the page has just come back. */
function noteAway(now: number): boolean {
  const last = away.at(-1);
  const open = last?.to === null ? last : null;
  const slept = snapshot !== null && now - snapshot > ASLEEP_MS;
  // Asleep, it was last watched at the last tick; hidden, until now.
  const from = Math.max(
    slept && snapshot !== null ? snapshot : now,
    last?.to ?? Number.NEGATIVE_INFINITY,
  );
  if (document.visibilityState === "hidden") {
    if (!open) away.push({ from, to: null });
    return false;
  }
  if (open) open.to = now;
  else if (slept) away.push({ from, to: now });
  else return false;
  returnedAt = now;
  return true;
}

/**
 * A moment on the viewer's own clock, which stands still while they are
 * away: what a replay runs on, so nothing plays out unseen. Only the
 * difference between two of these means anything.
 */
export function watchTime(at: number): number {
  return away.reduce(
    (time, { from, to }) =>
      from < at ? time - (Math.min(to ?? at, at) - from) : time,
    at,
  );
}

/** Whether the page came back from being hidden or asleep moments ago. */
export function justBack(now: number): boolean {
  return now - returnedAt < JUST_BACK_MS;
}

/** Told as the page comes back from being hidden, or the machine from sleep. */
export function subscribeToReturn(listener: Listener): () => void {
  returnListeners.add(listener);
  return () => {
    returnListeners.delete(listener);
  };
}

/** For tests: forget the time and every absence. */
export function resetClock(): void {
  snapshot = null;
  away = [];
  returnedAt = Number.NEGATIVE_INFINITY;
}

let watchingPage = false;

/** Notes the page hidden or shown as it happens, not a tick later. */
function watchPage(): void {
  if (watchingPage) return;
  watchingPage = true;
  document.addEventListener("visibilitychange", tick);
}

function tick(): void {
  const now = Date.now();
  const back = noteAway(now);
  snapshot = now;
  // Half a tick of slack, so a tick that fires early does not skip anyone.
  const slack = (timerMs ?? TICK_MS) / 2;
  for (const subscriber of subscribers) {
    if (snapshot - subscriber.notifiedAt >= subscriber.everyMs - slack) {
      subscriber.notifiedAt = snapshot;
      subscriber.listener();
    }
  }
  if (back) for (const listener of returnListeners) listener();
}

function retime(): void {
  const fastest =
    subscribers.size === 0
      ? null
      : Math.min(...[...subscribers].map(({ everyMs }) => everyMs));
  if (fastest === timerMs) return;
  if (timer !== null) clearInterval(timer);
  timer = fastest === null ? null : setInterval(tick, fastest);
  timerMs = fastest;
}

/**
 * The one shared clock, ticking each second. A finer subscriber speeds the
 * interval only while subscribed; the rest are still told once a second.
 */
export function subscribeToClock(
  listener: Listener,
  everyMs: number = TICK_MS,
): () => void {
  watchPage();
  if (snapshot === null || timer === null) snapshot = Date.now();
  const subscriber = { listener, everyMs, notifiedAt: snapshot };
  subscribers.add(subscriber);
  retime();

  return () => {
    subscribers.delete(subscriber);
    retime();
  };
}

/** Null until the first subscription, so SSR output stays stable. */
export function getClockSnapshot(): number | null {
  return snapshot;
}

export function getServerClockSnapshot(): null {
  return null;
}
