import { describe, expect, it } from "vitest";
import { makeTeamGame } from "~/lib/test-utils/fixtures";
import {
  catchUpThrough,
  getCaughtUp,
  maskedScore,
  recordsShown,
  resultVisibility,
  scoreShown,
  spoilerSafeClock,
} from "~/lib/spoilers";

const won = makeTeamGame({
  status: "final",
  result: { teamScore: 15, opponentScore: 10, outcome: "win" },
});

describe("scoreShown", () => {
  it("draws nothing before kickoff, covers a hidden score, and shows the rest", () => {
    expect(scoreShown(false, null, true)).toEqual({ kind: "none" });
    expect(scoreShown(true, 21, false)).toEqual({ kind: "hidden" });
    expect(scoreShown(true, 21, true)).toEqual({ kind: "shown", text: "21" });
    expect(scoreShown(true, null, true)).toEqual({ kind: "shown", text: "--" });
  });
});

describe("maskedScore", () => {
  it("hides a real score", () => {
    expect(maskedScore(21, false)).toBeNull();
  });

  it("reveals a score when asked", () => {
    expect(maskedScore(21, true)).toBe("21");
  });

  it("hides even a zero, which is still a result", () => {
    expect(maskedScore(0, false)).toBeNull();
    expect(maskedScore(0, true)).toBe("0");
  });

  it("distinguishes an unknown score from a hidden one", () => {
    expect(maskedScore(null, true)).toBe("--");
    expect(maskedScore(null, false)).toBeNull();
  });
});

describe("spoilerSafeClock", () => {
  const clock = (detail: string, period: number, completed = false) => ({
    detail,
    period,
    clock: detail.split(" - ")[0] ?? null,
    completed,
  });

  it("shows the clock through the first three quarters", () => {
    expect(spoilerSafeClock(clock("8:21 - 3rd", 3), false)).toBe("Q3 - 08:21");
  });

  it("never says overtime while the result is hidden", () => {
    expect(spoilerSafeClock(clock("10:00 - OT", 5), false)).toBe("Q4+");
    expect(spoilerSafeClock(clock("10:00 - OT", 5), true)).toBe("OT - 10:00");
  });

  it("reads the whole fourth quarter the same, so regulation ending shows nothing", () => {
    expect(spoilerSafeClock(clock("8:21 - 4th", 4), false)).toBe("Q4+");
    expect(spoilerSafeClock(clock("End of 4th Quarter", 4), false)).toBe("Q4+");
  });

  it("reads a finished game as Final, not Final/OT", () => {
    expect(spoilerSafeClock(clock("Final/OT", 5, true), false)).toBe("Final");
    expect(spoilerSafeClock(clock("Final/OT", 5, true), true)).toBe("Final/OT");
  });
});

describe("resultVisibility", () => {
  it("reports a played game as Final only, with scores hidden", () => {
    expect(resultVisibility(won, false)).toEqual({
      kind: "label",
      text: "Final",
    });
  });

  it("never leaks the win/loss letter while scores are hidden", () => {
    const lost = makeTeamGame({
      status: "final",
      result: { teamScore: 10, opponentScore: 20, outcome: "loss" },
    });
    expect(resultVisibility(lost, false)).toEqual({
      kind: "label",
      text: "Final",
    });
  });

  it("gives the full result when asked", () => {
    expect(resultVisibility(won, true)).toEqual({
      kind: "result",
      teamScore: 15,
      opponentScore: 10,
      outcome: "win",
    });
  });

  it("treats an unplayed game as upcoming regardless of the toggle", () => {
    const scheduled = makeTeamGame();
    expect(resultVisibility(scheduled, true)).toEqual({ kind: "upcoming" });
    expect(resultVisibility(scheduled, false)).toEqual({ kind: "upcoming" });
  });

  it("does not reveal an in-progress game through this cell", () => {
    const live = makeTeamGame({ status: "in_progress" });
    expect(resultVisibility(live, true)).toEqual({ kind: "upcoming" });
  });

  it("labels a final game that has no recorded score", () => {
    expect(resultVisibility(makeTeamGame({ status: "final" }), true)).toEqual({
      kind: "label",
      text: "Final",
    });
  });

  it("surfaces postponed and canceled games", () => {
    expect(
      resultVisibility(makeTeamGame({ status: "postponed" }), true),
    ).toEqual({ kind: "label", text: "Postponed" });
    expect(
      resultVisibility(makeTeamGame({ status: "canceled" }), true),
    ).toEqual({ kind: "label", text: "Canceled" });
  });
});

describe("catchUpThrough", () => {
  it("keeps each season's week, and lasts", () => {
    catchUpThrough(2025, 22);
    catchUpThrough(2026, 7);
    expect(getCaughtUp()).toEqual({ "2025": 22, "2026": 7 });
    expect(JSON.parse(window.localStorage.getItem("caught-up") ?? "")).toEqual({
      "2025": 22,
      "2026": 7,
    });
  });

  it("forgets a season caught up through nothing, and only that one", () => {
    catchUpThrough(2025, 22);
    catchUpThrough(2026, 7);
    catchUpThrough(2026, 0);
    expect(getCaughtUp()).toEqual({ "2025": 22 });
  });

  it("reads a missing or unreadable value as caught up through nothing", () => {
    expect(getCaughtUp()).toEqual({});
    window.localStorage.setItem("caught-up", '{"2026":-1}');
    expect(getCaughtUp()).toEqual({});
  });
});

describe("recordsShown", () => {
  const upcoming = (week: number) => ({ week, status: "scheduled" as const });
  const final = (week: number) => ({ week, status: "final" as const });

  it("shows a week's records going in once every week before is", () => {
    expect(recordsShown(upcoming(1), false, 0, 18, false)).toEqual({
      at: "before",
    });
    expect(recordsShown(upcoming(8), false, 7, 18, true)).toEqual({
      at: "before",
    });
    expect(recordsShown(final(8), false, 7, 18, true)).toEqual({
      at: "before",
    });
  });

  it("counts a game's own result once it is shown", () => {
    expect(recordsShown(final(1), true, 1, 18, true)).toEqual({ at: "after" });
    expect(recordsShown(final(8), true, 7, 18, true)).toEqual({ at: "after" });
  });

  it("shows a game to come the records over the games that count", () => {
    expect(recordsShown(upcoming(12), false, 7, 18, true)).toEqual({
      at: "counted",
    });
    expect(recordsShown(upcoming(12), false, 0, 18, false)).toBeNull();
    // Caught up through no week, but a game of Week 1 seen to the end.
    expect(recordsShown(upcoming(12), false, 0, 18, true)).toEqual({
      at: "counted",
    });
  });

  it("shows a played game past the week caught up through no records", () => {
    expect(recordsShown(final(9), false, 7, 18, true)).toBeNull();
    // Seen to the end, it still says how the week between went.
    expect(recordsShown(final(9), true, 7, 18, true)).toBeNull();
  });

  it("shows a playoff game's once the regular season is", () => {
    expect(recordsShown(upcoming(20), false, 18, 18, true)).toEqual({
      at: "before",
    });
    expect(recordsShown(final(19), false, 17, 18, true)).toBeNull();
  });
});
