import { DEFAULT_CONFIG, resolveCollisions, stepMovement, type SimBody, type SimulationConfig } from "@mini-sumo/sim";
import type { ImpactPayload } from "@mini-sumo/shared";

// Keep the ring-out partner near the rope at walking speed, without opposing a recent hit.
export const PRACTICE_PATROL_RADIUS = DEFAULT_CONFIG.arenaRadius - 0.85;

export function steerPracticeOpponent(opponent: SimBody, recovering: boolean): void {
  const radius = Math.hypot(opponent.x, opponent.y);
  if (recovering || radius < 0.01 || radius > DEFAULT_CONFIG.arenaRadius) {
    opponent.inputX = 0;
    opponent.inputY = 0;
    return;
  }
  const x = opponent.x / radius;
  const y = opponent.y / radius;
  const correction = Math.max(-0.2, Math.min(0.2, (PRACTICE_PATROL_RADIUS - radius) * 0.28));
  opponent.inputX = -y * 0.19 + x * correction;
  opponent.inputY = x * 0.19 + y * correction;
}

/** All exercises use real collisions. Substeps prevent a dash from skipping contact. */
export function stepPracticeBodies(me: SimBody, opponent: SimBody | null, seconds: number, time: number, cfg: SimulationConfig = DEFAULT_CONFIG, onImpact?: (impact: ImpactPayload) => void): number {
  let remaining = Math.max(0, Math.min(seconds, 0.1));
  while (remaining > 1e-8) {
    const dt = Math.min(remaining, 1 / 120);
    stepMovement(me, dt, cfg, time);
    if (opponent) {
      stepMovement(opponent, dt, cfg, time);
      for (const impact of resolveCollisions([me, opponent], cfg, time)) onImpact?.(impact);
    }
    time += dt * 1000;
    remaining -= dt;
  }
  return time;
}
