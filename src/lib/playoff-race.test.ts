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

const NOW: StandingsReach = { counts: () => true, raceShown: true };
const through = (week: number, ...seen: string[]): StandingsReach => ({
  counts: (game) => game.week <= week || seen.includes(game.gameId),
  raceShown: true,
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
    // Every result there is, though the season has weeks to go.
    expect(line(TEAMS.WSH, through(15)).eliminated).toBe(true);
  });

  describe("a week seen in part", () => {
    /** Week 15's Saturday: MIN's loss to CHI, and DET over GB beside it. */
    const saturday = (gameId: string, home: string, away: string) =>
      makeSeasonGame({
        gameId,
        week: 15,
        kickoff: "2026-12-19T21:30:00Z",
        status: "final",
        home: { teamId: home, score: 14 },
        away: { teamId: away, score: 3 },
      });
    const season = makeSeason([
      ...SEASON.games.slice(0, 2),
      makeSeasonGame({
        gameId: "thu",
        week: 15,
        // Thursday evening in the league's zone, Friday by UTC.
        kickoff: "2026-12-18T01:15:00Z",
        status: "final",
        home: { teamId: TEAMS.NE.teamId, score: 20 },
        away: { teamId: TEAMS.MIA.teamId, score: 10 },
      }),
      saturday("sat1", TEAMS.CHI.teamId, TEAMS.MIN.teamId),
      saturday("sat2", TEAMS.DET.teamId, TEAMS.GB.teamId),
      makeSeasonGame({
        gameId: "sun",
        week: 15,
        kickoff: "2026-12-20T18:00:00Z",
        status: "in_progress",
        home: { teamId: TEAMS.NO.teamId, score: 7 },
        away: { teamId: TEAMS.NYG.teamId, score: 3 },
      }),
    ]);
    const marks: PlayoffMarks = {
      teams: {
        [TEAMS.GB.teamId]: {
          seed: 12,
          clincher: "e",
          eliminatedOn: "2026-12-19",
        },
        [TEAMS.WSH.teamId]: {
          seed: 14,
          clincher: "e",
          eliminatedOn: "2026-12-17",
        },
      },
    };
    const row = (team: { teamId: string }, reach: StandingsReach) =>
      standingsAsShown(season, REGISTRY, marks, reach)
        .flatMap(({ divisions }) => divisions.flatMap(({ rows }) => rows))
        .find((entry) => entry.team.teamId === team.teamId)!;

    it("counts a game seen to the end, and no other of its week", () => {
      const reach = through(14, "sat1");
      expect(row(TEAMS.CHI, reach).record.wins).toBe(1);
      expect(row(TEAMS.DET, reach).record.wins).toBe(0);
    });

    it("holds back a mark while a finished game of its day is unseen", () => {
      expect(row(TEAMS.GB, through(14)).eliminated).toBe(false);
      expect(row(TEAMS.GB, through(14, "thu", "sat1")).eliminated).toBe(false);
    });

    it("shows a mark of an earlier day of the week, its games seen", () => {
      // Thursday's by the league's day, so its own game holds it back.
      expect(row(TEAMS.WSH, through(14)).eliminated).toBe(false);
      expect(row(TEAMS.WSH, through(14, "thu")).eliminated).toBe(true);
      // Saturday's game seen is no help with Thursday's not.
      expect(row(TEAMS.WSH, through(14, "sat1", "sat2")).eliminated).toBe(
        false,
      );
    });

    it("shows the mark once the day's finished games are seen, a game under way or not", () => {
      expect(row(TEAMS.GB, through(14, "thu", "sat1", "sat2")).eliminated).toBe(
        true,
      );
    });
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
