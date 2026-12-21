import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeApp } from "~/components/HomeApp";
import { setFavorite } from "~/lib/favorite";
import { markIntroduced, resetIntroducedCache } from "~/lib/first-run";
import {
  resetMarkInterestingCache,
  setMarkInteresting,
} from "~/lib/interesting";
import { getAnnouncedRecaps, markRecapAnnounced } from "~/lib/recap-announced";
import { catchUpThrough, setShowAll } from "~/lib/spoilers";
import { TEAMS } from "~/lib/test-utils/fixtures";
import { stubLeague, type LeagueGame } from "~/lib/test-utils/league";
import { queryWrapper, requestUrl } from "~/lib/test-utils/query";
import { recordWatchProgress } from "~/lib/watch-progress";

const NOW = Date.parse("2026-10-16T12:00:00Z");

/** Three weeks played in the NFC North and beyond, and a fourth to come. */
const GAMES: LeagueGame[] = [
  {
    id: "w1a",
    week: 1,
    kickoff: "2026-09-13T17:00:00Z",
    away: TEAMS.MIN,
    home: TEAMS.NO,
    score: [24, 10],
  },
  {
    id: "w1b",
    week: 1,
    kickoff: "2026-09-13T20:25:00Z",
    away: TEAMS.CHI,
    home: TEAMS.GB,
    score: [17, 20],
  },
  {
    id: "w2a",
    week: 2,
    kickoff: "2026-09-20T17:00:00Z",
    away: TEAMS.CHI,
    home: TEAMS.MIN,
    score: [21, 14],
  },
  {
    id: "w3a",
    week: 3,
    kickoff: "2026-09-27T17:00:00Z",
    away: TEAMS.MIN,
    home: TEAMS.GB,
    score: [27, 23],
    // Back and forth, Green Bay's chance swinging all afternoon.
    homeChances: [0.55, 0.9, 0.2, 0.85, 0.15, 0.8, 0.1, 0.7, 0],
    recap: "GP9zR_SKRr0",
  },
  {
    id: "w3b",
    week: 3,
    kickoff: "2026-09-27T20:25:00Z",
    away: TEAMS.CHI,
    home: TEAMS.NO,
    score: [31, 3],
  },
  {
    id: "w4a",
    week: 4,
    kickoff: "2026-10-18T17:00:00Z",
    away: TEAMS.DET,
    home: TEAMS.MIN,
  },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  // A viewer who has found the spoiler control, so it waits to be opened.
  markIntroduced();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetIntroducedCache();
  resetMarkInterestingCache();
});

async function renderLeague() {
  const fetchMock = stubLeague(GAMES);
  render(<HomeApp />, { wrapper: queryWrapper() });
  const north = await screen.findByRole("table", { name: "NFC North" });
  return { fetchMock, north };
}

/** Each row of a standings table, as it reads: the team, then its figures. */
function rows(table: HTMLElement) {
  return within(table)
    .getAllByRole("row")
    .map((row) => row.textContent.replace("Record ", " "));
}

const schedule = () => screen.getByRole("region", { name: "Schedule" });

describe("HomeApp", () => {
  it("covers every figure and the order of the standings to start", async () => {
    const { north } = await renderLeague();
    expect(rows(north)).toEqual(["Bears ", "Lions ", "Packers ", "Vikings "]);
    expect(within(north).queryByText(/\d-\d/)).not.toBeInTheDocument();
    expect(within(north).queryByTitle(/Seed/)).not.toBeInTheDocument();
  });

  it("counts a game of the next week once it is seen to the end", async () => {
    catchUpThrough(2026, 1);
    recordWatchProgress("w2a", { playId: null, finished: true });
    // Seen too, but two weeks on: the week between is not.
    recordWatchProgress("w3b", { playId: null, finished: true });
    const { north } = await renderLeague();
    const bears = rows(north).find((row) => row.startsWith("Bears"));
    expect(bears).toContain("1-1");
    expect(rows(north).find((row) => row.startsWith("Vikings"))).toContain(
      "1-1",
    );
  });

  it("uncovers the standings on a game of Week 1 seen to the end", async () => {
    recordWatchProgress("w1a", { playId: null, finished: true });
    const { north } = await renderLeague();
    expect(rows(north).find((row) => row.startsWith("Vikings"))).toContain(
      "1-0",
    );
    expect(rows(north).find((row) => row.startsWith("Bears"))).toContain("0-0");
  });

  it("counts the standings only through the week caught up through", async () => {
    catchUpThrough(2026, 1);
    const { north } = await renderLeague();
    const vikings = rows(north).find((row) => row.startsWith("Vikings"));
    const bears = rows(north).find((row) => row.startsWith("Bears"));
    // Week 2, Bears over Vikings, is not counted yet.
    expect(vikings).toContain("1-0");
    expect(bears).toContain("0-1");
    // The playoff race waits for Week 11.
    expect(within(north).queryByTitle(/Seed/)).not.toBeInTheDocument();
  });

  it("asks how no game turned while interesting games are not marked", async () => {
    catchUpThrough(2026, 2);
    const { fetchMock } = await renderLeague();
    expect(
      fetchMock.mock.calls.filter(([url]) =>
        requestUrl(url).includes("/probabilities"),
      ),
    ).toEqual([]);
    expect(screen.queryByText("Interesting game")).not.toBeInTheDocument();
  });

  it("marks the shown week's interesting games, asking only for that week's", async () => {
    setMarkInteresting(true);
    catchUpThrough(2026, 2);
    const { fetchMock } = await renderLeague();
    const marked = await within(schedule()).findByText("Interesting game");
    expect(marked.closest("tr")).toHaveTextContent("GB");
    expect(within(schedule()).getAllByText("Interesting game")).toHaveLength(1);
    const asked = fetchMock.mock.calls
      .map(([url]) => requestUrl(url))
      .filter((url) => url.includes("/probabilities"));
    expect(asked).toHaveLength(2);
    expect(asked.every((url) => /\/events\/w3[ab]\//.test(url))).toBe(true);
  });

  it("links the shown week's recaps beside Final, reading the dataset only for a finished game", async () => {
    const { fetchMock } = await renderLeague();
    const askedForRecaps = () =>
      fetchMock.mock.calls.filter(([url]) =>
        requestUrl(url).includes("quiet-football-recap-data"),
      );
    // Week 4 has nothing finished, so nothing is asked.
    expect(askedForRecaps()).toEqual([]);

    fireEvent.click(within(schedule()).getByRole("button", { name: "Week 3" }));
    const recap = await within(schedule()).findByRole("link", {
      name: "Watch recap on YouTube",
    });
    expect(recap).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=GP9zR_SKRr0",
    );
    expect(recap.closest("tr")).toHaveTextContent("GB");
    // Only the game the dataset has linked carries one.
    expect(
      within(schedule()).getAllByRole("link", {
        name: "Watch recap on YouTube",
      }),
    ).toHaveLength(1);
    expect(askedForRecaps()).toHaveLength(1);
  });

  it("opens on the week after the one caught up through, its scores covered", async () => {
    catchUpThrough(2026, 1);
    await renderLeague();
    expect(
      within(schedule()).getByRole("button", { name: "Week 2" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(within(schedule()).queryByText("21")).not.toBeInTheDocument();
    expect(
      within(schedule()).getAllByRole("img", { name: "Hidden" }).length,
    ).toBeGreaterThan(0);
  });

  it("opens on the league's week, everything shown, once Show all is on", async () => {
    setShowAll(true);
    const { north } = await renderLeague();
    expect(
      within(schedule()).getByRole("button", { name: "Week 4, this week" }),
    ).toHaveAttribute("aria-pressed", "true");
    const vikings = rows(north).find((row) => row.startsWith("Vikings"));
    expect(vikings).toContain("2-1");
  });
});

describe("HomeApp's playoff race", () => {
  const LATE: LeagueGame[] = [
    ...GAMES.filter((game) => game.score),
    {
      id: "w11",
      week: 11,
      kickoff: "2026-11-22T18:00:00Z",
      away: TEAMS.DET,
      home: TEAMS.MIN,
      score: [10, 20],
    },
    {
      id: "w12",
      week: 12,
      kickoff: "2026-11-29T18:00:00Z",
      away: TEAMS.CHI,
      home: TEAMS.DET,
      score: [30, 3],
    },
    {
      id: "w13",
      week: 13,
      kickoff: "2026-12-06T18:00:00Z",
      away: TEAMS.GB,
      home: TEAMS.CHI,
    },
  ];
  const MARKS = {
    MIN: { clincher: "z", clinchDivisionDate: "2026-11-22" },
    DET: { clincher: "e", eliminatedDate: "2026-11-29" },
  };

  async function renderLate() {
    vi.setSystemTime(Date.parse("2026-12-01T12:00:00Z"));
    const fetchMock = stubLeague(LATE, MARKS);
    render(<HomeApp />, { wrapper: queryWrapper() });
    const north = await screen.findByRole("table", { name: "NFC North" });
    return { fetchMock, north };
  }

  it("stands where the viewer does, holding back what a later week decided", async () => {
    catchUpThrough(2026, 11);
    const { north, fetchMock } = await renderLate();
    expect(
      await within(north).findByText("Clinched the division"),
    ).toBeInTheDocument();
    expect(within(north).getByText("Seed 1")).toBeInTheDocument();
    expect(within(north).queryByText("Eliminated")).not.toBeInTheDocument();
    // The registry's standings serve the marks too: asked for once.
    expect(
      fetchMock.mock.calls.filter(([url]) =>
        requestUrl(url).includes("/standings"),
      ),
    ).toHaveLength(1);
  });

  it("fades a team out by the week caught up through", async () => {
    catchUpThrough(2026, 12);
    const { north } = await renderLate();
    const out = await within(north).findByText("Eliminated");
    expect(out.closest("tr")).toHaveTextContent("Lions");
  });

  it("says nothing of it to a viewer further back", async () => {
    catchUpThrough(2026, 3);
    const { north } = await renderLate();
    expect(
      within(north).queryByText(/Seed|Clinched|Eliminated/),
    ).not.toBeInTheDocument();
  });
});

describe("HomeApp's recap notices", () => {
  /** The league, and a Patriots game played this week, its recap up. */
  const RECENT: LeagueGame[] = [
    ...GAMES,
    {
      id: "w3c",
      week: 3,
      kickoff: "2026-10-13T00:15:00Z",
      away: TEAMS.MIA,
      home: TEAMS.NE,
      score: [13, 30],
      recap: "dQw4w9WgXcQ",
    },
  ];
  const NOTICE = "Watch the Dolphins at Patriots · Week 3 recap on YouTube";

  async function renderRecent() {
    const fetchMock = stubLeague(RECENT);
    render(<HomeApp />, { wrapper: queryWrapper() });
    await screen.findByRole("table", { name: "NFC North" });
    const askedForRecaps = () =>
      fetchMock.mock.calls.filter(([url]) =>
        requestUrl(url).includes("quiet-football-recap-data"),
      );
    return { askedForRecaps };
  }

  it("asks nothing for a viewer with no favorites", async () => {
    const { askedForRecaps } = await renderRecent();
    expect(askedForRecaps()).toEqual([]);
    expect(
      screen.queryByRole("link", { name: NOTICE }),
    ).not.toBeInTheDocument();
  });

  it("announces a favorite's recap from another week, straight to YouTube, until dismissed", async () => {
    setFavorite("NE", true);
    const { askedForRecaps } = await renderRecent();
    const notice = await screen.findByRole("link", { name: NOTICE });
    expect(notice).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    // The week shown has nothing finished: the notice alone asked, once.
    expect(askedForRecaps()).toHaveLength(1);
    // The title names the game, never the result.
    expect(screen.getByRole("status")).not.toHaveTextContent(/\d+-\d+/);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(
      screen.queryByRole("link", { name: NOTICE }),
    ).not.toBeInTheDocument();
    expect(getAnnouncedRecaps()).toEqual(["w3c"]);
  });

  it("asks nothing for a favorite's recap already announced", async () => {
    setFavorite("NE", true);
    markRecapAnnounced("w3c");
    const { askedForRecaps } = await renderRecent();
    expect(askedForRecaps()).toEqual([]);
  });

  it("lets a favorite's game go four days after kickoff", async () => {
    setFavorite("NE", true);
    vi.setSystemTime(Date.parse("2026-10-17T00:16:00Z"));
    const { askedForRecaps } = await renderRecent();
    expect(askedForRecaps()).toEqual([]);
  });
});
