"use client";

import {
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { control } from "~/components/common/control";
import {
  BroadcastStrip,
  type BroadcastDelay,
} from "~/components/game/BroadcastStrip";
import { FieldView, fieldToFill } from "~/components/game/FieldView";
import { LiveDot } from "~/components/game/LiveDot";
import { PlayFeed, playTime } from "~/components/game/PlayFeed";
import { useBoxSize } from "~/hooks/useBoxSize";
import { type ReplayControls } from "~/hooks/useReplay";
import { formatDelay } from "~/lib/broadcast-delay";
import {
  currentSet,
  driveOf,
  drivesThrough,
  fieldAfterPlay,
  fieldAtPlay,
  playsInOrder,
  withDriveSpots,
  type PlayOnField,
} from "~/lib/plays";
import { type Drive, type Play as GamePlay } from "~/lib/plays.schema";
import { type SituationState } from "~/lib/score.schema";
import { type Team } from "~/lib/teams.schema";
import { cn } from "~/lib/utils";

const ACTION = cn(control({ shape: "text" }), "text-xs");

/** The leading watch action: unframed, a shade brighter than the rest. */
const PRIMARY = cn(
  control({ tone: "muted", shape: "text" }),
  "text-xs font-semibold",
);

const TRANSPORT = control({ tone: "muted", shape: "box" });

/** A transport control that is words, not a glyph. */
const TRANSPORT_WORDS = cn(
  control({ tone: "muted", shape: "box", fit: true }),
  "text-xs",
);

function Caption({
  play: onField,
  situation,
  named = null,
}: {
  play: GamePlay | null;
  situation: SituationState | null;
  /** A play to name by what happened in it, whatever is on the field. */
  named?: GamePlay | null;
}) {
  const play = named ?? onField;
  if (play) {
    const label = named
      ? named.headline
      : (play.downDistance ??
        (play.kind === "stoppage" ? play.headline : null));
    return (
      <p className="flex min-w-0 items-baseline gap-2">
        {label && (
          <span className="text-ink truncate text-sm font-semibold tabular-nums">
            {label}
          </span>
        )}
        <span className="text-ink-faint font-mono text-xs tabular-nums">
          {playTime(play)}
        </span>
      </p>
    );
  }
  if (situation) {
    return (
      <p className="flex items-center gap-2">
        {situation.downDistance && (
          <span className="text-ink text-sm font-semibold tabular-nums">
            {situation.downDistance}
          </span>
        )}
        {situation.isRedZone && (
          <span className="text-live label-eyebrow">Red zone</span>
        )}
      </p>
    );
  }
  // Placeholder keeps the controls right-aligned.
  return <span aria-hidden />;
}

/**
 * A drive back or on, a step back or on, play or pause, and speed. Paused,
 * the frame stays on the field to browse from. Caught up with a live game
 * there is no speed to choose; the same place says how far behind it is held
 * to match a broadcast, and opens what sets it. Behind a live game, or
 * paused short of its newest play, a way to the live action, or as far as
 * the broadcast has got; just jumped to it past plays that came while the
 * viewer was away, a way back to them.
 */
function Transport({
  replay,
  delay,
  onSetDelay,
  delayRef,
  onWatchLive,
}: {
  replay: ReplayControls;
  /** Seconds behind a live game; undefined when it is not one. */
  delay?: number;
  onSetDelay: () => void;
  delayRef: (element: HTMLButtonElement | null) => void;
  onWatchLive?: () => void;
}) {
  const { running, live, speed, missed, atStart, atEnd, ended } = replay;
  const again = ended && !running;
  return (
    <div className="-my-1 flex items-center gap-0.5">
      <button
        type="button"
        onClick={() => replay.skip(-1)}
        disabled={atStart}
        className={TRANSPORT}
        aria-label="Back a drive"
        title="Back a drive (⇧←)"
      >
        <SkipBack className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => replay.step(-1)}
        disabled={atStart}
        className={TRANSPORT}
        aria-label="Step back"
        title="Step back (←)"
      >
        <StepBack className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={running ? replay.pause : replay.run}
        className={TRANSPORT}
        aria-label={running ? "Pause" : again ? "Watch again" : "Play"}
        title={running ? "Pause" : again ? "Watch again" : "Play"}
      >
        {running ? (
          <Pause className="size-4" aria-hidden />
        ) : again ? (
          <RotateCcw className="size-4" aria-hidden />
        ) : (
          <Play className="size-4" aria-hidden />
        )}
      </button>
      <button
        type="button"
        onClick={() => replay.step(1)}
        disabled={atEnd}
        className={TRANSPORT}
        aria-label="Step forward"
        title="Step forward (→)"
      >
        <StepForward className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => replay.skip(1)}
        disabled={atEnd}
        className={TRANSPORT}
        aria-label="On a drive"
        title="On a drive (⇧→)"
      >
        <SkipForward className="size-4" aria-hidden />
      </button>
      {!live ? (
        <button
          type="button"
          onClick={replay.cycleSpeed}
          className={cn(TRANSPORT_WORDS, "font-mono")}
          aria-label={`Speed ${speed}×`}
          title="Change speed"
        >
          {speed}×
        </button>
      ) : (
        delay !== undefined && (
          <button
            ref={delayRef}
            type="button"
            onClick={onSetDelay}
            className={cn(TRANSPORT_WORDS, "tabular-nums")}
            aria-label={
              delay > 0
                ? `Match your broadcast, ${formatDelay(delay)} behind`
                : "Match your broadcast"
            }
            title="Match your broadcast"
          >
            <Radio className="size-4" aria-hidden />
            {delay > 0 ? (
              <span className="font-mono">−{formatDelay(delay)}</span>
            ) : (
              "Live"
            )}
          </button>
        )
      )}
      {onWatchLive && !replay.live && !replay.atEdge && (
        <button
          type="button"
          onClick={onWatchLive}
          className={TRANSPORT_WORDS}
          aria-label={delay ? "Back to your broadcast" : "Watch live"}
          title={delay ? "Back to your broadcast" : "Watch live"}
        >
          <LiveDot />
          {delay ? (
            <span className="font-mono tabular-nums">
              −{formatDelay(delay)}
            </span>
          ) : (
            "Live"
          )}
        </button>
      )}
      {missed && (
        <button
          type="button"
          onClick={() => replay.resume(missed.afterId)}
          className={TRANSPORT_WORDS}
          title="Watch the plays you missed"
        >
          Catch up
        </button>
      )}
    </div>
  );
}

/**
 * Entry points into watching, with nothing on the field. With the result
 * hidden: unwatched leads with kickoff, partway with resume. A game under
 * way can be joined at its newest play, unless the viewer is already there.
 */
function WatchActions({
  replay,
  limited,
  seen,
  onLoad,
  onWatchLive,
}: {
  replay: ReplayControls;
  limited: boolean;
  seen: string | null;
  /** The plays are not here yet; pressing asks for them and starts. */
  onLoad?: () => void;
  onWatchLive?: () => void;
}) {
  const live = onWatchLive && (
    <button type="button" onClick={onWatchLive} className={ACTION}>
      <LiveDot />
      Watch live
    </button>
  );
  if (onLoad) {
    return (
      <>
        {live}
        <button type="button" onClick={onLoad} className={PRIMARY}>
          <Play className="size-3.5" aria-hidden />
          Watch from kickoff
        </button>
      </>
    );
  }
  if (limited && seen !== null) {
    return (
      <>
        <button
          type="button"
          onClick={() => replay.resume(null)}
          className={ACTION}
        >
          <RotateCcw className="size-3.5" aria-hidden />
          From kickoff
        </button>
        {live}
        <button
          type="button"
          onClick={() => replay.resume(seen)}
          className={PRIMARY}
        >
          <Play className="size-3.5" aria-hidden />
          Resume
        </button>
      </>
    );
  }
  return (
    <>
      {live}
      <button
        type="button"
        onClick={() => replay.resume(null)}
        className={limited ? PRIMARY : ACTION}
      >
        <Play className="size-3.5" aria-hidden />
        Watch from kickoff
      </button>
    </>
  );
}

/**
 * Screen-reader announcement of the play on the field: possession and down
 * while lined up, the full play once played, and the next down once it is
 * over. Mounted throughout, so a screen reader is already listening when the
 * first play is announced.
 */
function Announcement({
  play,
  offense,
  stage,
  nextDown,
}: {
  play: GamePlay | null;
  offense: Team | null;
  stage: ReplayControls["stage"];
  nextDown: string | null;
}) {
  return (
    <p aria-live="polite" className="sr-only">
      {play === null
        ? ""
        : stage === "after"
          ? (nextDown ?? "")
          : stage === "snap"
            ? [offense && `${offense.abbreviation} ball`, play.downDistance]
                .filter(Boolean)
                .join(", ")
            : play.text}
    </p>
  );
}

/**
 * The field and play-by-play as one control: picking a play puts it on the
 * field, stepping moves it a frame at a time, and playing steps on its own.
 * Paused, the frame stays on the field to browse from.
 *
 * Past a live game's newest play, the field is the game as it now stands
 * (`edge`): the ball where it was spotted, the down and line to gain, and the
 * set through that play, until the next play is known. A finished game with
 * nothing on the field waits for a pick.
 *
 * The feed reads newest first throughout; while playing it holds back each
 * play until its result is out, and with the result hidden it stands at the
 * play on the field.
 *
 * With spoilers hidden the caller passes `seenThrough`, the viewer's place;
 * the feed shows nothing past it. A game seen to the end is no longer hidden.
 */
export function GamePlays({
  drives,
  home,
  away,
  replay,
  ongoing,
  edge = null,
  seenThrough,
  delay,
  onLoadPlays,
  onWatchLive,
  sideways = false,
  head,
}: {
  drives: Drive[];
  home: Team;
  away: Team;
  replay: ReplayControls;
  /** Live: the newest play is followed by the game as it now stands. */
  ongoing: boolean;
  /**
   * The game past the newest play, or before the first: from the
   * scoreboard, or the play's own word. Null where neither says.
   */
  edge?: SituationState | null;
  /**
   * Last play seen while the result is hidden; null before anything is
   * watched. Undefined leaves the whole game open.
   */
  seenThrough?: string | null;
  /** A live game's broadcast delay, set once caught up with it. */
  delay?: BroadcastDelay;
  /**
   * With `drives` empty because they have not been asked for: asks for
   * them and starts from kickoff when they come.
   */
  onLoadPlays?: () => void;
  /** Joins a game under way at its newest play, and follows it. */
  onWatchLive?: () => void;
  /**
   * A phone on its side: the field and its controls beside the feed, filling
   * the height the parent gives them.
   */
  sideways?: boolean;
  /** Sideways, what heads the field's column: the label and the score. */
  head?: ReactNode;
}) {
  const { play, running, stage, revealedId } = replay;
  const fieldBox = useRef<HTMLDivElement>(null);
  const box = useBoxSize(fieldBox, sideways);
  const fill = sideways && box ? fieldToFill(box.width, box.height) : null;
  // Matching a broadcast: the strip has the transport's place while it is
  // set, and only then. Another game's is not this one's.
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [pointed, setPointed] = useState<GamePlay | null>(null);
  const matching =
    delay !== undefined && delay.gameId === matchingId ? delay : null;
  const refocus = useRef(false);
  const delayRef = useCallback((element: HTMLButtonElement | null) => {
    if (element && refocus.current) element.focus();
    if (element) refocus.current = false;
  }, []);
  const limited = seenThrough !== undefined;
  const seen = seenThrough ?? null;
  // With nothing on the field, it rests where the viewer left off.
  const resting =
    play === null && limited && seen !== null
      ? (playsInOrder(drives).find(({ id }) => id === seen) ?? null)
      : null;
  const onField = play ?? resting;
  const newestId = drives.at(-1)?.plays.at(-1)?.id ?? null;
  // Past the newest play, the field is the game as it stands; before the
  // first, too.
  const atEdge =
    ongoing &&
    (play
      ? stage === "after"
      : onField
        ? onField.id === newestId
        : newestId === null);
  const nextField = edge?.downDistance ? edge.field : null;
  const offenseSide = driveOf(drives, play?.id ?? null)?.offense;
  const offense =
    offenseSide === "home" ? home : offenseSide === "away" ? away : null;

  const shown: PlayOnField = onField
    ? atEdge
      ? fieldAfterPlay(drives, onField.id, nextField)
      : fieldAtPlay(drives, onField.id, play ? stage : "result")
    : atEdge && edge?.field
      ? {
          field: withDriveSpots(edge.field, drives),
          set: currentSet(edge.field, drives),
          kick: null,
          scoredBy: null,
          waiting: false,
        }
      : { field: null, set: [], kick: null, scoredBy: null, waiting: false };
  // A kick stands for the play on its own; the snaps before it fade back.
  const shownPlayId = shown.kick?.id ?? shown.set.at(-1)?.id ?? null;

  // Running, the feed shows what has played out. With the result hidden it
  // stands at the play on the field, so stepping back takes it back too, or
  // at the place with nothing on the field. Shown, a paused feed is whole.
  const feedThrough =
    running || (limited && play !== null)
      ? revealedId
      : limited
        ? seen
        : undefined;

  const onSelect = (playId: string) => {
    if (!running && playId === play?.id) replay.clear();
    else replay.select(playId);
  };

  const field = (
    <FieldView
      home={home}
      away={away}
      field={shown.field}
      set={shown.set}
      kick={shown.kick}
      scoredBy={shown.scoredBy}
      focusId={
        onField && !atEdge && !(play && stage === "snap") ? shownPlayId : null
      }
      drawFocus={stage === "result" && play !== null && shownPlayId === play.id}
      linedUp={shown.waiting}
      height={fill?.height}
    />
  );

  // A phone gets the caption over the controls, every play alike, so they
  // never jump rows as the caption's length changes; sideways, a narrow
  // column does.
  const controls = (
    <>
      <Announcement
        play={play}
        offense={offense}
        stage={stage}
        nextDown={edge?.downDistance ?? null}
      />
      <div
        className={cn(
          "flex min-h-7 flex-col gap-y-1",
          sideways
            ? "@md:flex-row @md:items-center @md:justify-between @md:gap-x-3"
            : "sm:flex-row sm:items-center sm:justify-between sm:gap-x-3",
        )}
      >
        <div
          className={cn(
            "min-w-0",
            matching && (sideways ? "@md:w-40" : "sm:w-44"),
            matching && "shrink-0",
          )}
        >
          <Caption
            play={atEdge && edge?.downDistance ? null : onField}
            situation={atEdge ? edge : null}
            named={matching ? (pointed ?? onField) : null}
          />
        </div>
        <div
          className={cn(
            "flex items-center gap-4",
            matching
              ? "min-w-0 self-stretch"
              : cn("self-end", sideways ? "@md:self-auto" : "sm:self-auto"),
            matching && (sideways ? "@md:flex-1" : "sm:flex-1"),
          )}
        >
          {matching ? (
            <BroadcastStrip
              delay={matching}
              onPoint={setPointed}
              onDone={(held) => {
                refocus.current = held;
                setMatchingId(null);
                setPointed(null);
              }}
            />
          ) : play !== null || running ? (
            <Transport
              replay={replay}
              delay={delay?.seconds}
              onSetDelay={() => setMatchingId(delay?.gameId ?? null)}
              delayRef={delayRef}
              onWatchLive={onWatchLive}
            />
          ) : (
            <WatchActions
              replay={replay}
              limited={limited}
              seen={seen}
              onLoad={onLoadPlays}
              // At the newest play already, Resume is watching live.
              onWatchLive={resting?.id === newestId ? undefined : onWatchLive}
            />
          )}
        </div>
      </div>
    </>
  );

  const feedDrives =
    feedThrough === undefined
      ? drives
      : feedThrough === null
        ? []
        : drivesThrough(drives, feedThrough);
  const feed = (
    <PlayFeed
      drives={feedDrives}
      home={home}
      away={away}
      ongoing={ongoing}
      selectedId={play ? revealedId : (resting?.id ?? null)}
      onSelect={onSelect}
      bounded={sideways}
    />
  );

  if (sideways) {
    // The score heads the field's column, so it reads with the field and
    // not the feed, which runs the height beside them. The field fills what
    // the column leaves it; with nothing in the feed, it has the width. The
    // controls' hit areas hang past their row, so the column keeps room
    // beneath them rather than scroll the panel.
    return (
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="@container flex min-w-0 flex-1 flex-col gap-2 pb-1">
          {head}
          <div
            ref={fieldBox}
            className="flex min-h-0 flex-1 items-center justify-center overflow-hidden"
          >
            <div
              className="w-full"
              style={fill ? { width: fill.width } : undefined}
            >
              {field}
            </div>
          </div>
          {controls}
        </div>
        {feedDrives.length > 0 && (
          <div className="border-edge flex w-2/5 max-w-80 shrink-0 flex-col border-l pl-3">
            {feed}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Below md the page scrolls, not the feed: the field and its
          controls stay put so a replay can be followed from anywhere in it. */}
      <div className="bg-surface mt-4 space-y-2 max-md:sticky max-md:top-[env(safe-area-inset-top)] max-md:z-10 max-md:-mx-2 max-md:px-2 max-md:pb-2">
        {field}
        {controls}
      </div>
      {feed}
    </>
  );
}
