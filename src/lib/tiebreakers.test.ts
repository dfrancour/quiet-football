// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildStandings } from "~/lib/standings";
import { type SeasonGame } from "~/lib/season.schema";
import {
  makeSeason,
  makeSeasonGame,
  makeTeamRegistry,
  TEAMS,
} from "~/lib/test-utils/fixtures";
import { type Division, type Team } from "~/lib/teams.schema";
import { rankConference } from "~/lib/tiebreakers";

const { CHI, DET, GB, MIN, NYG, WSH, NO, TB } = TEAMS;

function extra(teamId: string, abbreviation: string, division: Division) {
  return {
    ...TEAMS.MIN,
    teamId,
    abbreviation,
    displayName: abbreviation,
    nickname: abbreviation,
    division,
  } satisfies Team;
}
const SEA = extra("26", "SEA", "West");
const SF = extra("25", "SF", "West");
/** AFC sides, to give a team wins and losses that count for no NFC step. */
const AFC = [TEAMS.MIA, TEAMS.NE, TEAMS.NYJ, TEAMS.CLE, TEAMS.PIT];

const REGISTRY = makeTeamRegistry([...Object.values(TEAMS), SEA, SF]);

let next = 0;
/** The first team beats the second. */
function beat(winner: Team, loser: Team): SeasonGame {
  next += 1;
  return makeSeasonGame({
    gameId: `g${next}`,
    week: 1 + (next % 18),
    status: "final",
    home: { teamId: winner.teamId, score: 20 },
    away: { teamId: loser.teamId, score: 10 },
  });
}

function nfc(games: SeasonGame[]) {
  const [conference] = buildStandings(makeSeason(games), REGISTRY);
  return conference!.divisions;
}
const north = (games: SeasonGame[]) =>
  nfc(games)
    .find(({ division }) => division === "North")!
    .rows.map(({ team }) => team.abbreviation);
const seeds = (games: SeasonGame[]) =>
  rankConference(nfc(games).map(({ rows }) => rows)).map(
    ({ team }) => team.abbreviation,
  );

describe("a division's order", () => {
  it("settles a three-way tie together, then starts again with those left", () => {
    // All at .500. Among the three CHI is 2-1, DET 2-1, GB 1-3: GB drops,
    // and CHI beat DET when the two are taken alone.
    const order = north([
      beat(CHI, DET),
      beat(CHI, GB),
      beat(GB, CHI),
      beat(DET, GB),
      beat(DET, GB),
      beat(AFC[0]!, CHI),
      beat(AFC[1]!, DET),
      beat(GB, AFC[2]!),
      beat(GB, AFC[3]!),
    ]);
    expect(order.slice(0, 3)).toEqual(["CHI", "DET", "GB"]);
  });

  it("falls to strength of victory when conference records are level", () => {
    // DET and CHI each beat one AFC team and lost to another; the one CHI
    // beat has a win.
    const order = north([
      beat(CHI, AFC[0]!),
      beat(AFC[1]!, CHI),
      beat(DET, AFC[2]!),
      beat(AFC[3]!, DET),
      beat(AFC[0]!, AFC[4]!),
    ]);
    expect(order.indexOf("CHI")).toBeLessThan(order.indexOf("DET"));
  });
});

describe("rankConference", () => {
  it("seeds division leaders ahead of better records that lead nothing", () => {
    const order = seeds([
      beat(CHI, AFC[0]!),
      beat(CHI, AFC[1]!),
      beat(DET, AFC[2]!),
      beat(NYG, AFC[3]!),
      beat(AFC[4]!, NYG),
    ]);
    expect(order[0]).toBe("CHI");
    expect(order.indexOf("NYG")).toBeLessThan(4);
    expect(order.indexOf("DET")).toBe(4);
  });

  it("puts forward one team from a division at a time", () => {
    // DET and GB trail CHI in the North, DET ahead of GB by their meeting;
    // WSH, level with both, beat DET but lost to GB. DET is the North's
    // first, so WSH is compared with DET, not GB.
    const order = seeds([
      beat(CHI, AFC[0]!),
      beat(CHI, AFC[1]!),
      beat(CHI, AFC[2]!),
      beat(NYG, AFC[0]!),
      beat(NYG, AFC[1]!),
      beat(NYG, AFC[2]!),
      beat(DET, GB),
      beat(WSH, DET),
      beat(GB, WSH),
    ]);
    const chasing = order.filter((team) => ["DET", "GB", "WSH"].includes(team));
    expect(chasing).toEqual(["WSH", "DET", "GB"]);
  });

  it("counts head-to-head among three only as a sweep", () => {
    // Three leaders winning two in three. SEA beat both others, which
    // outweighs CHI's better conference record (3-1 to 2-1).
    const swept = seeds([
      beat(SEA, CHI),
      beat(SEA, NYG),
      beat(NO, SEA),
      beat(AFC[0]!, NO),
      beat(CHI, NYG),
      beat(CHI, GB),
      beat(CHI, MIN),
      beat(CHI, AFC[1]!),
      beat(AFC[2]!, CHI),
      beat(NYG, WSH),
      beat(NYG, WSH),
      beat(NYG, AFC[3]!),
      beat(NYG, AFC[4]!),
    ]);
    expect(swept[0]).toBe("SEA");
    // Without one, CHI's win over SEA is not weighed: NYG, 2-0 in the NFC to
    // their 1-1, goes first, behind unbeaten TB.
    const open = seeds([
      beat(CHI, SEA),
      beat(CHI, AFC[1]!),
      beat(NO, CHI),
      beat(SEA, SF),
      beat(SEA, AFC[2]!),
      beat(NYG, WSH),
      beat(NYG, MIN),
      beat(AFC[0]!, NYG),
      beat(TB, NO),
      beat(TB, NO),
      beat(TB, NO),
    ]);
    expect(open[1]).toBe("NYG");
  });
});
