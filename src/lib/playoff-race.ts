import { isoDay, LEAGUE_TIME_ZONE } from "~/lib/dates";
import {
  clinchedDivision,
  isEliminated,
  PLAYOFF_SEEDS,
} from "~/lib/playoff-marks";
import { type PlayoffMarks } from "~/lib/playoff-marks.schema";
import { type TeamRecord } from "~/lib/season";
import { type SeasonFile } from "~/lib/season.schema";
import { buildStandings } from "~/lib/standings";
import {
  type Conference,
  type Division,
  type Team,
  type TeamRegistry,
} from "~/lib/teams.schema";
import { rankConference } from "~/lib/tiebreakers";

/**
 * The standings as the league page draws them: the records, and once the
 * season is far enough along, the race for the playoffs, all as of the week
 * the viewer is caught up through.
 */

/**
 * The race shows once this week is over. Before it most of a conference is
 * within two games of the last place, so a seed says little; and no team has
 * clinched or been eliminated this early.
 */
export const RACE_FROM_WEEK = 11;

export interface StandingsLine {
  team: Team;
  record: TeamRecord;
  /** Its place in the field as things stand; null outside it. */
  seed: number | null;
  clinchedDivision: boolean;
  eliminated: boolean;
}

export interface StandingsView {
  conference: Conference;
  divisions: { division: Division; rows: StandingsLine[] }[];
}

/** How much of the season the standings may show. */
export interface StandingsReach {
  /** The last week counted; infinite for all of it. */
  through: number;
  raceShown: boolean;
  /** Whether that is everything there is, so the race is as ESPN has it now. */
  upToDate: boolean;
}

/**
 * The day play resumes after a week, in the league's zone: a mark ESPN dates
 * before it was earned by the games through that week.
 */
function dayAfterWeek(season: SeasonFile, week: number): string | null {
  const next = season.games
    .filter((game) => game.week > week)
    .map((game) => Date.parse(game.kickoff));
  return next.length > 0
    ? isoDay(new Date(Math.min(...next)).toISOString(), LEAGUE_TIME_ZONE)
    : null;
}

export function standingsAsShown(
  season: SeasonFile,
  registry: TeamRegistry,
  marks: PlayoffMarks | null,
  { through, raceShown, upToDate }: StandingsReach,
): StandingsView[] {
  const reached = {
    ...season,
    games: season.games.filter((game) => game.week <= through),
  };
  const before = upToDate ? null : dayAfterWeek(season, through);

  return buildStandings(reached, registry).map(({ conference, divisions }) => {
    const field = raceShown
      ? rankConference(divisions.map(({ rows }) => rows))
          .slice(0, PLAYOFF_SEEDS)
          .map(({ team }) => team.teamId)
      : [];
    return {
      conference,
      divisions: divisions.map(({ division, rows }) => ({
        division,
        rows: rows.map(({ team, record }) => {
          const mark = raceShown ? marks?.teams[team.teamId] : undefined;
          const place = field.indexOf(team.teamId);
          return {
            team,
            record,
            seed: place < 0 ? null : place + 1,
            clinchedDivision: !!mark && clinchedDivision(mark, before),
            eliminated: !!mark && isEliminated(mark, before),
          };
        }),
      })),
    };
  });
}
