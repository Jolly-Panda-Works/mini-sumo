import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

function load(entry, context) {
  const bundle = buildSync({
    entryPoints: ["apps/client/src/" + entry + ".ts"], bundle: true, write: false, format: "cjs",
    define: { "import.meta.env": JSON.stringify({ VITE_STORE: "bazaar", PROD: true, VITE_SERVER_URL: "wss://test.invalid" }), "process.env.NODE_ENV": '"production"' },
  });
  const module = { exports: {} };
  runInNewContext(bundle.outputFiles[0].text, { module, ...context });
  return module.exports;
}
let calls = 0;
const network = load("network/networkMode", {
  window: { setTimeout, clearTimeout }, AbortController,
  fetch: async (url) => {
    assert.equal(url, "https://test.invalid/health");
    if (++calls === 1) throw Error("temporary disconnect");
    return { ok: true, json: async () => ({ ok: true, game: calls === 2 ? "mini-sumo" : "other" }) };
  },
});
assert.equal(await network.detectNetworkMode("wss://test.invalid"), "online");
assert.equal(calls, 2);
assert.equal(await network.detectNetworkMode("wss://test.invalid"), "offline");
let allowed = false, prompts = 0;
let scheduled = [];
const plugin = {
  checkPermissions: async () => ({ display: "prompt" }),
  requestPermissions: async () => { prompts++; return { display: allowed ? "granted" : "denied" }; },
  createChannel: async () => {},
  schedule: async ({notifications}) => { scheduled.push(...notifications); },
  cancel: async ({notifications}) => { scheduled = scheduled.filter(n => !notifications.some(x => x.id === n.id)); },
};
const values = new Map();
const app = load("reminders", {
  window: { setTimeout: () => {}, Capacitor: { isPluginAvailable: () => true, registerPlugin: () => plugin } },
  document: { documentElement: { classList: { contains: () => false } } }, localStorage: { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v) },
  setTimeout: () => {}, console,
});
await Promise.all([app.initializeReminders(), app.initializeReminders()]);
await app.initializeReminders();
assert.equal(prompts, 1);
assert.equal(scheduled.length, 0);
allowed = true;
values.clear();
await app.initializeReminders();
assert.equal(prompts, 2);
assert.equal(scheduled.length, 7);
await app.setReminders(true);
await app.setReminders(true);
assert.equal(scheduled.length, 7);
assert.equal(new Set(scheduled.map(n => n.body)).size, 7);
assert.deepEqual(scheduled.map(n => n.schedule.on.weekday), [1,2,3,4,5,6,7]);
assert.ok(scheduled.every(n => n.schedule.on.hour === 19 && n.schedule.on.minute === 0 && n.schedule.repeats));
await app.setReminders(false);
assert.equal(scheduled.length, 0);
assert.equal(app.reminders.get().enabled, false);
console.log("Connectivity and reminder tests passed");
