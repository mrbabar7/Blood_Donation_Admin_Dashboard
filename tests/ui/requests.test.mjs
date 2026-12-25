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
const OLD = row("bbbbbbbbbbbbbbbbbbbbbbb2", {
  engine: "earlier", method: null, stage: null, stageName: null, status: "expired", statusName: "Expired", earlierStatus: "expired", deadline: null,
  final: { status: "expired", name: "Expired", at: "2026-11-02T10:00:00Z", by: null }, seeker: { id: "s2", name: "Old Seeker" },
});

async function open(path) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const calls = []; const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, (route) => {
    const url = new URL(route.request().url()); const p = url.pathname;
    calls.push(p + url.search);
    const timeline = [{ at: "2026-11-01T10:00:00Z", pkt: { pktDate: "2026-11-01", pktTime: "15:00" }, type: "earlier", text: "Request sent", actorRole: "system", finalName: null }];
    const body = p.endsWith("/auth/me") ? { success: true, admin: { id: "me1", name: "Sara", role: "super_admin", email: "a@x", permissions: [] } }
      : p.endsWith("/admin/v2/counters") ? { success: true, open: 1, onHold: 0, needsAttention: 0, byStage: {}, endedByStatus: {}, endedWindowDays: 30 }
      : p.endsWith("/admin/v2/requests") ? { success: true, requests: [url.searchParams.get("filter") === "earlier" ? OLD : LIVE], filterNames: { stages: [{ key: "requested", name: "Requested" }], finals: [{ key: "withdrawn", name: "Withdrawn" }] }, pagination: { totalPages: 1, total: 1 } }
      : p.endsWith(`/admin/v2/requests/${OLD.id}`) ? { success: true, request: OLD, case: null, parent: null, campaign: null, appointment: null, units: [], cards: [], timeline }
      : { success: true };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}${path}`);
  return { page, calls, errors };
}

test("Blood requests is one page with the request cards; earlier requests are one of its filters", async () => {
  const { page, calls, errors } = await open("/requests");
  await page.getByText("Hina").waitFor();
  assert.equal(await page.getByText("New lifecycle").count(), 0);
  assert.equal(await page.getByText("Current requests").count(), 0);
  await page.getByRole("button", { name: "Earlier" }).click();
  await page.getByText("Old Seeker").waitFor();
  assert.ok(await page.getByText("Earlier request", { exact: true }).isVisible());
  assert.ok(!calls.some((c) => /\/admin\/requests/.test(c)), "the old request endpoints are not called");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/requests.png` });
  await page.getByText("Old Seeker").click();
  await page.waitForURL(`**/requests/${OLD.id}`);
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
  // A view replaces the exact status; earlier requests have no method
  await page.getByRole("button", { name: "Earlier" }).click();
  await page.waitForTimeout(300);
  assert.deepEqual([last().get("filter"), last().get("method")], ["earlier", null]);
  assert.equal(await page.getByLabel("Status").inputValue(), "");
  assert.deepEqual(errors, []);
  await page.close();
});

test("an earlier request opens as history, also from a saved link", async () => {
  for (const path of [`/requests/${OLD.id}`, `/requests/v2/${OLD.id}`]) {
    const { page, errors } = await open(path);
    await page.getByText("It is closed and kept as history.").waitFor();
    assert.ok(await page.getByText("Request sent").isVisible());
    assert.equal(await page.getByText("Cards on this request").count(), 0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/detail.png` });
    assert.deepEqual(errors, []);
    await page.close();
  }
});
