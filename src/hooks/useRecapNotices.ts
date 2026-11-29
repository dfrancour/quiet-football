"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useNow } from "~/hooks/useNow";
import { type GateGame } from "~/lib/playoffs";
import {
  getAnnouncedRecaps,
  getServerAnnouncedRecaps,
  subscribeToAnnouncedRecaps,
} from "~/lib/recap-announced";
import { recapNoticeGames } from "~/lib/recap-notices";
import { type WeekGame } from "~/lib/week";

const NONE: readonly WeekGame[] = [];

/**
 * The favorites' games still to be announced once their recap is up
 * (`recapNoticeGames`). The page reads the recap dataset for these as it
 * does for the games it draws a recap beside, through the same query, so
 * they add no request of their own; once every one is announced they ask
 * nothing. Stable while the games named stay the same.
 */
export function useRecapNoticeGames(
  games: readonly WeekGame[],
  favorites: ReadonlySet<string>,
  isOpen: (gate: readonly GateGame[]) => boolean,
): readonly WeekGame[] {
  // A game leaves the window days after kickoff, so a minute is plenty.
  const now = useNow(60_000);
  const announced = useSyncExternalStore(
    subscribeToAnnouncedRecaps,
    getAnnouncedRecaps,
    getServerAnnouncedRecaps,
  );
  const ids =
    now === null || favorites.size === 0
      ? ""
      : recapNoticeGames(games, favorites, new Set(announced), isOpen, now)
          .map((game) => game.gameId)
          .join();
  return useMemo(() => {
    if (ids === "") return NONE;
    const named = new Set(ids.split(","));
    return games.filter((game) => named.has(game.gameId));
  }, [ids, games]);
}
