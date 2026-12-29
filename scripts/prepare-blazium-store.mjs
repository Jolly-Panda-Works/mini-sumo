// After npm run build:blazium, install sharp in .local/releases/Blazium/tools.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { COIN_PACKS } from "@mini-sumo/shared";

const root = resolve(".local/releases/Blazium");
const sharp = createRequire(resolve(root, "tools/package.json"))("sharp");
const dir = resolve(root, "store");
const plan = JSON.parse(readFileSync(resolve(root, "catalog/catalog.json"), "utf8"));
if (plan.items.length !== COIN_PACKS.length || plan.checkoutEnabled !== false) throw Error("Rebuild Blazium first");
mkdirSync(resolve(dir, "icons"), { recursive: true });
mkdirSync(resolve(dir, "sapi"), { recursive: true });
const rows = [];
const commands = [];
for (const [index, item] of plan.items.entries()) {
  const pack = COIN_PACKS[index];
  if (item.sku !== pack.id || item.coins !== pack.coins || item.name !== pack.name ||
      item.itemdef_id !== pack.coins || item.icon !== `icons/${pack.id}.webp`) throw Error("Stale catalog");
  const file = resolve(dir, item.icon);
  await sharp(resolve(root, "catalog", item.icon))
    .resize(512, 512, { fit: "contain", background: "#00000000" })
    .webp({ lossless: true }).toFile(file);
  const meta = await sharp(file).metadata();
  if (meta.width !== 512 || meta.height !== 512 || !meta.hasAlpha) throw Error(item.icon);
  rows.push(`                { sku = "${pack.id}", itemdef_id = ${item.itemdef_id}, name = ${JSON.stringify(pack.name)}, coins = ${pack.coins} },`);
  commands.push(
    `chauffeur items icon --itemdef ${item.itemdef_id} --file "${item.icon}"`
  );
}
writeFileSync(resolve(dir, "sapi/coinpacks.luau"), `-- Catalog only. The existing game backend owns all balances.
return {
    auth = "user",
    methods = { "GET" },
    description = "Mini Sumo 3D coin pack catalog",
    handler = function(req)
        if (req.action or "") ~= "" then
            return { status = 404, body = { ok = false, error = { key = "not_found", message = "Unknown action" } } }
        end
        return { ok = true, server_time = std.time.now(), data = {
            checkoutEnabled = false,
            items = {
${rows.join("\n")}
            },
        } }
    end,
}
`);
writeFileSync(resolve(dir, "sapi/coinpacks.test.luau"), `return {
    catalog = function()
        local r = t.call("coinpacks", { user = "ada", method = "GET" })
        t.eq(r.status, 200)
        t.eq(r.body.data.checkoutEnabled, false)
        t.eq(#r.body.data.items, ${rows.length})
    end,
    no_purchase = function()
        local r = t.call("coinpacks/purchase", { user = "ada", method = "GET" })
        t.eq(r.status, 404)
    end,
}
`);
writeFileSync(resolve(dir, "catalog.json"), JSON.stringify(plan, null, 2) + "\n");
writeFileSync(resolve(dir, "review.txt"), [
  "Existing Mini Sumo 3D definitions. Use these commands only to replace icons.",
  "The shop reads coinpacks via the Blazium Web SDK and falls back to local artwork and packs.",
  "No mint, trade, transfer, price or payment is configured.", "", ...commands, "",
].join("\n"));
execFileSync("tar", ["-a", "-cf", resolve(root, "Mini-Sumo-Store.zip"), "-C", dir,
  "catalog.json", "review.txt", "sapi/coinpacks.luau", "sapi/coinpacks.test.luau", ...plan.items.map(i => i.icon)]);
