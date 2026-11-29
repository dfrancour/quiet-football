"use client";

import { type ReactNode } from "react";
import { Redacted } from "~/components/common/Redacted";
import { SiteHeader } from "~/components/layout/SiteHeader";
import { FavoriteStar } from "~/components/team/FavoriteStar";
import { FeedLink } from "~/components/team/FeedLink";
import { TeamLogo } from "~/components/team/TeamLogo";
import { formatRecord, type TeamRecord } from "~/lib/schedule";
import { type PartialWeek } from "~/hooks/useSpoilers";
import { type Team } from "~/lib/teams.schema";

interface AppHeaderProps {
  team: Team;
  /** Through the viewer's week; null while nothing is. */
  record: TeamRecord | null;
  through: number;
  showAll: boolean;
  onShowAll: (on: boolean) => void;
  settledThrough: number;
  currentWeek: number;
  totalWeeks: number;
  /** The week in progress, if the strip is to offer it. */
  partial: PartialWeek | null;
  onCatchUp: (week: number) => void;
  /** Hung beneath the bar, over the page. */
  notice?: ReactNode;
}

/** The site bar with the team's mark, name, record, favorite star and feed. */
export function AppHeader({
  team,
  record,
  through,
  showAll,
  onShowAll,
  settledThrough,
  currentWeek,
  totalWeeks,
  partial,
  onCatchUp,
  notice,
}: AppHeaderProps) {
  return (
    <SiteHeader
      through={through}
      showAll={showAll}
      onShowAll={onShowAll}
      settledThrough={settledThrough}
      currentWeek={currentWeek}
      totalWeeks={totalWeeks}
      partial={partial}
      onCatchUp={onCatchUp}
      about={false}
      notice={notice}
    >
      <span className="flex min-w-0 items-center gap-3">
        <TeamLogo team={team} size="md" />
        <h1 className="text-ink truncate text-lg font-semibold tracking-tight">
          {team.displayName}
        </h1>
        <span className="text-ink-muted shrink-0 font-mono text-sm tabular-nums">
          <span className="sr-only">Record </span>
          {record ? formatRecord(record) : <Redacted chars={3} />}
        </span>
        {/* Spaced as the league page's feeds and About controls are. */}
        <span className="flex shrink-0 items-center gap-1">
          <FavoriteStar abbreviation={team.abbreviation} />
          <FeedLink abbreviation={team.abbreviation} />
        </span>
      </span>
    </SiteHeader>
  );
}
