import { useState } from "react";
import { arenaDef } from "@mini-sumo/shared";
import { gameStore, roomManager } from "../network/RoomManager";
import { KeyCap, useHotkey, useKeyboardUi } from "./Hotkey";
import { settingsStore } from "../settings";
import { useStore } from "../store";
import { ArenaPlacement } from "./Results";

const BASE = import.meta.env.BASE_URL;

/**
 * Shows the player's place after a ring-out, then the spectating controls if they keep watching.
 */
export function OutActions() {
  const keyboard = useKeyboardUi();
  const game = useStore(gameStore);
  const [watching, setWatching] = useState(false);
  const stage = useStore(settingsStore).introStage;
  const intro = stage === "firstPlaying" || stage === "secondPlaying";
  const you = game.players.find((player) => player.isYou);
  const goHome = () => void roomManager.leave();
  useHotkey(["KeyH"], goHome);
  if (!intro && !watching && arenaDef(game.arenaId) && you && you.placement > 1 && you.placement <= game.players.length) {
    return <ArenaPlacement player={you} onHome={goHome} onWatch={() => setWatching(true)} keyboard={keyboard} />;
  }
  return (
    <div className="out-actions">
      <p className="plank-label out-actions__note" role="status">
        {intro ? "That's okay! Every wrestler needs practice. Take a breath and try again!" : "You're out! Watching the rest of the bout"}
      </p>
      <button type="button" className="art art--out-home" onClick={goHome} aria-label="Return home" aria-keyshortcuts="H">
        <img src={`${BASE}ui/btn-return-home.webp`} alt="" width={360} height={110} draggable={false} />
        {keyboard && <KeyCap>H</KeyCap>}
      </button>
    </div>
  );
}
