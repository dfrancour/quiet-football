import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  justBack,
  resetClock,
  subscribeToClock,
  subscribeToReturn,
  watchTime,
} from "~/lib/clock";
import { setPageVisible } from "~/lib/test-utils/page";

describe("subscribeToClock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ticks once a second by default", () => {
    const listener = vi.fn();
    const stop = subscribeToClock(listener);
    vi.advanceTimersByTime(3_000);
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
  });

  it("runs finer for a finer subscriber, still telling the rest each second", () => {
    const slow = vi.fn();
    const fast = vi.fn();
    const stopSlow = subscribeToClock(slow);
    const stopFast = subscribeToClock(fast, 100);
    vi.advanceTimersByTime(1_000);
    expect(fast).toHaveBeenCalledTimes(10);
    expect(slow).toHaveBeenCalledTimes(1);

    // Back to a second a tick once the finer subscriber leaves.
    stopFast();
    vi.advanceTimersByTime(2_000);
    expect(slow).toHaveBeenCalledTimes(3);
    expect(fast).toHaveBeenCalledTimes(10);
    stopSlow();
  });
});

describe("watchTime", () => {
  const start = Date.parse("2026-10-11T18:00:00Z");
  let stop: () => void;
  const returned = vi.fn();
  let stopReturns: () => void;
  /** How long the viewer has been watching since the start. */
  const watched = () => watchTime(Date.now()) - watchTime(start);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
    resetClock();
    returned.mockClear();
    stop = subscribeToClock(() => {});
    stopReturns = subscribeToReturn(returned);
  });
  afterEach(() => {
    stop();
    stopReturns();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("stands still while the page is hidden, though its timers run", () => {
    vi.advanceTimersByTime(10_000);
    setPageVisible(false);
    vi.advanceTimersByTime(600_000);
    expect(watched()).toBe(10_000);
    expect(returned).not.toHaveBeenCalled();

    setPageVisible(true);
    expect(returned).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5_000);
    expect(watched()).toBe(15_000);
    // A moment while away is the moment it was left.
    expect(watchTime(start + 300_000)).toBe(watchTime(start + 10_000));
  });

  it("does not count a sleep the page was never told of", () => {
    vi.advanceTimersByTime(10_000);
    vi.setSystemTime(Date.now() + 3_600_000);
    vi.advanceTimersByTime(1_000);
    expect(returned).toHaveBeenCalledTimes(1);
    expect(watched()).toBe(10_000);
    expect(justBack(Date.now())).toBe(true);
    vi.advanceTimersByTime(30_000);
    expect(justBack(Date.now())).toBe(false);
  });

  it("counts an absence once when hiding and a gap between ticks overlap", () => {
    vi.advanceTimersByTime(10_000);
    // Told it is hidden only as the machine wakes.
    vi.setSystemTime(Date.now() + 3_600_000);
    setPageVisible(false);
    vi.setSystemTime(Date.now() + 60_000);
    setPageVisible(true);
    vi.advanceTimersByTime(1_000);
    expect(watched()).toBe(11_000);
    expect(returned).toHaveBeenCalledTimes(1);
  });

  it("starts again when the page is back but was never told so", () => {
    setPageVisible(false);
    vi.advanceTimersByTime(60_000);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.advanceTimersByTime(1_000);
    expect(returned).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(watched()).toBe(10_000);
  });
});
