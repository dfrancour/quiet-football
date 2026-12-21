import { z } from "zod";
import {
  type PlayoffMark,
  type PlayoffMarks,
} from "~/lib/playoff-marks.schema";

/**
 * What ESPN alone says of the playoff race: who has clinched and who is out,
 * which take every remaining result to work out, and the final seeds the
 * bracket is drawn by. Read off the same standings payload as the team
 * registry (`team-fetch.ts`).
 */

/** Seeds that make the playoffs: seven per conference since 2020. */
export const PLAYOFF_SEEDS = 7;

/** ESPN's codes for a division won: outright, with a bye, with home field. */
const DIVISION_CODES: ReadonlySet<string> = new Set(["z", "*", "**"]);
const ELIMINATED_CODE = "e";

/**
 * Whether a mark ESPN gives now was already earned before a day, "2026-12-24";
 * null asks only about now. One ESPN does not date is known only now.
 */
function earned(on: string | undefined, before: string | null): boolean {
  return before === null || (on !== undefined && on < before);
}

export function clinchedDivision(
  mark: PlayoffMark,
  before: string | null,
): boolean {
  return (
    mark.clincher !== null &&
    DIVISION_CODES.has(mark.clincher) &&
    earned(mark.clinchedDivisionOn, before)
  );
}

export function isEliminated(
  mark: PlayoffMark,
  before: string | null,
): boolean {
  return mark.clincher === ELIMINATED_CODE && earned(mark.eliminatedOn, before);
}

const statSchema = z.object({
  name: z.string().nullish(),
  value: z.number().nullish(),
  displayValue: z.string().nullish(),
});

const divisionSchema = z.object({
  standings: z
    .object({
      entries: z
        .array(
          z.object({
            team: z.object({ id: z.union([z.string(), z.number()]) }).nullish(),
            stats: z.array(statSchema).nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

/** Conferences, each holding its divisions, which list the teams. */
const payloadSchema = z.object({
  children: z
    .array(z.object({ children: z.array(divisionSchema).nullish() }))
    .nullish(),
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function readMark(stats: readonly z.infer<typeof statSchema>[]): PlayoffMark {
  const seed = stats.find((stat) => stat.name === "playoffSeed")?.value;
  const text = (name: string) =>
    stats.find((stat) => stat.name === name)?.displayValue?.trim();
  const day = (name: string) => {
    const value = text(name);
    return value && DAY.test(value) ? value : undefined;
  };
  const clinchedDivisionOn = day("clinchDivisionDate");
  const eliminatedOn = day("eliminatedDate");
  return {
    seed: seed != null && Number.isInteger(seed) && seed > 0 ? seed : null,
    clincher: text("clincher") || null,
    ...(clinchedDivisionOn && { clinchedDivisionOn }),
    ...(eliminatedOn && { eliminatedOn }),
  };
}

/** ESPN's marks by team id, from its standings by division (`level=3`). */
export function playoffMarksFromEspn(payload: unknown): PlayoffMarks {
  const teams: Record<string, PlayoffMark> = {};
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new Error("ESPN's standings are unreadable");
  for (const conference of parsed.data.children ?? []) {
    for (const division of conference.children ?? []) {
      for (const entry of division.standings?.entries ?? []) {
        if (entry.team) {
          teams[String(entry.team.id)] = readMark(entry.stats ?? []);
        }
      }
    }
  }
  if (Object.keys(teams).length === 0) {
    throw new Error("ESPN's standings name no teams");
  }
  return { teams };
}
