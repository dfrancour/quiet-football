import "@testing-library/jest-dom";
import type * as Navigation from "next/navigation";
import { afterEach, vi } from "vitest";
import { resetBroadcastDelaysCache } from "~/lib/broadcast-delay";
import { resetFavoritesCache } from "~/lib/favorite";
import { resetClock } from "~/lib/clock";
import { resetGameClocks } from "~/lib/game-clocks";
import { resetGameSituations } from "~/lib/game-situations";
import { resetPlayArrivals } from "~/lib/play-arrivals";
import { resetAnnouncedRecapsCache } from "~/lib/recap-announced";
import { resetCaughtUpCache, resetShowAllCache } from "~/lib/spoilers";
import { resetWatchProgressCache } from "~/lib/watch-progress";

/** A stand-in router whose calls tests can inspect. */
export const router = {
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
};

/** The page's query string, as `useSearchParams` gives it; set per test. */
export const location = { search: new URLSearchParams() };

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof Navigation>()),
  useRouter: () => router,
  useSearchParams: () => location.search,
}));

// Plays' arrivals and games' clocks and situations are kept in memory, and what the viewer
// chose in localStorage; reset them between tests. Node tests have no window.
afterEach(() => {
  resetClock();
  resetPlayArrivals();
  resetGameClocks();
  resetGameSituations();
  location.search = new URLSearchParams();
  if (typeof window === "undefined") return;
  window.localStorage.clear();
  resetWatchProgressCache();
  resetBroadcastDelaysCache();
  resetCaughtUpCache();
  resetShowAllCache();
  resetFavoritesCache();
  resetAnnouncedRecapsCache();
});
