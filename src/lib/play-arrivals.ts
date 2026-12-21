import { type Drive } from "~/lib/plays.schema";

interface Arrival {
  /** When it first reached this page; 0 if it was there from the start. */
  at: number;
  /** How long before the newest play that came with it, it was played. */
  ageMs: number;
}

/**
 * When each play first reached this page, so a replay following a live game
 * plays a new snap out from its arrival instead of skipping past it, and a
 * broadcast delay holds it back from then. Plays in a game's first load, or
 * not seen arriving at all, read as always available.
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
  const plays = drives.flatMap((drive) => drive.plays);
  const newest = Math.max(...plays.map((play) => play.playedAt ?? 0));
  for (const play of plays) {
    if (arrivals.has(play.id)) continue;
    const ageMs = play.playedAt === null ? 0 : newest - play.playedAt;
    arrivals.set(play.id, { at, ageMs });
  }
}

/**
 * When a play may be shown to a viewer whose broadcast runs `delayMs`
 * behind: never before it arrived, and its delay after. One that arrived
 * late, among plays missed while the page was away, has already waited as
 * long as it is older than the newest of them; both times are ESPN's, so
 * the device's clock does not come into it.
 */
export function playAvailableAt(playId: string, delayMs = 0): number {
  const arrival = arrivals.get(playId);
  if (!arrival || arrival.at === 0) return 0;
  return arrival.at + Math.max(0, delayMs - arrival.ageMs);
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

/** For tests: forget every arrival. */
export function resetPlayArrivals(): void {
  arrivals.clear();
  loadedGames.clear();
}
