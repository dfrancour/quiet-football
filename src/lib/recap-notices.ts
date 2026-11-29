import { scoreConfig } from "~/lib/config";
import { type GateGame } from "~/lib/playoffs";
import { weekName } from "~/lib/season-calendar";
import { type WeekGame } from "~/lib/week";

/**
 * The favorites' games a notice may announce once their recap is up,
 * oldest first: over, kicked off within `recapNoticeMs`, not yet
 * announced, and with the matchup shown, since a notice names both teams
 * and a playoff matchup gives away the round before it. These are also the
 * games the recap dataset is read for, so one no notice could name costs
 * nothing.
 */
export function recapNoticeGames(
  games: readonly WeekGame[],
  favorites: ReadonlySet<string>,
  announced: ReadonlySet<string>,
  isOpen: (gate: readonly GateGame[]) => boolean,
  now: number,
): WeekGame[] {
  return games.filter(
    (game) =>
      game.status === "final" &&
      (favorites.has(game.away.team.teamId) ||
        favorites.has(game.home.team.teamId)) &&
      now - Date.parse(game.kickoff) <= scoreConfig.recapNoticeMs &&
      !announced.has(game.gameId) &&
      isOpen(game.gate),
  );
}

/**
 * The game as a notice names it, as the recap feeds title it: "Bills at
 * Vikings · Week 9", the Super Bowl "vs.", at a neutral site. Never the
 * video's title, which can give the result away.
 */
export function recapNoticeTitle(game: WeekGame, totalWeeks: number): string {
  const between = game.round === "super-bowl" ? "vs." : "at";
  return `${game.away.team.nickname} ${between} ${game.home.team.nickname} · ${weekName(totalWeeks, game.week)}`;
}
