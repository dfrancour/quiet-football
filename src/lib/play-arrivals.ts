import { scoreConfig } from "~/lib/config";
import { drivesThrough, playsInOrder } from "~/lib/plays";
import { type Drive } from "~/lib/plays.schema";

interface Arrival {
  /** When it first reached this page; 0 if it was there from the start. */
  at: number;
  /** When ESPN says it was played, or the last play before it to say. */
  playedAt: number | null;
}

/**
 * When each play first reached this page, so a replay following a live game
 * plays a new snap out from its arrival instead of skipping past it. Plays
 * in a game's first load, or not seen arriving at all, read as always there.
 */
const arrivals = new Map<string, Arrival>();
const loadedGames = new Set<string>();

export function notePlayArrivals(
  gameId: string,
  drives: readonly Drive[],
  now: number,
): void {
  // The first load was there before the viewer was, however new.
  const at = loadedGames.has(gameId) ? now : 0;
  loadedGames.add(gameId);
  let playedAt: number | null = null;
  for (const play of drives.flatMap((drive) => drive.plays)) {
    playedAt = play.playedAt ?? playedAt;
    if (!arrivals.has(play.id)) arrivals.set(play.id, { at, playedAt });
  }
}

/**
 * When a play may be shown to a viewer whose broadcast runs `delayMs` behind
 * it: that long after it was played, and never before it arrived. Going by
 * the play and not its arrival, a delay is the same for every play whenever
 * a poll brought it, and holds across a reload. It is measured on the
 * device's clock against ESPN's (`delayMatching`), so a clock that is off is
 * off by the same both times. A play ESPN gives no time for waits from its
 * arrival.
 */
export function playAvailableAt(playId: string, delayMs = 0): number {
  const arrival = arrivals.get(playId);
  if (!arrival) return 0;
  const { at, playedAt } = arrival;
  if (delayMs === 0) return at;
  if (playedAt !== null) return Math.max(at, playedAt + delayMs);
  return at === 0 ? 0 : at + delayMs;
}

/**
 * The delay, in seconds, of a broadcast calling this play at `now`; null
 * when ESPN does not say when it was played.
 */
export function delayMatching(playId: string, now: number): number | null {
  const playedAt = arrivals.get(playId)?.playedAt ?? null;
  if (playedAt === null) return null;
  const seconds = Math.floor((now - playedAt) / 1000);
  return Math.min(scoreConfig.maxDelayS, Math.max(0, seconds));
}

/** The last of these plays available by `now`; null for none. */
export function lastAvailableBy(
  plays: readonly { id: string }[],
  now: number,
  delayMs = 0,
): string | null {
  return (
    plays.findLast((play) => playAvailableAt(play.id, delayMs) <= now)?.id ??
    null
  );
}

/** The drives as far as a broadcast `delayMs` behind has reached by `now`. */
export function drivesAvailableBy(
  drives: Drive[],
  now: number,
  delayMs: number,
): Drive[] {
  if (delayMs === 0) return drives;
  const last = lastAvailableBy(playsInOrder(drives), now, delayMs);
  return last === null ? [] : drivesThrough(drives, last);
}

/** For tests: forget every arrival. */
export function resetPlayArrivals(): void {
  arrivals.clear();
  loadedGames.clear();
}
