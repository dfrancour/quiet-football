// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type PlayoffMarks } from "~/lib/playoff-marks.schema";
import { standingsAsShown, type StandingsReach } from "~/lib/playoff-race";
import {
  makeSeason,
  makeSeasonGame,
  REGISTRY,
  TEAMS,
} from "~/lib/test-utils/fixtures";

/** One game a week: MIN beats NO in 13 and 14, and loses to CHI in 15. */
const SEASON = makeSeason([
  makeSeasonGame({
    gameId: "w13",
    week: 13,
    kickoff: "2026-12-08T01:15:00Z",
    status: "final",
    home: { teamId: TEAMS.MIN.teamId, score: 20 },
    away: { teamId: TEAMS.NO.teamId, score: 10 },
  }),
  makeSeasonGame({
    gameId: "w14",
    week: 14,
    // The evening of the 10th in the league's zone.
    kickoff: "2026-12-11T01:15:00Z",
    status: "final",
    home: { teamId: TEAMS.NO.teamId, score: 7 },
    away: { teamId: TEAMS.MIN.teamId, score: 30 },
  }),
  makeSeasonGame({
    gameId: "w15",
    week: 15,
    kickoff: "2026-12-20T18:00:00Z",
    status: "final",
    home: { teamId: TEAMS.CHI.teamId, score: 14 },
    away: { teamId: TEAMS.MIN.teamId, score: 3 },
  }),
]);

const MARKS: PlayoffMarks = {
  teams: {
    [TEAMS.MIN.teamId]: {
      seed: 1,
      clincher: "z",
      clinchedDivisionOn: "2026-12-10",
    },
    [TEAMS.NO.teamId]: { seed: 16, clincher: "e", eliminatedOn: "2026-12-08" },
    [TEAMS.NYG.teamId]: { seed: 5, clincher: "x" },
    [TEAMS.WSH.teamId]: { seed: 15, clincher: "e" },
  },
};

const NOW: StandingsReach = {
  through: Number.POSITIVE_INFINITY,
  raceShown: true,
  upToDate: true,
};
const through = (week: number): StandingsReach => ({
  through: week,
  raceShown: true,
  upToDate: false,
});

function line(
  team: { teamId: string },
  reach: StandingsReach,
  marks: PlayoffMarks | null = MARKS,
) {
  return standingsAsShown(SEASON, REGISTRY, marks, reach)
    .flatMap(({ divisions }) => divisions.flatMap(({ rows }) => rows))
    .find((row) => row.team.teamId === team.teamId)!;
}

describe("standingsAsShown", () => {
  it("seeds by the games through the week, whatever ESPN's seeds are now", () => {
    expect(line(TEAMS.MIN, through(14)).seed).toBe(1);
    // Chicago's win in Week 15 is not known at Week 14.
    expect(line(TEAMS.CHI, through(14)).record.wins).toBe(0);
    expect(line(TEAMS.CHI, NOW).seed).toBe(1);
    // Behind the three leaders: the fixtures have no NFC West.
    expect(line(TEAMS.MIN, NOW).seed).toBe(4);
  });

  it("seeds seven in each conference and no more", () => {
    const [nfc] = standingsAsShown(SEASON, REGISTRY, MARKS, NOW);
    const seeds = nfc!.divisions
      .flatMap(({ rows }) => rows.flatMap(({ seed }) => seed ?? []))
      .sort((a, b) => a - b);
    expect(seeds).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("holds back a clinch or an elimination from a later week", () => {
    // Clinched on Week 14's first evening: play had resumed.
    expect(line(TEAMS.MIN, through(13)).clinchedDivision).toBe(false);
    expect(line(TEAMS.MIN, through(14)).clinchedDivision).toBe(true);
    // Out the day after Week 13's last kickoff, so by Week 13's games.
    expect(line(TEAMS.NO, through(13)).eliminated).toBe(true);
    expect(line(TEAMS.NO, through(12)).eliminated).toBe(false);
  });

  it("shows an undated mark only to a viewer who is up to date", () => {
    expect(line(TEAMS.WSH, through(14)).eliminated).toBe(false);
    expect(line(TEAMS.WSH, NOW).eliminated).toBe(true);
  });

  it("does not take a playoff place for a division", () => {
    expect(line(TEAMS.NYG, NOW).clinchedDivision).toBe(false);
  });

  it("is records alone until the race is shown, and seeds without ESPN", () => {
    expect(line(TEAMS.MIN, { ...NOW, raceShown: false })).toMatchObject({
      record: { wins: 2, losses: 1, ties: 0 },
      seed: null,
      clinchedDivision: false,
      eliminated: false,
    });
    expect(line(TEAMS.MIN, through(14), null)).toMatchObject({
      seed: 1,
      clinchedDivision: false,
    });
  });
});
