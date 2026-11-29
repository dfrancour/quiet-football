import { describe, expect, it } from "vitest";
import { markRecapAnnounced, getAnnouncedRecaps } from "~/lib/recap-announced";
import { recapNoticeGames, recapNoticeTitle } from "~/lib/recap-notices";
import {
  REGISTRY,
  TEAMS,
  makeSeason,
  makeSeasonGame,
} from "~/lib/test-utils/fixtures";
import { buildLeagueGames } from "~/lib/week";

const KICKOFF = "2026-10-11T17:00:00.000Z";
const DAY = 24 * 60 * 60_000;
const NOW = Date.parse(KICKOFF) + DAY;

const final = (gameId: string, overrides = {}) =>
  makeSeasonGame({
    gameId,
    status: "final",
    home: { teamId: TEAMS.NO.teamId, score: 10 },
    away: { teamId: TEAMS.MIN.teamId, score: 24 },
    ...overrides,
  });

const games = buildLeagueGames(
  makeSeason([
    final("min-no"),
    final("chi-gb", {
      home: { teamId: TEAMS.GB.teamId, score: 20 },
      away: { teamId: TEAMS.CHI.teamId, score: 17 },
    }),
    makeSeasonGame({
      gameId: "det-tb",
      home: { teamId: TEAMS.TB.teamId, score: null },
      away: { teamId: TEAMS.DET.teamId, score: null },
    }),
  ]),
  REGISTRY,
);

const open = () => true;
const ids = (found: { gameId: string }[]) => found.map((game) => game.gameId);

describe("recapNoticeGames", () => {
  it("names a favorite's finished games, home or away", () => {
    const vikings = new Set([TEAMS.MIN.teamId]);
    const saints = new Set([TEAMS.NO.teamId]);
    expect(ids(recapNoticeGames(games, vikings, new Set(), open, NOW))).toEqual(
      ["min-no"],
    );
    expect(ids(recapNoticeGames(games, saints, new Set(), open, NOW))).toEqual([
      "min-no",
    ]);
  });

  it("names nothing without favorites, nor a game still to come", () => {
    expect(recapNoticeGames(games, new Set(), new Set(), open, NOW)).toEqual(
      [],
    );
    const lions = new Set([TEAMS.DET.teamId]);
    expect(recapNoticeGames(games, lions, new Set(), open, NOW)).toEqual([]);
  });

  it("lets a game go four days after kickoff", () => {
    const vikings = new Set([TEAMS.MIN.teamId]);
    const kickoff = Date.parse(KICKOFF);
    expect(
      recapNoticeGames(games, vikings, new Set(), open, kickoff + 4 * DAY),
    ).toHaveLength(1);
    expect(
      recapNoticeGames(games, vikings, new Set(), open, kickoff + 4 * DAY + 1),
    ).toEqual([]);
  });

  it("names a game once: an announced one is left out", () => {
    const vikings = new Set([TEAMS.MIN.teamId]);
    expect(
      recapNoticeGames(games, vikings, new Set(["min-no"]), open, NOW),
    ).toEqual([]);
  });

  it("leaves out a matchup still covered", () => {
    const vikings = new Set([TEAMS.MIN.teamId]);
    const covered = () => false;
    expect(recapNoticeGames(games, vikings, new Set(), covered, NOW)).toEqual(
      [],
    );
  });
});

describe("recapNoticeTitle", () => {
  it("names the matchup and week as the feeds do, never the result", () => {
    const game = games.find((entry) => entry.gameId === "min-no");
    expect(game && recapNoticeTitle(game, 18)).toBe(
      "Vikings at Saints · Week 5",
    );
  });

  it("names a playoff round, and the Super Bowl's teams as met", () => {
    const [superBowl] = buildLeagueGames(
      makeSeason([final("sb", { week: 22 })]),
      REGISTRY,
    );
    expect(superBowl && recapNoticeTitle(superBowl, 18)).toBe(
      "Vikings vs. Saints · Super Bowl",
    );
  });
});

describe("markRecapAnnounced", () => {
  it("keeps each game once, and only the most recent", () => {
    markRecapAnnounced("a");
    markRecapAnnounced("a");
    expect(getAnnouncedRecaps()).toEqual(["a"]);
    for (let index = 0; index < 200; index += 1)
      markRecapAnnounced(`g${index}`);
    expect(getAnnouncedRecaps()).toHaveLength(128);
    expect(getAnnouncedRecaps().at(-1)).toBe("g199");
    expect(getAnnouncedRecaps()).not.toContain("a");
  });
});
