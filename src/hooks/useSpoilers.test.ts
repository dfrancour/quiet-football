import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSpoilers, type CaughtUpState } from "~/hooks/useSpoilers";
import {
  catchUpThrough,
  getCaughtUp,
  getShowAll,
  setShowAll,
} from "~/lib/spoilers";
import { makeTeamGame } from "~/lib/test-utils/fixtures";
import { getWatchProgress, recordWatchProgress } from "~/lib/watch-progress";

const state: CaughtUpState = {
  season: 2026,
  totalWeeks: 18,
  settledThrough: 19,
  currentWeek: 20,
  inProgress: null,
  games: [],
};

function through(week: number, overrides: Partial<CaughtUpState> = {}) {
  catchUpThrough(2026, week);
  return renderHook(() => useSpoilers({ ...state, ...overrides })).result;
}

describe("useSpoilers", () => {
  it("shows every game through the week caught up through, and none after", () => {
    const result = through(7);
    expect(result.current.through).toBe(7);
    expect(result.current.isShown({ gameId: "a", week: 7 })).toBe(true);
    expect(result.current.isShown({ gameId: "b", week: 8 })).toBe(false);
  });

  it("shows a game seen to the end past the week caught up through", () => {
    recordWatchProgress("b", { playId: null, finished: true });
    recordWatchProgress("c", { playId: "p1", finished: false });
    const result = through(7);
    expect(result.current.isShown({ gameId: "b", week: 8 })).toBe(true);
    expect(result.current.isShown({ gameId: "c", week: 8 })).toBe(false);
  });

  it("opens a playoff round once caught up through the one before", () => {
    const gate = [
      { gameId: "w18", week: 18 },
      { gameId: "wc", week: 19 },
    ];
    expect(through(18).current.isOpen(gate)).toBe(false);
    expect(through(19).current.isOpen(gate)).toBe(true);
  });

  it("shows the playoff race once Week 11 is over and caught up through", () => {
    expect(through(10).current.raceShown).toBe(false);
    expect(through(11).current.raceShown).toBe(true);
    // With everything shown, the league's own week decides.
    setShowAll(true);
    expect(through(0, { settledThrough: 10 }).current.raceShown).toBe(false);
    expect(through(0, { settledThrough: 11 }).current.raceShown).toBe(true);
  });

  it("counts a team's record through the week caught up through", () => {
    const won = (gameId: string, week: number) =>
      makeTeamGame({
        gameId,
        week,
        status: "final",
        result: { teamScore: 20, opponentScore: 10, outcome: "win" },
      });
    const games = [won("a", 6), won("b", 7), won("c", 8)];
    expect(through(0).current.recordCounted(games)).toBeNull();
    expect(through(7).current.recordCounted(games)).toEqual({
      wins: 2,
      losses: 0,
      ties: 0,
    });
  });

  describe("a game seen to the end", () => {
    it("counts in the week after the one caught up through, and no further on", () => {
      recordWatchProgress("next", { playId: null, finished: true });
      recordWatchProgress("later", { playId: null, finished: true });
      recordWatchProgress("partly", { playId: "p1", finished: false });
      const { counts } = through(7).current;
      expect(counts({ gameId: "old", week: 7 })).toBe(true);
      expect(counts({ gameId: "next", week: 8 })).toBe(true);
      expect(counts({ gameId: "unseen", week: 8 })).toBe(false);
      expect(counts({ gameId: "partly", week: 8 })).toBe(false);
      // Seen, so shown, but the week between is missing from the table.
      expect(counts({ gameId: "later", week: 9 })).toBe(false);
      expect(through(7).current.isShown({ gameId: "later", week: 9 })).toBe(
        true,
      );
    });

    it("uncovers the records with no week caught up through", () => {
      const games = [
        { gameId: "w1", week: 1 },
        { gameId: "w2", week: 2 },
      ];
      recordWatchProgress("w2", { playId: null, finished: true });
      expect(through(0, { games }).current.anyCounted).toBe(false);
      recordWatchProgress("w1", { playId: null, finished: true });
      const result = through(0, { games });
      expect(result.current.anyCounted).toBe(true);
      expect(
        result.current.recordsAt({ gameId: "x", week: 5, status: "scheduled" }),
      ).toEqual({ at: "counted" });
    });
  });

  it("catches up through a week of its season only, and the page follows", () => {
    catchUpThrough(2025, 22);
    const result = through(7);
    act(() => result.current.catchUp(12));
    expect(getCaughtUp()).toEqual({ "2025": 22, "2026": 12 });
    expect(result.current.through).toBe(12);
  });

  it("hides everything in its season again, and only there", () => {
    catchUpThrough(2025, 22);
    const result = through(7);
    act(() => result.current.catchUp(0));
    expect(getCaughtUp()).toEqual({ "2025": 22 });
    expect(result.current.through).toBe(0);
  });

  it("hiding everything covers every game watched, in part or to the end", () => {
    recordWatchProgress("b", { playId: null, finished: true });
    recordWatchProgress("c", { playId: "p1", finished: false });
    const result = through(7);
    act(() => result.current.catchUp(0));
    expect(getWatchProgress()).toEqual({});
    expect(result.current.isShown({ gameId: "b", week: 8 })).toBe(false);
    expect(result.current.isShown({ gameId: "c", week: 8 })).toBe(false);
  });

  describe("the week in progress", () => {
    const inProgress = { week: 20, finalGameIds: ["d1", "d2"] };

    it("is offered covered until every finished game in it is seen", () => {
      expect(through(19).current.partial).toBeNull();
      expect(through(19, { inProgress }).current.partial).toEqual({
        week: 20,
        uncovered: false,
      });
      recordWatchProgress("d1", { playId: "p3", finished: true });
      expect(through(19, { inProgress }).current.partial?.uncovered).toBe(
        false,
      );
      recordWatchProgress("d2", { playId: null, finished: true });
      expect(through(19, { inProgress }).current.partial?.uncovered).toBe(true);
    });

    it("catches up through every settled week and takes its finished games as seen", () => {
      recordWatchProgress("d1", { playId: "p3", finished: false });
      const result = through(7, { inProgress });
      act(() => result.current.catchUp(20));
      expect(result.current.through).toBe(19);
      expect(result.current.partial?.uncovered).toBe(true);
      expect(result.current.isShown({ gameId: "d1", week: 20 })).toBe(true);
      expect(result.current.isShown({ gameId: "d3", week: 20 })).toBe(false);
      // The place in a game is kept; only its end is marked.
      expect(getWatchProgress().d1).toEqual({ playId: "p3", finished: true });
    });

    it("keeps its games seen when the viewer goes back", () => {
      const result = through(19, { inProgress });
      act(() => result.current.catchUp(20));
      act(() => result.current.catchUp(12));
      expect(result.current.through).toBe(12);
      expect(result.current.isShown({ gameId: "d2", week: 20 })).toBe(true);
    });

    it("counts its games from the week before, and no further back", () => {
      const result = through(19, { inProgress });
      act(() => result.current.catchUp(20));
      expect(result.current.counts({ gameId: "d2", week: 20 })).toBe(true);
      act(() => result.current.catchUp(19));
      expect(result.current.counts({ gameId: "d2", week: 20 })).toBe(true);
      act(() => result.current.catchUp(18));
      expect(result.current.counts({ gameId: "d2", week: 20 })).toBe(false);
    });
  });

  it("shows a live game the viewer is at the newest play of", () => {
    recordWatchProgress("live", { playId: "p9", finished: false });
    const result = through(7);
    expect(result.current.isCaughtUpLive("live", "p9")).toBe(true);
    expect(result.current.isCaughtUpLive("live", "p10")).toBe(false);
    expect(result.current.isCaughtUpLive("live", null)).toBe(false);
    expect(result.current.isCaughtUpLive("other", "p9")).toBe(false);
  });

  describe("showing everything", () => {
    const won = (gameId: string, week: number) =>
      makeTeamGame({
        gameId,
        week,
        status: "final",
        result: { teamScore: 20, opponentScore: 10, outcome: "win" },
      });

    it("shows every game, matchup and record, whatever the week caught up through", () => {
      setShowAll(true);
      const result = through(0);
      expect(result.current.showAll).toBe(true);
      expect(result.current.isShown({ gameId: "x", week: 12 })).toBe(true);
      expect(result.current.isOpen([{ gameId: "w18", week: 18 }])).toBe(true);
      expect(
        result.current.recordsAt({ gameId: "x", week: 12, status: "final" }),
      ).toEqual({ at: "after" });
      expect(
        result.current.recordsAt({
          gameId: "y",
          week: 19,
          status: "scheduled",
        }),
      ).toEqual({ at: "before" });
      expect(result.current.recordCounted([won("a", 6), won("b", 9)])).toEqual({
        wins: 2,
        losses: 0,
        ties: 0,
      });
      expect(result.current.counts({ gameId: "x", week: 12 })).toBe(true);
    });

    it("leaves the week caught up through and every place as they were", () => {
      recordWatchProgress("c", { playId: "p1", finished: false });
      const result = through(7);
      act(() => result.current.setShowAll(true));
      act(() => result.current.setShowAll(false));
      expect(result.current.through).toBe(7);
      expect(getCaughtUp()).toEqual({ "2026": 7 });
      expect(getWatchProgress()).toEqual({
        c: { playId: "p1", finished: false },
      });
      expect(result.current.isShown({ gameId: "b", week: 8 })).toBe(false);
    });

    it("stops on picking a week, which is asking to see only that far", () => {
      setShowAll(true);
      const result = through(7);
      act(() => result.current.catchUp(5));
      expect(getShowAll()).toBe(false);
      expect(result.current.through).toBe(5);
      expect(result.current.isShown({ gameId: "b", week: 6 })).toBe(false);
    });
  });
});
