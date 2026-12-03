import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";

const LEVELS = [0.75, 1, 1.25, 1.5];

/** Adjust only the 3D canvas resolution, using sustained frame times on this device. */
export function AdaptiveResolution() {
  const setDpr = useThree((state) => state.setDpr);
  const samples = useRef({ elapsed: 0, frames: 0, slow: 0, fast: 0, level: -1 });

  useFrame((_, delta) => {
    const current = samples.current;
    const nativeDpr = window.devicePixelRatio || 1;
    const highest = nativeDpr >= 1.5 ? 3 : nativeDpr >= 1.25 ? 2 : 1;
    if (current.level < 0 || current.level > highest) {
      current.level = highest;
      setDpr(Math.min(nativeDpr, LEVELS[highest]!));
    }
    if (document.hidden || delta >= 0.25) {
      current.elapsed = current.frames = current.slow = current.fast = 0;
      return;
    }
    current.elapsed += delta;
    current.frames += 1;
    if (current.elapsed < 1) return;

    const fps = current.frames / current.elapsed;
    current.elapsed = current.frames = 0;
    current.slow = fps < 46 ? current.slow + 1 : 0;
    current.fast = fps >= 57 ? current.fast + 1 : 0;

    const next = current.slow >= 2 ? Math.max(0, current.level - 1)
      : current.fast >= 5 ? Math.min(highest, current.level + 1)
      : current.level;
    if (next === current.level) return;

    current.level = next;
    current.slow = current.fast = 0;
    setDpr(Math.min(nativeDpr, LEVELS[next]!));
  });

  return null;
}
