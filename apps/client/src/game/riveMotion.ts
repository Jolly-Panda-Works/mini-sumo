import type { RiveCanvas, File, Artboard, LinearAnimationInstance, WrappedRenderer } from "@rive-app/canvas-advanced";

let bundle: Promise<{ runtime: RiveCanvas; file: File }> | undefined;
declare const __BLAZIUM_RIVE__: string;

function loadAnimations() {
  bundle ??= Promise.all([
    import("@rive-app/canvas-advanced"),
    import("@rive-app/canvas-advanced/rive.wasm?url"),
    import("@rive-app/canvas-advanced/rive_fallback.wasm?url"),
    typeof __BLAZIUM_RIVE__ === "string"
      ? Uint8Array.from(atob(__BLAZIUM_RIVE__), c => c.charCodeAt(0)).buffer
      : fetch(`${import.meta.env.BASE_URL}rive/sumo-rive.riv`).then((response) => {
      if (!response.ok) throw new Error("Could not load the Rive animation file");
      return response.arrayBuffer();
    }),
  ]).then(async ([{ default: createRuntime }, wasm, fallback, bytes]) => {
    const runtime = await createRuntime({ locateFile: (name) => name.includes("fallback") ? fallback.default : wasm.default });
    return { runtime, file: await runtime.load(new Uint8Array(bytes), undefined, false) };
  });
  return bundle;
}

export function playRive(
  artboardName: string,
  options: {
    canvas?: HTMLCanvasElement;
    timeline?: number;
    loop?: boolean;
    still?: boolean;
    update?: (artboard: Artboard) => void;
    complete?: () => void;
  },
): () => void {
  let stopped = false;
  let frame = 0;
  let runtime: RiveCanvas | undefined;
  let board: Artboard | undefined;
  let animation: LinearAnimationInstance | undefined;
  let renderer: WrappedRenderer | undefined;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (frame) runtime?.cancelAnimationFrame(frame);
    animation?.delete();
    board?.delete();
    renderer?.delete();
  };

  void loadAnimations().then((loaded) => {
    if (stopped) return;
    runtime = loaded.runtime;
    board = loaded.file.artboardByName(artboardName);
    // Rive removes timeline names from the published runtime file.
    const timeline = board?.animationByIndex(options.timeline ?? 0);
    if (!board || !timeline) throw new Error(`Missing Rive timeline: ${artboardName}/${options.timeline ?? 0}`);
    const canvas = options.canvas;
    if (canvas) renderer = runtime.makeRenderer(canvas);
    const clip = new runtime.LinearAnimationInstance(timeline, board);
    animation = clip;
    const artboard = board;
    const activeRuntime = runtime;
    let previous: number | undefined;
    const tick = (now: number) => {
      if (stopped) return;
      const firstFrame = previous === undefined;
      const delta = firstFrame ? 0 : Math.min(0.05, (now - previous!) / 1000);
      previous = now;
      const playing = clip.advance(options.still ? 0.2 : delta);
      clip.apply(1);
      artboard.advance(0);
      if (canvas && renderer) {
        renderer.clear();
        renderer.save();
        renderer.align(activeRuntime.Fit.contain, activeRuntime.Alignment.center,
          { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height }, artboard.bounds);
        artboard.draw(renderer);
        renderer.restore();
      }
      options.update?.(artboard);
      if (!options.still && (firstFrame || options.loop || playing)) {
        frame = activeRuntime.requestAnimationFrame(tick);
      } else {
        frame = 0;
        options.complete?.();
      }
    };
    frame = activeRuntime.requestAnimationFrame(tick);
  }).catch((error: unknown) => {
    if (stopped) return;
    stop();
    console.warn("Rive animation unavailable", error);
    options.complete?.();
  });
  return stop;
}

export function animateRiveElement(element: HTMLElement, motion: "panel" | "notice", leaving = false): () => void {
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const panel = motion === "panel";
  const restY = panel ? 120 : 55;
  const previous = { animation: element.style.animation, translate: element.style.translate, scale: element.style.scale, opacity: element.style.opacity };
  const reset = () => Object.assign(element.style, previous);
  const stop = playRive(panel ? "Panel Motion" : "Notice Motion", {
    timeline: leaving ? 1 : 0,
    update(artboard) {
      const node = artboard.node(panel ? "Panel" : "Notice");
      if (!node) return;
      const y = node.y - restY;
      element.style.animation = "none";
      element.style.translate = `0 ${y}px`;
      element.style.scale = String(node.scaleX);
      element.style.opacity = String(Math.max(0, 1 - Math.abs(y) / (panel ? 12 : 17)));
    },
  });
  return () => { stop(); reset(); };
}

export interface RiveSample { x: number; y: number; scale: number }

const sampleTracks = new Map<string, Promise<RiveSample[]>>();

export function sampleRiveTrack(artboardName: string, nodeName: string, duration: number, steps: number): Promise<RiveSample[]> {
  const key = `${artboardName}/${nodeName}`;
  let track = sampleTracks.get(key);
  if (!track) {
    track = loadAnimations().then(({ file, runtime }) => {
      const board = file.artboardByName(artboardName);
      try {
        const animation = board.animationByIndex(0);
        const node = board.node(nodeName);
        if (!animation || !node) throw new Error(`Missing Rive track: ${key}`);
        const clip = new runtime.LinearAnimationInstance(animation, board);
        try {
          return Array.from({ length: steps + 1 }, (_, step) => {
            clip.time = duration * step / steps;
            clip.apply(1);
            board.advance(0);
            return { x: node.x, y: node.y, scale: node.scaleX };
          });
        } finally { clip.delete(); }
      } finally { board.delete(); }
    });
    sampleTracks.set(key, track);
  }
  return track;
}

export function readRiveSample(track: readonly RiveSample[], progress: number): RiveSample | undefined {
  return track[Math.round(Math.max(0, Math.min(1, progress)) * (track.length - 1))];
}
