import { useEffect, useRef, useState, type PointerEvent } from "react";
import { vibrate } from "../haptics";
import { inputController } from "../input/InputController";
import { gameStore } from "../network/RoomManager";
import { settingsStore } from "../settings";
import { useStore } from "../store";

/** Max knob travel in px. */
const RADIUS = 56;
/** Half the base size, used to keep a floating base on screen. */
const BASE_HALF = 75;
const DEADZONE = 0.12;

interface StickState {
  active: boolean;
  /** Base centre relative to the touch zone. */
  bx: number;
  by: number;
  /** Knob offset from the base centre. */
  kx: number;
  ky: number;
}

/**
 * Mobile controls: a joystick on the left and a dash button on the right in manual mode.
 * - Floating joystick (default): touch anywhere in the left part of the screen and the
 *   stick appears under your thumb.
 * - Fixed joystick: always in the bottom-left corner.
 * Both work with multi-touch, so you can steer and dash at the same time.
 */
export function TouchControls() {
  const game = useStore(gameStore);
  const { joystick, dashMode } = useStore(settingsStore);
  useEffect(() => () => { inputController.setTouchVector(0, 0); }, []);
  const you = game.players.find((p) => p.isYou);
  const zoneRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [stick, setStick] = useState<StickState>({ active: false, bx: 0, by: 0, kx: 0, ky: 0 });
  const floating = joystick !== "fixed";

  const restingBase = () => {
    const zone = zoneRef.current;
    const height = zone?.clientHeight ?? 300;
    return { bx: BASE_HALF + 20, by: height - BASE_HALF - 20 };
  };

  const move = (clientX: number, clientY: number, base: { bx: number; by: number }) => {
    const rect = zoneRef.current!.getBoundingClientRect();
    let dx = clientX - rect.left - base.bx;
    let dy = clientY - rect.top - base.by;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    setStick({ active: true, ...base, kx: dx, ky: dy });
    let nx = dx / RADIUS;
    let ny = dy / RADIUS;
    if (Math.hypot(nx, ny) < DEADZONE) {
      nx = 0;
      ny = 0;
    }
    inputController.setTouchVector(nx, ny);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== null || !zoneRef.current) return;
    const rect = zoneRef.current.getBoundingClientRect();
    let base = restingBase();
    if (floating) {
      // Centre the stick under the thumb, kept fully inside the zone.
      base = {
        bx: Math.min(Math.max(e.clientX - rect.left, BASE_HALF), rect.width - BASE_HALF),
        by: Math.min(Math.max(e.clientY - rect.top, BASE_HALF), rect.height - BASE_HALF),
      };
    } else if (Math.hypot(e.clientX - rect.left - base.bx, e.clientY - rect.top - base.by) > BASE_HALF * 1.4) {
      return; // fixed mode: only react near the stick
    }
    pointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    move(e.clientX, e.clientY, base);
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === pointerId.current) move(e.clientX, e.clientY, stick);
  };

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    setStick((s) => ({ ...s, active: false, kx: 0, ky: 0 }));
    inputController.setTouchVector(0, 0);
  };

  if (you && !you.alive) return null; // out of this round: nothing to control

  const base = stick.active ? stick : { ...restingBase(), kx: 0, ky: 0 };

  return (
    <div className="touch" onContextMenu={(e) => e.preventDefault()}>
      <div
        ref={zoneRef}
        className={`touch__zone${floating ? " touch__zone--floating" : ""}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onLostPointerCapture={onUp}
        role="application"
        aria-label="Movement joystick: drag to move"
      >
        <div
          className={`joystick${stick.active ? " joystick--active" : ""}`}
          style={{ transform: `translate(${base.bx - BASE_HALF}px, ${base.by - BASE_HALF}px)` }}
        >
          <span className="joystick__knob" style={{ transform: `translate(${base.kx}px, ${base.ky}px)` }} />
        </div>
      </div>

      {dashMode === "manual" && (
        <DashButton cooldown={you?.dashCooldownMs ?? 0} total={you?.dashCooldownTotalMs ?? 3000} />
      )}
    </div>
  );
}

function DashButton({ cooldown, total }: { cooldown: number; total: number }) {
  const dashPointer = useRef<number | null>(null);
  const ready = cooldown <= 0;
  const progress = 1 - Math.min(1, cooldown / Math.max(1, total));

  return (
    <button
      data-rive-cue={ready ? "dash-ready" : undefined}
      className={`dash-btn dash-btn--art${ready ? " dash-btn--ready" : ""}`}
      style={{ ["--cool" as string]: `${progress * 360}deg` }}
      onPointerDown={(e) => {
        e.preventDefault();
        if (dashPointer.current !== null) return;
        dashPointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        if (ready) vibrate(18);
        inputController.requestDash();
      }}
      onPointerUp={(e) => {
        if (dashPointer.current !== e.pointerId) return;
        dashPointer.current = null;
      }}
      onPointerCancel={() => { dashPointer.current = null; }}
      onLostPointerCapture={() => { dashPointer.current = null; }}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.repeat) inputController.requestDash(); }}
      aria-label={ready ? "Press to dash" : "Dash recharging"}
    >
      {/* The DASH art; while recharging, a dark sweep shows what's left, with the seconds */}
      {!ready && <span className="dash-btn__cool" aria-hidden="true" />}
      {!ready && <span className="dash-btn__time">{(cooldown / 1000).toFixed(1)}</span>}
    </button>
  );
}
