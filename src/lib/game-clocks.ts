import { scoreConfig } from "~/lib/config";
import { type LiveScore } from "~/lib/score.schema";

/** A live game's own clock, as a scoreboard poll gave it. */
export type GameClock = Pick<
  LiveScore,
  "detail" | "period" | "clock" | "completed"
>;

/** Longer than the longest broadcast delay, so its moment is always held. */
const KEEP_MS = (scoreConfig.maxDelayS + 60) * 1000;

/**
 * Each game's clock as the scoreboard polls gave it, kept as long as a
 * broadcast can be behind, so a delayed viewer can be shown their moment.
 */
const history = new Map<string, { at: number; clock: GameClock }[]>();

/** When a poll first found each game complete, having seen it under way. */
const settled = new Map<string, number>();

export function noteGameClock(
  gameId: string,
  { detail, period, clock, completed }: GameClock,
  at: number,
): void {
  const entries = history.get(gameId) ?? [];
  const last = entries.at(-1)?.clock;
  if (last && !last.completed && completed && !settled.has(gameId)) {
    settled.set(gameId, at);
  }
  if (
    last?.detail === detail &&
    last.period === period &&
    last.clock === clock &&
    last.completed === completed
  ) {
    return;
  }
  // The newest entry from before the window still stands for its start.
  const kept = entries.filter(
    (entry, index) => (entries[index + 1]?.at ?? at) > at - KEEP_MS,
  );
  history.set(gameId, [
    ...kept,
    { at, clock: { detail, period, clock, completed } },
  ]);
}

/**
 * The clock as it stood at `at`: the latest noted by then. Null if none was,
 * as when the page has not been open that long: a later one would say what
 * the broadcast has yet to.
 */
export function gameClockAsOf(gameId: string, at: number): GameClock | null {
  const entries = history.get(gameId) ?? [];
  return entries.findLast((entry) => entry.at <= at)?.clock ?? null;
}

/**
 * When the game was seen to go final this visit, or null: a game already
 * over when first seen went final who knows when.
 */
export function gameSettledAt(gameId: string): number | null {
  return settled.get(gameId) ?? null;
}

/** For tests: forget every clock. */
export function resetGameClocks(): void {
  history.clear();
  settled.clear();
}
