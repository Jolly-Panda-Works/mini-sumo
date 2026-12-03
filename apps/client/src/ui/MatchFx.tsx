import { useEffect, useRef, useState } from "react";
import { playRive } from "../game/riveMotion";
import { bannerBus } from "../game/effectsBus";

const BANNER_MS = 1500;
const BASE = import.meta.env.BASE_URL;
const persian = import.meta.env.VITE_STORE === "bazaar" || import.meta.env.VITE_STORE === "myket";

/** Match announcements and the artwork used in the English build. */
const BANNERS: Record<string, { art: string; fa: string }> = {
  "OSHIDASHI!": { art: "banner-oshidashi", fa: "با هل بیرون افتاد!" },
  "RING OUT!": { art: "banner-ring-out", fa: "بیرون از میدان!" },
  "RING SHRINKING!": { art: "banner-shrinking", fa: "میدان کوچک می‌شه!" },
};

/** Big words across the screen ("OSHIDASHI!", "RING SHRINKING!") and the white flash with them. */
export function MatchFx() {
  const [banner, setBanner] = useState<{ id: number; text: string; tone: "out" | "warn" } | null>(null);
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    let hide = 0;
    const off = bannerBus.on(({ text, tone, flash: withFlash }) => {
      const id = performance.now();
      setBanner({ id, text, tone });
      if (withFlash) setFlash(id);
      window.clearTimeout(hide);
      hide = window.setTimeout(() => setBanner(null), BANNER_MS);
    });
    return () => {
      off();
      window.clearTimeout(hide);
    };
  }, []);

  const pulse = useRef<HTMLCanvasElement>(null);
  const flashId = banner?.tone === "out" ? banner.id : undefined;
  useEffect(() => {
    if (!flashId || !pulse.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return playRive("Match Effect", { canvas: pulse.current });
  }, [flashId]);

  const announcement = banner && BANNERS[banner.text];

  return (
    <>
      {flash > 0 && <div key={flash} className="screen-flash" aria-hidden="true" onAnimationEnd={() => setFlash(0)} />}
      {banner && (
        <div key={banner.id} className="match-banner" data-rive-cue={banner.tone} aria-live="assertive">
          {flashId && <canvas key={flashId} ref={pulse} width={200} height={150} aria-hidden="true"
            style={{ position: "absolute", width: "min(45vw, 270px)", pointerEvents: "none" }} />}
          {!persian && announcement ? (
            <img
              key={banner.id}
              className={`match-banner__art match-banner__art--${banner.tone}`}
              src={`${BASE}hud/${announcement.art}.webp`}
              alt={persian ? announcement?.fa ?? banner.text : banner.text}
              draggable={false}
            />
          ) : (
            <span key={banner.id} className={`match-banner__text match-banner__text--${banner.tone}`}>
              {banner.text}
            </span>
          )}
        </div>
      )}
    </>
  );
}
