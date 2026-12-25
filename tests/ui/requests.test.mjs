// UI test for the Blood requests page and the request detail, run against the
// production build with the API mocked. Run: npm run test:ui (setup: organizations.test.mjs)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";
const OUT = "dist-uitest-requests";

let server, browser, base;
before(async () => {
  await build({ logLevel: "error", build: { outDir: OUT, emptyOutDir: true } });
  server = await preview({ logLevel: "error", preview: { port: 0, strictPort: false }, build: { outDir: OUT } });
  base = server.resolvedUrls.local[0].replace(/\/$/, "");
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
  rmSync(OUT, { recursive: true, force: true });
});

const row = (id, over) => ({
  id, engine: "v2", method: "simple", bloodGroup: "B+", status: "requested", statusName: "Requested", stage: "requested", stageName: "Requested", final: null,
  held: false, holdReasons: [], label: null, needsAttention: false, needsAttentionAt: null, deadline: { kind: "response", at: "2026-12-25T10:00:00Z", pktTime: "15:00", pktDate: "2026-12-25" }, paused: null,
  seeker: { id: "s1", name: "Hina" }, donor: { id: "d1", name: "Bilal" }, city: "Lahore", createdAt: "2026-12-25T09:00:00Z", ...over,
});
const LIVE = row("aaaaaaaaaaaaaaaaaaaaaaa1", {});

async function open(path) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const calls = []; const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, (route) => {
    const url = new URL(route.request().url()); const p = url.pathname;
    calls.push(p + url.search);
    const timeline = [{ at: "2026-12-25T09:00:00Z", pkt: { pktDate: "2026-12-25", pktTime: "14:00" }, type: "created", text: "Request sent", actorRole: "seeker", finalName: null }];
    const body = p.endsWith("/auth/me") ? { success: true, admin: { id: "me1", name: "Sara", role: "super_admin", email: "a@x", permissions: ["approve_verification", "view_donors_requests"] } }
      : p.endsWith("/admin/v2/counters") ? { success: true, open: 1, onHold: 0, needsAttention: 0, byStage: {}, endedByStatus: {}, endedWindowDays: 30 }
      : p.endsWith("/admin/v2/requests") ? { success: true, requests: [LIVE], filterNames: { stages: [{ key: "requested", name: "Requested" }], finals: [{ key: "withdrawn", name: "Withdrawn" }] }, pagination: { totalPages: 1, total: 1 } }
      : p.endsWith(`/admin/v2/requests/${LIVE.id}`) ? { success: true, request: LIVE, case: null, parent: { id: "p1", method: "simple", bloodGroup: "B+", notes: "Ward 4", createdAt: LIVE.createdAt }, campaign: null, appointment: null, units: [], cards: [{ ...LIVE, timeline }], timeline }
      : { success: true };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}${path}`);
  return { page, calls, errors };
}

test("Blood requests is one page with the request cards, and a card opens its detail", async () => {
  const { page, calls, errors } = await open("/requests");
  await page.getByText("Hina").waitFor();
  assert.equal(await page.getByRole("button", { name: "Earlier" }).count(), 0);
  assert.ok(!calls.some((c) => /\/admin\/requests/.test(c)), "the old request endpoints are not called");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/requests.png` });
  await page.getByText("Hina").click();
  await page.waitForURL(`**/requests/${LIVE.id}`);
  await page.getByText("Ward 4").waitFor();
  assert.ok(await page.getByText("Request sent").isVisible());
  assert.ok(await page.getByText("Cards on this request").isVisible());
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/detail.png` });
  assert.deepEqual(errors, []);
  await page.close();
});

test("the old verification queue and directory pages are gone from the menu", async () => {
  const { page, errors } = await open("/requests");
  await page.getByText("Hina").waitFor();
  assert.equal(await page.getByRole("link", { name: "Verification queue" }).count(), 0);
  assert.equal(await page.locator('a[href^="/directories"]').count(), 0);
  assert.ok(await page.locator('a[href="/organization-applications"]').count() > 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the list can be narrowed to one exact status and one method", async () => {
  const { page, calls, errors } = await open("/requests");
  await page.getByText("Hina").waitFor();
  const last = () => new URLSearchParams(calls.filter((c) => c.includes("/admin/v2/requests?")).at(-1).split("?")[1]);
  await page.getByLabel("Method").selectOption("streak");
  await page.waitForTimeout(300);
  assert.deepEqual([last().get("filter"), last().get("method")], ["open", "streak"]);
  await page.getByLabel("Status").selectOption({ label: "Withdrawn" });
  await page.waitForTimeout(300);
  assert.deepEqual([last().get("filter"), last().get("method")], ["withdrawn", "streak"]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/requests-filters.png` });
  // A view replaces the exact status
  await page.getByRole("button", { name: "Ended" }).click();
  await page.waitForTimeout(300);
  assert.deepEqual([last().get("filter"), last().get("method")], ["ended", "streak"]);
  assert.equal(await page.getByLabel("Status").inputValue(), "");
  assert.deepEqual(errors, []);
  await page.close();
});
