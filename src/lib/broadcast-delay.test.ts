import { describe, expect, it } from "vitest";
import {
  adoptBroadcastDelay,
  broadcastPhase,
  formatDelay,
  getBroadcastDelays,
  setBroadcastDelay,
} from "~/lib/broadcast-delay";

const clock = (completed: boolean) => ({
  detail: completed ? "Final" : "2:00 - 4th",
  period: 4,
  clock: completed ? "0:00" : "2:00",
  completed,
});

describe("broadcast delay", () => {
  it("is kept per game", () => {
    setBroadcastDelay("a", 95);
    setBroadcastDelay("b", 0);
    expect(getBroadcastDelays().games).toEqual({ a: 95, b: 0 });
  });

  it("starts the next game at the last one chosen, but no game twice", () => {
    adoptBroadcastDelay("a");
    expect(getBroadcastDelays().games).toEqual({});
    setBroadcastDelay("a", 95);
    adoptBroadcastDelay("b");
    expect(getBroadcastDelays().games).toEqual({ a: 95, b: 95 });
    // Live by choice stays live, and is what the next one starts at.
    setBroadcastDelay("b", 0);
    adoptBroadcastDelay("b");
    adoptBroadcastDelay("c");
    expect(getBroadcastDelays().games).toEqual({ a: 95, b: 0 });
  });

  it("reads as minutes and seconds", () => {
    expect(formatDelay(5)).toBe("0:05");
    expect(formatDelay(95)).toBe("1:35");
    expect(formatDelay(725)).toBe("12:05");
  });

  it("keeps a game live until the delayed broadcast reaches its end", () => {
    expect(broadcastPhase("final", clock(false))).toBe("live");
    expect(broadcastPhase("final", clock(true))).toBe("final");
    // Without a delay, or anything noted, the store decides.
    expect(broadcastPhase("final", undefined)).toBe("final");
    expect(broadcastPhase("final", null)).toBe("final");
    expect(broadcastPhase("upcoming", clock(false))).toBe("upcoming");
  });
});
