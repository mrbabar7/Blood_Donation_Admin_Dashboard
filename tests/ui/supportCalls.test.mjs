// UI test for support call status: Available, Away and Busy follow the server through a refresh, a
// lost connection and a second tab. Run against the production build; the API and the live
// connection are both mocked here. Run: npm run test:ui (setup: organizations.test.mjs)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";
const OUT = "dist-uitest-calls";

let server, browser, base;
before(async () => {
  await build({ logLevel: "error", build: { outDir: OUT, emptyOutDir: true } });
  server = await preview({ logLevel: "error", preview: { port: 0, strictPort: false }, build: { outDir: OUT } });
  base = server.resolvedUrls.local[0].replace(/\/$/, "");
  browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
});
after(async () => {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
  rmSync(OUT, { recursive: true, force: true });
});

/** The server's side of the live connection. `live.account` is what it has stored for this agent. */
async function open({ permissions = ["support_calls"], account = { available: true, callId: null } } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, permissions: ["microphone"] });
  const live = { account, sent: [], ws: null, down: false, refuse: false };
  live.emit = (event, payload) => live.ws.send(`42${JSON.stringify([event, payload])}`);
  await context.routeWebSocket(/socket\.io/, (ws) => {
    if (live.down) return ws.close();
    live.ws = ws;
    ws.onMessage((m) => {
      if (m.startsWith("40")) return ws.send('40{"sid":"s"}');
      const hit = /^42(\d*)(\[.*)$/s.exec(m);
      if (!hit) {
        const pong = /^43\d+/.test(m);
        if (pong) live.sent.push({ event: "ack" });
        return;
      }
      const [event, ...args] = JSON.parse(hit[2]);
      live.sent.push({ event, args });
      const reply = (r) => ws.send(`43${hit[1]}${JSON.stringify([r])}`);
      if (event === "admin_join") live.emit("admin_joined", { canTakeCalls: permissions.includes("support_calls"), ...live.account });
      if (event === "support_call:set_available") {
        if (live.refuse) return reply({ ok: false, reason: "error" });
        live.account.available = args[0].available;
        reply({ ok: true, available: args[0].available });
      }
      if (event === "support_call:accept") {
        live.account.callId = args[0].callId;
        reply({ ok: true, call: {} });
      }
    });
    ws.send('0{"sid":"e","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}');
  });
  await context.route(`${API}/**`, (route) => {
    const p = new URL(route.request().url()).pathname;
    const body = p.endsWith("/auth/me") ? { success: true, admin: { id: "me1", name: "Sara", role: "support_agent", email: "a@x", permissions } }
      : p.endsWith("/support-calls/stats") ? { success: true, stats: { agentsOnline: 1, today: 0, missedOpen: 0, agentsToday: [], hourly: [], byDisposition: {} } }
      : p.endsWith("/support-calls") ? { success: true, calls: [], pagination: { currentPage: 1, totalPages: 1, total: 0 } }
      : p.includes("/caller/") ? { success: true, user: null, donor: null, calls: { total: 1, missed: 0, last: null }, chat: null }
      : { success: true };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}/calls`);
  const status = async (label) => page.waitForFunction((l) => document.querySelector('[data-testid="my-support-status"]')?.textContent === l, label, { timeout: 15000 });
  return { page, live, status, errors, context };
}
const toggle = (page) => page.getByRole("switch", { name: "Available for calls" });
const ring = (live, callId = "c1") => live.emit("support_call:incoming", { callId, userId: "u1", userName: "Hina", userRole: "donor", startedAt: new Date().toISOString() });

test("Away stays Away after a refresh, and the page never sets the status by itself", async () => {
  const { page, live, status, errors, context } = await open();
  await status("Available");
  await toggle(page).click();
  await status("Away");
  await page.reload();
  await status("Away");
  assert.equal(await toggle(page).isChecked(), false);
  assert.equal(live.sent.filter((s) => s.event === "support_call:set_available").length, 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a change the server didn't save is not shown as made", async () => {
  const { page, live, status, context } = await open();
  await status("Available");
  live.refuse = true;
  await toggle(page).click();
  await page.getByText("Your status wasn't changed.").waitFor();
  await status("Available");
  await context.close();
});

test("Offline while disconnected, then the server's status again; a change made elsewhere shows", async () => {
  const { page, live, status, context } = await open();
  await status("Available");
  live.down = true;
  live.ws.close();
  await status("Offline");
  assert.ok(await toggle(page).isDisabled());
  live.account.available = false;
  live.down = false;
  await status("Away");
  live.emit("support_call:status", { canTakeCalls: true, available: true, callId: null });
  await status("Available");
  live.emit("support_call:status", { canTakeCalls: true, available: true, callId: "c9" });
  await status("Busy");
  await page.getByText("You're on a call in another tab").waitFor();
  await context.close();
});

test("Busy during a call, through a short drop; a call that ended meanwhile is closed", async () => {
  const { page, live, status, errors, context } = await open();
  await status("Available");
  ring(live);
  await page.getByRole("button", { name: "Answer" }).click();
  await status("Busy");
  await page.getByText("On a call with Hina").waitFor();
  live.ws.close();
  await status("Offline");
  await status("Busy");
  assert.equal(live.sent.filter((s) => s.event === "admin_join").at(-1).args[1].callId, "c1");
  live.account.callId = null;
  live.ws.close();
  await page.getByText("The call ended while the dashboard was disconnected.").waitFor();
  await status("Available");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the page answers the server's check, and a declined call doesn't ring again", async () => {
  const { page, live, status, context } = await open();
  await status("Available");
  live.ws.send('427["support_call:ping"]');
  await page.waitForTimeout(200);
  assert.ok(live.sent.some((s) => s.event === "ack"));
  ring(live);
  await page.getByRole("button", { name: "Decline" }).click();
  ring(live);
  await page.waitForTimeout(200);
  assert.equal(await page.getByRole("button", { name: "Answer" }).count(), 0);
  await context.close();
});

test("without the permission there is no menu item and no console", async () => {
  const { page, context } = await open({ permissions: ["support_inbox"] });
  await page.getByText("You don't have access to support calls").waitFor();
  assert.equal(await page.getByRole("link", { name: /Support calls/ }).count(), 0);
  assert.equal(await toggle(page).count(), 0);
  await context.close();
});

test("the call timer waits for the audio, not for the Answer button", async () => {
  const { page, live, status, context } = await open();
  await status("Available");
  ring(live);
  await page.getByRole("button", { name: "Answer" }).click();
  await page.getByText("CONNECTING…").waitFor();
  await page.waitForTimeout(2200);
  await page.getByText("00:00", { exact: true }).waitFor();
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("0m 0s").waitFor();
  await context.close();
});
