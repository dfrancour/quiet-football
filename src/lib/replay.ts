import { type Drive, type Play } from "~/lib/plays.schema";
import { replayTiming } from "~/lib/replay-timing";

/**
 * A snap has two stages, lined up then result; anything else, a result. A
 * live game's newest play has a third, `after`: the game as it now stands,
 * until the next play is known.
 */
export type ReplayStage = "snap" | "result" | "after";

export interface ReplayAt {
  playId: string;
  stage: ReplayStage;
}

export interface ReplayFrame extends ReplayAt {
  /** Zero for a lined-up snap, and after. */
  drawMs: number;
  /** A timeout or end of a period, which nobody is behind for missing. */
  stoppage: boolean;
}

/** Speed divides the rest, never the draw time, so a play draws in full. */
export function frameMs(frame: ReplayFrame, speed: ReplaySpeed): number {
  const { lineUpMs, holdMs } = replayTiming();
  return frame.stage === "snap"
    ? lineUpMs / speed
    : frame.drawMs + holdMs / speed;
}

/** A punt or kickoff draws twice (flight, then return); a stoppage none. */
function drawMsOf(play: Play): number {
  if (play.kind === "stoppage") return 0;
  const { drawMs } = replayTiming();
  return play.action === "punt" || play.action === "kickoff"
    ? 2 * drawMs
    : drawMs;
}

export const REPLAY_SPEEDS = [1, 2, 3, 5] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/**
 * A running replay stores where and when it started rather than its current
 * frame, so the shared clock advances it and no timer writes state.
 */
export interface Replay {
  /** The frame on the field; null follows the game. */
  frame: ReplayAt | null;
  /** Advancing on its own; the feed is cut off at the frame meanwhile. */
  running: { from: ReplayAt; since: number } | null;
  speed: ReplaySpeed;
}

/**
 * How many plays behind the newest still counts as live: about what one poll
 * can bring. Any more is a backlog, from an absence or a lost connection.
 */
const LIVE_WITHIN = 2;

/** The plays whose results are still to come after a frame. */
function playsAfter(
  frames: ReplayFrame[],
  index: number,
  counts: (at: number) => boolean = () => true,
): number {
  let count = 0;
  for (let at = index + 1; at < frames.length; at += 1) {
    const frame = frames[at];
    if (frame?.stage === "result" && !frame.stoppage && counts(at)) count += 1;
  }
  return count;
}

/**
 * Caught up with a live game: running, with only a play or two to come, and
 * each having arrived since the replay started.
 */
export function isLive(
  replay: Replay,
  frames: ReplayFrame[],
  index: number,
  arrivedAt: (playId: string) => number,
): boolean {
  const { running } = replay;
  return (
    running !== null &&
    playsAfter(frames, index) <= LIVE_WITHIN &&
    frames
      .slice(index + 1)
      .every(
        (frame) =>
          frame.stage === "after" || arrivedAt(frame.playId) > running.since,
      )
  );
}

export const IDLE_REPLAY: Replay = {
  frame: null,
  running: null,
  speed: 1,
};

/**
 * Every frame in order; `ongoing`, ending after the newest play, where a
 * replay that reaches it waits for the next.
 */
export function replayFrames(plays: Play[], ongoing = false): ReplayFrame[] {
  const frames = plays.flatMap((play): ReplayFrame[] => {
    const stoppage = play.kind === "stoppage";
    const result: ReplayFrame = {
      playId: play.id,
      stage: "result",
      drawMs: drawMsOf(play),
      stoppage,
    };
    return play.kind === "snap" && play.start !== null
      ? [{ playId: play.id, stage: "snap", drawMs: 0, stoppage }, result]
      : [result];
  });
  const newest = plays.at(-1);
  return ongoing && newest
    ? [
        ...frames,
        { playId: newest.id, stage: "after", drawMs: 0, stoppage: false },
      ]
    : frames;
}

/**
 * Where a skip of `delta` drives lands from `origin`: forward, the result of
 * the drive's last play (or the next drive's, from there); back, the result
 * of the drive before (so the field stands as this drive began), or the
 * first frame. The game's last frame ends the last drive, however it ends.
 */
export function skipIndex(
  frames: ReplayFrame[],
  drives: Drive[],
  origin: number,
  delta: 1 | -1,
): number {
  const ends = drives
    .map((drive) => drive.plays.at(-1)?.id)
    .map((lastId) =>
      frames.findIndex(
        (frame) => frame.playId === lastId && frame.stage === "result",
      ),
    )
    .filter((index) => index !== -1);
  if (delta === 1) {
    return (
      ends.find((index) => index > origin) ?? Math.max(0, frames.length - 1)
    );
  }
  return [...ends].reverse().find((index) => index < origin) ?? 0;
}

/**
 * A play that has lost its snap stage matches on the play alone; an unknown
 * play is -1. Once the next play is known, the moment after a play is that
 * play lined up, which shows the same; a kick, never lined up, leaves the
 * moment on the play before it.
 */
export function frameIndex(
  frames: ReplayFrame[],
  frame: ReplayAt | null,
): number {
  if (frame === null) return -1;
  const exact = frames.findIndex(
    (candidate) =>
      candidate.playId === frame.playId && candidate.stage === frame.stage,
  );
  if (exact !== -1) return exact;
  if (frame.stage === "after") {
    const result = frames.findIndex(
      (candidate) =>
        candidate.playId === frame.playId && candidate.stage === "result",
    );
    if (result === -1) return -1;
    return frames[result + 1]?.stage === "snap" ? result + 1 : result;
  }
  return frames.findIndex((candidate) => candidate.playId === frame.playId);
}

/** Plays a replay jumped past to stay live. */
export interface Missed {
  /** The last play seen before them; null for none. */
  afterId: string | null;
}

export interface ReplayPosition {
  frame: ReplayAt | null;
  /** Set for a while after a jump, to go back and watch what it passed. */
  missed: Missed | null;
}

/** How many plays after a jump going back for the missed ones is offered. */
const OFFERED_FOR = 5;

/**
 * Where a replay is at `now`. A running replay holds at the last frame, so a
 * live game's next play is picked up when it arrives: a frame starts no
 * earlier than `arrivedAt` its play, and plays out in full from there. A
 * snap that arrives while the replay waits after the play before goes
 * straight to its result: the wait showed it lined up.
 *
 * What arrived after it started plays at 1×, as live is watched, unless it
 * is part of a backlog: more than a couple of plays behind, the speed is the
 * viewer's. Where nothing is hidden (`jumps`), a replay that was live when a
 * backlog landed goes to its newest play instead of playing it out.
 *
 * It is worked out from the start each time, so every choice is made on
 * what had arrived by the frame it is made at, never on what has since;
 * else a play arriving would change how the ones before it had played.
 */
export function replayPosition(
  replay: Replay,
  frames: ReplayFrame[],
  now: number | null,
  arrivedAt: (playId: string) => number = () => 0,
  jumps = false,
): ReplayPosition {
  const { running } = replay;
  if (!running) return { frame: replay.frame, missed: null };
  const { since } = running;
  // A play ESPN adds late, before others already here, was missed: it holds
  // nothing after it back.
  const arrived = frames.map((frame) => arrivedAt(frame.playId));
  for (let at = arrived.length - 2; at >= 0; at -= 1) {
    arrived[at] = Math.min(arrived[at] ?? 0, arrived[at + 1] ?? 0);
  }
  const arrival = (at: number) => arrived[at] ?? 0;

  let index = Math.max(0, frameIndex(frames, running.from));
  let startedAt = since;
  let waited = false;
  let jump: { to: number; missed: Missed } | null = null;
  const position = (): ReplayPosition => ({
    frame: frames[index] ?? null,
    missed:
      jump && playsAfter(frames, jump.to, (at) => at <= index) <= OFFERED_FOR
        ? jump.missed
        : null,
  });
  for (;;) {
    const frame = frames[index];
    const next = frames[index + 1];
    if (!frame || !next || now === null) return position();
    const began = startedAt;
    const live =
      playsAfter(frames, index, (at) => arrival(at) <= began) <= LIVE_WITHIN;
    const speed = live && arrival(index) > since ? 1 : replay.speed;
    const due: number = waited ? startedAt : startedAt + frameMs(frame, speed);
    const nextAt = Math.max(due, arrival(index + 1));
    if (now < nextAt) return position();

    // Plays there from the first load, which arrived at 0, were not missed.
    const landed = (at: number) =>
      arrival(at) > Math.max(began, 0) && arrival(at) <= nextAt;
    if (jumps && live && playsAfter(frames, index, landed) > LIVE_WITHIN) {
      const seen = frames
        .slice(0, index + 1)
        .findLast(({ stage }) => stage === "result");
      index = frames.findLastIndex(
        ({ stage }, at) => stage === "result" && arrival(at) <= nextAt,
      );
      jump = { to: index, missed: { afterId: seen?.playId ?? null } };
      waited = false;
    } else {
      waited = next.stage === "snap" && arrival(index + 1) > due;
      index += 1;
    }
    startedAt = nextAt;
  }
}
