// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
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
  const land = (...batch: ReturnType<typeof snapped>[]) =>
    notePlayArrivals("g", [{ ...drives[0]!, plays: batch }], now);

  it("holds back the newest of a batch, not those the broadcast is past", () => {
    notePlayArrivals("g", [], 0);
    // ESPN's clock, nothing like the device's.
    land(
      snapped("old", 0),
      snapped("recent", 580_000),
      snapped("new", 600_000),
    );
    expect(playAvailableAt("new", 60_000)).toBe(now + 60_000);
    expect(playAvailableAt("recent", 60_000)).toBe(now + 40_000);
    // Never before it arrived, which is when the replay first has it.
    expect(playAvailableAt("old", 60_000)).toBe(now);
    expect(playAvailableAt("new")).toBe(now);
  });

  it("holds a play back in full when ESPN does not say when it was", () => {
    notePlayArrivals("g", [], 0);
    land(snapped("untold", null), snapped("new", 600_000));
    expect(playAvailableAt("untold", 60_000)).toBe(now + 60_000);
  });
});
