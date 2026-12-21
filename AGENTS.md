# Quiet Football

An NFL season browser with no ads, no betting lines, and no result shown
until the viewer asks for it. Odds, fantasy points, hot takes and engagement
hooks are out of scope. Any feature that could reveal a result must follow the
spoiler rules below.

The schedule is the navigation: pick a week and the page shows what that game
warrants — play-by-play and a recap link once played, score and plays while
live, or a kickoff time if upcoming.

It is a static site: every page is prerendered HTML and the browser fetches
the data itself from ESPN. There is no server, no database and nothing
persisted beyond the viewer's own choices and the weeks already played.
`pnpm build` writes `out/`, which
Vercel (or any static host) serves.

---

## Data model

The repository carries no data. Everything is fetched from ESPN (and the
recap dataset, for recaps) by the browser, through TanStack Query, and kept
for the session. What a visit can leave for the next it saves in
`localStorage` (`src/lib/week-store.ts`): a settled week's scoreboard and
how each finished game turned for good, a week still ahead and the team
registry for as long as they are trusted. **Nothing is stored twice**, nothing is fetched unless a page is
drawing it, and nothing is fetched again just because the tab was looked at:
coming back to a page asks only for what its policy calls stale, a live
game's scoreboard and plays.
ESPN sends `max-age=1` on everything, so the browser's own cache is no help;
the query layer is the cache.

| Query (`src/lib/queries.ts`) | Holds                                                   | Fetched again                                       |
| ---------------------------- | ------------------------------------------------------- | --------------------------------------------------- |
| `standings`                  | ESPN's standings: teams by division, seeds, clinches    | after `marksStaleMs`, and only if marks are shown   |
| `teams`                      | The 32 teams, with conference, division, colors, logo   | never in a session; saved for `teamsStaleMs`        |
| `week`, per week             | One week's scoreboard: its games, clocks and situations | see "Only a week with a game under way..."          |
| `play-by-play`, per game     | ESPN's summary of a game, trimmed to its drives         | as the scoreboard shows a new play; once when over  |
| `recaps`                     | The season's file from the recap dataset                | on `recapsPoll`'s schedule while a recap is awaited |
| `swings`, per game           | How a finished game turned, from ESPN's win probability | never once complete; saved for good                 |

Playoff marks are not a query of their own: `playoffMarksQuery` is the
standings query with a `select`.

The viewer's own state lives in `localStorage` (`src/lib/local-store.ts`):
the week caught up through per season, the favorite teams, watch progress,
broadcast delays and the recaps already announced.

### Games are held once for the league

A game names both sides by team id (`home.teamId`, `away.teamId`). A per-team
schedule is derived by `buildTeamSchedule()` (`src/lib/team-view.ts`), which
resolves the opponent and orients the game from that team's side. Do not
build per-team schedules anywhere else.

- `SeasonGame` / `SeasonFile` — what a week's scoreboard yields (`season.schema.ts`)
- `TeamGame` / `TeamSchedule` — what is **derived** (`team-view.ts`)

Derived types are plain interfaces, not Zod schemas. Zod is for untrusted
input at the boundary: ESPN's payloads and the recap dataset.

### Game ids are ESPN's

`gameId` is ESPN's event id. Everything keyed by game — watch progress,
broadcast delays, recaps, the summary query — uses it. Never parse meaning
out of an id or construct one to look a game up. `teamId` is ESPN's team id;
URLs use the abbreviation.

URLs name a game by season, team and week (a team plays once a week). The
week is the one the game was fetched under, which ESPN keeps on a postponed
game.

### Only the current season

The app shows one season: the current one (`currentSeason()`), or between
March and the schedule's release in May, when ESPN has none, the one before.
`useSeason()` fetches every week of the current season at once, waiting on
nothing first; only when its week 1 arrives empty does it read the season
before. There is no season picker. A link names its season
(`?season=2026&week=5`) so that one kept past it, from a feed say, does not
open on the next season's game that week: a page given another season's week
opens on its default (`weekFromQuery()`), and one with no season takes the
week as the shown season's.

### Playoff games are weeks after the regular season

A season's playoff games sit after its regular season, each round as the
week after the one before: Wild Card is week 19 of an 18-week season, then
Divisional, Conference, Super Bowl (`season-calendar.ts`). A team still plays
once a week, so nothing keyed by week changes. URLs name the round
(`?week=wild-card`, `weekParam()`), and pages name it ("Wild Card", "WC").

ESPN numbers the postseason from 1 with the Pro Bowl before the Super Bowl
(week 5), so `weekScoreboardUrl()` maps each round to ESPN's week and
`seasonGamesFromScoreboard()` finds the Super Bowl by its headline. A round
ESPN has not set lists "TBD" teams with negative ids; those events are
dropped, so the round is empty until its matchups arrive. A round's matchups
come from the week before it, so a round is asked of ESPN only once that
week is settled (`roundIsSet`); until then it is an empty week
(`waiting`), and ESPN is not asked to say so through the regular season.
A waiting round reads the week before from the cache as often as a live
week is polled, so it is asked of ESPN within a poll of that week settling.

Records and standings count the regular season only (`isRegularSeason()`);
a playoff game's `recordsBefore` is the record the team finished with.

### Standings and seeds are derived; clinching is ESPN's

`buildStandings()` (`src/lib/standings.ts`) computes W, L, T and Pct
from the regular season's finals. `rankDivision()` and `rankConference()`
(`src/lib/tiebreakers.ts`) order a division and seed a conference by the
NFL's tiebreakers, multi-team ties included, as far as strength of schedule.
The points and touchdown steps after that are left out; a tie that deep
falls to more wins, then the name.

Conference and division live on the team. The registry is built from ESPN's
standings endpoint (`teamRegistryFromEspn()`, `src/lib/team-fetch.ts`), which
names every team under its division and answers cross-origin requests; the
teams endpoint does neither. A team outside a known conference or division
is refused, since it would silently drop out of the standings. The one thing
the standings omit is each team's colors, so `teamsQuery` reads them (ESPN's
color and alternate) from the season's first week, in which every team
plays. The registry is saved for
the next visit and trusted for `teamsStaleMs`, so a return visit asks for
the standings only when the marks are shown.

Who has clinched and who is eliminated is not derived: it takes every
remaining result to work out. `playoffMarksQuery` reads it off the same
standings payload (`src/lib/playoff-marks.ts`), so one request serves both,
and only while a page can show it (`usePlayoffMarks(season, wanted)`): the
standings once they show the race, or the bracket, which is seeded by ESPN's
seeds. ESPN lists teams only under their divisions, never under the
conference itself.

### The playoff race stands where the viewer is

`standingsAsShown()` (`src/lib/playoff-race.ts`) adds the race to the
standings, all of it as of the games that count for the viewer (`counts`,
see "Spoilers are hidden by default"):

- the seeds (`PLAYOFF_SEEDS`, seven) are derived from those games, so they
  always agree with the records beside them
- ESPN's marks describe the present, but it dates each one
  (`clinchDivisionDate`, `eliminatedDate`, the day of the game that decided
  it, in the league's zone), so a mark is shown if it was earned before the
  day of the first finished game that does not count
  (`dayOfFirstUncounted()`). Two games of one day, one seen: a mark of that
  day waits for the other. A game not yet over holds nothing back, since no
  mark can rest on it. A viewer for whom every finished game counts takes
  the marks as they are now. A mark with no date, as in the seasons before
  2026, is shown only then

The race starts once Week 11 is over (`RACE_FROM_WEEK`) and the viewer is
caught up through it, or has everything shown (`raceShown`). Before that most
of a conference is within two games of the last place and a seed says little.

### One query per week is the source of truth

ESPN's week scoreboard is the only source of status, score, clock and
situation, for every page. `readWeek()` (`src/lib/season-sync.ts`) turns a
payload into a `WeekBoard` — the games as `SeasonGame`s, each game's clock as
a `BoardGame`, and the raw payload for a team's `LiveScore`
(`extractTeamScore`) — and `seasonFromWeeks()` assembles the `SeasonFile`.
`useSeason()` (`src/hooks/useLeague.ts`) runs every week's query and is null
until all have arrived, so a page never shows half a season.

Whether a game is live or final is decided only by that scoreboard:
`gamePhase()` reads a game as live from kickoff until ESPN calls it final,
however long it runs. There is no merging and nothing to move backwards: a
week's newest fetch simply replaces its last.

### Only a week with a game under way is polled

`weekActivity()` reads each week from its own games, and `weekQuery` sets
its policy from that:

| Activity  | When                                               | Policy                                                                                                                       |
| --------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `live`    | a game has kicked off and is not final or canceled | polled every `scoreConfig.livePollMs` while mounted; not saved                                                               |
| `settled` | every game is final or canceled                    | never fetched again; saved for good                                                                                          |
| `ahead`   | anything else: games to come, a round not yet set  | trusted for `aheadStaleMs` (hours) from when it arrived, to catch flexing, and asked again as its next game kicks off; saved |

Polling runs only while a page is open and visible (Query's default), so a
viewer looking at an old week costs ESPN nothing. A page hidden when a week
fell due asks for it on its return, and only then. There is no refresh
control: nothing the viewer does asks ESPN for a week sooner than its
policy says.

A game's clock is noted as each poll lands (`noteGameClock`), so a delayed
broadcast can be shown its own moment, and so is its situation, against the
play it follows (`noteSituations`, `game-situations.ts`), so a viewer at
that play is shown the game as it then stood, however far the scoreboard
has moved on.

A week fetched without a game under way is saved, trimmed to the schema's
fields (about 11 KB), under its season and week with when it arrived;
`fetchWeek` reads the saved copy before asking ESPN and uses it while it is
still good: for good once settled, for `aheadStaleMs` while ahead, and not
at all once a saved game's kickoff has passed. So a return visit fetches
only the week in play, and a week ahead at most every few hours across
visits, not every page load. Storage holds two seasons at most: saving a
week lets go of any season older than the one before it, since between
March and the schedule's release a visit reads both. A copy that cannot be read, or was saved under an
older `FORMAT`, is dropped and fetched; blocked or full storage is simply
not saved to.

A poll that keeps failing backs off: its interval doubles for each failure
in a row, up to `pollBackoffDoublings`, and never runs sooner than a
`Retry-After` asked (`pollEvery`). Query's one retry waits for `Retry-After`
too. Query starts its own failure count over with every read, so the run of
failures is kept in `pollHealth()`. The exception is a read nothing answered
in the half minute after the page came back (`justBack`): a machine waking
may not have its network yet, so it is tried again every `returnRetryMs`.

### Play-by-play comes from ESPN's summary

`playByPlayQuery` reads ESPN's `summary` endpoint and trims it with
`extractPlayByPlay()` (`src/lib/plays.ts`) as it arrives, since the payload is
hundreds of kilobytes, mostly not plays: the heaviest call the app makes, so
it is made only when the plays will be drawn. The team page asks for the
selected game's plays when the game is shown, when the viewer has a place in
it, or when they ask to watch it (`playsWanted`); a covered game nobody has
started costs nothing, and its panel's **Watch from kickoff** asks for the
plays and starts on them as they come (`onLoadPlays`, `replay.start`).

A live game's summary is not on a timer of its own: `usePlayByPlay` reads it
again when the week's scoreboard, already being polled, shows something new
about the game (its clock, score or last play, the `mark`), with a slow poll
behind that (`summaryFallbackMs`) in case the scoreboard missed a play. As
the page comes back from being away it is read at once, beside the
scoreboard rather than after it. It stops only once the summary's own header
calls the game over; a finished game's is fetched once, regardless of
spoiler setting, and with spoilers hidden it is shown only as far as the
viewer has watched. When a game stops being live before its summary said
so, `usePlayByPlay` reads it again at once, and the poll goes on until the
last plays are in.

### Every upstream call goes through `fetchUpstream`

`src/lib/upstream.ts` is the only code that calls ESPN or the recap dataset.
Every endpoint used, ESPN's `sports.core.api.espn.com` win probability
included, answers cross-origin requests (ESPN's `teams` endpoint
does not, which is why the registry comes from the standings), so the
browser calls them directly; it adds a timeout (8 seconds; ESPN answers in
well under one) and turns a bad status into an `UpstreamError`, keeping any
`Retry-After` as `retryAfterMs`. Caching, retries and backoff belong to the
query layer. The root layout preconnects to ESPN's API
and logo hosts so the connections are open by the time the script runs. If ESPN
ever stops allowing cross-origin reads, the fix is one proxy in front of
`site.api.espn.com` behind this module, or a slim committed data file for
what changes slowly, not a server.

A first visit's reads start before the script has loaded: an inline script
in the page's head (`PREFETCH_SCRIPT`, `src/lib/prefetch.ts`) starts a fetch
of each regular-season week and the standings that no earlier visit saved,
and `fetchUpstream` takes the started response instead of asking again, so
ESPN's answers are on the way while the bundle downloads. It skips anything
saved, good or not, so a return visit starts nothing from the head, and a
prefetch that failed is simply asked again the ordinary way. The script
names the season and the weeks as `currentSeason()` and
`weekScoreboardUrl()` do, and a test holds it to both.

Logos are not fetched through it: `Team.logo` is ESPN's CDN URL and
`TeamLogo` loads it directly, at the size it is drawn.

### Loading and failure

A page renders `Loading` until the teams and every week have arrived, and
`LoadFailed` with a retry if any of them cannot be read after Query's one
retry. "Try again" resets only the queries that failed; what arrived is kept. Both are the same frame: the header every page shares (the site's
mark, About) and, centred beneath, the mark breathing while the season is on
the way, or the failure. No grey bars stand in for content. Nothing about a
season is drawn until all of it is there, so a half-loaded page can never
show a result out of order.

When the season arrives, the header stays where it was and the page's body
comes in whole: `useRevealed()` holds it unseen until the marks in it have
decoded (giving up after 400 ms, so a slow logo never holds the season) and
fades it in. A mark that lands later fades into its box on its own
(`TeamLogo`), rather than popping. Nothing else is animated in.

The mark says "Still loading the games and standings" after a few seconds
(a slow load is not pinned on ESPN; a failure may name it), and either view
says so when the browser is offline (`useOnline`, Query's `onlineManager`,
told the browser's state on start so a page opened offline waits and loads
on its own). A failed week is named (`WeekLoadError`), and the cause is put
in the viewer's terms by `describeFailure()`: the browser's bare "Failed to
fetch" (a refused connection, or a 403 with no CORS headers) and "signal
timed out" are never shown as they are.

The loading frame is the prerendered page, so it is what a browser draws
before the script runs, and it says why the season will not come where it
cannot: with scripts off, a `noscript` line ("This page requires
JavaScript to be enabled.") and a still mark. A browser too old to draw
the site, one without `oklch` (so every one without cascade layers, an
older TV's, which drops every rule Tailwind writes), gets `FALLBACK_STYLE` instead
(`src/lib/fallback-style.ts`), inlined in the head inside `@supports not`
so any other browser skips it: the frame's colours and layout in plain
CSS, showing a line the frame keeps hidden ("This browser is too old to
show the season."). If such a browser runs the script, `Supported` (around
the league and team pages) keeps that frame rather than draw a season it
has no styles for. Every inline SVG in a prerendered page carries `width`,
`height` and, if it is filled, `fill` attributes matching its classes: any
CSS outranks them, but without CSS an SVG with only a `viewBox` fills the
page's width, in black. The About page needs no script: its way back is
the site's mark.

### Header

Every page shares `SiteHeader`: the site's mark (the possession football, as
in the favicon) and name on the left, linking home; at the right, in the same
place on every page, where the viewer is caught up to and, on the league
page only, the site's own links (`SiteLinks`), the same size: an RSS mark
out to the recap feeds' page (`FEEDS_SITE_URL`), then a circled i to
`/about`. A team
page's `AppHeader` adds the team's logo, name, record, a favorite star and,
beside it, the team's Atom feed of recaps (`FeedLink`, `teamFeedUrl()`,
served off the site at `FEEDS_URL`); below `sm` the team takes a row of
its own beneath the mark and controls. Every icon control in the header,
the league's links and the team's star and feed, is a `HeaderControl`
(`src/components/common/HeaderControl.tsx`), so none drifts from the rest.
There is no team switcher; teams are picked from the standings.

### About page

`/about` (`About`, `src/components/layout/About.tsx`) says in a few lines
what the site is, that each game's recap is linked as soon as it is posted
and can be followed in a feed reader (linking the feeds' page), that it is
independent of the NFL and ESPN, and links to the repository
(`REPO_URL`) under the GitHub mark, as quietly as a recap link. Before it,
dfrancour.dev (`AUTHOR_URL`) under the DF avatar (`public/dfrancour.png`), the
favicon Derek's other sites share. After it,
`ContactLink` gives the site's email: the address is kept in two halves
(`CONTACT_USER`, `CONTACT_HOST`) and joined only after hydration, so the
prerendered HTML reads "Email" with no `href` and carries no address for a
harvester to lift. It holds no season data. It is an ordinary page, its
header as the recap feeds' page has it: the site's mark (with the back
chevron on a phone), a slash and "About", and no controls. Keep it brief.

### Home page

`/` shows the week's games (under a week chooser) beside the standings, or
beside the bracket when the week is a playoff round. Below `lg` there is room
for one: a two-way switch under the header, Schedule or Standings
(Bracket in a playoff round), shows one or the other (`PaneSwitch`), never
both stacked. There the page is exactly the viewport and does not scroll:
the header and switch stay put and the pane shown scrolls beneath them.
Section headings are screen-reader only.
A week's games are one table, each day's name heading its rows, so the
teams and the @ between them line up from one day to the next.
The chooser lists the regular season's weeks on one line and, after a
hairline, each playoff round once its games are known. The weeks share the
line's width, so it never scrolls. Below `sm` it is a stepper at the foot of
the schedule instead, within reach of a thumb: the week before and after,
either side of the week's name and days ("Week 6 · Oct 15–19"), which opens
every week as a sheet in rows of nine, the rounds beneath.

The standings are laid out NFC and AFC side by side, North, East, South, West
down each; a row links to the team on the week the schedule shows (a bye week
included), and shows each team's record (no Pct or streak). The table stays in
view beside a long week.

Once the race is shown, a seed leads the row of each of the seven teams in
the field, as quiet as the record; a team that has won its division has a
check after its name; and an eliminated team fades, logo and all. The check
means the division and nothing else: a place clinched without it is not
marked. There is no legend, no wild card table and no letter code, so
anything added must read without one. The check and record never shrink; a
long name is cut short instead.

The schedule says who plays when; the bracket (`buildBracket()`,
`src/lib/playoffs.ts`) shows how the postseason flows. Each conference is a
tree read left to right — Wild Card (the top seed's bye as a card of its own),
Divisional, Conference — NFC above AFC, joined by lines into the Super Bowl.
Every card is two lines, so a round's cards centre on their feeders and the
lines are plain borders. Once a game is seen, its winner's line is drawn solid
and its loser fades; a bye's line is always solid. A matchup not yet set is an
empty card. A team's line is drawn 24px tall but taps at about 36: its tap
area reaches past the card, away from the card's other line, into the room
left between cards.

The NFL reseeds after the Wild Card round, so which game fills which
Divisional slot is known only from the results (`divisionalFeeders()`). Until
the Divisional round is set and visible, the Wild Card column is listed by
seed with no lines into the next round, rather than drawn as a pairing that
may be wrong. Narrower than the tree, the bracket scrolls sideways
within itself, never vertically.

Hovering or focusing a game highlights its teams in the standings, and
hovering a team highlights its game. A finished game's recap, once linked,
is an icon before its Final (see "Recaps come from the recap dataset"). The
schedule opens on the current week —
the one holding the next game ESPN has not settled — and the chooser changes
weeks in place, not by route. The shown week's scores and clocks come from its
own `WeekBoard`. Each side of a game links to that team's page on the game's
week (`/team/MIN?season=2026&week=5`).

### Favorite teams

No team is followed by default. The star on a team page adds the team to the
favorites in `localStorage` (`src/lib/favorite.ts`, `useFavorites`), or takes
it off; there can be any number. The home page tints each favorite's
standings row, bracket line and its own side of a game, never the opponent's,
and every page announces a favorite's recap once it is up (see "Recap
notices"), nothing more.

The tint is the team's color (`teamTint()`, `src/lib/team-tint.ts`): its hue
at one lightness and a narrow range of chroma, so navy, gold and red read
alike on the dark surface, washed in by `.team-tint`. ESPN gives a few teams
black, which has no hue and would tint like a hovered row's grey; those take
their alternate color (Pittsburgh's gold), and a team with neither the
site's accent. A hovered cell or line, and a standings row pointed at, show
that instead. The star is drawn like the possession football — muted, filled
when on.

### Team page

`ScheduleSelector` on the left drives `GameDetail` on the right, both drawn
directly on the page (no cards) with a hairline between. Each schedule row is
one line — week (or round), opponent, date, result — with playoff games after
the regular season, and the selection is marked with a rule at the row's edge,
not a fill. There are no tabs and no archive view; a
final game's panel links to its recap from its top row.

Below `md` the game has the page to itself and the schedule is a bar along
the bottom (`ScheduleSwitcher`), as the league page's week stepper is: the
week before and after (a bye included) either side of the selected game's
name, which opens the same `ScheduleSelector` as a sheet; picking a game
closes it. The bar slides away as the page scrolls down and back as it
scrolls up or nears the top (`useScrollAway`). The game and the schedule
are never on screen together on a phone. The site's mark in the header
gains a chevron there, reading as the way back.

A phone on its side (`useSideways()`: landscape, at most 30rem tall) is
held to watch. With a live or final game selected, the header and schedule
give way as in full screen and the panel is the viewport, in two columns.
The field's column is headed by the label and the score on one line
(`compact`: each side a block of mark, name and score, timeouts and
possession under the name, meeting at the clock; no records or quarters),
with the field and its controls beneath. Beside it the feed runs the
panel's height and scrolls on its own, so the score, the field and the
plays are on screen together, and nothing spans both. The field fills what its
column leaves it, drawn taller than usual up to half as tall as it is long
(`fieldToFill()`), the set of downs growing with it. A game to come or a
bye keeps the usual page. Where the browser cannot go full screen itself
(an iPhone), the panel offers no full-screen control while sideways: there
is nothing left to hide.

`GameDetail` branches on `gamePhase()` of the **selected** game:

| Phase                  | Shows                                              |
| ---------------------- | -------------------------------------------------- |
| `live`                 | Score row, clock, data age, field, plays           |
| `final`                | Score row, field, plays; recap icon in the top row |
| `pregame`              | Countdown, kickoff details                         |
| `upcoming`             | When and on what, and the opponent's record        |
| `postponed`/`canceled` | The status and the original details                |

The data age is a readout, not a control.

Live and final panels lead with `ScoreRow`: away left, home right, matching
the field's end zones. It names the teams, so there is no separate matchup
header; teams stay visible while scores are masked. Between the scores sits the
status ("Final", or quarter and clock) and, with spoilers shown, the quarter
grid (both drop below the scores when narrow). The grid has no totals. Once a
game is over, a caret marks the winning score, live games included as soon as
the scoreboard calls them; a tie gets none.

Every panel has a full-screen control in its top row that hides the header and
schedule, and on a live or final panel the bottom bar too; Escape or the same
control exits. Where the browser allows it the page itself goes full screen,
hiding the browser's and the system's bars (`useFullScreen`); an iPhone,
which allows it only for video, gets the page's own full screen alone. The
browser can leave full screen on its own (Escape, the back gesture), so the
panel reads it from the browser rather than keeping it. A final game with a
recap linked has a YouTube icon beside it. The panel's inset (`Panel`) is as
wide as those controls' hit areas, since the column scrolls sideways if
anything pokes past it.

Keep the upcoming-game panel minimal: no score placeholders or empty recap
slots. Every panel's details are one line, kickoff and network; the venue is
not shown.

A bye week is a row of the schedule like any other: picking it (or a `?week=`
naming it) shows the week and "Bye", and nothing else.

### Selection is derived

`pickedGameId` starts as the game `?week=` names in the season shown, or
null, meaning "use the default". A pick writes its season and week to the
URL in place (`history.replaceState`), so a reload lands on the same game
and the back button does not step through every game looked at. The selection is
`pickedGameId ?? defaultGameId`, so an explicit pick sticks as the default
moves and no effect writes selection state. The default is live, then
about to kick off, then one played in the last four days (`JUST_PLAYED_MS`),
then the next; out of season, the latest.

`TeamApp` keys `TeamView` by season and team so changing either resets the
selection.

### Field spots use ESPN's home-goal frame

Every spot ESPN reports — `situation.yardLine`, a drive's start, each play's
start and end — is **yards from the home team's goal line**: the home offense
counts up toward 100, the away offense down toward 0 (SF's own 26 arrives as
`74` when SEA is home). Do not use `yardsToEndzone`: it reads 0 on timeouts and
is wrong on kickoffs.

`src/lib/field.ts` owns the frame and `FieldView` converts only when drawing
(away end zone left, home right). A drive is `driveSpots`, oldest first and
ending at the ball; the scoreboard supplies only `[start, ball]`, and
`withDriveSpots()` fills in every snap from play-by-play.

### Feed and field

`GamePlays` connects them. Selecting a play puts it on the field via
`fieldAtPlay()`: the line of scrimmage and line to gain, its set of downs so
far, and the snap itself as the last bar. `FieldView` draws the ball at the end
of the last bar. With nothing selected, a finished game's field stays empty, except that a
game followed until it ended (`gameSettledAt`) stays on its last play.

There is one way to follow a game under way: a replay caught up with it.
With the result shown it starts that way (a replay begun before the first
play, long since caught up), and with it hidden, joining or reaching the
newest play is the same. Past the newest play's result is one more frame,
`after`: the game as it now stands, until the next play is known
(`fieldAfterPlay()`). The ball where it was spotted, the down and distance,
the line to gain, who has the ball, the timeouts and the game's clock. It
comes from the scoreboard's situation noted after that play, or failing
that from the play's own word on the next down (`situationAfterPlay()`,
`nextDown`), which holds only while the same side keeps the ball. After a
kick, a score or a change of possession, the play stays on the field as it
ended, with the caption and score row moving on. Before the first play the
field is the scoreboard's, once the result may be shown.

The feed is newest first whatever the game's state — live, finished, running
or paused — since the newest play is always the viewer's place, and a feed
that re-sorted on pause or at the final play would lose it. A quarter's rule
sits beneath its drives (`drivesByQuarter()`). The drive holding the play on
the field is open, or the newest with nothing on it; the rest fold, and
toggle by hand.

Replay steps through the game a frame at a time, manually or automatically.
Each snap is two frames: lined up (ball on the line of scrimmage, down and
distance only), then the result, animated as the bar grows and the ball moves
to where the play ended. The set of downs stacks from the top so each bar keeps
its place. The set that earned a first down stays on the field, the chains
moved, until the new set's first snap is played: lined up for it, or after
the play that earned it, the field still shows how it was earned. Kicks and
stoppages have only a result frame. A snap that arrives while a replay waits
after the play before has no lined-up frame: the wait showed it. There is
one mode: whatever is on the field, picked or paused on, can be stepped
from, and play runs on from it. With a play on the field, the controls — a
drive back or on, step, play/pause, speed — sit between field and feed; the arrow keys
step as they do, and shifted skip a drive. A drive on lands on its last
play's result (`skipIndex()`), the next drive's from there; a drive back
lands on the drive before's end, so the field stands as this one began.
Either way a running replay runs on from there. At the end of a finished
game the play control reads **Watch again**. With
nothing on it, the panel offers **Watch from kickoff** (or **Resume**), and
while a game is under way **Watch live**, which joins at the newest play and
follows; the transport offers **Live** while a replay is behind or paused
short of it. Neither shows once the viewer is there. A hidden live region
announces the play on the field. Caught up with a live
game (`isLive()`), there is no speed to choose: what arrives after a replay
started plays at 1×. Live is being no more than two plays behind, timeouts
and ends of quarters aside, about what one poll brings; any further is a
backlog, played at the viewer's speed with **Live** offered.

While running, the feed holds back each play until its result frame
(`drivesThrough()` also hides the cut drive's result); paused, it is the feed
as browsed. With a play on the field the score row shows the state
at that point: possession, timeouts left in the half (`timeoutsLeft()`), and
the quarter grid so far (`pointsByPeriod()`); picking it again clears it. The last
play of a finished game reads "Final" with the winner marked. ESPN names the
team that called a timeout only in its text, by gamebook code ("BLT" for
Baltimore); `GAMEBOOK_CODES` maps those.

A running replay stores its start frame and time, and `useReplay` derives its
position from the shared clock rather than a timer, re-rendering only when the
frame changes. It is worked out from the start on every tick, so each choice
in `replayPosition()` rests on what had arrived by the frame it is made at,
never on what has since; otherwise a play arriving would leap the replay
over others, and the place with it. Speed shortens only the pause between plays, never the
animation: a result holds for the draw (doubled for punts and kickoffs) plus a
rest divided by the speed. The three times — lined up, draw, hold — live in
`src/lib/replay-timing.ts`, and the field passes the draw to the stylesheet
as `--field-draw` so the animations keep step. In development only,
`?timing=lineUp,draw,hold` (milliseconds) overrides them for tuning by feel,
kept in the browser until `?timing=`; the build has no such setting. Replay
state carries the game id, so selecting another game resets it without an
effect.

### Play kinds

`extractPlayByPlay()` gives each play an `action` — run, pass, punt, kickoff
or field goal — from ESPN's play type. A penalty or fumble recovery names only
its result, so the text decides. It also gives an `outcome` — touchdown, field
goal, no good, safety, punt, interception, fumble — for plays that end a
possession or score. ESPN leaves some turnovers unflagged (a muffed kickoff the
kicking team recovers), but capitalizes a change of possession in the text:
"RECOVERED by", "INTERCEPTED". `FULL_GAME`
(`src/lib/test-utils/espn-summaries.ts`) is a synthetic game covering every
kind of drive end, and a test requires every drive's result to be explained by
one of its plays.

On the field a run is a solid bar and a pass an open one, so colour stays for
gain, loss and penalty. Punts, kickoffs and field goal tries are arcs, not bars
(a 50-yard punt bar reads as a 50-yard gain). A returned kick is an arc to
where it landed, then the return as a bar. ESPN reports only where the play
ended, so the landing comes from the distance in the text ("punts 56 yards"); a
fair catch or downed ball has no return, and a touchback is placed, not run
back. A score highlights the end zone. The feed tags a play's outcome in one
word; runs and passes are untagged.

ESPN's summary has no short description per play, so `playHeadline()` builds
one like ESPN's own feed: "7-yd Run", "Incompletion", "10-yd Sack", "56-yd
Punt", "False Start". A stoppage's is in the feed's own words ("End of 1st
Quarter", "Halftime"), not ESPN's "END QUARTER 1", and a timeout's is its
text, which says who and when; the feed and the caption show it. The yards are what the play gained per its text ("for 13
yards"), not ESPN's net, so a run nullified by holding still reads "13-yd Run",
tagged with the penalty. Anything else falls back to ESPN's type name, and a
test requires that no play in the corpus does.

### Team and week come from the URL

The league is at `/`, a team at `/team/MIN` (optionally
`?season=2026&week=5`, or `&week=wild-card` for a playoff round).
`src/lib/routes.ts` builds every such link and reads the week back. The
export names every team page up front (`TEAM_ABBREVIATIONS`,
`generateStaticParams`), and an abbreviation ESPN does not know falls back to
the standings.

---

## Recaps come from the recap dataset

The app never searches YouTube. Which video is a game's recap is decided by
[football-recaps-data](https://github.com/dfrancour/quiet-football-recap-data),
which holds one JSON file per season and the tool that builds it: the
matching rules, their corpus of real titles, and the corrections a person
made. A wrong or missing recap is fixed there, not here.

`recapDatasetQuery` reads the season's file from the dataset's repository
(`<url>/<season>.json`, `src/lib/recap-dataset.ts`), once a visit, and only
once a game a page would draw a recap beside is final, or a favorite's game
a notice may announce is. `recapsFromDataset()` keys each `found` game by the game in the
same week between the same two teams, whichever is home. The dataset numbers
the postseason as the app does (Wild Card is week 19 of an 18-week season),
so playoff games join the same way; keep the two in step. Preseason games,
which the app does not hold, are skipped. A season the dataset does not have
yet simply has no recaps.

The dataset's reader is loose (only the fields used), so a field the dataset
adds never breaks it, and a game it cannot read is skipped, not the file. It records titles verbatim, spoilers included; the app
never shows one.

A final game's panel carries `RecapLink` in its top row, beside the
full-screen control: a YouTube icon, out to YouTube since the NFL blocks
embedding, drawn only once the dataset has linked a recap. The league's week
carries the same icon, row-sized, before each finished game's Final, so the
week says which recaps are up without a visit to each team. Until then there
is nothing, not a search. The NFL posts a recap soon after a game and the
dataset is updated often, so while a game it is drawn beside (the selected
game, a finished game of the league's shown week, or a favorite's game a
notice may announce) is final and still unlinked `useRecaps` re-reads the file on a schedule that backs off from
when the game went final (`recapsPollMs`, from `scoreConfig.recapsPoll`),
the soonest any of them asks:
every five minutes for the first hours (GitHub caches the file for five),
every half hour through the first day, every two hours to three days, then
never. When it went final is the moment a scoreboard poll first saw it
complete (`gameSettledAt`, `game-clocks.ts`); a game already over when
first seen is taken to have ended a typical game after kickoff
(`typicalGameMs`). A game under way, one from weeks ago, or the offseason
asks nothing.

### Recap notices

There are no push notifications: that would take a server holding each
viewer's subscription and teams. Instead, while the site is open, a
favorite's recap is announced on the league and team pages
(`RecapNotice`): "New recap", "Vikings at Bears · Week 12", as the recap
feeds title it, linked straight to the video. One at a time, oldest first,
hung beneath the header over the page so nothing moves; it stays until
followed or dismissed, and either, or the recap opened from any
`RecapLink`, marks the game announced for good (`recap-announced.ts`).

A game may be announced (`recapNoticeGames()`) once it is over, as its row
reads it (a held-back broadcast waits), for four days from kickoff
(`recapNoticeMs`), and only while its matchup is shown, since a playoff
matchup gives away the round before. A team page does not announce its
selected game, whose panel links the recap already.

The games a notice may announce are added to the list a page gives
`useRecaps`, so they share its one query and its one poll, at the soonest
any game asks; a second observer would poll on a timer of its own. They
cost a read only where the page would draw no finished game (the league's
week before it is played, say), once a visit, and polling only in the
first hours after a favorite's game; once every one is announced, or with
no favorites, they ask nothing. ESPN is asked nothing new: the season's
weeks already say which games are over.

## Other invariants

### Spoilers are hidden by default

The viewer is **caught up through** a week
of each season (0 to start, so hidden is the default), and everything through
that week is shown: its scores, records and standings. Past it, nothing may
reveal a result the viewer has not watched or uncovered. This covers more
than scores:

- the W/L letter: `resultVisibility()` collapses a played game to `"Final"`
- records: a team's is counted over the games that **count** (`counts`,
  `useSpoilers`): those of the weeks caught up through, and of the week
  after, each game seen to the end. A game seen further on is shown but
  does not count, since the weeks between are missing from the table it
  would join. The records beside a game are the ones after it once its
  result is shown (Week 1's read 1-0), going into it once every week before
  it is, and for a game still to come that the viewer is not caught up to,
  the records over the games that count, as the standings count them
  (`recordsShown()`); with none counted, a game further on has none
- the standings: built from the games that count only; with none counted
  (`anyCounted`), every figure is masked and divisions are listed
  alphabetically, since order reveals results. The playoff
  race stands on the same games: seeds from them, and ESPN's clinches
  and eliminations by the day they were earned
- playoff matchups: see below
- **emphasis**: `ScoreLine`'s `leading` prop must stay false while scores are
  hidden
- YouTube thumbnails often show the score, and titles can give the result
  away ("The 28-3 Comeback"), so `RecapLink` renders neither
- overtime: with results hidden, `spoilerSafeClock()` reads a live game as
  "Q4+" from the start of the fourth quarter (so nothing changes when
  regulation ends) and "Final", not "Final/OT", once over. A viewer caught
  up with it has seen every play the clock ran through, so the score row
  gives them the clock as the scoreboard had it after the newest play
  (`clockAfter`, noted with its situation), or that play's own time; never
  the scoreboard's now, which can be a play ahead of the feed
- live game state — situation strip, ball marker, timeouts

A hidden figure is drawn by `Redacted`: a covered bar about the figure's width,
never a glyph that could pass for a value. Mask functions return `null` for
hidden and leave drawing to it.

Always visible: kickoff dates, team logos, and whether a game is `Final` or
`LIVE`. Every schedule row shows its date; only the result column reacts to
being caught up.

The header names the week (`CaughtUp`: "Through Week 7") over a strip of the
season's weeks, a popover from `sm` up and below it a sheet (`Sheet`, shared
with the team page's schedule) with the weeks in rows of nine so each is a
fingertip wide, closing on a pick: any week up to `settledThrough()` (the last week with every game in
it and before it final or canceled, so a week still being played is never
offered), or none, which hides everything again: it also drops every game's
place (`clearWatchProgress()`), so a game watched in part or seen to the
end is covered again. The week is **stored, not relative**: when the league
moves on, the viewer stays where they were. The home page opens on the week
after it, if the league is past that.

The week in progress is offered too, once a game in it is over
(`weekInProgress()`, `src/lib/week.ts`): half a cell, split corner to corner,
named "Week 7 so far". Picking it catches up through every settled week and
marks that week's finished games **seen to the end** (`finishGames()`), the
same place a watched game reaches, so nothing new is stored: a game that
ends later stays covered and uncounted, and the cell is hatched again
until picked. The record and standings count those games with the weeks
caught up through, as they do any game of the next week seen to the end.
The games stay seen if the viewer goes back, as any game seen to the end
does, so they still count for a viewer who picks the last settled week,
and no longer for one who goes further back.

It is kept per season in `localStorage` (`catchUpThrough()` in
`src/lib/spoilers.ts`, read by `useSpoilers`); changing it recomputes the
page in place. Everything else the viewer chose is keyed by game id. It names
only weeks the viewer said they were done with, so it does not expire.

A first visit lands on a page of covered results that says nothing about
why, so the strip opens by itself once the season is in, its status line
reading "Pick the last week you've seen"; closing it or picking a week ends
that for good (`spoilers-introduced`, `src/lib/first-run.ts`, not per
season). A viewer already caught up through a week has found the control
and is not shown it. That is the one line of guidance the site has: no
tour, and nothing added to the page body. With nothing caught up the
control is the brighter of its two states, so it reads as the way in.

### Showing everything

The one switch that shows results is **Show all**, on the strip's row of
actions beside **Hide all** and **Interesting** (see "Interesting games"):
with it on, every
result of every season is shown as it comes, live or final, records,
standings, seeds and playoff matchups included, and a game that kicks off
later shows its score from the first snap. It is a preference, kept in
`localStorage` (`spoilers-shown`, `setShowAll()` in `src/lib/spoilers.ts`)
and not per season, and `useSpoilers` applies it: `isShown`, `isOpen`,
`counts`, `recordsAt` and `recordCounted` all answer "shown", and the home
page reads `counts`, `anyCounted` and `raceShown` rather than the week.

It changes only what is drawn. The week caught up through and every game's
place stay as they were (watching with everything shown moves no place),
so turning it off covers again whatever they cover. While it is on, the strip reads
uncovered with the viewer's week still marked, the header control says
"Spoilers shown" in the accent. Picking a week, or **Hide all**, turns it off: a pick asks to see only that
far.

Masking is a matter of what is drawn, not what is fetched: the browser holds
the whole season so uncovering a game needs no request, and anyone can read
ESPN's answers in the network panel. That is accepted; they are public
anyway.

### Interesting games are marked only when asked

A finished game worth watching can carry a small sparkle beside its Final
or result (`InterestingMark`), on the league's week and a team's schedule.
The mark says something of how a game went, and its absence that it was
a rout, so it is off until the viewer turns on **Interesting** in the
spoilers strip, a preference kept in `localStorage` (`interesting-marked`,
`src/lib/interesting.ts`), not per season. It is independent of the week
caught up through and of **Show all**: on, it marks every finished game
shown, its result covered or not.

A mouse resting on the mark gets a card naming it ("Interesting game",
"Game metrics suggest it may be worth watching."), so the viewer knows it
is figured, not picked, but never why: whether the game swung or was a
comeback would say more than the mark does. It is drawn over the page in a portal since the
schedules scroll within themselves and would clip it, and gone as soon as
anything scrolls. It adds nothing the switch's name does not say, so a
touch, which has no hover, misses nothing.

Worth watching is read off ESPN's win probability, the home side's chance
after every play (`sports.core.api.espn.com`'s `probabilities`, about 7 KB
compressed a game, against the summary's 50): its `swing`, every change in
that chance added up, is 5 or more, or the side that won fell to 5% or
less (`isInteresting()`). Over 2025's regular season that marked 72 of
272 games, about four a week, and ranked the season's classics first.
Nothing from the feed is shown, and it is not odds or a line: only how
much the game turned.

- A mark waits for the row to read Final, so a game held back to match a
  broadcast is not marked before the broadcast ends, and a live game is
  never marked
- A covered playoff matchup is not marked, nor asked about
- With marks off nothing is fetched; on, only the games the page draws
  (the week shown, or the team's season) are asked for (`useInterestingGames`)
- The feed can trail the scoreboard's final by a few plays, so a game is
  saved only once its feed settles it (a side certain, or a tie even), and
  asked again after `swingsCatchUpMs` until then

### Playoff matchups are covered round by round

A playoff matchup gives away the round before it: a Divisional game says who
won on Wild Card weekend, and the Wild Card field how the regular season
ended. So each playoff game carries a `gate` (`matchupGates()`): Week 18 in its
conference for a Wild Card game, the round before in its conference after
that, both Conference Championships for the Super Bowl, each with those
games' own gates, since a matchup gives away every round before it. Until
every game in the gate is shown — caught up through, or seen to the end
(`isShown`, `isOpen` from `useSpoilers`) — the matchup is covered.
Caught up through a round, the next one's matchups show:

- the week view and bracket draw both teams with `CoveredTeam` and link,
  highlight and tint nothing (the favorite's tint would name a team), and
  the week view links no recap (the video's title names both teams)
- the bracket covers the top seed's bye with the Wild Card round
- a team page leaves the game out of its schedule altogether, since a row
  says the team got there, and never opens on it, whatever the URL says

### Watching a game: one place per game

Past the week caught up through, a game is shown up to the viewer's **place**
in it: the furthest play whose result they have seen (`src/lib/watch-progress.ts`,
stored in the browser). Watching a replay, following live and uncovering are
all ways of moving it; nothing past it is shown. Once the place reaches the
end of a game that is over, the game is **seen to the end** (`finished`), and
`isShown` treats it like a week caught up through: panel, schedule rows and
playoff gates show its result. The record and standings count it if it is
in the week after the one caught up through (`counts`). Over means the summary says so as well as the
scoreboard, since the scoreboard can call a game before the summary has its
last plays.

- the place only moves forward. A play once seen cannot be unseen, so
  stepping back, pausing early or watching again from kickoff leaves it
  where it was, and a game seen to the end stays so. Only **Hide all** in
  the spoilers control clears it, for every game at once. A snap paused
  while still lined up was never played, so the play before it is the place
- before any of it is watched, the panel offers **Watch from kickoff** in
  place of the feed, over an empty field and masked score; the plays are
  not even fetched until then
- partway through, the score row, field and feed stand at the place, the feed
  newest first, with **Resume** leading; picking plays and stepping back
  browse what was seen without moving the place, the feed and score row
  standing at the play on the field, and stepping forward past it is
  watching
- the place never stands in for how far along the game is. A schedule row
  shows the game's own state — its clock while live, Final once over — and
  its result once seen to the end. A league row also shows a live game's
  score while the viewer's place is its newest play (the scoreboard's
  `lastPlayId`, which is the summary's play id; `isCaughtUpLive`), and
  covers it again when a play arrives that they have not seen. While the score row stands at a play, the
  panel's top line adds the game's own state beside it ("Live · Q4+",
  "Final"), under the same overtime rule as everywhere

Watching live is being at the newest play. A replay that reaches the end of a
game under way waits after it, on the game as it now stands, and plays each
new snap out as it arrives (`play-arrivals.ts` notes when each one did), so
the place follows the game. A viewer whose place is the newest play sees
the game as it stands too, without watching on.
Pausing or leaving stops it there; **Resume** replays from the place, at any
speed, and on reaching the newest play is live again. Followed to the final
play, the game is seen to the end.

**Time away does not count.** While the page is hidden or the machine is
asleep nobody is watching, so a running replay stands still, and the place
with it, whether the game is live or long over. Coming back, it runs on
from the frame it was left on. A replay runs on `watchTime()`
(`src/lib/clock.ts`), the clock less every absence; a sleep the page was
never told of shows as a gap between ticks. What came of a live game
meanwhile lands at once, and if it is a backlog:

- with the result covered, the replay plays on from where it was left, with
  a speed and **Live** beside it. It never jumps: that would show the score,
  and cannot be undone
- with the result shown, a replay that was live goes straight to the newest
  play, and **Catch up** plays from the last one seen. It is offered until
  the viewer takes a control, or live has gone on five more plays

A connection lost and found again is the same. A replay running with the
result shown is let go when the result is covered again, since how far it
had got is not the viewer's place.

While a replay runs, live or not, the screen is kept awake (`useWakeLock`,
the browser's Screen Wake Lock), so a phone left on the table does not dim
mid-drive, and a game under way with its result shown is always followed.
Paused, ended or never started, it sleeps as usual. The browser drops the
lock whenever the page is hidden, so it is asked for again on return; where
it is missing or refused, nothing is said.

Every way into a game is a control that says what it does. Prefer an
obvious control to a hidden gesture, and never explain a hidden gesture in
text: make it a control instead. The panel's eyebrow label and a covered
score are shortcuts besides: a live game's **Live** label joins at the
newest play (with the result shown, it goes back to following), a finished
game's **Final** label sees the game to the end (`finishGame()`), and
tapping a covered score does the same as its label. A recap is watched
outside the app and moves nothing.

The place reveals nothing unseen, so it does not expire.

### Broadcast delay

A viewer following a game on the radio or TV, which runs behind the data,
often by more than a minute, can hold that game back to match. Nobody knows
that in seconds, so they are never asked: they point at the play being
called. Caught up with a game, the speed control's place holds a radio glyph
and how far behind the game is held ("Live", or "−1:56"). It opens
`BroadcastStrip` in the playback controls' place, and only while it is being
set: the check, a press outside or Escape puts the controls back.

The strip is the last few plays drawn as the spoilers strip draws weeks, as
many as fit: those the broadcast has reached solid, those past it hatched.

- tapping a play matches it: the delay is how long ago ESPN says it was
  played (`delayMatching()`), by the device's clock. Held, a play is on the
  field to compare and is matched as it is let go, so it can be held until
  it is heard; a scroll begun there matches nothing
- only plays the viewer has seen are drawn. Anything more held back is one
  bare hatch, the same width whatever is in it, that takes no taps, so the
  strip never says that something has happened. **Next play** takes one play
  from it, for a broadcast that has got ahead, and with none held does
  nothing and does not say so
- the matched play is always on the strip with the one before it, so a
  narrow one reaches as far back as a wide one, a few plays at a time
- **Live** and **Next play** are there from the start, disabled with no
  delay: a control that came as a play was matched would come under the
  finger, and take the click that follows a tap

**The strip is the only thing that changes the delay.** Stepping, skipping,
picking a play and pausing move what is on the field, and the way back, a
live dot and the delay where **Live** would be, returns to the broadcast.

It is kept per game in the browser, up to `maxDelayS`, with the last one
chosen (`src/lib/broadcast-delay.ts`): a game with none of its own starts at
that when it is opened, so joining it does not give away the minute the
broadcast is behind.

Everything about the game waits for it, so nothing is known before the
broadcast tells it:

- each play is available its delay after ESPN says it was played, or when it
  arrives if that is later (`playAvailableAt()`), and the replay paces from
  then. A play ESPN gives no time takes the one before's. Measured from the
  play and not its arrival, a match holds through a slow poll, time away and
  a reload
- matched further back, the game goes back with it: the field, feed and
  score row stand where the broadcast is. The viewer's place stays, since
  what was seen stays seen
- the game's own clock, on schedule rows and beside the score row, is the one
  from the delay ago (`game-clocks.ts` keeps each game's from the scoreboard
  polls for as long as the longest delay). A page not open that long does not
  know it, and a row then says only that the game is live
- the panel takes nothing from the scoreboard, which is ahead: its clock and
  situation are those noted after the broadcast's play
- a game ESPN calls final still reads as live until the broadcast reaches its
  last play, or on a row until that delayed clock reaches the end
  (`broadcastPhase()`), so neither the panel nor a row says Final first

### Dates render in a named time zone

Kickoff dates and times go through `src/lib/dates.ts`, which formats for the
zone it is given in `en-US`, never the host's. The prerendered markup uses
the league's zone (Eastern), and `useTimeZone()` keeps it through hydration,
then switches to the viewer's, so the build machine's zone never reaches a
page or mismatches the markup.

### One shared clock

All time-dependent UI reads `useNow()`, backed by one module-level interval in
`src/lib/clock.ts`. It returns `null` until mounted so SSR output is stable. Do
not add component-local `setInterval` clocks. It also keeps when the page was
hidden or the machine asleep, for `watchTime()`, and tells
`subscribeToReturn()` as either ends, which has Query refetch what is stale.

The clock ticks once a second. A subscriber can request a finer interval (a
running replay uses 100ms); the interval speeds up only while such a subscriber
exists, and other subscribers are still notified once a second.

### Layout

On a team page from `md` up, the page is exactly the viewport and does not
scroll: the header is fixed, and the schedule rail and detail panel scroll
independently, with the selected week kept in view. Below `md` the page
scrolls normally, the field and its transport stick to the top, so a
replay can be followed from anywhere in the feed, and the schedule's bar
keeps to the bottom. A phone on its side watching a game is neither: the
panel is the viewport (see the team page).

The site is meant to be installed on a phone, so it is laid out for touch:
every control has at least about 36px to tap (padding past the glyph, not a
bigger glyph), controls set `touch-action: manipulation` so quick repeated
taps never zoom, nothing depends on hover or a `title` tooltip for meaning,
and the root `main` pads by the safe-area insets so an installed page is not
under the notch or home indicator, and covers the top inset with its
background, since the status bar is translucent and the page scrolls under it.

### The design system

`src/styles/design-system.test.ts` holds what a test can of what follows.

- **Colour** is a token in `globals.css`'s `@theme`: surfaces (sunken,
  base, raised), edges, inks (ink, muted, faint), the accent, and the
  status and field colours. A component colours only with them: never
  Tailwind's palette, a hex or an `oklch`. Every ink reads at 4.5:1 or
  better on the surface and the raised surface, faint included.
- A colour wanted where the stylesheet does not reach (`FALLBACK_STYLE`,
  the browser's and an installed app's bars) is `PALETTE`
  (`src/lib/palette.ts`), the token as hex. The icons' ground is
  `ICON_GROUND`, a shade above the page.
- **Type** is Tailwind's scale, with `text-micro` (11px) below it and
  `tracking-eyebrow` for small capitals; no arbitrary sizes.
  `label-eyebrow` is an eyebrow label; `stat-figure` a score's figures, the
  size the caller's.
- **Controls** take their classes from `control()`
  (`src/components/common/control.ts`): a tone at rest (faint, muted,
  accent), a step brighter hovered and faded disabled, and a shape: a
  `glyph` whose hit area reaches past it without taking room, an `icon`
  (a glyph filled when hovered, as a box is, where there is no room for a
  box), a line of `text`, or a `box` of its own (32, 36 or 44px). Add only what it leaves
  open (text size, weight, layout); `cn` does not merge, so a colour,
  padding or size added to it is settled by the stylesheet's order, not
  the call. A row that is selected (a schedule row, a play, a week) draws
  its own selection.
- The pointer is the base layer's (`button:not(:disabled)`): no component
  sets `cursor-*`, nor `touch-action`.
- On a phone, `Sheet` is the menu and `StepperBar` the bar along the
  bottom: the league's week stepper and a team's schedule bar.

### The stylesheet's layers

Tailwind writes every rule into a cascade layer (`theme`, `base`,
`components`, `utilities`). The rules at the end of `globals.css`, outside
any `@layer` block (the `.animate-*` ones), are not in one. That decides
more than it seems:

- An unlayered rule beats every layered one, whatever its specificity, and
  still applies in a browser that drops the layers.
- An `!important` inside a layer beats any outside one, `!important` or not.
  Tailwind's preflight hides `[hidden]` that way, so no CSS outside the
  layers can show an element carrying the `hidden` attribute. To have such
  CSS reveal something, hide it with an inline style and show it with
  `!important` (`[data-too-old]`).
- The minifier builds for the browsers Next targets (Chrome 111 and up) and
  drops what it takes to be overridden, such as declarations before an
  `all` in the same rule. CSS for an older browser is inlined from
  TypeScript (`FALLBACK_STYLE`), not written in `globals.css`.
- Every theme colour is `oklch`, which a browser older than that cannot
  read: it draws the page white with black text. So `oklch` is the test for
  a browser too old to draw the site.

### Dark-only; logos from ESPN's CDN

No theme toggle. Only the dark logo variant is used (`pickLogoHref`).

Logos are **not committed** (they are the NFL's artwork) and not copied: a
public site redistributing them would be worse than linking them. `Team.logo`
is ESPN's CDN URL, and a team ESPN has no logo for reads as `logo: null`.

ESPN ships a true dark logo for only ten teams, so `TeamLogo` adds a thin light
halo under every one; otherwise dark logos (e.g. Carolina's) disappear against
the background.

Render logos through `TeamLogo`, not `<img>`: it reserves the box for a team
with no logo so rows do not shift, and keeps the logo decorative unless
`labelled` is passed. It asks ESPN's resizer (`logoAt()`) for a 96px copy of
the mark, one file per team shared by every box and page: the originals are
500px (Green Bay's 4096), a couple of megabytes for a page that draws them
at 20px, and the CDN caches them for minutes where it keeps the small ones
for a day.

### Analytics and discoverability

`VercelAnalytics` (in the root layout) mounts Vercel Analytics and Speed
Insights, Vercel's anonymous page views and load times. A browser that asks
not to be tracked (Global Privacy Control or Do Not Track, `asksNotToTrack()`,
`src/lib/tracking.ts`) sends neither. Nothing else is collected.

`src/lib/site.ts` holds the site's name, URL and description. The root
layout sets `metadataBase`, a title template and Open Graph tags from it,
with `public/og.png` (the site's mark, rendered from `icon.svg`) as the card;
`robots.ts` and `sitemap.ts` (the home page and every team page) are
metadata routes, prerendered like everything else. Every page states its
whole title, description, canonical address and share tags through
`pageMetadata()` (`src/lib/metadata.ts`), since Next replaces a layout's
Open Graph tags whole and a page without its own would share as the home
page. A team page is titled by the team's name ("Minnesota Vikings |
Quiet Football"), from `TEAM_NAMES` (`src/lib/teams.ts`), so the
export can name it before ESPN is asked, and names the team's recap feed as
an `alternate` for a feed reader to find. The layout names the site in
JSON-LD (`WebSite`). Keep copy terse.

The site is installable: `manifest.ts` is a metadata route too, and its
icons (`public/icon-*.png`, plus `app/apple-icon.png` for iOS) are the mark
from `icon.svg` on the site's background, rendered with sharp; the maskable
one keeps the mark inside the safe zone. There is no service worker: nothing
works offline, since every page reads ESPN.

### Static export

`next.config.js` sets `output: "export"` and `images.unoptimized`. There is
no server code: no route handlers, server actions, middleware or
`next/headers`. A page component only renders a client component. Anything
that needs the URL's query string reads it with `useSearchParams` under a
`Suspense` boundary.

---

## Repository Rules

### Pre-Commit Validation

- No job is finished until you have run `pnpm run pre-push`
- This runs: format check -> lint -> typecheck -> test -> **build**

### Code Quality

- **NEVER use TypeScript `any`** -- `unknown` with Zod validation at the boundary
- NEVER add version suffixes to names (`processV2`, `handleNew`, `ClientOld`)
- NEVER add historical comments -- code describes current state, git shows history
- NEVER skip tests for complex business logic
- Shared test fixtures live in `src/lib/test-utils/fixtures.ts` and use real
  ESPN team ids. Fixtures are written by hand: never commit a captured ESPN or
  YouTube payload
- A hook that reads a query is tested under `queryWrapper()` with `stubFetch()`
  (`src/lib/test-utils/query.tsx`); no test reaches the network. A whole page
  is tested against `stubLeague()` (`src/lib/test-utils/league.ts`), a few
  games served as ESPN would serve them

### React

- `react-hooks/refs` and `react-hooks/set-state-in-effect` are errors. Do not
  return a `RefObject` from a hook (pass one in instead), and do not call
  `setState` synchronously in an effect body — subscribe to an external store or
  fire from a callback.

### Dependencies

- Versions are **pinned exactly**. `minimumReleaseAge` (7 days) rejects
  freshly published packages.
- `pnpm-workspace.yaml` holds the supply-chain settings, including the
  `allowBuilds` allowlist for packages needing build scripts.
- There are no settings and no runtime environment: every URL the app reads
  is a constant.

---

## Commands

```bash
pnpm dev                    # local dev server
pnpm run pre-push           # REQUIRED before commit
pnpm run check              # lint + typecheck + tests
pnpm build                  # the static site, in out/
```

There are no data commands: the browser fetches everything.

### Checking the UI in a headless browser

A headless Chrome cannot see the schedule: the page's fetches to ESPN fail
inside it, so it renders "The season could not be loaded", even though
`curl` from the shell reaches ESPN fine. Do not conclude the page is broken
from a headless screenshot showing that message. Screenshots and DOM
measurements from headless Chrome are only useful for the chrome around the
data (header, switch, empty and loading states).

To check a layout that depends on the schedule, either:

- test it under `vitest` with fixtures (`src/lib/test-utils/fixtures.ts`), where
  `stubFetch()` supplies the data. jsdom does not lay anything out, so
  this checks structure and text, not overlap or widths.
- or say what was not checked visually and ask the user to look on their device.
  Do not claim a layout is fixed from arithmetic alone.

Driving headless Chrome by hand: `chrome-headless-shell` from
`~/.cache/ms-playwright` with `--remote-debugging-port`, then
`Emulation.setDeviceMetricsOverride` for a phone width. Remember the data will
not arrive, so do not spend time waiting for it.

- For a quick look, `--screenshot=/absolute/path.png` with
  `--window-size=390,844` and the URL writes one and exits. Turning
  scripts off or injecting one needs the protocol (`Page.captureScreenshot`).
- Serve `out/` itself at a server's root, since its assets are linked
  from `/_next/`:

  ```bash
  python3 -I -m http.server 8765 --directory out
  ```

  Pages are files, not directories: ask for `/about.html` and
  `/team/MIN.html`.

- To see a page with scripts off, call `Emulation.setScriptExecutionDisabled`
  before navigating; `noscript` content then renders. A script given to
  `Page.addScriptToEvaluateOnNewDocument` runs only after `Page.enable`.
- To see what an old browser draws, edit a copy of `out/`: delete every
  `@layer` block from `_next/static/css/*.css` for one without cascade
  layers, or rename `oklch(` there for one without `oklch`. Then make the
  `FALLBACK_STYLE` condition hold, since this Chrome has `oklch`: replace
  `color:oklch(0% 0 0)` in the pages with an invalid colour. To test
  `Supported` as well, wrap `CSS.supports` in an injected script so that it
  rejects `oklch`.
