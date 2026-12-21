import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StandingsTables } from "~/components/standings/StandingsTables";
import { type StandingsView } from "~/lib/playoff-race";
import { TEAMS } from "~/lib/test-utils/fixtures";

const standings: StandingsView[] = [
  {
    conference: "NFC",
    divisions: [
      {
        division: "North",
        rows: [
          {
            team: TEAMS.MIN,
            record: { wins: 5, losses: 0, ties: 0 },
            seed: 5,
            clinchedDivision: true,
            eliminated: false,
          },
          {
            team: TEAMS.CHI,
            record: { wins: 3, losses: 2, ties: 0 },
            seed: null,
            clinchedDivision: false,
            eliminated: true,
          },
        ],
      },
    ],
  },
];

function renderStandings(
  showSpoilers: boolean,
  props: Partial<React.ComponentProps<typeof StandingsTables>> = {},
) {
  render(
    <StandingsTables
      standings={standings}
      showSpoilers={showSpoilers}
      {...props}
    />,
  );
  return screen.getByRole("table", { name: "NFC North" });
}

function teamOrder(table: HTMLElement) {
  return within(table)
    .getAllByRole("rowheader")
    .map((cell) => cell.querySelector("a")?.getAttribute("href"));
}

describe("StandingsTables", () => {
  it("shows each team's line in standings order", () => {
    const table = renderStandings(true);
    expect(teamOrder(table)).toEqual(["/team/MIN", "/team/CHI"]);
    expect(within(table).getByText("5-0")).toBeInTheDocument();
    expect(within(table).getByText("3-2")).toBeInTheDocument();
  });

  it("marks the playoff race: seeds, a division won, and who is out", () => {
    const table = renderStandings(true);
    const [min, chi] = within(table).getAllByRole("row");
    expect(within(min!).getByText("Seed 5, wild card")).toBeInTheDocument();
    expect(within(min!).getByText("Clinched the division")).toBeInTheDocument();
    expect(within(min!).queryByText("Eliminated")).not.toBeInTheDocument();
    expect(within(chi!).queryByText(/Seed/)).not.toBeInTheDocument();
    expect(within(chi!).getByText("Eliminated")).toBeInTheDocument();
    expect(within(chi!).getByRole("link")).toHaveClass("text-ink-faint");
  });

  it("keeps an eliminated favorite readable on its tint", () => {
    const table = renderStandings(true, {
      favorites: new Set([TEAMS.CHI.teamId]),
    });
    const [, chi] = within(table).getAllByRole("row");
    expect(within(chi!).getByRole("link")).toHaveClass("text-ink-muted");
  });

  it("masks every figure and the order while spoilers are hidden", () => {
    const table = renderStandings(false);
    // Alphabetical, so the order does not give the table away either.
    expect(teamOrder(table)).toEqual(["/team/CHI", "/team/MIN"]);
    expect(
      within(table).queryByText(/Seed|Clinched|Eliminated/),
    ).not.toBeInTheDocument();
    for (const link of within(table).getAllByRole("link")) {
      expect(link).toHaveClass("text-ink");
    }
    expect(within(table).queryByText("5-0")).not.toBeInTheDocument();
    expect(within(table).getAllByRole("img", { name: "Hidden" })).toHaveLength(
      2,
    );
  });

  it("lists a hidden division by the names it shows", () => {
    const line = (team: (typeof TEAMS)[keyof typeof TEAMS]) => ({
      team,
      record: { wins: 0, losses: 0, ties: 0 },
      seed: null,
      clinchedDivision: false,
      eliminated: false,
    });
    render(
      <StandingsTables
        standings={[
          {
            conference: "NFC",
            divisions: [
              { division: "East", rows: [line(TEAMS.NYG), line(TEAMS.WSH)] },
            ],
          },
        ]}
        showSpoilers={false}
      />,
    );
    // Commanders before Giants, though New York comes before Washington.
    expect(teamOrder(screen.getByRole("table", { name: "NFC East" }))).toEqual([
      "/team/WSH",
      "/team/NYG",
    ]);
  });

  it("points at a team, and lights up a team pointed at elsewhere", () => {
    const onPoint = vi.fn();
    const table = renderStandings(true, {
      onPoint,
      highlighted: new Set([TEAMS.CHI.teamId]),
      favorites: new Set([TEAMS.MIN.teamId, TEAMS.CHI.teamId]),
    });
    const [min, chi] = within(table).getAllByRole("row");
    // Pointed at, a favorite lights up as any team does.
    expect(chi).toHaveClass("bg-surface-raised");
    expect(chi).not.toHaveClass("team-tint");
    expect(min).toHaveClass("team-tint");
    fireEvent.mouseEnter(min!);
    expect(onPoint).toHaveBeenLastCalledWith([TEAMS.MIN.teamId]);
  });
});
