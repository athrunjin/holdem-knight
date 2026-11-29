import { cents, type Game, playerResult } from "@holdem-knight/core";
import { createFileRoute } from "@tanstack/react-router";
import { GameListRow } from "@/components/game/GameListRow";
import { FoldHeading, HistorySection } from "@/components/game/HistorySection";
import { Page } from "@/components/Page";
import { PlayedHistory } from "@/components/players/PlayedHistory";
import { RoleSwitch, useRole } from "@/components/RoleSwitch";
import { type MyAssignment, useMyAssignments } from "@/data/assignments";
import { useGames } from "@/data/games";
import { ownSpaces, usePlayerGames } from "@/data/player-games";
import { useSession } from "@/data/session";
import { useGameSummaries } from "@/data/summaries";
import { t } from "@/i18n";
import { DEFAULT_HISTORY_VIEW, type HistoryState } from "@/lib/game-history";
import { useListReturn } from "@/lib/list-return";
import { hostNameOf, hostNames, type PlayedGame, playedGames } from "@/lib/played-games";
import { parseBoolean, useStoredState } from "@/lib/stored-state";

export const Route = createFileRoute("/")({
  component: SessionsPage,
});

interface GameSectionProps {
  title: string;
  games: readonly Game[];
  /** Where the fold is kept between visits */
  storageKey: string;
}

/** Games still under way, unfolded until it is left folded. Left out of the page while it has none. */
function GameSection({ title, games, storageKey }: GameSectionProps) {
  const [open, setOpen] = useStoredState(storageKey, true, parseBoolean);
  if (games.length === 0) return null;

  return (
    <section>
      <FoldHeading title={title} count={games.length} open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <ul className="mt-1 flex flex-col gap-2">
          {games.map((game) => (
            <GameListRow key={game.id} game={game} />
          ))}
        </ul>
      )}
    </section>
  );
}

function HostGames() {
  const { data: games, isPending } = useGames();
  if (isPending || !games) return null;
  return <HostGameList games={games} />;
}

/** The games once they are read, so the page can go back to where it was left. */
function HostGameList({ games }: { games: readonly Game[] }) {
  useListReturn("/");
  const settled = games.filter((game) => game.status === "settled");

  return (
    <div className="flex flex-col gap-2 pb-6">
      {games.length === 0 && (
        <div className="space-y-2 px-1 py-6 text-center">
          <p className="text-lg font-medium">{t.gamePages.list.noGamesYet2}</p>
          <p className="text-sm text-muted">{t.gamePages.list.tapNewGameBelowToRecord}</p>
        </div>
      )}
      <GameSection
        title={t.gamePages.list.inProgress}
        games={games.filter((game) => game.status === "open")}
        storageKey="games-list.open"
      />
      <GameSection
        title={t.gamePages.list.settling}
        games={games.filter((game) => game.status === "settling")}
        storageKey="games-list.settling"
      />
      <HistorySection games={settled} />
    </div>
  );
}

/** The played games unfolded, over everything they span, newest first. */
const PLAYED_HISTORY: HistoryState = {
  open: true,
  view: { ...DEFAULT_HISTORY_VIEW, period: "all" },
};

/** The Player face's frame, as the Host face's: its states one under another, with its foot. */
const PLAYER_FACE = "flex flex-col gap-2 pb-6";

/**
 * Said where there is no game to list (signed out, a guest, or none played yet), and where the
 * hosts' games could not be read: where the Host face says it has no game.
 */
function PlayedNote({ offline, none }: { offline: boolean; none: boolean }) {
  return (
    <div className="space-y-2 px-1 py-6 text-center">
      {offline && <p className="text-xs text-muted">{t.me.played.offline}</p>}
      {none && <p className="text-sm text-muted">{t.gamePages.list.gamesYouPlayInAsA}</p>}
    </div>
  );
}

/**
 * The settled games the account played, its own and every host's that assigned it a record (ADR
 * 0058), as 我的's Player face lists them in its 牌局 card: each tagged with whose it is, opening
 * its settlement page or its read-only page. Only signed in; games in progress stay out.
 */
function PlayerGames() {
  const session = useSession();
  const { data: summaries } = useGameSummaries();
  const assignments = useMyAssignments();
  const copies = usePlayerGames();
  const signedIn = session.status === "signed-in";
  if (!signedIn) {
    if (session.status === "loading") return null;
    return (
      <div className={PLAYER_FACE}>
        <PlayedNote offline={false} none />
      </div>
    );
  }
  // Until what is listed is read, nothing, so the list does not grow under the reader
  if (summaries === undefined || assignments.isLoading || copies.isLoading) return null;
  const mine = ownSpaces(session.userId);
  // Never one of the account's own spaces, whose copies are other players'
  const hosts = (assignments.data ?? []).filter(
    ({ status, spaceId }) => status === "confirmed" && !mine.has(spaceId),
  );
  const games = playedGames(summaries, hosts.length > 0 ? (copies.data ?? []) : [], mine);
  // Known to be there, and not read, as on 我的
  const offline = hosts.length > 0 && copies.data === null;
  return (
    <div className={PLAYER_FACE}>
      {(offline || games.length === 0) && (
        <PlayedNote offline={offline} none={games.length === 0} />
      )}
      {games.length > 0 && <PlayedList games={games} hosts={hosts} />}
    </div>
  );
}

/** The games once they are read, so the page can go back to where it was left. */
function PlayedList({
  games,
  hosts,
}: {
  games: readonly PlayedGame[];
  /** The confirmed assignments, oldest first */
  hosts: readonly MyAssignment[];
}) {
  useListReturn("/");
  const names = hostNames(hosts);
  return (
    <PlayedHistory
      games={games.map((game) => ({
        id: game.id,
        startedAt: game.startedAt,
        row: {
          day: game.day,
          host: game.own ? t.me.played.me : hostNameOf(names, game.spaceId),
          currency: game.currency,
          chipRatio: game.chipRatio,
          smallBlindChips: game.smallBlindChips,
          bigBlindChips: game.bigBlindChips,
          playedMs: game.playedMs,
          result: game.players[0] ? playerResult(game.players[0]) : cents(0),
          opens: game.own
            ? { own: true, gameId: game.gameId }
            : { own: false, spaceId: game.spaceId, gameId: game.gameId },
          // Each game leads back here, not to 我的
          from: "games",
        },
      }))}
      anyGames={games.length > 0}
      // The Host face's settled section, by its name
      title={t.gamePages.list.pastGames}
      storageKey="games-list.played"
      initial={PLAYED_HISTORY}
      plain
    />
  );
}

function SessionsPage() {
  const [role, setRole] = useRole();

  return (
    <Page title={t.gamePages.list.game} actions={<RoleSwitch role={role} onChange={setRole} />}>
      {role === "host" ? <HostGames /> : <PlayerGames />}
    </Page>
  );
}
