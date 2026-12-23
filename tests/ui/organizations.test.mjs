// UI tests for the Blood Bank review pages, run against the production build with the API
// mocked at the network layer. Needs Playwright with Chromium:
//   npm i --no-save playwright && npx playwright install chromium   (once)
//   npm run test:ui
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build, preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const API = "http://localhost:5000";

let server, browser, base;
before(async () => {
  await build({ logLevel: "error", build: { outDir: "dist-uitest", emptyOutDir: true } });
  server = await preview({ logLevel: "error", preview: { port: 0, strictPort: false }, build: { outDir: "dist-uitest" } });
  base = server.resolvedUrls.local[0].replace(/\/$/, "");
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
  (await import("node:fs")).rmSync("dist-uitest", { recursive: true, force: true });
});

const config = {
  checks: [{ key: "licence_details", label: "Licence details", help: "", needsMethod: false }],
  pbtaMethods: [{ key: "pbta_website", label: "PBTA website" }], videoMethods: [{ key: "google_meet", label: "Google Meet" }],
  videoConfirmations: [], rejectionReasons: [{ key: "licence_invalid", label: "The licence could not be verified." }], correctable: { licence: ["number"], documents: ["licence"] },
};
function application(over = {}) {
  return {
    id: "a1", status: "in_review", revision: 7,
    organization: { legalName: "City Blood Bank Trust", tradingName: "City Blood Bank", legalFormLabel: "Trust", registrationNumber: "TR-555", registrationAuthority: "Registrar" },
    branch: { name: "Main", phone: "042 111 222 333", province: "Punjab", city: "Lahore", fullAddress: "12 Mall Road", location: { latitude: 31.5, longitude: 74.3 }, open24h: true, openMinutes: 0, closeMinutes: 0, operatingDays: [] },
    representative: { fullName: "Ayesha Khan", designation: "Trustee", cnic: "35202-1234567-1", isOwner: true },
    licence: { number: "PBTA/LHR/0042", issueDate: "2026-01-10", expiryDate: "2027-09-30", expired: false, authority: { code: "PBTA", name: "Punjab Blood Transfusion Authority" } },
    documents: [],
    reviewFlags: [{ code: "OWN_LEGACY_LISTING", detail: "", related: null, listing: { id: "l1", name: "Old City Bank", address: "Mall Road", phone: "0300", createdAt: "2024-01-01", ownListing: true, linked: false } }],
    legacyListing: { id: "l1", name: "Old City Bank", address: "Mall Road", phone: "0300", createdAt: "2024-01-01", ownListing: true, linked: false },
    twoPersonApproval: true,
    review: { assignedTo: "me1", assignedName: "Sara", checks: {}, video: { status: "passed" }, corrections: [], correctionMessage: "", rejection: { reasons: [], note: "" }, decidedAt: null, decidedByName: "" },
    requiredChecks: ["licence_details"], approvalBlockers: [],
    organizationRecord: { id: "o1", status: "under_review", verifiedAt: null, suspension: { reason: "", code: "", at: null } },
    history: [], submittedAt: "2026-12-20T10:00:00Z", resubmittedAt: null,
    ...over,
  };
}

async function open(path, { admin = { id: "me1", name: "Sara", role: "medical_reviewer" }, routes = {} } = {}) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  const posts = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    let body = { success: true };
    if (req.method() === "POST") posts.push({ path: url.pathname, body: req.postDataJSON() });
    const hit = Object.entries(routes).find(([k]) => `${req.method()} ${url.pathname}`.startsWith(k));
    if (hit) body = typeof hit[1] === "function" ? hit[1](req, url) : hit[1];
    else if (url.pathname.endsWith("/auth/me")) body = { success: true, admin: { ...admin, email: "a@x", permissions: ["approve_verification"] } };
    else if (url.pathname.endsWith("/organization-applications/config")) body = { success: true, config };
    await route.fulfill({ status: body.__status || 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`${base}/login`);
  await page.evaluate(() => localStorage.setItem("blood_donation_admin_token", "t"));
  await page.goto(`${base}${path}`);
  return { page, errors, posts };
}

test("first admin proposes approval; the button says so", async () => {
  let app = application();
  const { page, errors, posts } = await open("/organization-applications/a1", {
    routes: {
      "GET /admin/organization-applications/a1": () => ({ success: true, application: app }),
      "POST /admin/organization-applications/a1/approve": () => {
        app = application({ review: { ...app.review, approval: { requestedBy: "me1", requestedByName: "Sara", requestedAt: "2026-12-22T10:00:00Z" } } });
        return { success: true, application: app };
      },
    },
  });
  await page.getByRole("button", { name: "Propose approval" }).click();
  await page.getByRole("button", { name: "Propose approval" }).last().click();
  await page.getByText("Approval proposed by Sara").waitFor();
  assert.equal(await page.getByRole("button", { name: "Confirm approval" }).count(), 0, "proposer cannot confirm");
  assert.ok(await page.getByRole("button", { name: "Withdraw proposal" }).isVisible());
  assert.ok(await page.getByText("Replaces the applicant's old listing").isVisible());
  assert.ok(await page.getByText("Matches the applicant's old listing").isVisible());
  assert.equal(posts[0].path, "/admin/organization-applications/a1/approve");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a second admin sees Confirm approval", async () => {
  const app = application({ review: { ...application().review, assignedTo: "x", approval: { requestedBy: "other", requestedByName: "Omar", requestedAt: "2026-12-22T10:00:00Z" } } });
  const { page, errors, posts } = await open("/organization-applications/a1", {
    routes: {
      "GET /admin/organization-applications/a1": { success: true, application: app },
      "POST /admin/organization-applications/a1/approve/confirm": { success: true, application: { ...app, status: "approved" } },
    },
  });
  await page.getByRole("button", { name: "Confirm approval" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm approval" }).click();
  await page.waitForTimeout(300);
  assert.equal(posts.at(-1).path, "/admin/organization-applications/a1/approve/confirm");
  assert.deepEqual(errors, []);
  await page.close();
});

test("owner-left suspension offers an ownership transfer instead of Reinstate", async () => {
  const app = application({ status: "approved", organizationRecord: { id: "o1", status: "suspended", verifiedAt: "2026-01-01", suspension: { reason: "Owner account deleted", code: "owner_left", at: "2026-12-21T00:00:00Z" } } });
  const { page, errors, posts } = await open("/organization-applications/a1", {
    routes: {
      "GET /admin/organization-applications/a1": { success: true, application: app },
      "POST /admin/organizations/o1/ownership-transfer": { success: true, request: { id: "r1" } },
    },
  });
  await page.getByRole("button", { name: "Start ownership transfer" }).click();
  assert.equal(await page.getByRole("button", { name: "Reinstate" }).count(), 0);
  const dialog = page.getByRole("dialog");
  const start = dialog.getByRole("button", { name: "Start transfer" });
  assert.ok(await start.isDisabled());
  await dialog.locator("input").fill("new@owner.pk");
  await dialog.locator("textarea").fill("Owner passed away; trustees nominated a successor.");
  await start.click();
  await page.waitForTimeout(300);
  assert.deepEqual(posts.at(-1), { path: "/admin/organizations/o1/ownership-transfer", body: { contact: "new@owner.pk", note: "Owner passed away; trustees nominated a successor." } });
  assert.deepEqual(errors, []);
  await page.close();
});

test("licence renewal approval needs a PBTA method and the document match", async () => {
  const req = {
    id: "r1", type: "licence_renewal", status: "submitted", revision: 3,
    organization: { id: "o1", name: "City Blood Bank", legalName: "City Blood Bank Trust", status: "suspended", suspension: { reason: "Licence expired", code: "licence_expired", at: null }, applicationId: "a1" },
    branch: { id: "b1", name: "Main", city: "Lahore", licence: { number: "PBTA/1", issueDate: "2025-01-01", expiryDate: "2026-12-01", authorityName: "PBTA" } },
    requestedBy: { name: "Ayesha", email: "a@x", phone: "" }, requestedByAdminName: "", currentOwner: { name: "Ayesha", email: "a@x", phone: "" }, target: null,
    data: { number: "PBTA/2", issueDate: "2026-12-01", expiryDate: "2028-12-01" },
    files: [{ id: "f1", kind: "licence", status: "current", mimeType: "application/pdf", bytes: 1, originalName: "l.pdf", uploadedAt: "2026-12-21" }],
    missingFiles: [], review: { decidedAt: null, decidedByName: "", note: "", checks: {} }, twoPersonApproval: false, history: [{ type: "submitted", actorType: "user", actorName: "Ayesha", at: "2026-12-21", data: {} }],
    submittedAt: "2026-12-21", createdAt: "2026-12-20",
  };
  const { page, errors, posts } = await open("/organization-requests/r1", {
    routes: {
      "GET /admin/organization-requests/r1": { success: true, request: req },
      "POST /admin/organization-requests/r1/approve": { success: true, request: { ...req, status: "approved", review: { ...req.review, decidedByName: "Sara", decidedAt: "2026-12-22" } } },
    },
  });
  await page.getByRole("button", { name: "Approve" }).first().click();
  const dialog = page.getByRole("dialog");
  const ok = dialog.getByRole("button", { name: "Approve" });
  assert.ok(await ok.isDisabled());
  await dialog.locator("select").selectOption("pbta_website");
  assert.ok(await ok.isDisabled(), "still needs the document match");
  await dialog.getByRole("checkbox").check();
  await ok.click();
  await page.getByText("By Sara").waitFor();
  assert.deepEqual(posts.at(-1).body, { revision: 3, method: "pbta_website", reference: "", documentMatches: true });
  assert.deepEqual(errors, []);
  await page.close();
});

test("organization requests list shows counts and the second-approval tab", async () => {
  const { page, errors } = await open("/organization-requests", {
    routes: {
      "GET /admin/organization-requests": { success: true, items: [{ id: "r2", type: "ownership_transfer", status: "submitted", organizationName: "City Blood Bank", organizationStatus: "verified", requestedByName: "Ayesha", targetName: "Bilal", approvalProposedBy: "Omar", submittedAt: "2026-12-21", createdAt: "2026-12-20" }], total: 1, page: 1, limit: 25, counts: { open: 1, awaiting_approval: 1, waiting: 0, closed: 0 } },
    },
  });
  await page.getByText("Ownership transfer").first().waitFor();
  assert.ok(await page.getByText("Proposed by Omar").isVisible());
  assert.ok(await page.getByText("Needs second approval").isVisible());
  await page.getByText("City Blood Bank").click();
  await page.waitForURL(/organization-requests\/r2/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("a new branch needs licence, document and location confirmed; flags are shown", async () => {
  const req = {
    id: "r9", type: "new_branch", status: "submitted", revision: 2,
    organization: { id: "o1", name: "City Blood Bank", legalName: "City Blood Bank Trust", status: "verified", suspension: { reason: "", code: "", at: null }, applicationId: "a1" },
    branch: null, requestedBy: { name: "Ayesha", email: "a@x", phone: "" }, requestedByAdminName: "", currentOwner: { name: "Ayesha", email: "a@x", phone: "" }, target: null,
    data: { branch: { name: "Gulberg", phone: "042 1", province: "Punjab", city: "Lahore", fullAddress: "9 Main Blvd", location: { latitude: 31.5, longitude: 74.3 }, open24h: true, operatingDays: ["Mon", "Sun"] }, licence: { number: "PBTA/G/1", issueDate: "2026-11-01", expiryDate: "2028-11-01" } },
    files: [{ id: "f1", kind: "licence", status: "current", mimeType: "application/pdf", bytes: 1, originalName: "l.pdf", uploadedAt: "2026-12-21" }],
    missingFiles: [], review: { decidedAt: null, decidedByName: "", note: "", checks: {} }, twoPersonApproval: false,
    flags: [{ code: "NEARBY_BRANCH", detail: "", related: { branchName: "Main", address: "8 Main Blvd, Lahore", organizationName: "Other Bank", status: "active" } }],
    history: [], submittedAt: "2026-12-21", createdAt: "2026-12-20",
  };
  const { page, errors, posts } = await open("/organization-requests/r9", {
    routes: {
      "GET /admin/organization-requests/r9": { success: true, request: req },
      "POST /admin/organization-requests/r9/approve": { success: true, request: { ...req, status: "approved", review: { ...req.review, decidedByName: "Sara", decidedAt: "2026-12-22" } } },
    },
  });
  await page.getByText("Another organization's branch within 25 m").waitFor();
  assert.ok(await page.getByText("Other Bank, Main").isVisible());
  await page.getByRole("button", { name: "Approve" }).first().click();
  const dialog = page.getByRole("dialog");
  const ok = dialog.getByRole("button", { name: "Approve" });
  await dialog.locator("select").selectOption("pbta_phone");
  await dialog.getByRole("checkbox").first().check();
  assert.ok(await ok.isDisabled(), "location still unconfirmed");
  await dialog.getByRole("checkbox").nth(1).check();
  await ok.click();
  await page.getByText("By Sara").waitFor();
  assert.deepEqual(posts.at(-1).body, { revision: 2, method: "pbta_phone", reference: "", documentMatches: true, locationVerified: true });
  assert.deepEqual(errors, []);
  await page.close();
});

const OVERSIGHT_ROW = {
  id: "o1", applicationId: "a1", name: "City Blood Bank", legalName: "City Blood Bank Trust", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", ownerName: "Ayesha Khan",
  branches: 2, listed: 1, team: 3, licenceDaysLeft: 12, oldestStockAt: null, pending: 2, held: 1, slow: 1, unitsInStock: 14,
  flags: [{ code: "SLOW_ANSWERS", severity: "critical", data: { count: 1 } }, { code: "LICENCE_EXPIRING", severity: "warning", data: { days: 12 } }],
};

test("verified blood banks: flags, detail and report", async () => {
  const { page, errors } = await open("/blood-banks", {
    routes: {
      "GET /admin/organization-oversight/report": () => ({
        success: true,
        report: {
          period: { from: "2026-11-23", to: "2026-12-22" },
          totals: { organizations: 1, suspended: 0, newlyVerified: 1, reservations: 5, fulfilled: 3, fulfilmentRate: 60, declined: 1, expired: 1, noShow: 0, medianAnswerMinutes: 35, unitsIssued: 6, unitsDiscarded: 1, unitsExpired: 0, declineReasons: { no_stock: 1 } },
          rows: [{ id: "o1", name: "City Blood Bank", province: "Punjab", status: "verified", branches: 2, reservations: 5, answered: 4, fulfilled: 3, declined: 1, unanswered: 1, cancelled: 0, medianAnswerMinutes: 35, unitsReceived: 10, unitsIssued: 6, unitsDiscarded: 1, unitsExpired: 0 }],
        },
      }),
      "GET /admin/organization-oversight/o1": () => ({
        success: true,
        organization: { id: "o1", applicationId: "a1", name: "City Blood Bank", legalName: "City Blood Bank Trust", legalForm: "trust", registrationNumber: "TR-555", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", suspension: null },
        branches: [{ id: "b1", name: "Main", isMain: true, status: "active", city: "Lahore", fullAddress: "12 Mall Road", phone: "042", location: { latitude: 31.5, longitude: 74.3 }, licence: { number: "PBTA/1", expiryDate: "2027-01-03", daysLeft: 12 }, listed: true, hiddenReason: "", listingId: "l1", stock: [{ bloodGroup: "O+", level: "medium" }], stockUpdatedAt: "2026-12-22T08:00:00Z", hasUnits: true, unitsByGroup: { "O+": 6 }, closedReason: "" }],
        team: [{ id: "m1", name: "Ayesha Khan", email: "a@x.pk", phone: "0300", role: "owner", branchIds: [], since: "2026-12-01T00:00:00Z" }],
        requests: [], reservations30d: { byStatus: { fulfilled: 3, declined: 1 }, medianAnswerMinutes: 35 }, stock30d: [{ type: "issued", reason: "", units: 6 }],
        activity: [{ id: "x1", type: "reservation_confirmed", actorName: "Ali", actorType: "user", at: "2026-12-22T09:00:00Z", data: { bloodGroup: "O+", units: 2 } }],
      }),
      "GET /admin/organization-oversight": () => ({ success: true, items: [OVERSIGHT_ROW], total: 1, page: 1, limit: 50, totals: { organizations: 1, suspended: 0, needsAttention: 1, pendingReservations: 2, slowReservations: 1 } }),
    },
  });
  await page.getByText("1 reservation unanswered for 2+ hours").waitFor();
  await page.getByText("Licence expires in 12 days").waitFor();
  await page.getByText("City Blood Bank").first().click();
  await page.getByText("Levels follow the units recorded in the branch inventory.").waitFor();
  await page.getByText("O+ Some · 6").waitFor();
  assert.ok(await page.getByRole("link", { name: "Application, suspend or reinstate" }).isVisible());
  await page.goto(`${base}/blood-banks?tab=report`);
  await page.getByText("60%").waitFor();
  await page.getByText("Not in stock: 1").waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test("ambulance services: flags, vehicle check needs a Rescue 1122 method, detail hides private data", async () => {
  const trips = { requests: 6, completed: 4, declined: 1, expired: 1, cancelled: 0, open: 1, waiting: 0, medianAnswerMinutes: 3 };
  const vehicle = {
    id: "v1", branchId: "b1", branchName: "Main", plate: "LES-101", kind: "bls", equipment: ["oxygen"], status: "off_duty", dispatchBlock: "NOT_CHECKED", revision: 2,
    registration: { number: "R1122/101", expiryDate: "2027-06-01", daysLeft: 160 }, verification: { status: "unverified", note: "" },
    city: "Lahore", organization: { id: "o2", name: "Rapid Response", status: "verified" }, addedAt: "2026-12-22T09:00:00Z",
  };
  const { page, errors, posts } = await open("/ambulance-services", {
    routes: {
      "GET /admin/ambulance-oversight/vehicles": () => ({ success: true, items: [vehicle], methods: ["pes_phone", "pes_letter", "pes_office_visit"] }),
      "POST /admin/ambulance-oversight/vehicles/v1/verify": () => ({ success: true, vehicle: { ...vehicle, verification: { status: "verified", note: "" } } }),
      "GET /admin/ambulance-oversight/o2": () => ({
        success: true,
        organization: { id: "o2", applicationId: "a2", name: "Rapid Response", legalName: "Rapid Response Ambulance Trust", registrationNumber: "TR-9", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", suspension: null },
        flags: [{ code: "VEHICLES_UNCHECKED", severity: "warning", data: { count: 1 } }],
        stations: [{ id: "b1", name: "Main", city: "Lahore", phone: "042", isMain: true, status: "active", licence: { number: "PES/1", expiryDate: "2027-05-01", daysLeft: 130 }, listed: true, vehicles: 1 }],
        vehicles: [vehicle],
        team: [{ name: "Bilal", role: "driver", since: "2026-12-02T00:00:00Z", driver: { licenceExpiry: "2028-01-01", onDuty: true, block: "" } }],
        fleet: { vehicles: 1, ready: 0, unchecked: 1, drivers: 1, driversOnDuty: 1 }, trips,
        recentTrips: [{ id: "t1", organizationId: "o2", serviceName: "Rapid Response", station: "Main", status: "expired", condition: "cardiac", need: "any", vehicle: "", createdAt: "2026-12-22T08:00:00Z", answeredAt: null, endedAt: null, answerMinutes: null, declineReason: "", cancelledBy: "" }],
        requests: [], activity: [],
      }),
      "GET /admin/ambulance-oversight": () => ({
        success: true, total: 1, page: 1, limit: 50, totals: { organizations: 1, suspended: 0, needsAttention: 1, vehiclesToCheck: 1, openTrips: 1 },
        items: [{ id: "o2", applicationId: "a2", name: "Rapid Response", legalName: "Rapid Response Ambulance Trust", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", stations: 1, listed: 1, team: 3, licenceDaysLeft: 130, vehicles: 1, ready: 0, unchecked: 1, drivers: 1, driversOnDuty: 1, trips,
          flags: [{ code: "VEHICLES_UNCHECKED", severity: "warning", data: { count: 1 } }, { code: "NO_VEHICLE_READY", severity: "warning", data: {} }] }],
      }),
    },
  });
  await page.locator(".badge", { hasText: "1 vehicle waiting for our check" }).waitFor();
  await page.locator(".badge", { hasText: "No vehicle ready" }).waitFor();
  await page.goto(`${base}/ambulance-services?tab=vehicles`);
  await page.getByText("LES-101").waitFor();
  await page.getByRole("button", { name: "Confirm" }).click();
  assert.equal(posts.filter((p) => p.path.endsWith("/verify")).length, 0, "no method, no request");
  await page.getByLabel("How it was confirmed").selectOption("pes_phone");
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.waitForFunction(() => true);
  await new Promise((r) => setTimeout(r, 300));
  const sent = posts.find((p) => p.path.endsWith("/vehicles/v1/verify"));
  assert.deepEqual({ result: sent.body.result, method: sent.body.method, revision: sent.body.revision }, { result: "verified", method: "pes_phone", revision: 2 });
  await page.goto(`${base}/ambulance-services/o2`);
  await page.getByText("Chest pain or heart").waitFor();
  await page.getByText("Waiting for our check").first().waitFor();
  assert.ok(await page.getByRole("link", { name: "Application, suspend or reinstate" }).isVisible());
  assert.deepEqual(errors, []);
  await page.close();
});

test("hospitals: flags, patient requests without patient details, detail shows departments and beds", async () => {
  const requests = { requests: 8, accepted: 5, completed: 3, declined: 1, unanswered: 2, cancelled: 0, open: 2, waiting: 1, medianAnswerMinutes: 45 };
  const careRow = {
    id: "c1", organizationId: "o3", hospitalName: "City Care Hospital", branch: "Main", departmentName: "Intensive care", serviceName: "ICU bed", mode: "bed",
    status: "expired", declineReason: "", cancelledBy: "", createdAt: "2026-12-22T08:00:00Z", respondedAt: null, endedAt: null, answerMinutes: null,
  };
  const { page, errors } = await open("/hospital-services", {
    routes: {
      "GET /admin/hospital-oversight/requests": () => ({ success: true, items: [careRow], hasMore: false }),
      "GET /admin/hospital-oversight/o3": () => ({
        success: true,
        organization: { id: "o3", applicationId: "a3", name: "City Care Hospital", legalName: "City Care Hospital (Pvt) Ltd", registrationNumber: "HC-1", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", suspension: null },
        flags: [{ code: "BEDS_OUT_OF_DATE", severity: "info", data: { count: 1 } }],
        branches: [{
          id: "b1", name: "Main", city: "Lahore", phone: "042", isMain: true, status: "active", licence: { number: "PHC/R/123", expiryDate: "2027-05-01", daysLeft: 130 }, listed: true,
          departments: [{ id: "d1", name: "Radiology", phone: "", hours: "", services: [{ id: "s1", name: "MRI", mode: "appointment", accepting: true, availability: "limited", needsReferral: true, feeMin: 12000, feeMax: 18000 }] }],
          beds: { beds: [{ kind: "icu", label: "ICU", total: 10, free: 2 }], reportedAt: "2026-12-21T08:00:00Z", stale: true, updatedByName: "Hina" },
        }],
        team: [{ name: "Hina", role: "reception", since: "2026-12-02T00:00:00Z" }],
        care: { departments: 1, services: 1, accepting: 1, bedsFree: 2, bedsTotal: 10, bedsNotReported: 0, bedsStale: 1 },
        requests30d: requests,
        recentRequests: [careRow],
        organizationRequests: [], activity: [],
      }),
      "GET /admin/hospital-oversight": () => ({
        success: true, total: 1, page: 1, limit: 50, totals: { organizations: 1, suspended: 0, needsAttention: 1, waitingRequests: 1, bedsFree: 2 },
        items: [{ id: "o3", applicationId: "a3", name: "City Care Hospital", legalName: "City Care Hospital (Pvt) Ltd", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z",
          branches: 1, listed: 1, team: 4, licenceDaysLeft: 130, departments: 1, services: 1, accepting: 1, bedsFree: 2, bedsTotal: 10, requests,
          flags: [{ code: "LICENCE_EXPIRING", severity: "warning", data: { days: 20 } }, { code: "BEDS_OUT_OF_DATE", severity: "info", data: { count: 1 } }] }],
      }),
    },
  });
  await page.locator(".badge", { hasText: "PHC licence expires in 20 days" }).waitFor();
  await page.locator(".badge", { hasText: "Bed counts out of date at 1 branch" }).waitFor();
  await page.goto(`${base}/hospital-services?tab=requests`);
  await page.getByText("ICU bed").first().waitFor();
  await page.getByText("Patients' names, phone numbers and notes stay with the hospital's staff.").waitFor();
  await page.goto(`${base}/hospital-services/o3`);
  await page.getByText("PHC licence PHC/R/123").waitFor();
  await page.getByText("ICU: 2/10 free").waitFor();
  await page.getByText("Rs 12000–18000").waitFor();
  await page.getByText("Needs a referral").waitFor();
  assert.ok(await page.getByRole("link", { name: "Application, suspend or reinstate" }).isVisible());
  assert.deepEqual(errors, []);
  await page.close();
});

test("provider chat reports: list, drawer hides photos, dismiss posts the action", async () => {
  const row = { id: "r1", conversationId: "c1", organization: { id: "o1", name: "City Blood Bank", type: "bloodbank", verified: true }, branchName: "Main", kind: "bloodbank_reservation", reporterSide: "user", reason: "scam", note: "asked for money", snapshot: "Send Rs 5000 first", status: "open", resolution: "", createdAt: "2026-12-22T10:00:00Z" };
  const { page, errors, posts } = await open("/chat-monitor?tab=services", {
    admin: { id: "me1", name: "Sara", role: "platform_admin" },
    routes: {
      "GET /admin/auth/me": { success: true, admin: { id: "me1", name: "Sara", role: "platform_admin", email: "a@x", permissions: ["monitor_chats", "approve_verification"] } },
      "GET /admin/chat-stats": { success: true, stats: { messagesToday: 0, flagsToday: 0, openFlags: 0, mutedNow: 0, topFlagged: [], byReason: [] } },
      "GET /admin/service-chat-reports/r1": {
        success: true,
        report: { id: "r1", reason: "scam", note: "asked for money", reporterSide: "user", reportedSide: "org", snapshot: "Send Rs 5000 first", status: "open", createdAt: "2026-12-22T10:00:00Z", messageId: "m2" },
        conversation: { id: "c1", kind: "bloodbank_reservation", organization: { name: "City Blood Bank" }, closedByPlatform: false },
        reportedUser: { id: "s1", name: "Bilal", mutedUntil: null, banned: false },
        messages: [
          { id: "m1", side: "org", senderName: "Bilal", branchName: "Main", type: "image", text: "", image: { hidden: true }, createdAt: "2026-12-22T09:59:00Z", withdrawn: false, reported: false },
          { id: "m2", side: "org", senderName: "Bilal", branchName: "Main", type: "text", text: "Send Rs 5000 first", createdAt: "2026-12-22T10:00:00Z", withdrawn: false, reported: true },
        ],
      },
      "POST /admin/service-chat-reports/r1/resolve": { success: true, status: "dismissed", resolution: "dismissed" },
      "GET /admin/service-chat-reports": { success: true, items: [row], total: 1, open: 1, page: 1, limit: 50 },
    },
  });
  await page.getByText("City Blood Bank").first().waitFor();
  await page.locator(".badge", { hasText: "Scam or money request" }).first().waitFor();
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByText("Photo (not shown)").waitFor();
  assert.equal(await page.locator("img[src*='cloudinary']").count(), 0);
  await page.getByText("Pause their messages").waitFor();
  await page.getByRole("button", { name: "Dismiss report" }).click();
  await page.waitForTimeout(300);
  const post = posts.find((p) => p.path === "/admin/service-chat-reports/r1/resolve");
  assert.ok(post, "resolve was posted");
  assert.equal(post.body.action, "dismiss");
  assert.deepEqual(errors, []);
  await page.close();
});
