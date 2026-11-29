"use client";

import { X } from "lucide-react";
import { control } from "~/components/common/control";
import { YouTubeMark } from "~/components/recap/RecapLink";
import { useBroadcastClock, useBroadcastDelay } from "~/hooks/useBroadcast";
import { broadcastPhase } from "~/lib/broadcast-delay";
import { markRecapAnnounced } from "~/lib/recap-announced";
import { recapNoticeTitle } from "~/lib/recap-notices";
import {
  findRecap,
  youtubeWatchUrl,
  type Recap,
  type RecapsFile,
} from "~/lib/recaps";
import { cn } from "~/lib/utils";
import { type WeekGame } from "~/lib/week";

/**
 * Beneath the header, over the page: a favorite's recap, once the dataset
 * has linked it, one at a time, oldest first. It links straight to the
 * video and stays until it is followed or closed; either way, or the recap
 * opened from anywhere, it is not shown again. Positioned by the header,
 * which it hangs from, so it moves nothing on the page. The region is
 * always there, so a screen reader hears a notice as it arrives.
 */
export function RecapNotice({
  games,
  recaps,
  totalWeeks,
}: {
  /** The games that may be announced (`useRecapNoticeGames`). */
  games: readonly WeekGame[];
  recaps: RecapsFile;
  totalWeeks: number;
}) {
  const due = games.flatMap((game) => {
    const recap = findRecap(recaps, game.gameId);
    return recap ? [{ game, recap }] : [];
  })[0];
  return (
    <div
      role="status"
      className="absolute inset-x-0 top-full z-10 mt-3 sm:left-auto"
    >
      {due && (
        <Notice
          key={due.game.gameId}
          game={due.game}
          recap={due.recap}
          totalWeeks={totalWeeks}
        />
      )}
    </div>
  );
}

function Notice({
  game,
  recap,
  totalWeeks,
}: {
  game: WeekGame;
  recap: Recap;
  totalWeeks: number;
}) {
  // A game held back to match a broadcast is not over until it ends there.
  const broadcastClock = useBroadcastClock(
    game.gameId,
    useBroadcastDelay(game.gameId),
  );
  if (broadcastPhase("final", broadcastClock) === "live") return null;

  const title = recapNoticeTitle(game, totalWeeks);
  const announce = () => markRecapAnnounced(game.gameId);
  return (
    <div className="border-edge bg-surface-raised flex items-center gap-3 rounded-md border px-3 py-2.5 shadow-lg sm:w-80">
      <a
        href={youtubeWatchUrl(recap.youtubeId)}
        target="_blank"
        rel="noreferrer noopener"
        onClick={announce}
        aria-label={`Watch the ${title} recap on YouTube`}
        className={cn(
          control({ tone: "muted", shape: "text" }),
          "min-w-0 flex-1",
        )}
      >
        <YouTubeMark px={20} className="size-5" />
        <span className="ml-1.5 flex min-w-0 flex-col">
          <span className="label-eyebrow">New recap</span>
          <span className="truncate text-sm">{title}</span>
        </span>
      </a>
      <button
        type="button"
        onClick={announce}
        aria-label="Dismiss"
        className={control({ shape: "glyph" })}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
