import { COIN_PACKS, type CoinPack } from "@mini-sumo/shared";
import itemIds from "./blaziumItems.json";

type Bridge = {
  godotCall(method: string, params: string, callback: (json: string) => void): void;
};
export const inventoryIds: Readonly<Record<string, number>> = itemIds;

// Keep artwork and tags local. Only accept a complete, matching set of inventory definitions.
export function readCoinCatalog(json: string): CoinPack[] | null {
  try {
    const reply = JSON.parse(json);
    const result = reply?.data;
    const rows = result?.data?.items;
    if (reply?.ok !== true || result?.ok !== true || !Array.isArray(rows) || rows.length !== COIN_PACKS.length) return null;
    const seen = new Set<number>();
    const packs: CoinPack[] = [];
    for (const row of rows) {
      const pack = COIN_PACKS.find(p => p.id === row?.sku);
      if (!pack || row.coins !== pack.coins || row.itemdef_id !== inventoryIds[pack.id] ||
          seen.has(row.itemdef_id) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 40) return null;
      seen.add(row.itemdef_id);
      packs.push({ ...pack, name: row.name.trim() });
    }
    return packs;
  } catch {
    return null;
  }
}

export function loadCoinCatalog(update: (packs: CoinPack[]) => void) {
  const sdk = (window as Window & { Blazium?: Bridge }).Blazium;
  let active = true;
  try {
    sdk?.godotCall("sapi.call", JSON.stringify({ logic: "coinpacks", method: "GET" }), json => {
      const packs = readCoinCatalog(json);
      if (active && packs) update(packs);
    });
  } catch {
    // Guests and previews use the bundled catalog.
  }
  return () => { active = false; };
}
