import { playRive } from "../game/riveMotion";

const CUE = "[data-rive-cue]";

/** One-shot HTML cues share the Rive timeline and leave input and layout on the DOM. */
export function startRiveCues(): void {
  const active = new Map<HTMLElement, () => void>();

  function cue(element: HTMLElement, token = element.dataset.riveCue): void {
    active.get(element)?.();
    active.delete(element);
    if (!element.isConnected || !token ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const initial = { scale: element.style.scale, translate: element.style.translate, filter: element.style.filter };
    const reset = () => Object.assign(element.style, initial);
    const rowIndex = token.startsWith("results-") ? Number(token.slice(8)) : 0;
    let stop: (() => void) | undefined;
    const begin = () => {
      stop = playRive("Interface Cue", {
        update(artboard) {
          const node = artboard.node("Cue");
          if (!node) return;
          const emphasis = token === "arena" ? 0.6 : 1;
          element.style.scale = String(1 + (node.scaleX - 1) * emphasis);
          element.style.translate = `0 ${node.y * emphasis}px`;
          if (token === "arena") element.style.filter = `brightness(${1 + Math.max(0, node.scaleX - 1) * 2.7})`;
        },
        complete() {
          active.delete(element);
          stop?.();
          reset();
        },
      });
    };
    const timer = rowIndex > 0 ? window.setTimeout(begin, rowIndex * 50) : undefined;
    if (timer === undefined) begin();
    active.set(element, () => { window.clearTimeout(timer); stop?.(); reset(); });
  }

  function visit(node: Node, action: (element: HTMLElement) => void): void {
    if (!(node instanceof HTMLElement)) return;
    if (node.matches(CUE)) action(node);
    node.querySelectorAll<HTMLElement>(CUE).forEach(action);
  }

  new MutationObserver((records) => {
    const changed = new Set<HTMLElement>();
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof HTMLElement) {
        if (record.attributeName === "data-rive-cue") changed.add(record.target);
        if (record.attributeName === "data-rive-unlocked" && record.oldValue === null &&
          record.target.hasAttribute("data-rive-unlocked")) cue(record.target, "arena");
      }
      record.addedNodes.forEach((node) => visit(node, (element) => { changed.add(element); }));
      record.removedNodes.forEach((node) => visit(node, (element) => {
        if (element.isConnected) return;
        active.get(element)?.();
        active.delete(element);
      }));
    }
    changed.forEach((element) => cue(element));
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["data-rive-cue", "data-rive-unlocked"] });

  document.querySelectorAll<HTMLElement>(CUE).forEach((element) => cue(element));
  document.addEventListener("pointerdown", (event) => {
    if (!(event.target instanceof Element) || event.button !== 0) return;
    const button = event.target.closest<HTMLButtonElement>(".home button, button.art, button.art-btn");
    if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") return;
    // Buttons opt in on touch/click without animating every button at initial render.
    button.dataset.riveCue = button.dataset.riveCue === "press" ? "pressed" : "press";
  }, { passive: true });
}
