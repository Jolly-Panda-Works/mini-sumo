import { track } from "../analytics";
import { useEffect, useState, type ReactNode } from "react";
import { adBreak, noteBoutFinished } from "../network/ads";
import { addFriendById, friendsAvailable, friendsStore, loadFriends } from "../network/friendsClient";
import { pushToast, showError } from "../uiStore";
import { gameStore, roomManager, type UIPlayer } from "../network/RoomManager";
import { useStore } from "../store";
import { economyStore } from "../network/economyClient";
import { settingsStore } from "../settings";
import { GreenArtButton } from "./ArtButtons";
import { afterIntroResult } from "./introProgress";
import { audio } from "../audio/AudioManager";
import { avatarSrc } from "./Avatar";
import { KeyCap, useHotkey, useKeyboardUi } from "./Hotkey";

import { persian } from "../locale";

const BASE = import.meta.env.BASE_URL;

/**
 * Results in the scoreboard frame (public/ui/results-board.webp): the headline on the top
 * plaque, the actual players, the coins won in the prize panel and the buttons in the dark
 * area at the bottom. Positions are measured from the art.
 */
export function Results() {
  const game = useStore(gameStore);
  const you = game.players.find((p) => p.isYou);
  const isHost = Boolean(you?.isHost);
  const economy = useStore(economyStore);
  const result = economy.lastResult;
  const arena = economy.catalog?.arenas.find((a) => a.id === game.arenaId);
  const settings = useStore(settingsStore);
  const intro = settings.introStage === "firstPlaying" || settings.introStage === "secondPlaying";
  const continueIntro = () => {
    if (!result) return;
    settingsStore.update({ introStage: afterIntroResult(settings.introStage, game.winnerId === you?.id && !game.isDraw) });
    void roomManager.leave();
  };
  const paid = !intro && (arena?.entryFee ?? 0) > 0;
  const winner = game.players.find((p) => p.id === game.winnerId);
  const byId = new Map(game.players.map((p) => [p.id, p]));
  const standings = game.standings.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  const seconds = Math.ceil(game.remainingMs / 1000);
  const won = result ? result.prize + result.rewards + (result.levelReward ?? 0) : 0;
  const lost = paid && result && won === 0 && result.kind === "settled" ? result.entryFee : 0;

  let headline = "It's a draw!";
  if (winner) headline = winner.isYou ? "You win!" : `${winner.name} wins!`;

  useEffect(() => {
    audio.sample("menu-open");
    if (!intro) noteBoutFinished();
  }, []);

  const playAgain = () => {
    track("rematch_requested", { arena_id: game.arenaId, previous_result: game.isDraw ? "draw" : winner?.isYou ? "win" : "loss" });
    const arenaId = game.arenaId;
    void roomManager.leave().then(adBreak).then(() => roomManager.enterArena(arenaId, settingsStore.get().name));
  };
  // Keyboard: H for Home, Enter for Play again / Rematch.
  const keyboard = useKeyboardUi();
  const goHome = () => intro ? continueIntro() : void roomManager.leave().then(adBreak);
  const next = intro ? continueIntro : paid ? playAgain : isHost ? () => roomManager.rematch() : null;
  useHotkey(["KeyH"], goHome);
  useHotkey(["Enter", "NumpadEnter"], () => next?.(), next !== null);

  return (
    <ResultsBoard rowCount={standings.length} headline={headline} cue={game.winnerId || "draw"}>
      {standings.map((p, i) => (
        <ResultPlayerRow key={p.id} player={p} index={i} showFriendAction />
      ))}

      <div className="results-board__rewards">
        <div className="reward-frame reward-frame--coin" aria-label={won > 0 ? `You won ${won} Sumo Coins` : "No coins this time"}>
          <span data-rive-cue={String(won || lost)} className="reward-frame__value">{won > 0 ? `+${won.toLocaleString("en-US")}` : lost > 0 ? `-${lost.toLocaleString("en-US")}` : "0"}</span>
        </div>
        {(result?.xp ?? 0) > 0 && <div className="reward-frame reward-frame--xp" aria-label={`${result?.xp} XP`}>
          <span data-rive-cue={String(result?.xp)} className="reward-frame__value">+{result?.xp}</span>
        </div>}
      </div>

      <div className="results-board__bottom">
        <div className="results-board__buttons">
          {intro ? <GreenArtButton label="CONTINUE" disabled={!result} onClick={continueIntro} /> : <>
          <ResultHomeButton onClick={goHome} keyboard={keyboard} />
          {paid ? (
            <button className="art-btn" onClick={playAgain} aria-label={`Play again for ${arena?.entryFee ?? 0} Sumo Coins`} aria-keyshortcuts="Enter">
              <img src={`${BASE}ui/btn-play-again.webp`} alt="" width={360} height={113} draggable={false} />
              {keyboard && <KeyCap>Enter</KeyCap>}
            </button>
          ) : isHost ? (
            <button className="art-btn" onClick={() => roomManager.rematch()} aria-label="Rematch" aria-keyshortcuts="Enter">
              <img src={`${BASE}ui/btn-rematch.webp`} alt="" width={360} height={114} draggable={false} />
              {keyboard && <KeyCap>Enter</KeyCap>}
            </button>
          ) : null}
          </>}
        </div>
        <p className="results-board__info">
          {paid ? `Home in ${seconds}s` : !isHost ? `Lobby in ${seconds}s` : ""}
        </p>
      </div>
    </ResultsBoard>
  );
}

/** Top of each place row on the board (% of its height). */
const ROWS = [19.4, 28.4, 37.7, 46.8];

export function ArenaPlacement({ player, onHome, onWatch, keyboard }: {
  player: UIPlayer;
  onHome: () => void;
  onWatch: () => void;
  keyboard: boolean;
}) {
  return (
    <ResultsBoard rowCount={player.placement} headline="Match in progress">
      {ROWS.slice(0, player.placement - 1).map((top) => (
        <div key={top} className="results-board__row" style={{ top: `${top}%` }}>
          <img className="results-board__avatar results-board__avatar--unknown" src={`${BASE}avatars/unknown.webp`} alt="Place undecided" width={160} height={160} />
        </div>
      ))}
      <ResultPlayerRow player={player} index={player.placement - 1} />
      <div className="results-board__bottom">
        <div className="results-board__buttons">
          <ResultHomeButton onClick={onHome} keyboard={keyboard} />
          <GreenArtButton label="KEEP WATCHING" className="results-board__watch" onClick={onWatch} />
        </div>
      </div>
    </ResultsBoard>
  );
}

function ResultsBoard({ rowCount, headline, cue, children }: {
  rowCount: number;
  headline: string;
  cue?: string;
  children: ReactNode;
}) {
  const compact = rowCount === 2 || rowCount === 3;
  return (
    <div className="overlay">
      <section className="results-board" style={compact ? { backgroundImage: `url(${BASE}ui/results-board-${rowCount}.webp)` } : undefined}
        aria-label={cue ? "Round results" : "Your placement"} aria-live="polite">
        <h2 data-rive-cue={cue} className="results-board__title">{headline}</h2>
        {persian && ROWS.slice(0, compact ? rowCount : ROWS.length).map((top, index) => (
          <span key={top} className="results-board__rank-fa" style={{ top: `${top}%` }} aria-hidden="true">
            {["اول", "دوم", "سوم", "چهارم"][index]}
          </span>
        ))}
        {children}
      </section>
    </div>
  );
}

function ResultPlayerRow({ player: p, index, showFriendAction }: { player: UIPlayer; index: number; showFriendAction?: boolean }) {
  return (
    <div data-rive-cue={`results-${index}`} className={`results-board__row${p.isYou ? " results-board__row--you" : ""}`} style={{ top: `${ROWS[index]}%` }}>
      <img className="results-board__avatar" src={avatarSrc(p.appearance.avatar)} alt="" width={160} height={160} />
      <span className="results-board__name"><span translate="no">{p.name}</span>{p.isYou && <> (<span>You</span>)</>}</span>
      <div className="results-board__action">
        {showFriendAction && !p.isYou && p.accountId && <AddFriend accountId={p.accountId} name={p.name} />}
      </div>
      <span className="results-board__note">
        {!p.connected || p.elimReason === "left" ? "Left" : p.alive ? "In the ring" : "Out"}
      </span>
    </div>
  );
}

function ResultHomeButton({ onClick, keyboard }: { onClick: () => void; keyboard: boolean }) {
  return (
    <button className="art-btn" onClick={onClick} aria-label="Home" aria-keyshortcuts="H">
      <img src={`${BASE}ui/btn-home.webp`} alt="" width={360} height={114} draggable={false} />
      {keyboard && <KeyCap>H</KeyCap>}
    </button>
  );
}

/** Friend request to someone from this bout (online; bots accept by themselves). */
function AddFriend({ accountId, name }: { accountId: string; name: string }) {
  const friends = useStore(friendsStore);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (friendsAvailable() && !friendsStore.get().data) void loadFriends().catch(() => undefined);
  }, []);
  if (!friendsAvailable()) return null;
  const data = friends.data;
  if (data?.friends.some((f) => f.accountId === accountId)) return <span className="results-board__friend">Friend</span>;
  const pending = sent || data?.outgoing.some((f) => f.accountId === accountId);
  if (pending) return <span className="results-board__friend">Sent</span>;
  return (
    <button
      type="button"
      className="art results-board__add"
      aria-label={`Add ${name} as a friend`}
      onClick={async () => {
        try {
          await addFriendById(accountId);
          setSent(true);
          pushToast(`Friend request sent to ${name}`, "info");
        } catch (error) {
          void showError("Couldn't add friend", error instanceof Error ? error.message : "Try again.");
        }
      }}
    >
      <img src={`${BASE}ui/btn-add.webp`} alt="" draggable={false} />
    </button>
  );
}
