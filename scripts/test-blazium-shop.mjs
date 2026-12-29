import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { COIN_PACKS } from "@mini-sumo/shared";

const bundle = await build({
  entryPoints: ["apps/client/src/network/blaziumShop.ts"],
  platform: "node", format: "esm", write: false, bundle: true,
});
const source = Buffer.from(bundle.outputFiles[0].contents).toString("base64");
const { loadCoinCatalog, readCoinCatalog } = await import("data:text/javascript;base64," + source);
const ids = [500, 1200, 2600, 5500, 12000, 30000, 70000];
const items = COIN_PACKS.map(({ id, name, coins }, i) => ({ sku: id, name, coins, itemdef_id: ids[i] }));
const response = rows => JSON.stringify({ ok: true, data: { ok: true, data: { items: rows, checkoutEnabled: true } } });

test("accepts a complete catalog and only uses approved fields", () => {
  assert.equal(items.length, 7);
  const rows = items.map(item => ({ ...item, name: item.name + "!", image: "unknown", price: 99 }));
  const packs = readCoinCatalog(response(rows));
  assert.deepEqual(packs, COIN_PACKS.map(pack => ({ ...pack, name: pack.name + "!" })));
});

test("rejects partial, duplicate, inconsistent and malformed responses", () => {
  for (const json of [
    "invalid", '{"ok":false}', response(items.slice(1)), response(items.map(() => items[0])),
    response(items.map(item => ({ ...item, itemdef_id: 1 }))),
    response(items.map(item => ({ ...item, coins: 1 }))),
  ]) assert.equal(readCoinCatalog(json), null);
});

test("uses GET only, ignores late callbacks and supports guests without the SDK", () => {
  const calls = [];
  let callback;
  globalThis.window = { Blazium: { godotCall(method, params, done) {
    calls.push([method, JSON.parse(params)]);
    callback = done;
  } } };
  try {
    const updates = [];
    const stop = loadCoinCatalog(packs => updates.push(packs));
    assert.deepEqual(calls, [["sapi.call", { logic: "coinpacks", method: "GET" }]]);
    callback(response(items));
    stop();
    callback(response(items));
    globalThis.window = {};
    loadCoinCatalog(packs => updates.push(packs));
    assert.deepEqual(updates, [COIN_PACKS]);
  } finally {
    delete globalThis.window;
  }
});
