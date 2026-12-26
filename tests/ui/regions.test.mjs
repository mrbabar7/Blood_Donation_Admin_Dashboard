// UI test for city map positions on Regions & cities, against the production build with the
// API mocked. Run: npm run test:ui (setup: organizations.test.mjs)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";
const OUT = "dist-uitest-regions";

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

test("a city without a map position is shown and can be given one", async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  const sent = [];
  let refuse = true;
  const region = { _id: "r1", province: "Punjab", cities: ["Okara", "New Colony"], status: "active", donorBase: 3, positions: [], cityCoords: { Okara: [30.8103, 73.4516] } };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });
    if (req.method() === "OPTIONS") return json(200, {});
    if (p.endsWith("/auth/me")) return json(200, { success: true, admin: { id: "me1", name: "Sara", role: "super_admin", email: "a@x", permissions: ["view_donors_requests", "manage_regions"] } });
    if (req.method() === "PUT" && p.endsWith("/admin/regions/r1")) {
      const body = req.postDataJSON();
      sent.push(body);
      if (refuse) return json(400, { success: false, message: "That position isn't in Punjab." });
      region.positions = body.positions;
      for (const x of body.positions) region.cityCoords[x.city] = [x.latitude, x.longitude];
      return json(200, { success: true, region });
    }
    if (p.endsWith("/admin/regions")) return json(200, { success: true, regions: [region] });
    return json(200, { success: true });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}/regions`);
  await page.getByText("1 without a map position").waitFor();
  await page.getByRole("button", { name: "Map positions" }).click();
  assert.equal(await page.getByLabel("City of Punjab").inputValue(), "New Colony");
  await page.getByLabel("Latitude and longitude").fill("somewhere");
  await page.getByRole("button", { name: "Save position" }).click();
  await page.getByText("Enter latitude and longitude").waitFor();
  assert.equal(sent.length, 0, "nothing is sent for text that isn't a position");
  await page.getByLabel("Latitude and longitude").fill("31.1, 73.2");
  await page.getByRole("button", { name: "Save position" }).click();
  await page.getByText("That position isn't in Punjab.").waitFor();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/regions.png` });
  refuse = false;
  await page.getByRole("button", { name: "Save position" }).click();
  await page.getByText("Every city has a position").waitFor();
  assert.deepEqual(sent.at(-1), { positions: [{ city: "New Colony", latitude: 31.1, longitude: 73.2 }] });
  assert.equal(await page.getByText("without a map position").count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
});
