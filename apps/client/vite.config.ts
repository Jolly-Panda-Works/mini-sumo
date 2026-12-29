/// <reference types="node" />
import { cpSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Version shown in Settings -> About. CI sets VITE_APP_VERSION; locally use the root package.json.
process.env.VITE_APP_VERSION ||= JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
const persian = process.env.VITE_STORE === 'bazaar' || process.env.VITE_STORE === 'myket';

// Copy only the boot artwork and localized graphics used by this edition.
function editionAssets(): Plugin {
  const englishBoot = ["boot/game-logo.webp", "boot/loading-bg.webp", "boot/loading.webp"];
  let publicDir: string;
  let root: string;
  return {
    name: "mini-sumo-edition-assets",
    apply: "build",
    config: () => ({ build: { copyPublicDir: false } }),
    configResolved(config) {
      publicDir = config.publicDir;
      root = config.root;
    },
    writeBundle(output) {
      if (!publicDir || !output.dir) return;
      cpSync(publicDir, resolve(root, output.dir), {
        recursive: true,
        filter(source) {
          const asset = relative(publicDir, source).split(sep).join("/");
          if (process.env.VITE_STORE === "blazium" && (asset === "manifest.webmanifest" || asset === "rive/sumo-rive.riv")) return false;
          return persian ? !englishBoot.includes(asset) : asset !== "locale" && asset !== "boot/loading-bg-wide.webp";
        },
      });
    },
  };
}

export default defineConfig({
  // "/" for normal hosting, Electron and Capacitor; "/<repo>/" for GitHub Pages (set VITE_BASE in CI).
  base: process.env.VITE_BASE || "/",
  plugins: [editionAssets(), react({ jsxImportSource: persian ? '@mini-sumo/locale' : undefined }), {
    name: 'iranian-store-language',
    transformIndexHtml: { order: 'pre', handler(html) {
      if (!persian) return html;
      return html
        .replace('<html lang="en">', '<html lang="fa" dir="rtl">')
        .replace('<title>Mini Sumo</title>', '<title>مینی سومو</title>')
        .replace('aria-label="Loading Mini Sumo"', 'aria-label="در حال بارگذاری مینی سومو"')
        .replace('class="boot__bg" src="./boot/loading-bg.webp"', 'class="boot__bg" src="./boot/loading-bg-wide.webp"')
        .replace(/<img class="boot__logo"[^>]+>/, '<strong class="boot__logo boot__logo--fa">مینی سومو</strong>')
        .replace(/<img src="\.\/boot\/loading\.webp"[^>]+>/, '<strong class="boot__loading--fa">در حال بارگذاری</strong>')
        .replace('>1%</span>', '>۱٪</span>')
        .replace('alt="Jolly Panda Studio"', 'alt="استودیو جالی پاندا"')
        .replace('Mini Sumo needs JavaScript to run.', 'برای اجرای مینی سومو، جاوااسکریپت را فعال کن.');
    } },
  }],
  resolve: {
    alias: {
      '@mini-sumo/locale': fileURLToPath(new URL('./src/locale', import.meta.url)),
      // Offline mode runs the server's framework-free simulation in the browser.
      "@mini-sumo/sim": fileURLToPath(new URL("../server/src/sim.ts", import.meta.url)),
    },
  },
  // One .env at the repository root serves both server and client (only VITE_* reaches the client).
  envDir: "../..",
  server: {
    port: 5173,
    // Listen on the LAN so phones on the same network can join during development.
    host: true,
  },
  preview: {
    port: 4173,
    host: true,
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1500,
  },
});
