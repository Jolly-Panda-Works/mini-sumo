import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { COIN_PACKS } from "@mini-sumo/shared";

// Inventory IDs are assigned on Blazium. Keep the export outside the game ZIP.
export function exportCoinPacks(web) {
  const itemIds = JSON.parse(readFileSync("apps/client/src/network/blaziumItems.json", "utf8"));
  const dir = resolve(web, "../catalog");
  mkdirSync(resolve(dir, "icons"), { recursive: true });
  const ids = new Set();
  const items = COIN_PACKS.map(({ id, name, coins, image }) => {
    if (!Number.isSafeInteger(coins) || coins <= 0 || id !== `coins_${coins}` || ids.has(id) || itemIds[id] !== coins) {
      throw new Error(`Invalid or duplicate coin pack: ${id}`);
    }
    ids.add(id);
    const icon = `icons/${id}.webp`;
    const bytes = readFileSync(resolve(web, image));
    if (bytes.toString("ascii", 8, 12) !== "WEBP") throw new Error(`Invalid icon: ${image}`);
    writeFileSync(resolve(dir, icon), bytes);
    return {
      sku: id, coins, name, icon, platformType: "consumable",
      itemdef_id: itemIds[id],
      displayName: `${name} - ${coins.toLocaleString("en-US")} Sumo Coins`,
    };
  });
  const plan = { game: "Mini Sumo 3D", checkoutEnabled: false, items };
  writeFileSync(resolve(dir, "catalog.json"), JSON.stringify(plan, null, 2) + "\n");
  writeFileSync(resolve(dir, "review.txt"), [
    "Mini Sumo 3D inventory mapping. These definitions already exist.",
    "Confirm with chauffeur items list before publishing changes to coinpacks.",
    "https://blazium.games/docs/inventory", "",
  ].join("\n"));
  execFileSync("tar", ["-a", "-cf", resolve(dir, "../Mini-Sumo-Catalog.zip"), "-C", dir,
    "catalog.json", "review.txt", ...items.map(item => item.icon)]);
}
