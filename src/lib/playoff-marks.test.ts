// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  clinchedDivision,
  isEliminated,
  playoffMarksFromEspn,
} from "~/lib/playoff-marks";
import { TEAMS } from "~/lib/test-utils/fixtures";

type Entry = { team: { id: number }; stats: object[] };

/** ESPN's standings as it serves them: teams only under their divisions. */
function standings(...divisions: Entry[][]) {
  return {
    children: divisions.map((entries) => ({
      children: [{ standings: { entries } }],
    })),
  };
}

/** A team's entry in ESPN's standings, with the stats read. */
function entry(teamId: string, seed: number | null, clincher: string) {
  return {
    team: { id: Number(teamId) },
    stats: [
      { name: "wins", value: 12 },
      ...(seed === null ? [] : [{ name: "playoffSeed", value: seed }]),
      { name: "clincher", displayValue: clincher },
    ],
  };
}

describe("playoffMarksFromEspn", () => {
  it("reads each team's seed and clinch code, by team id", () => {
    const marks = playoffMarksFromEspn(
      standings(
        [entry(TEAMS.MIN.teamId, 1, "*"), entry(TEAMS.NO.teamId, 9, " e ")],
        [entry(TEAMS.PIT.teamId, null, "")],
      ),
    );
    expect(marks.teams).toEqual({
      [TEAMS.MIN.teamId]: { seed: 1, clincher: "*" },
      [TEAMS.NO.teamId]: { seed: 9, clincher: "e" },
      [TEAMS.PIT.teamId]: { seed: null, clincher: null },
    });
  });

  it("reads the day a division was clinched or a team eliminated", () => {
    const dated = (teamId: string, code: string, stat: string, day: string) => {
      const { team, stats } = entry(teamId, 1, code);
      return { team, stats: [...stats, { name: stat, displayValue: day }] };
    };
    const marks = playoffMarksFromEspn(
      standings([
        dated(TEAMS.MIN.teamId, "z", "clinchDivisionDate", "2026-12-19"),
        dated(TEAMS.NO.teamId, "e", "eliminatedDate", "2026-12-06"),
        dated(TEAMS.PIT.teamId, "e", "eliminatedDate", "soon"),
      ]),
    );
    expect(marks.teams).toEqual({
      [TEAMS.MIN.teamId]: {
        seed: 1,
        clincher: "z",
        clinchedDivisionOn: "2026-12-19",
      },
      [TEAMS.NO.teamId]: {
        seed: 1,
        clincher: "e",
        eliminatedOn: "2026-12-06",
      },
      [TEAMS.PIT.teamId]: { seed: 1, clincher: "e" },
    });
  });

  it("refuses standings that name no teams", () => {
    expect(() => playoffMarksFromEspn({ children: [] })).toThrow();
    expect(() => playoffMarksFromEspn({ children: "nope" })).toThrow();
  });
});

describe("clinchedDivision and isEliminated", () => {
  it("takes every code for a division won, and no playoff berth", () => {
    const won = (clincher: string | null) =>
      clinchedDivision({ seed: 1, clincher }, null);
    expect(["z", "*", "**"].every(won)).toBe(true);
    expect(["x", "y", "e", null].some(won)).toBe(false);
  });

  it("asks whether a mark was earned before a day", () => {
    const out = { seed: 9, clincher: "e", eliminatedOn: "2026-12-06" };
    expect(isEliminated(out, "2026-12-10")).toBe(true);
    expect(isEliminated(out, "2026-12-06")).toBe(false);
    expect(isEliminated({ seed: 9, clincher: "e" }, "2026-12-10")).toBe(false);
    expect(isEliminated({ seed: 9, clincher: "e" }, null)).toBe(true);
  });
});
