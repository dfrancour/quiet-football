"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { subscribeToNothing } from "~/hooks/useBrowserValue";
import { getClockSnapshot, subscribeToClock, watchTime } from "~/lib/clock";
import { playAvailableAt } from "~/lib/play-arrivals";
import { playsInOrder } from "~/lib/plays";
import { type Drive, type Play } from "~/lib/plays.schema";
import {
  IDLE_REPLAY,
  REPLAY_SPEEDS,
  frameIndex,
  isLive,
  replayFrames,
  replayPosition,
  skipIndex,
  type Missed,
  type Replay,
  type ReplayAt,
  type ReplayStage,
} from "~/lib/replay";

/** A running replay's clock resolution; 1s would eat the pause at 5×. */
const REPLAY_TICK_MS = 100;

const subscribeToReplayClock = (listener: () => void) =>
  subscribeToClock(listener, REPLAY_TICK_MS);

const isResult = (frame: ReplayAt) => frame.stage === "result";

export interface ReplayControls {
  /** The play on the field; null follows the game, or rests at the place. */
  play: Play | null;
  stage: ReplayStage;
  /**
   * The last play whose result is shown: the previous play while a snap is
   * lined up, null before kickoff's result.
   */
  revealedId: string | null;
  /** Past a live game's newest play: the game as it now stands. */
  atEdge: boolean;
  /** Advancing on its own; false once a finished game's last play is reached. */
  running: boolean;
  /** Caught up with a game under way, taking each play as it comes. */
  live: boolean;
  speed: Replay["speed"];
  /** Just jumped past plays that came while the viewer was away. */
  missed: Missed | null;
  atStart: boolean;
  atEnd: boolean;
  /** Played through, with nothing more to come: playing starts it over. */
  ended: boolean;
  /** Puts a play's result on the field; a running replay stops on it. */
  select: (playId: string) => void;
  /** Takes the play off the field, or back to following if that is the default. */
  clear: () => void;
  /**
   * Plays on from the frame on the field, or else from the place, or from
   * kickoff. A finished game played through starts over.
   */
  run: () => void;
  /** Plays on from the play after this one, or from kickoff. */
  resume: (afterId: string | null) => void;
  /** Plays the latest play, then each new one as it comes. */
  follow: () => void;
  /** Plays on from this play's result, drawn afresh: known now or in a moment. */
  join: (playId: string) => void;
  /**
   * Starts on drives just loaded, before a render has them: from kickoff,
   * or `atEnd`, following from the latest play.
   */
  start: (loaded: Drive[], atEnd: boolean) => void;
  /** Leaves the frame on the field. */
  pause: () => void;
  /** A snap lined up, then its result. */
  step: (delta: number) => void;
  /** To the end of the drive, or back to where it began. */
  skip: (delta: 1 | -1) => void;
  cycleSpeed: () => void;
}

export interface ReplayOptions {
  /**
   * More plays may come: a replay caught up with the game keeps running, and
   * its frames end past the newest play, where it waits for the next.
   */
  ongoing: boolean;
  /**
   * The result may be shown, so nothing is lost by jumping to the newest
   * play over a backlog that landed while the viewer was away.
   */
  shown: boolean;
  /**
   * Starts it following the game rather than idle: a replay that began
   * before the first play and has long since caught up.
   */
  follows: boolean;
  /**
   * The viewer's place when the result is hidden: with nothing on the field,
   * a replay and the arrow keys start from it.
   */
  placeId: string | null;
  /** Holds each arriving play back this long, to match a broadcast. */
  delayMs: number;
}

/**
 * Which play the field and feed show, and the replay that steps through
 * them: running, or paused on a frame.
 *
 * State carries its game id, so another game starts fresh without an effect.
 * A running replay keeps the viewer's own time (`watchTime`), so it stands
 * still while the page is hidden or the machine asleep.
 */
export function useReplay(
  gameId: string | null,
  drives: Drive[] | null,
  { ongoing, shown, follows, placeId, delayMs }: ReplayOptions,
): ReplayControls {
  const [state, setState] = useState<
    Replay & { gameId: string | null; shown: boolean }
  >({
    ...IDLE_REPLAY,
    gameId: null,
    shown,
  });
  // Covered again, a running replay lets go: where it had got to with the
  // result shown is not where the viewer's place is. A play they stopped on
  // stays.
  if (state.shown !== shown) {
    setState({
      ...state,
      shown,
      ...(!shown && state.running ? { frame: null, running: null } : {}),
    });
  }

  const plays = useMemo(() => playsInOrder(drives ?? []), [drives]);
  const arrivedAt = (playId: string) =>
    watchTime(playAvailableAt(playId, delayMs));
  const frames = useMemo(() => replayFrames(plays, ongoing), [plays, ongoing]);
  const first = frames[0];
  const idle: Partial<Replay> =
    follows && first
      ? {
          frame: null,
          running: { from: first, since: Number.NEGATIVE_INFINITY },
        }
      : { frame: null, running: null };
  const replay: Replay =
    state.gameId === gameId ? state : { ...IDLE_REPLAY, ...idle };
  // While running, the frame is read off the clock, but only a change of
  // frame re-renders: the snapshot is the frame's index, not the time. A
  // finished game's replay stops at its last frame, and lets the clock go.
  const clocked: Replay = replay.running
    ? {
        ...replay,
        running: {
          ...replay.running,
          since: watchTime(replay.running.since),
        },
      }
    : replay;
  const position = () => {
    const now = getClockSnapshot();
    return replayPosition(
      clocked,
      frames,
      now === null ? null : watchTime(now),
      arrivedAt,
      shown,
    );
  };
  const clockIndex = () => frameIndex(frames, position().frame);
  const ticking =
    replay.running !== null && (ongoing || clockIndex() < frames.length - 1);
  const runningIndex = useSyncExternalStore(
    ticking ? subscribeToReplayClock : subscribeToNothing,
    clockIndex,
    () => -1,
  );
  const frame: ReplayAt | null = replay.running
    ? (frames[runningIndex] ?? replay.running.from)
    : replay.frame;
  const index = frameIndex(frames, frame);
  // With nothing on the field, stepping starts from the place: after it, at
  // a live game's newest play.
  const origin =
    index !== -1
      ? index
      : frames.findLastIndex(
          (candidate) =>
            candidate.playId === placeId && candidate.stage !== "snap",
        );
  const playIndex = plays.findIndex((play) => play.id === frame?.playId);
  const play = plays[playIndex] ?? null;
  const stage = frame?.stage ?? "result";
  const atEnd = origin === frames.length - 1;
  const ended = atEnd && !ongoing;
  const revealedId =
    stage === "snap" ? (plays[playIndex - 1]?.id ?? null) : (play?.id ?? null);
  const running = replay.running !== null && (ongoing || !atEnd);

  const update = (next: Partial<Replay>) =>
    setState({ ...replay, ...next, gameId, shown });
  const from = (start: ReplayAt | undefined): Partial<Replay> =>
    start === undefined
      ? { frame: null, running: null }
      : { frame: start, running: { from: start, since: Date.now() } };
  const newest = frames.findLast(isResult);
  const after = (playId: string | null) => {
    const at =
      playId === null
        ? -1
        : frames.findIndex(
            (candidate) =>
              candidate.playId === playId && candidate.stage === "result",
          );
    return frames[at + 1] ?? frames.at(-1);
  };

  // A running replay runs on from the frame moved to; paused, it stays.
  const moveTo = (target: ReplayAt | undefined) => {
    if (target === undefined) return;
    update(running ? from(target) : { frame: target, running: null });
  };
  const step = (delta: number) => {
    moveTo(frames[Math.min(frames.length - 1, Math.max(0, origin + delta))]);
  };
  // Where a drive back or on lands, read in render so the callback is plain.
  const skipTo = {
    back: frames[skipIndex(frames, drives ?? [], origin, -1)],
    on: frames[skipIndex(frames, drives ?? [], origin, 1)],
  };
  const skip = (delta: 1 | -1) => {
    moveTo(delta === 1 ? skipTo.on : skipTo.back);
  };

  const controls: ReplayControls = {
    play,
    stage,
    revealedId,
    atEdge: frames[origin]?.stage === "after",
    running,
    live: running && ongoing && isLive(clocked, frames, index, arrivedAt),
    speed: replay.speed,
    missed: position().missed,
    atStart: origin <= 0,
    atEnd,
    ended,
    select: (id) =>
      update({ frame: { playId: id, stage: "result" }, running: null }),
    clear: () =>
      update(
        follows && ongoing
          ? from(frames.at(-1))
          : { frame: null, running: null },
      ),
    run: () =>
      update(
        from(
          ended
            ? frames[0]
            : (frame ?? (placeId === null ? frames[0] : after(placeId))),
        ),
      ),
    resume: (afterId) => update(from(after(afterId))),
    follow: () => update(from(newest)),
    join: (playId) => update(from({ playId, stage: "result" })),
    start: (loaded, atEnd) => {
      const loadedFrames = replayFrames(playsInOrder(loaded), ongoing);
      update(from(atEnd ? loadedFrames.findLast(isResult) : loadedFrames[0]));
    },
    pause: () => update({ frame, running: null }),
    step,
    skip,
    cycleSpeed: () => {
      const speed =
        REPLAY_SPEEDS[
          (REPLAY_SPEEDS.indexOf(replay.speed) + 1) % REPLAY_SPEEDS.length
        ] ?? 1;
      // Restart the stage from here so the faster pace does not skip ahead.
      setState({
        ...replay,
        ...(running && frame !== null ? from(frame) : {}),
        speed,
        gameId,
        shown,
      });
    },
  };

  // Arrow keys step as the buttons do, and with shift skip a drive, once
  // something is on the field or there is a place to step from. Other
  // chords, and keys a control already took (the spoiler strip's weeks), are
  // left alone.
  const hasPlay = origin !== -1;
  const onArrow = useEffectEvent((delta: 1 | -1, drive: boolean) =>
    drive ? skip(delta) : step(delta),
  );
  useEffect(() => {
    if (!hasPlay) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const delta =
        event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (delta === 0) return;
      event.preventDefault();
      onArrow(delta, event.shiftKey);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasPlay]);

  return controls;
}
