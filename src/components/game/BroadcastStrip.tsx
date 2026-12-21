"use client";

import { Check, StepForward } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { control } from "~/components/common/control";
import { LiveDot } from "~/components/game/LiveDot";
import { playTime } from "~/components/game/PlayFeed";
import { useBoxSize } from "~/hooks/useBoxSize";
import { useDismiss } from "~/hooks/useDismiss";
import { formatDelay } from "~/lib/broadcast-delay";
import { type Play, type PlayOutcome } from "~/lib/plays.schema";
import { cn } from "~/lib/utils";

/** How far a live game is held back to match a broadcast, and what sets it. */
export interface BroadcastDelay {
  gameId: string;
  /** 0 is live. */
  seconds: number;
  /** Every play there is, oldest first. */
  plays: Play[];
  /** How many of them the viewer has seen; the strip draws no others. */
  seen: number;
  /** The last play the broadcast has reached. */
  edgeId: string | null;
  /** The broadcast is calling this play now. */
  onMatch: (playId: string) => void;
  /** It is a play further on than the site; does nothing if none is held. */
  onNext: () => void;
  /** No delay: every play as it comes. */
  onLive: () => void;
  /** Puts a play on the field to compare, without matching it. */
  onPreview: (playId: string) => void;
  /** Back to where the broadcast is. */
  onRejoin: () => void;
}

/** A cell is a fingertip wide, near enough, and never less. */
const CELL_PX = 38;
/** What is held back takes this much, however much it is. */
const HELD_PX = 24;
/** Before the strip is measured. */
const CELLS = 8;

const OUTCOMES: Record<PlayOutcome, string> = {
  touchdown: "TD",
  fieldGoal: "FG",
  noGood: "FG",
  safety: "SAF",
  punt: "Punt",
  interception: "INT",
  fumble: "FUM",
};
const DOWNS = ["", "1st", "2nd", "3rd", "4th"];

/** What a broadcast would call it: how it ended, or the down. */
function cellLabel(play: Play): string {
  if (play.outcome) return OUTCOMES[play.outcome];
  if (play.action === "kickoff") return "KO";
  return DOWNS[play.down ?? 0] || "·";
}

/**
 * The last few plays as the spoiler strip draws weeks: seen by the viewer's
 * broadcast is solid, past it hatched. Tapping the play the broadcast is
 * calling matches it. Held, a play is on the field to compare and is matched
 * as it is let go, so it can be held until it is heard.
 *
 * What is held back is a hatch of one width, whatever is in it, and takes no
 * taps, so a near miss gives nothing away. A step on takes one play from it,
 * for a broadcast that has got ahead.
 */
export function BroadcastStrip({
  delay,
  onPoint,
  onDone,
}: {
  delay: BroadcastDelay;
  /** The play pointed at, for the caption to name. */
  onPoint: (play: Play | null) => void;
  /** `refocus` when the strip held the keyboard's focus. */
  onDone: (refocus: boolean) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const box = useBoxSize(trackRef);
  const [heldId, setHeldId] = useState<string | null>(null);
  /** The press began on the marker, so letting go where it was is no match. */
  const markerFrom = useRef<string | null>(null);
  const { edgeId, seconds } = delay;
  // Matched further back, what was on the strip stays, to go forward to.
  const [furthest, setFurthest] = useState(delay.seen);
  if (delay.seen > furthest) setFurthest(delay.seen);
  const seen = delay.plays.slice(0, Math.max(furthest, delay.seen));

  const room = box
    ? Math.max(3, Math.floor((box.width - HELD_PX) / CELL_PX))
    : CELLS;
  const snaps = seen.filter((play) => play.kind !== "stoppage");
  const indexOf = (playId: string | null) =>
    seen.findIndex((play) => play.id === playId);
  // The newest that fit, or further back if the broadcast is: its play is
  // always on the strip, with the one before it.
  const edge = indexOf(edgeId);
  const edgeSnap = snaps.findLastIndex((play) => seen.indexOf(play) <= edge);
  const from = Math.max(0, Math.min(snaps.length - room, edgeSnap - 1));
  const cells = snaps.slice(from, from + room);
  // The edge may be a timeout: the last cell up to it.
  const at = heldId === null ? edge : indexOf(heldId);
  const reached = cells.findLast((play) => seen.indexOf(play) <= at) ?? null;

  useDismiss(rootRef, true, () =>
    onDone(rootRef.current?.contains(document.activeElement) ?? false),
  );
  const buttons = () => [
    ...(trackRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
  ];
  // Opened, the keyboard starts from where the broadcast is.
  useEffect(() => {
    trackRef.current
      ?.querySelector<HTMLButtonElement>("[aria-pressed=true]")
      ?.focus();
  }, []);

  const point = (playId: string | null) =>
    onPoint(cells.find((play) => play.id === playId) ?? null);
  /** The cell under the finger, or the nearest once it is dragging. */
  const cellAt = (x: number, nearest: boolean): string | null => {
    const boxes = buttons().map((button) => ({
      id: button.dataset.cell ?? null,
      box: button.getBoundingClientRect(),
    }));
    const over = boxes.find(
      ({ box: { left, right } }) => x >= left && x < right,
    );
    if (over || !nearest) return over?.id ?? null;
    return (
      (boxes.find(({ box: { left } }) => x < left) ?? boxes.at(-1))?.id ?? null
    );
  };
  const hold = (playId: string | null) => {
    if (playId === null || playId === heldId) return;
    setHeldId(playId);
    point(playId);
    delay.onPreview(playId);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // The marker is taken hold of as the play it stands after.
    const marker = (event.target as HTMLElement).dataset.marker !== undefined;
    const playId = marker
      ? (reached?.id ?? null)
      : cellAt(event.clientX, false);
    if (playId === null) return;
    markerFrom.current = marker ? playId : null;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold(playId);
  };
  const letGo = (matched: string | null) => {
    if (heldId === null) return;
    setHeldId(null);
    onPoint(null);
    if (matched === null || matched === markerFrom.current) delay.onRejoin();
    else delay.onMatch(matched);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = buttons();
    const from = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (to === undefined || from === -1) return;
    event.preventDefault();
    const next = all[Math.min(all.length - 1, Math.max(0, to))];
    next?.focus();
    point(next?.dataset.cell ?? null);
  };

  return (
    <div
      ref={rootRef}
      className="-my-1 flex h-9 min-w-0 flex-1 items-center gap-0.5"
    >
      <div
        ref={trackRef}
        role="group"
        aria-label="The play your broadcast is calling"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={(event) => {
          if (heldId !== null) hold(cellAt(event.clientX, true));
        }}
        onPointerUp={() => letGo(heldId)}
        // A scroll begun on the strip, or a call: nothing was chosen.
        onPointerCancel={() => letGo(null)}
        onPointerLeave={() => heldId === null && onPoint(null)}
        className="relative flex h-9 min-w-0 flex-1 touch-pan-y items-center justify-end gap-px select-none"
      >
        <span
          aria-hidden
          className="bg-surface-sunken absolute inset-x-0 inset-y-1 rounded-sm"
        />
        {cells.map((play) => {
          const covered = seen.indexOf(play) > at;
          const current = play === reached;
          return (
            <span key={play.id} className="contents">
              <button
                type="button"
                data-cell={play.id}
                aria-pressed={current}
                aria-label={[play.downDistance, play.headline, playTime(play)]
                  .filter(Boolean)
                  .join(", ")}
                // A press is the strip's to follow; this is the keyboard's.
                onClick={(event) => {
                  if (event.detail !== 0) return;
                  delay.onMatch(play.id);
                  onPoint(null);
                }}
                onPointerEnter={() => heldId === null && point(play.id)}
                className={cn(
                  "text-micro group relative flex h-9 max-w-14 min-w-0 flex-1 items-center justify-center font-mono tabular-nums",
                  covered || !play.scoring
                    ? current
                      ? "text-ink"
                      : "text-ink-muted hover:text-ink"
                    : "text-gold",
                  current && "font-semibold",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 inset-y-1 transition-colors duration-150 motion-reduce:transition-none",
                    covered ? "hatched" : "bg-accent-dim",
                  )}
                />
                <span className="relative">{cellLabel(play)}</span>
              </button>
              {current && (
                <span
                  data-marker
                  aria-hidden
                  className="bg-ink ring-surface relative z-10 -mx-0.5 h-9 w-1 shrink-0 rounded-full ring-2"
                />
              )}
            </span>
          );
        })}
        {seconds > 0 && (
          <span aria-hidden className="relative h-9 w-6 shrink-0">
            <span className="hatched absolute inset-x-0 inset-y-1 rounded-r-sm" />
          </span>
        )}
      </div>
      {/* Always here, so nothing comes under a finger as it matches a play. */}
      <button
        type="button"
        disabled={seconds === 0}
        onClick={() => {
          delay.onLive();
          onDone(true);
        }}
        className={cn(
          control({ tone: "muted", shape: "box", fit: true }),
          "ml-1 text-xs",
        )}
        aria-label="Live, with no delay"
        title="Live, with no delay"
      >
        <LiveDot />
        Live
      </button>
      <button
        type="button"
        disabled={seconds === 0}
        onClick={delay.onNext}
        className={control({ tone: "muted", shape: "box" })}
        aria-label="Next play"
        title="Next play"
      >
        <StepForward className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => onDone(true)}
        className={cn(
          control({ tone: "accent", shape: "box", fit: true }),
          "ml-1 min-w-9 font-mono text-xs tabular-nums",
        )}
        aria-label={
          seconds > 0 ? `Done, ${formatDelay(seconds)} behind` : "Done"
        }
        title="Done"
      >
        <Check className="size-4" aria-hidden />
        <span className="max-sm:hidden">−{formatDelay(seconds)}</span>
      </button>
    </div>
  );
}
