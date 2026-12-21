import { z } from "zod";
import { scoreConfig } from "~/lib/config";
import { type GameClock } from "~/lib/game-clocks";
import { createLocalStore } from "~/lib/local-store";
import { type GamePhase } from "~/lib/schedule";

/**
 * How many seconds after a play it is shown, to match a radio or TV
 * broadcast that runs behind the data; 0 is as it comes. It says nothing
 * about any result, so it does not expire.
 */
export interface BroadcastDelays {
  /** The last one chosen, which the next game watched starts at. */
  last: number;
  /** By game, for those watched. */
  games: Readonly<Record<string, number>>;
}

const secondsSchema = z.number().int().min(0).max(scoreConfig.maxDelayS);

const store = createLocalStore<BroadcastDelays>(
  "broadcast-match",
  z.object({ last: secondsSchema, games: z.record(z.string(), secondsSchema) }),
  { last: 0, games: {} },
);

export const subscribeToBroadcastDelays = store.subscribe;
export const getBroadcastDelays = store.get;
export const getServerBroadcastDelays = store.getServer;
export const resetBroadcastDelaysCache = store.resetCache;

/** Holds a game this far behind, and the next one watched. */
export function setBroadcastDelay(gameId: string, seconds: number): void {
  store.set({
    last: seconds,
    games: { ...store.get().games, [gameId]: seconds },
  });
}

/**
 * A game under way opened for the first time takes the last delay chosen, so
 * joining it does not give away what the broadcast has yet to reach.
 */
export function adoptBroadcastDelay(gameId: string): void {
  const { last, games } = store.get();
  if (last > 0 && games[gameId] === undefined) setBroadcastDelay(gameId, last);
}

/** "1:35". */
export function formatDelay(seconds: number): string {
  const rest = String(seconds % 60).padStart(2, "0");
  return `${Math.floor(seconds / 60)}:${rest}`;
}

/**
 * A game the store calls over still plays on for a viewer whose delayed
 * broadcast has not reached the end. `clock` is the delayed one: undefined
 * without a delay.
 */
export function broadcastPhase(
  phase: GamePhase,
  clock: GameClock | null | undefined,
): GamePhase {
  return phase === "final" && clock != null && !clock.completed
    ? "live"
    : phase;
}
