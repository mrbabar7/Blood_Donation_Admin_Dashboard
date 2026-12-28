// UI test for the chat monitor: private chats open only for a review or with a written
// reason, and edited or deleted messages keep their evidence. Run against the production
// build with the API mocked. Run: npm run test:ui (setup: organizations.test.mjs)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";
const OUT = "dist-uitest-chats";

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

const PRIVATE = "aaaaaaaaaaaaaaaaaaaaaaa1";
const at = "2026-12-25T10:00:00Z";
const users = [{ _id: "u1", name: "Hina", role: "seeker" }, { _id: "u2", name: "Bilal", role: "donor" }];
const thread = {
  success: true, users, flags: [], request: null,
  messages: [
    { _id: "m1", senderId: "u1", text: "Come at 5", createdAt: at, editedAt: at, edits: [{ text: "Come at 4", at }] },
    { _id: "m2", senderId: "u2", text: "Send me money first", createdAt: at, deletedForEveryone: true, deletedAt: at },
    { _id: "m3", senderId: "u2", text: "Bad words", createdAt: at, deletedForEveryone: true, removedByStaff: true, deletedAt: at },
  ],
};
const report = { id: "r1", reason: "scam", reporterSide: "user", status: "open", createdAt: at, kind: "bloodbank_request", organization: { name: "City BB" } };

async function open(path, chat = thread) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const calls = []; const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, (route) => {
    const url = new URL(route.request().url()); const p = url.pathname;
    calls.push(p + url.search);
    const needsReason = p.endsWith(`/admin/chats/${PRIVATE}`) && (url.searchParams.get("reason") || "").length < 5;
    const body = p.endsWith("/auth/me") ? { success: true, admin: { id: "me1", name: "Sara", role: "super_admin", email: "a@x", permissions: ["monitor_chats"] } }
      : p.endsWith("/admin/chats") ? { success: true, conversations: [{ requestId: PRIVATE, participants: users, messageCount: 3, openFlags: 0, bloodType: "O+", requestStatus: "Accepted", lastAt: at }], pagination: { currentPage: 1, totalPages: 1, total: 1 } }
      : needsReason ? { success: false, code: "REASON_REQUIRED", message: "Write why you need to open it." }
      : p.endsWith(`/admin/chats/${PRIVATE}`) ? chat
      : p.endsWith("/admin/service-chat-reports") ? { success: true, items: [report], total: 1, page: 1, limit: 20 }
      : p.endsWith("/admin/service-chat-reports/r1") ? { success: true, report, reportedUser: null, conversation: { kind: report.kind, organization: report.organization }, messages: [{ id: "s1", side: "org", senderName: "Omar", type: "deleted", text: "", createdAt: at, reported: true, deletedBySender: true, originalText: "Pay 5000 first", edits: [{ text: "Pay 9000 first", at }] }] }
      : { success: true };
    return route.fulfill({ status: needsReason ? 403 : 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}${path}`);
  return { page, calls, errors };
}

test("a chat with nothing flagged opens only after a reason, and shows what was edited or deleted", async () => {
  const { page, calls, errors } = await open("/chat-monitor?tab=chats");
  await page.getByText("Hina").first().click();
  await page.getByText("This is a private chat").waitFor();
  assert.equal(await page.getByText("Write why you need to open it.", { exact: true }).count(), 0, "the form is not an error");
  const submit = page.getByRole("button", { name: "Open conversation" });
  await page.getByLabel("Reason").fill("abc");
  assert.ok(await submit.isDisabled());
  await page.getByLabel("Reason").fill("Support ticket 12");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/chat-reason.png` });
  await submit.click();
  await page.getByText("Come at 5").waitFor();
  assert.ok(calls.some((c) => c.includes("reason=Support")));
  await page.getByText("1 earlier version").click();
  assert.ok(await page.getByText("Come at 4").isVisible());
  assert.ok(await page.getByText("Deleted by sender").isVisible());
  assert.ok(await page.getByText("Send me money first").isVisible());
  assert.ok(await page.getByText("Removed by staff").isVisible());
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/chat-evidence.png` });
  assert.deepEqual(errors, []);
  await page.close();
});

test("a service chat report shows the deleted and earlier text", async () => {
  const { page, errors } = await open("/chat-monitor?tab=services");
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByText("Pay 5000 first").waitFor();
  assert.ok(await page.getByText("Deleted by sender").isVisible());
  await page.getByText("1 earlier version").click();
  assert.ok(await page.getByText("Pay 9000 first").isVisible());
  assert.deepEqual(errors, []);
  await page.close();
});

test("a person who deleted the account can't be warned or restricted; the other one still can", async () => {
  const gone = { _id: "u1", name: "Deleted account", role: "seeker", deleted: true };
  const { page, errors } = await open("/chat-monitor?tab=chats", { ...thread, users: [gone, users[1]] });
  await page.getByText("Hina").first().click();
  await page.getByLabel("Reason").fill("Support ticket 12");
  await page.getByRole("button", { name: "Open conversation" }).click();
  await page.getByText("Come at 5").waitFor();
  assert.ok(await page.getByText("Deleted account", { exact: true }).first().isVisible());
  for (const name of ["Warn", "Restrict"]) assert.equal(await page.getByRole("button", { name, exact: true }).count(), 1, name);
  assert.equal(await page.getByRole("link", { name: "Profile", exact: true }).count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});
