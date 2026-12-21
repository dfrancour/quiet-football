import {
  addOutcome,
  addRecords,
  gamesPlayed,
  isRegularSeason,
  NO_RECORD,
  outcomeOf,
  winPct,
  type TeamRecord,
} from "~/lib/season";
import { CONFERENCE_ORDER } from "~/lib/teams";
import { rankDivision, type Contender } from "~/lib/tiebreakers";
import { type GameOutcome, type SeasonFile } from "~/lib/season.schema";
import {
  type Conference,
  type Division,
  type Team,
  type TeamRegistry,
} from "~/lib/teams.schema";

export type StandingsRow = Contender;

export interface DivisionStandings {
  division: Division;
  rows: StandingsRow[];
}

export interface ConferenceStandings {
  conference: Conference;
  divisions: DivisionStandings[];
}

const DIVISION_ORDER: readonly Division[] = ["North", "East", "South", "West"];

/**
 * Derived from the regular season's finals, so it cannot disagree with a team
 * page. Each division's rows are in standings order (`tiebreakers.ts`).
 */
export function buildStandings(
  season: SeasonFile,
  registry: TeamRegistry,
): ConferenceStandings[] {
  const teamsById = new Map(registry.teams.map((team) => [team.teamId, team]));
  const outcomes = new Map<string, GameOutcome[]>();
  const divisionRecords = new Map<string, TeamRecord>();
  const conferenceRecords = new Map<string, TeamRecord>();
  const headToHead = new Map<string, Map<string, TeamRecord>>();

  const finals = season.games
    .filter((game) => game.status === "final" && isRegularSeason(season, game))
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));

  for (const game of finals) {
    const { home, away } = game;
    if (home.score === null || away.score === null) continue;

    const homeTeam = teamsById.get(home.teamId);
    const awayTeam = teamsById.get(away.teamId);
    const sameConference =
      homeTeam !== undefined &&
      awayTeam !== undefined &&
      homeTeam.conference === awayTeam.conference;
    const sameDivision =
      sameConference && homeTeam.division === awayTeam.division;

    for (const [side, other] of [
      [home, away],
      [away, home],
    ] as const) {
      const outcome = outcomeOf(side.score ?? 0, other.score ?? 0);
      outcomes.set(side.teamId, [
        ...(outcomes.get(side.teamId) ?? []),
        outcome,
      ]);
      const meetings =
        headToHead.get(side.teamId) ?? new Map<string, TeamRecord>();
      meetings.set(
        other.teamId,
        addOutcome(meetings.get(other.teamId) ?? NO_RECORD, outcome),
      );
      headToHead.set(side.teamId, meetings);
      if (sameConference) {
        conferenceRecords.set(
          side.teamId,
          addOutcome(conferenceRecords.get(side.teamId) ?? NO_RECORD, outcome),
        );
      }
      if (sameDivision) {
        divisionRecords.set(
          side.teamId,
          addOutcome(divisionRecords.get(side.teamId) ?? NO_RECORD, outcome),
        );
      }
    }
  }

  const records = new Map(
    [...outcomes].map(([teamId, played]) => [
      teamId,
      played.reduce(addOutcome, NO_RECORD),
    ]),
  );
  /** The combined record of a team's opponents, each once per game counted. */
  const opponents = (teamId: string, counted: (met: TeamRecord) => number) => {
    let combined = NO_RECORD;
    for (const [opponentId, met] of headToHead.get(teamId) ?? []) {
      const record = records.get(opponentId) ?? NO_RECORD;
      for (let game = 0; game < counted(met); game += 1) {
        combined = addRecords(combined, record);
      }
    }
    return combined;
  };

  const rowFor = (team: Team): StandingsRow => {
    const record = records.get(team.teamId) ?? NO_RECORD;
    return {
      team,
      record,
      pct: winPct(record),
      divisionRecord: divisionRecords.get(team.teamId) ?? NO_RECORD,
      conferenceRecord: conferenceRecords.get(team.teamId) ?? NO_RECORD,
      headToHead: headToHead.get(team.teamId) ?? new Map(),
      strengthOfVictory: winPct(opponents(team.teamId, (met) => met.wins)),
      strengthOfSchedule: winPct(opponents(team.teamId, gamesPlayed)),
    };
  };

  return CONFERENCE_ORDER.map((conference) => ({
    conference,
    divisions: DIVISION_ORDER.map((division) => ({
      division,
      rows: rankDivision(
        registry.teams
          .filter(
            (team) =>
              team.conference === conference && team.division === division,
          )
          .map(rowFor),
      ),
    })),
  }));
}
