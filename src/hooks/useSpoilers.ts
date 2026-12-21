"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useNow } from "~/hooks/useNow";
import { useWatchProgressByGame } from "~/hooks/useWatchProgress";
import { isGateOpen, type GateGame } from "~/lib/playoffs";
import { teamRecord, type TeamRecord } from "~/lib/schedule";
import {
  catchUpThrough,
  getCaughtUp,
  getServerCaughtUp,
  getServerShowAll,
  getShowAll,
  recordsShown,
  setShowAll,
  subscribeToCaughtUp,
  subscribeToShowAll,
  type RecordsShown,
} from "~/lib/spoilers";
import { type GameStatus, type SeasonFile } from "~/lib/season.schema";
import { type TeamGame } from "~/lib/team-view";
import { RACE_FROM_WEEK } from "~/lib/playoff-race";
import { clearWatchProgress, finishGames } from "~/lib/watch-progress";
import {
  currentWeek as leagueWeek,
  settledThrough as settledWeeks,
  weekInProgress,
  type WeekInProgress,
} from "~/lib/week";

export interface CaughtUpState {
  season: number;
  totalWeeks: number;
  /** The last week every game is settled through: as far as catching up goes. */
  settledThrough: number;
  /** The week the league is on (`currentWeek()`). */
  currentWeek: number;
  /** The week after `settledThrough` once a game in it is over (`weekInProgress()`). */
  inProgress: WeekInProgress | null;
  /** Every game of the season. */
  games: readonly GateGame[];
}

/** A week in progress as the strip offers it: half a week, taken or not. */
export interface PartialWeek {
  week: number;
  /** Every game in it that is over has been seen. */
  uncovered: boolean;
}

/**
 * Where the viewer is in the season, from the browser, and the games seen
 * to the end beyond it. Showing everything overrides both without touching
 * them: every result is shown, and turning it off leaves the viewer where
 * they were.
 */
export function useSpoilers({
  season,
  totalWeeks,
  settledThrough,
  currentWeek,
  inProgress,
  games,
}: CaughtUpState) {
  const caughtUp = useSyncExternalStore(
    subscribeToCaughtUp,
    getCaughtUp,
    getServerCaughtUp,
  );
  /** The last week the viewer is caught up through; 0 for none. */
  const through = caughtUp[String(season)] ?? 0;
  const showAll = useSyncExternalStore(
    subscribeToShowAll,
    getShowAll,
    getServerShowAll,
  );

  const progress = useWatchProgressByGame();

  /**
   * The week in progress, and whether its finished games are all seen; null
   * while none of its games is over.
   */
  const partial = useMemo<PartialWeek | null>(
    () =>
      inProgress && {
        week: inProgress.week,
        uncovered: inProgress.finalGameIds.every(
          (gameId) => progress[gameId]?.finished === true,
        ),
      },
    [inProgress, progress],
  );

  /**
   * Caught up through this week of the season, or none; other seasons keep
   * theirs. The week in progress catches up through every settled week and
   * takes its finished games as seen, which stays so while going back: a
   * game seen to the end is never unseen. Hiding everything is the one
   * exception: it drops every game's place too, so nothing partly or wholly
   * watched stays revealed. Picking a week is asking to see only that far,
   * so it stops showing everything.
   */
  const catchUp = useCallback(
    (week: number) => {
      setShowAll(false);
      if (week === 0) {
        catchUpThrough(season, 0);
        clearWatchProgress();
      } else if (inProgress && week === inProgress.week) {
        catchUpThrough(season, Math.max(through, settledThrough));
        finishGames(inProgress.finalGameIds);
      } else {
        catchUpThrough(season, week);
      }
    },
    [season, through, settledThrough, inProgress],
  );

  /**
   * The viewer is caught up through its week, or saw it to the end: watched,
   * followed live or uncovered.
   */
  const isShown = useCallback(
    (game: GateGame) =>
      showAll ||
      game.week <= through ||
      progress[game.gameId]?.finished === true,
    [showAll, through, progress],
  );

  /**
   * Its result counts toward records, standings and the race: a week caught
   * up through, or a game of the week after seen to the end. One seen
   * further on does not, since the weeks between are missing from the table
   * it would join.
   */
  const counts = useCallback(
    (game: GateGame) =>
      showAll ||
      game.week <= through ||
      (game.week === through + 1 && progress[game.gameId]?.finished === true),
    [showAll, through, progress],
  );
  /** Whether any game counts; until one does, records are covered. */
  const anyCounted = useMemo(
    () => showAll || through > 0 || games.some(counts),
    [showAll, through, games, counts],
  );

  /**
   * A live game the viewer is caught up with: their place is the newest play
   * the scoreboard has (`lastPlayId`), so its score tells them nothing new.
   */
  const isCaughtUpLive = useCallback(
    (gameId: string, lastPlayId: string | null) =>
      lastPlayId !== null && progress[gameId]?.playId === lastPlayId,
    [progress],
  );

  /** A playoff matchup may be shown: every game deciding it is seen. */
  const isOpen = useCallback(
    (gate: readonly GateGame[]) => isGateOpen(gate, isShown),
    [isShown],
  );

  /** The records a game may show beside its teams (`recordsShown()`). */
  const recordsAt = useCallback(
    (game: GateGame & { status: GameStatus }): RecordsShown =>
      showAll
        ? { at: game.status === "final" ? "after" : "before" }
        : recordsShown(game, isShown(game), through, totalWeeks, anyCounted),
    [showAll, isShown, through, totalWeeks, anyCounted],
  );

  /** A team's record over its games that count; null while none does. */
  const recordCounted = useCallback(
    (teamGames: readonly TeamGame[]): TeamRecord | null =>
      anyCounted ? teamRecord(teamGames.filter(counts)) : null,
    [anyCounted, counts],
  );

  /** The playoff race waits for enough of the season to be over, and seen. */
  const raceShown = (showAll ? settledThrough : through) >= RACE_FROM_WEEK;

  return useMemo(
    () => ({
      through,
      showAll,
      setShowAll,
      counts,
      anyCounted,
      raceShown,
      settledThrough,
      currentWeek,
      totalWeeks,
      partial,
      catchUp,
      isShown,
      isCaughtUpLive,
      isOpen,
      recordsAt,
      recordCounted,
    }),
    [
      through,
      showAll,
      counts,
      anyCounted,
      raceShown,
      settledThrough,
      currentWeek,
      totalWeeks,
      partial,
      catchUp,
      isShown,
      isCaughtUpLive,
      isOpen,
      recordsAt,
      recordCounted,
    ],
  );
}

/**
 * `useSpoilers` for a season that has arrived: where the league is, read
 * from its games and, for the week it is on, the shared clock once a minute.
 */
export function useSeasonSpoilers(season: SeasonFile) {
  const now = useNow(60_000);
  return useSpoilers({
    season: season.season,
    totalWeeks: season.totalWeeks,
    settledThrough: useMemo(() => settledWeeks(season), [season]),
    currentWeek: leagueWeek(season, now),
    inProgress: useMemo(() => weekInProgress(season), [season]),
    games: season.games,
  });
}
