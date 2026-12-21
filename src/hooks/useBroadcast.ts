"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getBroadcastDelays,
  getServerBroadcastDelays,
  subscribeToBroadcastDelays,
} from "~/lib/broadcast-delay";
import { subscribeToNothing } from "~/hooks/useBrowserValue";
import { getClockSnapshot, subscribeToClock } from "~/lib/clock";
import { gameClockAsOf, type GameClock } from "~/lib/game-clocks";
import { lastAvailableBy } from "~/lib/play-arrivals";
import { drivesThrough, playsInOrder } from "~/lib/plays";
import { type Drive } from "~/lib/plays.schema";

/**
 * How far, in milliseconds, the viewer holds this game back. `opened`, a
 * game with no delay of its own is held at the last one chosen, which is
 * where it is about to start (`adoptBroadcastDelay`).
 */
export function useBroadcastDelay(
  gameId: string | null,
  opened = false,
): number {
  const { games, last } = useSyncExternalStore(
    subscribeToBroadcastDelays,
    getBroadcastDelays,
    getServerBroadcastDelays,
  );
  return (games[gameId ?? ""] ?? (opened ? last : 0)) * 1000;
}

/**
 * The game's own clock as the viewer's delayed broadcast has it. Undefined
 * without a delay, for the caller to use the live one; null when the page
 * has not been open long enough to know.
 */
export function useBroadcastClock(
  gameId: string | null,
  delayMs: number,
): GameClock | null | undefined {
  const delayed = gameId !== null && delayMs > 0;
  return useSyncExternalStore(
    delayed ? subscribeToClock : subscribeToNothing,
    () => {
      if (!delayed) return undefined;
      const now = getClockSnapshot();
      return now === null ? null : gameClockAsOf(gameId, now - delayMs);
    },
    () => undefined,
  );
}

/**
 * A live game's drives as far as the viewer's delayed broadcast has reached
 * (`playAvailableAt`), whatever they have already seen: matched further
 * back, the game goes back with it.
 */
export function useBroadcastDrives(
  drives: Drive[] | null,
  delayMs: number,
  ongoing: boolean,
): Drive[] | null {
  const plays = useMemo(() => playsInOrder(drives ?? []), [drives]);
  const delayed = drives !== null && ongoing && delayMs > 0;
  const lastId = useSyncExternalStore(
    delayed ? subscribeToClock : subscribeToNothing,
    () => {
      const now = getClockSnapshot();
      return delayed && now !== null
        ? lastAvailableBy(plays, now, delayMs)
        : null;
    },
    () => null,
  );
  return useMemo(() => {
    if (!delayed) return drives;
    return lastId === null ? [] : drivesThrough(drives, lastId);
  }, [delayed, drives, lastId]);
}
