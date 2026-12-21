/** ESPN's standing in the playoff race for one team. */
export interface PlayoffMark {
  /** The conference seed as things stand; ESPN ranks all sixteen teams. */
  seed: number | null;
  /** ESPN's code: `x`, `y`, `z`, `*`, `**` or `e`. */
  clincher: string | null;
  /** The day it clinched the division, "2026-12-19"; seasons before 2026 have none. */
  clinchedDivisionOn?: string;
  /** The day it was eliminated, likewise. */
  eliminatedOn?: string;
}

/** A season's marks, by team id, as ESPN last reported them. */
export interface PlayoffMarks {
  teams: Record<string, PlayoffMark>;
}
