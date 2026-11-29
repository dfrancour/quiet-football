import { z } from "zod";
import { createLocalStore } from "~/lib/local-store";

/**
 * How many announced games are kept. Only a favorite's game from the last
 * few days is ever announced, so this holds every one still in its window,
 * however many teams are starred, with room for the recaps opened besides.
 */
const KEPT = 128;

/**
 * The games whose recap the viewer has been told of, by id, oldest first:
 * a notice closed or followed, or the recap opened from anywhere. A game
 * once here is never announced again. It says nothing of any result, so it
 * does not expire; the oldest simply fall off.
 */
const store = createLocalStore<readonly string[]>(
  "recaps-announced",
  z.array(z.string()),
  [],
);

export const subscribeToAnnouncedRecaps = store.subscribe;
export const getAnnouncedRecaps = store.get;
export const getServerAnnouncedRecaps = store.getServer;
export const resetAnnouncedRecapsCache = store.resetCache;

/** Notes that the viewer has been told of this game's recap. */
export function markRecapAnnounced(gameId: string): void {
  const announced = store.get();
  if (announced.includes(gameId)) return;
  store.set([...announced, gameId].slice(-KEPT));
}
