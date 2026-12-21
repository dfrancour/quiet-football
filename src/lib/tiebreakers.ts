import {
  addRecords,
  gamesPlayed,
  NO_RECORD,
  winPct,
  type TeamRecord,
} from "~/lib/season";
import { type Team } from "~/lib/teams.schema";

/**
 * The NFL's tiebreakers, for order within a division and for seeding a
 * conference. Any number of tied teams go through a list of measures
 * together; the first that separates them drops the teams behind, and those
 * left start the list again. The league's later steps (points rankings, net
 * points, a coin toss) are left out: a tie that reaches them goes to the
 * team with more wins, then by name.
 */

/** What a tie is broken on. */
export interface Contender {
  team: Team;
  record: TeamRecord;
  /** Ties count as half a win, as the NFL computes it. */
  pct: number;
  divisionRecord: TeamRecord;
  conferenceRecord: TeamRecord;
  /** By opponent team id. */
  headToHead: ReadonlyMap<string, TeamRecord>;
  /** The combined percentage of the teams beaten. */
  strengthOfVictory: number;
  /** The combined percentage of the teams played. */
  strengthOfSchedule: number;
}

/** A figure for each tied team, higher first; null where it does not apply. */
type Measure = (tied: readonly Contender[]) => number[] | null;

/** The wild card's common games step counts only with this many common games. */
const MIN_COMMON_GAMES = 4;

function against(
  team: Contender,
  counts: (opponentId: string) => boolean,
): TeamRecord {
  let record = NO_RECORD;
  for (const [opponentId, meetings] of team.headToHead) {
    if (counts(opponentId)) record = addRecords(record, meetings);
  }
  return record;
}

/** Percentage in the games among the tied, once each has played one. */
const headToHead: Measure = (tied) => {
  const ids = new Set(tied.map(({ team }) => team.teamId));
  const records = tied.map((team) => against(team, (id) => ids.has(id)));
  return records.every((record) => gamesPlayed(record) > 0)
    ? records.map(winPct)
    : null;
};

/**
 * Between two, their meetings. Among more, only a sweep counts: a team that
 * beat every other goes through, one that lost to every other drops out.
 */
const headToHeadSweep: Measure = (tied) => {
  if (tied.length === 2) return headToHead(tied);
  const sweeps = (won: "wins" | "losses") =>
    tied.findIndex((team) =>
      tied.every((other) => {
        if (other === team) return true;
        const meetings = team.headToHead.get(other.team.teamId);
        return (
          meetings !== undefined &&
          gamesPlayed(meetings) > 0 &&
          meetings[won] === gamesPlayed(meetings)
        );
      }),
    );
  const best = sweeps("wins");
  if (best >= 0) return tied.map((_, index) => (index === best ? 1 : 0));
  const worst = sweeps("losses");
  if (worst >= 0) return tied.map((_, index) => (index === worst ? 0 : 1));
  return null;
};

/** Percentage against the opponents every tied team has played. */
const commonGames =
  (least: number): Measure =>
  (tied) => {
    const records = tied.map((team) =>
      against(team, (id) => tied.every((other) => other.headToHead.has(id))),
    );
    return records.every((record) => gamesPlayed(record) >= least)
      ? records.map(winPct)
      : null;
  };

const each =
  (figure: (team: Contender) => number): Measure =>
  (tied) =>
    tied.map(figure);

const LAST_STEPS: readonly Measure[] = [
  each((team) => team.strengthOfVictory),
  each((team) => team.strengthOfSchedule),
  each((team) => team.record.wins),
];

const DIVISION_STEPS: readonly Measure[] = [
  headToHead,
  each((team) => winPct(team.divisionRecord)),
  commonGames(1),
  each((team) => winPct(team.conferenceRecord)),
  ...LAST_STEPS,
];

const CONFERENCE_STEPS: readonly Measure[] = [
  headToHeadSweep,
  each((team) => winPct(team.conferenceRecord)),
  commonGames(MIN_COMMON_GAMES),
  ...LAST_STEPS,
];

/** The teams a measure leaves in front; all of them if it settles nothing. */
function leaders<T extends Contender>(tied: T[], measure: Measure): T[] {
  const figures = measure(tied);
  if (!figures) return tied;
  const best = Math.max(...figures);
  return tied.filter((_, index) => figures[index] === best);
}

function breakTie<T extends Contender>(
  tied: T[],
  steps: readonly Measure[],
): T[] {
  let left = tied;
  while (left.length > 1) {
    let next = left;
    for (const step of steps) {
      next = leaders(left, step);
      if (next.length < left.length) break;
    }
    if (next.length === left.length) break;
    left = next;
  }
  return left.length > 1
    ? [...left].sort((a, b) =>
        a.team.displayName.localeCompare(b.team.displayName),
      )
    : left;
}

/** By percentage, each tie giving up one team at a time to `pick`. */
function rank<T extends Contender>(
  teams: readonly T[],
  pick: (tied: T[]) => T[],
): T[] {
  const left = [...teams];
  const ranked: T[] = [];
  while (left.length > 0) {
    const top = Math.max(...left.map((team) => team.pct));
    const [first] = pick(left.filter((team) => team.pct === top));
    if (!first) break;
    ranked.push(first);
    left.splice(left.indexOf(first), 1);
  }
  return ranked;
}

export function rankDivision<T extends Contender>(teams: readonly T[]): T[] {
  return rank(teams, (tied) => breakTie(tied, DIVISION_STEPS));
}

/**
 * A conference in seed order, from its divisions already ranked: the four
 * leaders, then everyone else. A division puts forward one team at a time,
 * its highest still unseeded.
 */
export function rankConference<T extends Contender>(
  divisions: readonly (readonly T[])[],
): T[] {
  const leading = divisions.flatMap((division) => division.slice(0, 1));
  const chasing = divisions.map((division) => division.slice(1));
  return [
    ...rank(leading, (tied) => breakTie(tied, CONFERENCE_STEPS)),
    ...rank(chasing.flat(), (tied) =>
      breakTie(
        chasing.flatMap((division) =>
          division.filter((team) => tied.includes(team)).slice(0, 1),
        ),
        CONFERENCE_STEPS,
      ),
    ),
  ];
}
