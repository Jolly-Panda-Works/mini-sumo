import { useEffect, useRef } from "react";
import { animateRiveElement } from "../game/riveMotion";
import { createPortal } from "react-dom";
import { uiStore } from "../uiStore";
import { useStore } from "../store";

/**
 * Short notices ("+150 Sumo Coins", "Invite sent"…). They have their own layer at the end of
 * <body>, above the popup layer, so a notice is never hidden behind an open panel, the
 * results board or the match HUD; shown everywhere (home and in a room).
 */
let layer: HTMLElement | null = null;
function toastLayer(): HTMLElement {
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "toast-layer";
    layer.className = "toast-layer";
    document.body.appendChild(layer);
  }
  return layer;
}

function Toast({ text, tone }: { text: string; tone: string }) {
  const element = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (element.current) return animateRiveElement(element.current, "notice"); }, []);
  return <p ref={element} className={`toast toast--${tone}`}>{text}</p>;
}

export function Toasts() {
  const { toasts } = useStore(uiStore);
  return createPortal(
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <Toast key={t.id} text={t.text} tone={t.tone} />
      ))}
    </div>,
    toastLayer(),
  );
}
