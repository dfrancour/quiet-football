// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  delayMatching,
  lastAvailableBy,
  notePlayArrivals,
  playAvailableAt,
} from "~/lib/play-arrivals";
import { extractPlayByPlay, playsInOrder } from "~/lib/plays";
import { SHORT_GAME } from "~/lib/test-utils/espn-summaries";

const drives = extractPlayByPlay(SHORT_GAME);
const plays = playsInOrder(drives);

describe("play arrivals", () => {
  it("counts a game's first load as always there, and later plays from when they came", () => {
    const first = drives.find((drive) =>
      drive.plays.some((play) => play.id === plays[0]!.id),
    );
    if (!first) throw new Error("The fixture has drives");
    notePlayArrivals("g", [first], 1_000);
    notePlayArrivals("g", drives, 5_000);

    expect(playAvailableAt(first.plays[0]!.id)).toBe(0);
    expect(playAvailableAt(plays.at(-1)!.id)).toBe(5_000);
    expect(lastAvailableBy(plays, 4_999)).toBe(first.plays.at(-1)!.id);
    expect(lastAvailableBy(plays, 5_000)).toBe(plays.at(-1)!.id);
  });
});

describe("a broadcast delay", () => {
  const now = 10_000_000;
  const snapped = (id: string, playedAt: number | null) => ({
    ...plays[0]!,
    id,
    playedAt,
  });
  const land = (at: number, ...batch: ReturnType<typeof snapped>[]) =>
    notePlayArrivals("g", [{ ...drives[0]!, plays: batch }], at);

  it("counts from when a play was played, whenever a poll brought it", () => {
    land(0);
    land(now, snapped("old", now - 600_000), snapped("new", now - 40_000));
    expect(playAvailableAt("new", 95_000)).toBe(now + 55_000);
    // Never before it arrived, which is when the replay first has it.
    expect(playAvailableAt("old", 95_000)).toBe(now);
    expect(playAvailableAt("new")).toBe(now);
  });

  it("holds across a reload, when every play is there from the start", () => {
    land(now, snapped("heard", now - 100_000), snapped("held", now - 40_000));
    expect(playAvailableAt("heard", 95_000)).toBeLessThanOrEqual(now);
    expect(playAvailableAt("held", 95_000)).toBe(now + 55_000);
    expect(playAvailableAt("held")).toBe(0);
  });

  it("takes a play with no time as the one before it, or waits from its arrival", () => {
    land(0);
    land(now, snapped("untold", null), snapped("new", now - 40_000));
    land(now, snapped("new", now - 40_000), snapped("next", null));
    expect(playAvailableAt("untold", 60_000)).toBe(now + 60_000);
    expect(playAvailableAt("next", 60_000)).toBe(now + 20_000);
  });

  it("is the time since the play being called, and makes that play the last", () => {
    land(
      now,
      snapped("a", now - 130_400),
      snapped("b", now - 95_400),
      snapped("c", now - 40_000),
    );
    const seconds = delayMatching("b", now);
    expect(seconds).toBe(95);
    const known = ["a", "b", "c"].map((id) => ({ id }));
    expect(lastAvailableBy(known, now, 95_000)).toBe("b");
    expect(delayMatching("unknown", now)).toBeNull();
  });
});
