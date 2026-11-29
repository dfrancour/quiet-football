"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getFavorites,
  getServerFavorites,
  subscribeToFavorites,
} from "~/lib/favorite";
import { teamByAbbreviation } from "~/lib/teams";
import { type TeamRegistry } from "~/lib/teams.schema";

/** The favorite teams' abbreviations; empty for none. */
export function useFavorites(): readonly string[] {
  return useSyncExternalStore(
    subscribeToFavorites,
    getFavorites,
    getServerFavorites,
  );
}

/** The favorite teams' ids, as far as the registry knows them. */
export function useFavoriteTeamIds(
  registry: TeamRegistry,
): ReadonlySet<string> {
  const abbreviations = useFavorites();
  return useMemo(
    () =>
      new Set(
        abbreviations.flatMap((abbreviation) => {
          const team = teamByAbbreviation(registry, abbreviation);
          return team ? [team.teamId] : [];
        }),
      ),
    [registry, abbreviations],
  );
}
