import { Check } from "lucide-react";
import Link from "next/link";
import { Redacted } from "~/components/common/Redacted";
import { TeamLogo } from "~/components/team/TeamLogo";
import { type StandingsLine, type StandingsView } from "~/lib/playoff-race";
import { teamPath, type WeekAt } from "~/lib/routes";
import { formatRecord } from "~/lib/schedule";
import { tintStyle } from "~/lib/team-tint";
import { type Conference, type Division } from "~/lib/teams.schema";
import { cn } from "~/lib/utils";

/** The first seed that is a wild card's; the four before are the leaders'. */
const FIRST_WILD_CARD = 5;

/** The seed as things stand, before the team. */
function SeedFigure({ seed }: { seed: number }) {
  const label = `Seed ${seed}${seed >= FIRST_WILD_CARD ? ", wild card" : ""}`;
  return (
    <span title={label}>
      <span className="sr-only">{label}</span>
      <span aria-hidden>{seed}</span>
    </span>
  );
}

/** After the name of a team that has won its division. */
function DivisionCheck() {
  const label = "Clinched the division";
  return (
    <span className="text-accent-strong shrink-0" title={label}>
      <span className="sr-only">{label}</span>
      <Check aria-hidden className="size-3.5" strokeWidth={3} />
    </span>
  );
}

interface StandingsTablesProps {
  standings: StandingsView[];
  showSpoilers: boolean;
  /** Teams pointed at elsewhere on the page; their rows light up. */
  highlighted?: ReadonlySet<string>;
  /** The viewer's teams, each row tinted in its team's color. */
  favorites?: ReadonlySet<string>;
  /** Points at a team, or at nothing. */
  onPoint?: (teamIds: readonly string[]) => void;
  /** The week a team's page opens on; its default if absent. */
  at?: WeekAt;
}

const NOTHING: ReadonlySet<string> = new Set();

function DivisionTable({
  conference,
  division,
  rows,
  seeded,
  showSpoilers,
  highlighted,
  favorites,
  onPoint,
  at,
}: {
  conference: Conference;
  division: Division;
  rows: StandingsLine[];
  /** Whether seeds have a column; without one a row starts at its logo. */
  seeded: boolean;
} & Required<Omit<StandingsTablesProps, "standings" | "at">> &
  Pick<StandingsTablesProps, "at">) {
  // The order reveals results, so hidden divisions list alphabetically, by
  // the name each row shows.
  const ordered = showSpoilers
    ? rows
    : [...rows].sort((a, b) => a.team.nickname.localeCompare(b.team.nickname));

  return (
    <table className="w-full text-sm">
      <caption className="label-eyebrow pb-1 text-left">
        <span className="sr-only">{conference}</span> {division}
      </caption>
      <tbody>
        {ordered.map(({ team, record, seed, ...race }) => {
          const favorite = favorites.has(team.teamId);
          const lit = highlighted.has(team.teamId);
          const eliminated = showSpoilers && race.eliminated;
          // Faint ink is too near a favorite's tint to read on it.
          const faded = favorite && !lit ? "text-ink-muted" : "text-ink-faint";
          return (
            <tr
              key={team.teamId}
              onMouseEnter={() => onPoint([team.teamId])}
              onMouseLeave={() => onPoint([])}
              onFocus={() => onPoint([team.teamId])}
              onBlur={() => onPoint([])}
              className={cn(
                "border-edge relative border-t transition-colors",
                lit ? "bg-surface-raised" : favorite && "team-tint",
              )}
              style={favorite ? tintStyle(team) : undefined}
            >
              {seeded && (
                <td className="text-ink-muted w-3 min-w-3 py-2 text-center font-mono text-xs tabular-nums sm:w-4 sm:min-w-4 sm:pl-1">
                  {seed !== null && <SeedFigure seed={seed} />}
                </td>
              )}
              {/* No width of its own, so a long name gives way to the record. */}
              <th
                scope="row"
                className="w-full max-w-0 px-0.5 py-2 text-left font-normal sm:pr-2 sm:pl-1"
              >
                {/* The overlay makes the whole row one target and ring. */}
                <Link
                  href={teamPath(team.abbreviation, at)}
                  className={cn(
                    "focus-visible:after:outline-accent-strong flex items-center gap-1.5 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 sm:gap-2",
                    eliminated ? faded : "text-ink",
                  )}
                >
                  <span className={cn("shrink-0", eliminated && "opacity-35")}>
                    <TeamLogo team={team} />
                  </span>
                  <span className="truncate">{team.nickname}</span>
                  {showSpoilers && race.clinchedDivision && <DivisionCheck />}
                  {eliminated && <span className="sr-only">Eliminated</span>}
                </Link>
              </th>
              <td
                className={cn(
                  "py-2 pr-0.5 text-right font-mono text-xs whitespace-nowrap tabular-nums sm:pr-1",
                  eliminated ? faded : "text-ink-muted",
                )}
              >
                <span className="sr-only">Record </span>
                {showSpoilers ? formatRecord(record) : <Redacted chars={3} />}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * NFC and AFC side by side, divisions North to West, with each team's record
 * and, late in the season, the race for the playoffs: the seven seeds as
 * things stand, a check for a division won, and the eliminated faded. All of
 * it is masked by the spoiler switch. Each row links to the team.
 */
export function StandingsTables({
  standings,
  showSpoilers,
  highlighted = NOTHING,
  favorites = NOTHING,
  onPoint = () => undefined,
  at,
}: StandingsTablesProps) {
  const seeded =
    showSpoilers &&
    standings.some(({ divisions }) =>
      divisions.some(({ rows }) => rows.some(({ seed }) => seed !== null)),
    );
  return (
    <div className="grid grid-cols-2 gap-x-3.5 sm:gap-x-6">
      {standings.map(({ conference, divisions }) => (
        <div key={conference} className="flex min-w-0 flex-col gap-4">
          <h3 className="text-ink-muted tracking-eyebrow text-xs font-semibold">
            {conference}
          </h3>
          {divisions.map(({ division, rows }) => (
            <DivisionTable
              key={division}
              conference={conference}
              division={division}
              rows={rows}
              seeded={seeded}
              showSpoilers={showSpoilers}
              highlighted={highlighted}
              favorites={favorites}
              onPoint={onPoint}
              at={at}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
