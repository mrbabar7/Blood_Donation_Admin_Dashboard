// UI test for the Silent rule on the Needs Attention case page, run against the
// production build with the API mocked. Run: npm run test:ui (setup: organizations.test.mjs)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";
const OUT = "dist-uitest-case";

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

// The seeker reported the failure, the donor never answered; both missed one contact.
const detail = () => ({
  success: true,
  case: {
    id: "k1", cardId: "c1", reason: "no_reply", status: "open", openedAt: "2026-12-20T10:00:00Z", assignedAdmin: { id: "me1", name: "Sara" }, legalHold: false, outcome: null,
    contacts: ["seeker", "donor"].map((party, i) => ({ id: `x${i}`, admin: { id: "me1", name: "Sara" }, at: "2026-12-21T10:00:00Z", party, method: "call", result: "no_response", note: "" })),
    appeals: [], closedAt: null, retainUntil: null, request: null,
  },
  positions: { seeker: "not_happened", donor: null },
  failure: { role: "seeker", reportedBy: "seeker", kind: "not_happened", via: "donation_didnt_happen", details: "", at: "2026-12-19T10:00:00Z", response: null },
  statements: [], silent: ["donor"], appealDeadline: null, capacity: "assigned", canDecide: true, me: { id: "me1", supervisor: false },
  evidence: [], evidenceAccess: [], restrictions: [], presumedRest: null,
  outcomes: [{ status: "closed_unverified", name: "Closed – Unverified", bases: ["unverified"] }],
});

test("a party who reported the failure is shown with their account and is not silent", async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/admin/v2/cases/k1") ? detail() : path.endsWith("/auth/me") ? { success: true, admin: { id: "me1", name: "Sara", role: "super_admin", email: "a@x", permissions: [] } } : { success: true };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}/cases/k1`);

  await page.getByText("From their failure report").waitFor();
  assert.equal(await page.getByText("seeker · silent").count(), 0);
  assert.equal(await page.getByText("donor · silent").count(), 1);
  assert.ok(await page.getByText("A failure report, a reply to one or a statement is an account.").isVisible());
  assert.deepEqual(errors, []);
  await page.close();
});
