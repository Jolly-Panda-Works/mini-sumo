import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ dashMode: "manual", joystick: "fixed" }));
vi.mock("../../client/src/settings", () => ({
  settingsStore: { get: () => settings, subscribe: () => () => {} },
}));
vi.mock("../../client/src/network/RoomManager", () => ({
  gameStore: { get: () => ({ players: [], remainingMs: 10000 }), subscribe: () => () => {} },
  sessionStore: { get: () => ({}), subscribe: () => () => {} },
}));
vi.mock("../../client/src/input/InputController", () => ({ inputController: {} }));
vi.mock("../../client/src/haptics", () => ({ vibrate: () => {} }));
vi.mock("../../client/src/ui/MainMenu", () => ({ GearIcon: () => null }));
vi.mock("../../client/src/ui/PlayerFrames", () => ({ PlayerFrames: () => null }));

describe("match dash controls", () => {
  it.each(["auto", "manual"])("renders dash controls only in manual mode (%s)", async (mode) => {
    const hudPath = "../../client/src/ui/HUD.tsx";
    const touchPath = "../../client/src/ui/TouchControls.tsx";
    const [{ HUD }, { TouchControls }] = await Promise.all([import(hudPath), import(touchPath)]);
    settings.dashMode = mode;
    const touch = renderToStaticMarkup(createElement(TouchControls));
    const keyboard = renderToStaticMarkup(createElement(HUD, { touch: false }));
    expect(touch).toContain('class="joystick"');
    expect(keyboard).toContain("or arrows: move");
    expect(touch.includes('class="dash-btn ')).toBe(mode === "manual");
    expect(keyboard.includes('class="kb-dash ')).toBe(mode === "manual");
  });
});
