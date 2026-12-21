import { isoDay, LEAGUE_TIME_ZONE } from "~/lib/dates";
import {
  clinchedDivision,
  isEliminated,
  PLAYOFF_SEEDS,
} from "~/lib/playoff-marks";
import { type PlayoffMarks } from "~/lib/playoff-marks.schema";
import { isRegularSeason, type TeamRecord } from "~/lib/season";
import { type SeasonFile, type SeasonGame } from "~/lib/season.schema";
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
 * season is far enough along, the race for the playoffs, all as of the games
 * that count for the viewer.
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
  /** Whether a game's result counts for the viewer (`useSpoilers`). */
  counts: (game: SeasonGame) => boolean;
  raceShown: boolean;
}

/**
 * The day, in the league's zone, of the first finished game that does not
 * count: a mark ESPN dates before it was earned by the games that do. Null
 * when every result there is counts, so the race is as ESPN has it now. A
 * game not yet over holds nothing back, since no mark can rest on it.
 */
function dayOfFirstUncounted(
  season: SeasonFile,
  counts: (game: SeasonGame) => boolean,
): string | null {
  const uncounted = season.games
    .filter(
      (game) =>
        game.status === "final" &&
        isRegularSeason(season, game) &&
        !counts(game),
    )
    .map((game) => Date.parse(game.kickoff));
  return uncounted.length > 0
    ? isoDay(new Date(Math.min(...uncounted)).toISOString(), LEAGUE_TIME_ZONE)
    : null;
}

export function standingsAsShown(
  season: SeasonFile,
  registry: TeamRegistry,
  marks: PlayoffMarks | null,
  { counts, raceShown }: StandingsReach,
): StandingsView[] {
  const reached = { ...season, games: season.games.filter(counts) };
  const before = dayOfFirstUncounted(season, counts);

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
