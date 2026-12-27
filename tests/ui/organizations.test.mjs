// UI tests for the organization pages, run against the production build with the API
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
    id: "a1", type: "hospital", status: "in_review", revision: 7,
    organization: { legalName: "City Blood Bank Trust", tradingName: "City Blood Bank", legalFormLabel: "Trust", registrationNumber: "TR-555", registrationAuthority: "Registrar" },
    branch: { name: "Main", phone: "042 111 222 333", province: "Punjab", city: "Lahore", fullAddress: "12 Mall Road", location: { latitude: 31.5, longitude: 74.3 }, open24h: true, openMinutes: 0, closeMinutes: 0, operatingDays: [] },
    representative: { fullName: "Ayesha Khan", designation: "Trustee", cnic: "35202-1234567-1", isOwner: true },
    licence: { number: "PBTA/LHR/0042", issueDate: "2026-01-10", expiryDate: "2027-09-30", expired: false, authority: { code: "PBTA", name: "Punjab Blood Transfusion Authority" } },
    documents: [],
    reviewFlags: [],
    twoPersonApproval: true,
    review: { assignedTo: "me1", assignedName: "Sara", checks: {}, video: { status: "passed" }, corrections: [], correctionMessage: "", rejection: { reasons: [], note: "" }, decidedAt: null, decidedByName: "" },
    requiredChecks: ["licence_details"], approvalBlockers: [],
    organizationRecord: { id: "o1", status: "under_review", verifiedAt: null, suspension: { reason: "", code: "", at: null } },
    history: [], submittedAt: "2026-12-20T10:00:00Z", resubmittedAt: null,
    ...over,
  };
}

async function open(path, { admin = { id: "me1", name: "Sara", role: "medical_reviewer" }, permissions = ["approve_verification", "suspend_organizations", "monitor_organizations"], routes = {} } = {}) {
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
    else if (url.pathname.endsWith("/auth/me")) body = { success: true, admin: { ...admin, email: "a@x", permissions } };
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
  const { page, errors } = await open("/blood-banks/organizations", {
    routes: {
      "GET /admin/organization-oversight/blood-requests": () => ({
        success: true, hasMore: false,
        items: [{ id: "q1", number: "BB-7KQ2MX", organizationId: "o1", bankName: "City Blood Bank", branchName: "Main", bloodGroup: "O+", component: "platelets", units: 2, urgency: "urgent", status: "not_provided", closedReason: "needs_doctor_paper", createdAt: "2026-12-22T09:00:00Z", answerMinutes: 12 }],
      }),
      "GET /admin/organization-oversight/report": () => ({
        success: true,
        report: {
          period: { from: "2026-11-23", to: "2026-12-22" },
          totals: { organizations: 1, suspended: 0, newlyVerified: 1, requests: 5, collected: 3, collectedRate: 60, notProvided: 1, notAnswered: 1, notCollected: 0, medianAnswerMinutes: 35, unitsIssued: 6, unitsDiscarded: 1, unitsExpired: 0, notProvidedReasons: { no_stock: 1 } },
          rows: [{ id: "o1", name: "City Blood Bank", province: "Punjab", status: "verified", branches: 2, requests: 5, answered: 4, collected: 3, notProvided: 1, notAnswered: 1, notCollected: 0, cancelled: 0, medianAnswerMinutes: 35, unitsReceived: 10, unitsIssued: 6, unitsDiscarded: 1, unitsExpired: 0 }],
        },
      }),
      "GET /admin/organization-oversight/o1": () => ({
        success: true,
        organization: { id: "o1", applicationId: "a1", name: "City Blood Bank", legalName: "City Blood Bank Trust", legalForm: "trust", registrationNumber: "TR-555", province: "Punjab", status: "verified", verifiedAt: "2026-12-01T00:00:00Z", suspension: null },
        branches: [{ id: "b1", name: "Main", isMain: true, status: "active", city: "Lahore", fullAddress: "12 Mall Road", phone: "042", location: { latitude: 31.5, longitude: 74.3 }, licence: { number: "PBTA/1", expiryDate: "2027-01-03", daysLeft: 12 }, listed: true, hiddenReason: "", listingId: "l1", stock: [{ bloodGroup: "O+", level: "medium" }], stockUpdatedAt: "2026-12-22T08:00:00Z", unitsByGroup: { "O+": 6 }, closedReason: "" }],
        team: [{ id: "m1", name: "Ayesha Khan", email: "a@x.pk", phone: "0300", role: "owner", branchIds: [], since: "2026-12-01T00:00:00Z" }],
        requests: [], bloodRequests30d: { byStatus: { collected: 3, not_provided: 1 }, medianAnswerMinutes: 35 }, stock30d: [{ type: "issued", reason: "", units: 6 }],
        activity: [{ id: "x1", type: "blood_request_held", actorName: "Ali", actorType: "user", at: "2026-12-22T09:00:00Z", data: { bloodGroup: "O+", units: 2 } }],
      }),
      "GET /admin/organization-oversight": () => ({ success: true, items: [OVERSIGHT_ROW], total: 1, page: 1, limit: 50, totals: { organizations: 1, suspended: 0, needsAttention: 1, waitingRequests: 2, slowRequests: 1 } }),
    },
  });
  await page.getByText("1 request unanswered for 2+ hours").waitFor();
  await page.getByText("Licence expires in 12 days").waitFor();
  await page.getByText("City Blood Bank").first().click();
  await page.getByText(/Bags free to give/).waitFor();
  await page.getByText("O+ Some · 6").waitFor();
  assert.ok(await page.getByRole("link", { name: "Open application" }).isVisible());
  await page.getByText("3 collected").waitFor();
  await page.getByRole("link", { name: "See requests" }).click();
  await page.getByText("BB-7KQ2MX", { exact: false }).waitFor();
  await page.getByText("Needs a doctor's request form").waitFor();
  await page.getByText("Platelets · Urgent").waitFor();
  await page.goto(`${base}/blood-banks/reports`);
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
  assert.ok(await page.getByRole("link", { name: "Open application" }).isVisible());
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
  assert.ok(await page.getByRole("link", { name: "Open application" }).isVisible());
  assert.deepEqual(errors, []);
  await page.close();
});

test("provider chat reports: list, drawer hides photos, dismiss posts the action", async () => {
  const row = { id: "r1", conversationId: "c1", organization: { id: "o1", name: "City Blood Bank", type: "bloodbank", verified: true }, branchName: "Main", kind: "bloodbank_request", reporterSide: "user", reason: "scam", note: "asked for money", snapshot: "Send Rs 5000 first", status: "open", resolution: "", createdAt: "2026-12-22T10:00:00Z" };
  const { page, errors, posts } = await open("/chat-monitor?tab=services", {
    admin: { id: "me1", name: "Sara", role: "platform_admin" },
    routes: {
      "GET /admin/auth/me": { success: true, admin: { id: "me1", name: "Sara", role: "platform_admin", email: "a@x", permissions: ["monitor_chats", "approve_verification"] } },
      "GET /admin/chat-stats": { success: true, stats: { messagesToday: 0, flagsToday: 0, openFlags: 0, mutedNow: 0, topFlagged: [], byReason: [] } },
      "GET /admin/service-chat-reports/r1": {
        success: true,
        report: { id: "r1", reason: "scam", note: "asked for money", reporterSide: "user", reportedSide: "org", snapshot: "Send Rs 5000 first", status: "open", createdAt: "2026-12-22T10:00:00Z", messageId: "m2" },
        conversation: { id: "c1", kind: "bloodbank_request", organization: { name: "City Blood Bank" }, closedByPlatform: false },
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

// ---- the new Blood Bank: second decision, licence status, permissions ----------------------

const SECOND = [{ key: "licence", label: "The licence matches the form" }, { key: "video", label: "The video call confirmed the person" }, { key: "location", label: "The pin is the place on the licence" }];
const GROUPS = [["licence", "PBTA licence", ["licence_details", "licence_pbta"]], ["registration", "Legal registration", ["legal_registration"]], ["doctor", "Responsible doctor", ["responsible_doctor"]], ["representative", "Representative", ["representative_identity", "authorization"]], ["location", "Location", ["location"]]]
  .map(([key, label, checks]) => ({ key, label, checks }));
const CHECKS = GROUPS.flatMap((g) => g.checks);
const passed = (keys = CHECKS) => Object.fromEntries(keys.map((k) => [k, { result: "passed", byName: "Omar", at: "2026-12-26T05:12:00Z" }]));
const fullConfig = { ...config, bloodBankChecks: GROUPS, videoConfirmations: ["a", "b", "c", "d"].map((key) => ({ key, label: key })), checks: CHECKS.map((key) => ({ key, label: key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), help: "", needsMethod: key === "licence_pbta" })), secondChecks: SECOND, correctable: { licence: ["number", "kind"], services: ["components"], doctor: ["pmdcNumber"] } };
const OMAR = { requestedBy: "other", requestedByName: "Omar", requestedAt: "2026-12-22T10:00:00Z" };
const newForm = (over = {}, review = {}) => application({
  form: 2, type: "bloodbank", secondChecks: SECOND.map((c) => c.key), doctor: { fullName: "Dr Sana Malik", pmdcNumber: "12345-P" },
  services: { components: ["whole_blood", "platelets"], facilities: ["parking"], hospitalBased: true, parentHospital: "Jinnah Hospital", email: "info@bank.pk", website: "", secondPhone: "" },
  requiredChecks: CHECKS, ...over, review: { ...application().review, checks: passed(), ...review },
});
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }) : null);

test("the second admin confirms three points of a new blood bank", async () => {
  const app = newForm({}, { assignedTo: "other", approval: OMAR });
  const { page, errors, posts } = await open("/blood-banks/applications/a1", { routes: {
    "GET /admin/organization-applications/config": { success: true, config: fullConfig },
    "GET /admin/organization-applications/a1": { success: true, application: app },
    "POST /admin/organization-applications/a1/approve/confirm": { success: true, application: { ...app, status: "approved", organizationRecord: { ...app.organizationRecord, status: "verified", standing: "active" } } },
  } });
  await page.getByText("Omar recommended approval on 22 Dec").waitFor();
  assert.ok(await page.getByText("Waiting for a second person").isVisible());
  await page.waitForTimeout(400);
  await shot(page, "review-second");
  await page.getByText("Services", { exact: true }).click();
  assert.ok(await page.getByText("Whole blood, Platelets").isVisible());
  assert.ok(await page.getByText("Jinnah Hospital").isVisible());
  const ok = page.getByRole("button", { name: "Approve and publish" });
  await page.getByLabel("Licence", { exact: false }).first().check();
  await page.getByLabel("Video call result").check();
  assert.ok(await ok.isDisabled());
  await page.getByLabel("Location").check();
  await ok.click();
  await page.locator(".bb-head").getByText("Verified", { exact: true }).waitFor();
  assert.deepEqual(posts.at(-1).body, { revision: 7, confirmations: { licence: true, video: true, location: true } });
  assert.deepEqual(errors, []);
  await page.close();
});

test("send back: a reason is needed; afterwards only that admin or a platform admin can confirm", async () => {
  const back = { by: "me1", byName: "Sara", at: "2026-12-23T10:00:00Z", reason: "The pin is on another street" };
  const app = newForm({}, { assignedTo: "other", approval: OMAR });
  const routes = (a) => ({ "GET /admin/organization-applications/config": { success: true, config: fullConfig }, "GET /admin/organization-applications/a1": { success: true, application: a }, "POST /admin/organization-applications/a1/approve/send-back": { success: true, application: newForm({}, { assignedTo: "other", sentBack: back }) } });
  let { page, errors, posts } = await open("/blood-banks/applications/a1", { routes: routes(app) });
  await page.getByRole("button", { name: "Send back with a reason" }).click();
  const send = page.getByRole("dialog").getByRole("button", { name: "Send back" });
  assert.ok(await send.isDisabled());
  await page.getByRole("dialog").locator("textarea").fill(back.reason);
  await send.click();
  await page.getByText("Sent back by Sara").waitFor();
  assert.deepEqual(posts.at(-1).body, { revision: 7, reason: back.reason });
  assert.equal(await page.getByRole("button", { name: "Approve and publish" }).count(), 0);
  await shot(page, "sent-back");
  await page.close();

  const again = newForm({}, { assignedTo: "other", approval: OMAR, sentBack: back });
  ({ page } = await open("/blood-banks/applications/a1", { admin: { id: "third", name: "Zain", role: "medical_reviewer" }, routes: routes(again) }));
  await page.getByText("only Sara or a platform admin can approve it").waitFor();
  assert.equal(await page.getByRole("button", { name: "Approve and publish" }).count(), 0);
  await page.close();
  ({ page } = await open("/blood-banks/applications/a1", { admin: { id: "boss", name: "Head", role: "platform_admin" }, routes: routes(again) }));
  await page.getByRole("button", { name: "Approve and publish" }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test("corrections offer the new fields only on the new form", async () => {
  for (const [app, n, path, button] of [[newForm(), 1, "/blood-banks", "Ask for changes"], [application(), 0, "/organization-applications", "Request corrections"]]) {
    const { page, errors } = await open(n ? `${path}/applications/a1` : `${path}/a1`, { routes: { "GET /admin/organization-applications/config": { success: true, config: fullConfig }, "GET /admin/organization-applications/a1": { success: true, application: app } } });
    await page.getByRole("button", { name: button }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Licence number").waitFor();
    for (const label of ["Blood components", "PMDC number", "Kind of licence"]) assert.equal(await dialog.getByLabel(label).count(), n, label);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("suspending: a reason, and the choice to stop collections; an expired licence is not a suspension", async () => {
  const org = { id: "o1", status: "verified", standing: "licence_expired", verifiedAt: "2026-01-01", suspension: { reason: "", code: "", at: null } };
  const app = newForm({ status: "approved", organizationRecord: org, documents: [{ id: "d1", kind: "cnic_front", status: "erased", mimeType: "image/png", bytes: 1, uploadedAt: "2026-01-01", erasedAt: "2026-02-01" }] });
  const suspended = { ...app, organizationRecord: { ...org, status: "suspended", standing: "suspended", suspension: { reason: "Unsafe storage found", code: "admin", at: "2026-12-22T00:00:00Z", by: "me1", stopCollections: true } } };
  const { page, errors, posts } = await open("/blood-banks/applications/a1", { routes: {
    "GET /admin/organization-applications/config": { success: true, config: fullConfig },
    "GET /admin/organization-applications/a1": { success: true, application: app },
    "POST /admin/organization-applications/a1/suspend": { success: true, application: suspended },
  } });
  await page.getByText("Licence expired", { exact: true }).first().waitFor();
  assert.ok(await page.getByText("This is not a suspension").isVisible());
  assert.ok(await page.getByText("The CNIC pictures were deleted").isVisible());
  await page.getByRole("button", { name: "Suspend" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill("Unsafe storage found");
  await dialog.getByLabel("Also stop collection of blood already held").check();
  const box = await dialog.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 1000, "the whole dialog is on the screen");
  await shot(page, "suspend");
  await dialog.getByRole("button", { name: "Suspend" }).click();
  await page.getByText("You suspended it, so a colleague has to reinstate it.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Reinstate" }).count(), 0);
  assert.deepEqual(posts.at(-1).body, { revision: 7, reason: "Unsafe storage found", stopCollections: true });
  assert.deepEqual(errors, []);
  await page.close();
});

test("the queue has a Licence expired tab and shows what was sent back", async () => {
  const row = { id: "a1", type: "bloodbank", status: "approved", organizationStatus: "verified", standing: "licence_expired", name: "City Blood Bank", legalName: "City Blood Bank", city: "Lahore", province: "Punjab", licenceNumber: "P/1", licenceExpiry: "2026-12-01", submittedAt: "2026-01-01", resubmittedAt: null, waitingSince: "2026-01-01", flags: [], reviewer: "Omar", video: null, decidedAt: "2026-01-05" };
  const back = { ...row, id: "a2", name: "Noor Blood Bank", status: "in_review", organizationStatus: "under_review", standing: "under_review", sentBack: true, approvalProposedBy: "" };
  const { page, errors } = await open("/blood-banks/applications?tab=licence_expired", { routes: { "GET /admin/organization-applications": (_r, url) => ({ success: true, items: url.pathname.endsWith("config") ? [] : [row, back], total: 2, page: 1, limit: 25, counts: { licence_expired: 1 }, config }) } });
  await page.getByText("Noor Blood Bank").first().waitFor();
  assert.ok(await page.locator("table").getByText("Licence expired", { exact: true }).isVisible());
  assert.ok(await page.locator("table").getByText("Sent back", { exact: true }).isVisible());
  assert.ok(await page.locator("table").getByText("In review", { exact: true }).isVisible());
  await shot(page, "queue");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a new blood bank branch also needs the video call", async () => {
  const req = {
    id: "r9", type: "new_branch", status: "submitted", revision: 2, videoRequired: true,
    organization: { id: "o1", type: "bloodbank", name: "City Blood Bank", legalName: "City", status: "verified", suspension: { reason: "", code: "", at: null }, applicationId: "a1" },
    branch: null, requestedBy: { name: "Ayesha", email: "a@x", phone: "" }, requestedByAdminName: "", currentOwner: null, target: null,
    data: { branch: { name: "Gulberg", phone: "042 1", province: "Punjab", city: "Lahore", fullAddress: "9 Main Blvd", open24h: true, operatingDays: ["Mon"] }, licence: { number: "PBTA/G/1", issueDate: "2026-11-01", expiryDate: "2028-11-01", kind: "provisional" }, services: { components: ["plasma"] }, doctor: { fullName: "Dr Sana Malik", pmdcNumber: "1-P" } },
    files: [], missingFiles: [], review: { decidedAt: null, decidedByName: "", note: "", checks: {} }, twoPersonApproval: false, flags: [], history: [], submittedAt: "2026-12-21", createdAt: "2026-12-20",
  };
  const { page, errors, posts } = await open("/organization-requests/r9", { routes: { "GET /admin/organization-requests/r9": { success: true, request: req }, "POST /admin/organization-requests/r9/approve": { success: true, request: { ...req, status: "approved", review: { ...req.review, decidedByName: "Sara", decidedAt: "2026-12-22", checks: { video: { byName: "Sara", at: "2026-12-22T09:00:00Z", method: "zoom" } } } } } } });
  await page.getByText("Provisional").waitFor();
  assert.ok(await page.getByText("Plasma").isVisible());
  await page.getByRole("button", { name: "Approve" }).first().click();
  const dialog = page.getByRole("dialog");
  const ok = dialog.getByRole("button", { name: "Approve" });
  await dialog.locator("select").first().selectOption("pbta_phone");
  await dialog.getByRole("checkbox").nth(0).check();
  await dialog.getByRole("checkbox").nth(1).check();
  assert.ok(await ok.isDisabled(), "the call isn't recorded yet");
  await dialog.locator("input[type=datetime-local]").fill("2026-12-22T14:00");
  await dialog.locator("select").nth(1).selectOption("zoom");
  await dialog.getByLabel("The call was taken at the new branch").check();
  assert.ok(await ok.isDisabled());
  await dialog.getByLabel("They showed the original licence").check();
  await shot(page, "branch-video");
  await ok.click();
  await page.getByText("Video check by Sara").waitFor();
  const { video } = posts.at(-1).body;
  assert.deepEqual([video.method, video.atBranch, video.originalLicence, new Date(video.at).getTime()], ["zoom", true, true, new Date("2026-12-22T14:00").getTime()]);
  assert.deepEqual(errors, []);
  await page.close();
});

const branch = (over) => ({ id: "b1", name: "Main", isMain: true, status: "active", city: "Lahore", fullAddress: "12 Mall Road", phone: "042", location: null, licence: { number: "P/1", expiryDate: "2027-01-03", daysLeft: 12 }, listed: true, hiddenReason: "", listingId: "l1", stock: [], stockUpdatedAt: null, unitsByGroup: {}, closedReason: "", paused: false, pausedByOwner: null, pausedByPlatform: null, ...over });
const oversight = (branches) => ({ success: true, organization: { id: "o1", applicationId: "a1", name: "City Blood Bank", legalName: "City", legalForm: "trust", registrationNumber: "", province: "Punjab", status: "verified", standing: "active", verifiedAt: null, suspension: null }, branches, team: [{ id: "m1", name: "Ayesha Khan", email: "", phone: "", role: "owner", branchIds: [], since: "2026-12-01" }], requests: [{ id: "r1", type: "new_branch", status: "submitted", open: true, createdAt: "2026-12-20" }], bloodRequests30d: { byStatus: {}, medianAnswerMinutes: null }, stock30d: [], activity: [] });

test("one branch: paused with a reason, resumed by somebody else", async () => {
  const by = (who) => ({ at: "2026-12-22T10:00:00Z", reason: "Complaint about storage", by: who, stopCollections: false });
  const { page, errors, posts } = await open("/blood-banks/organizations/o1", { routes: { "GET /admin/organization-oversight/o1": oversight([branch(), branch({ id: "b2", name: "Gulberg", isMain: false, listed: false, pausedByPlatform: by("other") }), branch({ id: "b3", name: "Cantt", isMain: false, listed: false, pausedByPlatform: by("me1") })]) } });
  await page.getByText("You paused it, so a colleague has to resume it.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Resume branch" }).count(), 1);
  await shot(page, "branches");
  await page.getByRole("button", { name: "Pause branch" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill("Complaint about storage");
  await dialog.getByRole("button", { name: "Pause branch" }).click();
  await page.getByText("Branch paused").waitFor();
  assert.deepEqual(posts.at(-1), { path: "/admin/organization-oversight/o1/branches/b1/pause", body: { reason: "Complaint about storage", stopCollections: false } });
  await page.getByRole("button", { name: "Resume branch" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Resume" }).click();
  await page.getByText("Branch resumed").waitFor();
  assert.equal(posts.at(-1).path, "/admin/organization-oversight/o1/branches/b2/resume");
  assert.deepEqual(errors, []);
  await page.close();
});

test("someone who only monitors sees the pages but no action, link or menu entry they can't use", async () => {
  const { page, errors } = await open("/blood-banks/organizations/o1", { permissions: ["monitor_organizations"], routes: { "GET /admin/organization-oversight/o1": oversight([branch(), branch({ id: "b2", name: "Gulberg", pausedByPlatform: { at: "2026-12-22T10:00:00Z", reason: "Complaint about storage", by: "other" } })]), "GET /admin/ambulance-oversight": { success: true, items: [], total: 0, page: 1, limit: 50 } } });
  await page.getByText("Paused by the platform").waitFor();
  for (const name of ["Suspend", "Pause branch", "Resume branch"]) assert.equal(await page.getByRole("button", { name }).count(), 0, name);
  for (const name of ["Open application", "New branch", "Applications", "Organization applications", "Organization requests"]) assert.equal(await page.getByRole("link", { name }).count(), 0, name);
  assert.equal(await page.getByRole("link", { name: "Blood Banks" }).first().isVisible(), true);
  await page.goto(`${base}/ambulance-services?tab=vehicles`);
  await page.getByText("Ambulance services appear here once they are verified.").waitFor();
  assert.equal(await page.getByText("Vehicles to check", { exact: true }).count(), 1, "the count, not the tab");
  assert.deepEqual(errors, []);
  await page.close();
});

test("a link for any application leads a blood bank to its own page", async () => {
  const { page } = await open("/organization-applications/a1", { routes: { "GET /admin/organization-applications/config": { success: true, config: fullConfig }, "GET /admin/organization-applications/a1": { success: true, application: newForm() } } });
  await page.waitForURL(/blood-banks\/applications\/a1/);
  await page.getByRole("heading", { name: "City Blood Bank" }).waitFor();
  await page.close();
});

test("first review: six lines, what is left, a check recorded, then the recommendation", async () => {
  const docs = [["d1", "licence"], ["d2", "legal_registration"], ["d3", "cnic_front"], ["d4", "cnic_back"], ["d5", "authorization_letter"]].map(([id, kind]) => ({ id, kind, status: "current", mimeType: "application/pdf", bytes: 1, uploadedAt: "2026-12-24T09:05:00Z" }));
  const history = [
    { type: "corrections_requested", actorType: "admin", at: "2026-12-24T09:05:00Z", data: { by: "Sara" } }, { type: "resubmitted", actorType: "user", at: "2026-12-25T11:40:00Z", data: {} },
    { type: "check_recorded", actorType: "admin", at: "2026-12-26T05:12:00Z", data: { by: "Sara", check: "legal_registration", result: "passed" } },
  ];
  const blockers = [{ code: "CHECK_PENDING", check: "location", message: "Location: not checked yet" }, { code: "VIDEO_NOT_PASSED", message: "Video" }];
  const representative = { fullName: "Ayesha Khan", designation: "Trustee", cnic: "35202-1234567-1", isOwner: false };
  let app = newForm({ documents: docs, history, representative, approvalBlockers: blockers, resubmittedAt: "2026-12-25T11:40:00Z" }, { checks: passed(CHECKS.filter((k) => k !== "location")), video: { status: "scheduled", scheduledAt: "2026-12-27T06:00:00Z", method: "google_meet" } });
  const sent = [];
  const { page, errors, posts } = await open("/blood-banks/applications/a1", { routes: {
    "GET /admin/organization-applications/config": { success: true, config: fullConfig },
    "GET /admin/organization-applications/a1": () => ({ success: true, application: app }),
    "GET /admin/live": { success: true, live: { pendingBloodBanks: 4 } },
    "PUT /admin/organization-applications/a1/checks/location": (req) => { sent.push(req.postDataJSON()); app = { ...app, revision: 8, approvalBlockers: [], review: { ...app.review, checks: passed(), video: { status: "passed", outcomeAt: "2026-12-27T06:30:00Z" } } }; return { success: true, application: app }; },
    "POST /admin/organization-applications/a1/approve": () => ({ success: true, application: { ...app, revision: 9, review: { ...app.review, approval: { requestedBy: "me1", requestedByName: "Sara", requestedAt: "2026-12-27T06:40:00Z" } } } }),
  } });
  await page.getByText("You can recommend approval once all six checks pass. 2 are left. A different person then decides.").waitFor();
  const card = page.getByRole("region", { name: "Checks" });
  assert.equal(await card.getByText("Passed", { exact: true }).count(), 4);
  assert.equal(await card.getByText("To do", { exact: true }).count(), 2);
  assert.ok(await card.getByText("CNIC and authorization letter match").isVisible());
  assert.ok(await card.getByText("Booked for 27 Dec").isVisible());
  const recommend = page.getByRole("button", { name: "Recommend approval" });
  assert.ok(await recommend.isDisabled());
  assert.equal(await page.getByRole("navigation", { name: "Blood Banks" }).getByRole("link", { name: "Applications" }).innerText().then((t) => /4/.test(t)), true);
  await page.waitForTimeout(400);
  await shot(page, "review-first");
  await card.getByRole("button", { name: "Location" }).click();
  await card.getByRole("button", { name: "Passed", exact: true }).click();
  await page.getByText("Passed on 27 Dec, all four confirmations recorded").waitFor();
  assert.deepEqual([sent[0].result, sent[0].revision], ["passed", 7]);
  await recommend.click();
  await page.getByRole("dialog").getByRole("button", { name: "Recommend approval" }).click();
  await page.getByText("You recommended approval on 27 Dec").waitFor();
  assert.equal(await page.getByRole("button", { name: "Approve and publish" }).count(), 0, "the same person can't decide");
  assert.equal(posts.at(-1).path, "/admin/organization-applications/a1/approve");
  assert.deepEqual(errors, []);
  await page.close();
});

const bank = { id: "o1", name: "City Blood Bank", status: "verified" };
const MONITOR = {
  "GET /admin/live": { success: true, live: { pendingBloodBanks: 4 } },
  "GET /admin/organization-oversight/licences": (_r, url) => ({ success: true, total: 2, page: 1, limit: 50, totals: { valid: 1, expiring: 1, expired: 0, renewals: 1 }, items: [
    { branchId: "b1", branchName: "Main", city: "Lahore", bank, number: "PBTA/LHR/0042", kind: "regular", expiryDate: "2027-01-08", daysLeft: 12, state: "expiring", renewal: { id: "r1", status: "submitted" } },
    { branchId: "b2", branchName: "Gulberg", city: "Lahore", bank, number: "PBTA/LHR/0077", kind: "provisional", expiryDate: "2028-03-03", daysLeft: 432, state: "valid", renewal: null }].filter((x) => !url.searchParams.get("state") || x.state === url.searchParams.get("state")) }),
  "GET /admin/organization-oversight/stock": { success: true, total: 2, page: 1, limit: 50, totals: { branches: 2, units: 42, never_set: 1, stale: 0, expiring: 1, empty: 0 }, items: [
    { branchId: "b2", branchName: "Gulberg", city: "Lahore", bank, free: 0, held: 0, testing: 0, expiring: 0, byGroup: {}, updatedAt: null, issues: ["never_set"] },
    { branchId: "b1", branchName: "Main", city: "Lahore", bank, free: 42, held: 3, testing: 5, expiring: 4, byGroup: { "O+": 12, "B-": 2 }, updatedAt: "2026-12-27T05:00:00Z", issues: ["expiring"] }] },
  "GET /admin/organization-oversight/activity": (_r, url) => ({ success: true, hasMore: !url.searchParams.get("before"), items: url.searchParams.get("before") ? [{ id: "x2", type: "member_joined", bank, branchName: "", actorType: "user", actorName: "Hina", at: "2026-12-26T05:00:00Z", data: {} }] : [{ id: "x1", type: "blood_request_held", bank, branchName: "Main", actorType: "user", actorName: "Ali", at: "2026-12-27T05:00:00Z", data: { bloodGroup: "O+", units: 2, number: "BB-4821" } }] }),
  "GET /admin/organization-oversight": { success: true, items: [OVERSIGHT_ROW], total: 1, page: 1, limit: 50, totals: { organizations: 1, suspended: 0, needsAttention: 1, waitingRequests: 2, slowRequests: 1 } },
};

test("the Blood Banks menu: overview, licences, stock health and activity", async () => {
  const { page, errors } = await open("/blood-banks", { routes: MONITOR });
  const menu = page.getByRole("navigation", { name: "Blood Banks" });
  await menu.waitFor();
  assert.deepEqual((await menu.getByRole("link").allInnerTexts()).map((t) => t.replace(/\s*\d+$/, "")), ["Overview", "Applications", "Licences", "Organizations", "Stock health", "Requests", "Reports", "Activity"]);
  await page.getByText("1 request unanswered for 2+ hours").waitFor();
  await page.waitForTimeout(400);
  await shot(page, "bb-overview");
  await menu.getByRole("link", { name: "Licences" }).click();
  await page.getByText("12 days left").waitFor();
  assert.equal(await page.getByRole("link", { name: "To review" }).getAttribute("href"), "/organization-requests/r1");
  await shot(page, "bb-licences");
  await page.getByRole("tab", { name: "Ends within 30 days" }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("PBTA/LHR/0077"));
  await menu.getByRole("link", { name: "Stock health" }).click();
  await page.getByText("4 bags expiring").waitFor();
  assert.ok(await page.getByText("O+ 12, B− 2").isVisible());
  await shot(page, "bb-stock");
  await menu.getByRole("link", { name: "Activity" }).click();
  await page.getByText("Held blood: 2 O+, BB-4821").waitFor();
  await page.getByRole("button", { name: "Show more" }).click();
  await page.getByText("Joined the team").waitFor();
  assert.equal(await page.getByRole("button", { name: "Show more" }).count(), 0);
  await shot(page, "bb-activity");
  assert.deepEqual(errors, []);
  await page.close();
});

test("someone who only reviews lands on Applications", async () => {
  const { page } = await open("/blood-banks", { permissions: ["approve_verification"], routes: { "GET /admin/organization-applications": { success: true, items: [], total: 0, page: 1, limit: 25, counts: {} } } });
  await page.waitForURL(/blood-banks\/applications/);
  assert.equal(await page.getByRole("navigation", { name: "Blood Banks" }).getByRole("link").count(), 1);
  await page.close();
});

test("settings: the blood bank limits, their errors, and a warning before pictures are erased sooner", async () => {
  const limit = (key, label, value, min, max, platformOnly = false) => ({ key, label, value, min, max, platformOnly });
  let settings = [limit("holdMinutes", "Usual hold", 360, 30, 1440), limit("maxHoldMinutes", "Longest hold", 1440, 60, 4320), limit("identityDays", "Days pictures of identity cards are kept after a decision", 30, 1, 365, true)];
  const puts = [];
  const { page, errors } = await open("/settings", {
    permissions: ["edit_settings"],
    routes: {
      "GET /admin/blood-bank/settings": () => ({ success: true, settings }),
      "PUT /admin/blood-bank/settings": (req) => {
        const given = req.postDataJSON().settings;
        puts.push(given);
        if (given.holdMinutes?.value > 1440) return { __status: 400, success: false, message: "Some details need fixing.", errors: { holdMinutes: "The default must be inside the range." } };
        settings = settings.map((l) => ({ ...l, ...given[l.key] }));
        return { success: true, settings };
      },
      "GET /admin/settings": () => ({ success: true, settings: { defaultLanguage: "en", criticalRequestAlertMinutes: 30, donorDataRetentionYears: 5, require2FAForAdmins: false, restrictAdminIpAllowlist: false, autoLockAdminSessionMinutes: 0 } }),
    },
  });
  const save = page.getByRole("button", { name: "Save limits" });
  const hold = page.getByLabel("Usual hold: Default");
  await hold.waitFor();
  await shot(page, "limits");
  assert.equal(await save.isDisabled(), true);
  await hold.fill("two hours");
  await save.click();
  await page.getByText("Enter whole numbers.").waitFor();
  assert.equal(puts.length, 0);
  await hold.fill("2000");
  await save.click();
  await page.getByText("The default must be inside the range.").waitFor();
  await hold.fill("120");
  await save.click();
  await page.getByText("Saved", { exact: true }).waitFor();
  assert.deepEqual(puts.at(-1), { holdMinutes: { value: 120 } });
  await page.getByLabel("Days pictures of identity cards are kept after a decision: Default").fill("7");
  await save.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/can't be brought back/).waitFor();
  assert.equal(puts.length, 2);
  await dialog.getByRole("button", { name: "Save and erase sooner" }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label^="Days pictures"]').value === "7");
  await page.waitForTimeout(300);
  assert.deepEqual(puts.at(-1), { identityDays: { value: 7 } });
  assert.deepEqual(errors, []);
  await page.close();
});

test("video outcome: a call booked for later explains itself, and once its time comes the result is saved once", async () => {
  const videoConfirmations = ["originalCnic", "originalLicence", "identityMatched", "atBranch"].map((key) => ({ key, label: `Confirm ${key}` }));
  const booked = (at, status = "scheduled") => application({ revision: 9, review: { ...application().review, video: { status, scheduledAt: at, method: "google_meet", link: "https://meet.example/x", instructions: "Be at the branch." } } });
  let app = booked(new Date(Date.now() + 2 * 86400e3).toISOString());
  let refuse = false;
  const { page, errors, posts } = await open("/organization-applications/a1", {
    routes: {
      "GET /admin/organization-applications/config": { success: true, config: { ...config, videoConfirmations } },
      "GET /admin/organization-applications/a1": () => ({ success: true, application: app }),
      "POST /admin/organization-applications/a1/video/outcome": () => {
        if (refuse) return { __status: 400, success: false, code: "INVALID", message: "Some details need fixing.", errors: { confirmations: "A passed call needs every confirmation ticked." } };
        app = booked(app.review.video.scheduledAt, "passed");
        return { success: true, application: app };
      },
      "POST /admin/organization-applications/a1/video": (req) => { app = booked(req.postDataJSON().scheduledAt); return { success: true, application: app }; },
    },
  });
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "Save outcome" });
  await page.getByRole("button", { name: "Record outcome" }).click();
  for (const c of await dialog.getByRole("checkbox").all()) await c.check();
  await dialog.getByText(/This call is booked for/).waitFor();
  assert.ok(await save.isDisabled(), "the server would refuse it, so it isn't offered");
  await dialog.getByRole("button", { name: "Didn't join" }).click();
  assert.ok(await save.isEnabled());

  // The call took place earlier: change its time, keeping the link, and record it.
  await dialog.getByRole("button", { name: "Passed" }).click();
  await dialog.getByRole("button", { name: "Change the time" }).click();
  assert.equal(await dialog.getByPlaceholder("https://").inputValue(), "https://meet.example/x");
  const soon = new Date(Date.now() + 5 * 60e3);
  await dialog.locator('input[type="datetime-local"]').fill(new Date(soon - soon.getTimezoneOffset() * 60e3).toISOString().slice(0, 16));
  await dialog.getByRole("button", { name: "Schedule and notify" }).click();
  await dialog.waitFor({ state: "detached" });

  await page.getByRole("button", { name: "Record outcome" }).click();
  assert.equal(await dialog.getByText(/This call is booked for/).count(), 0);
  for (const c of (await dialog.getByRole("checkbox").all()).slice(0, 3)) await c.check();
  assert.ok(await save.isDisabled());
  await dialog.getByRole("checkbox").last().check();
  refuse = true;
  await save.click();
  await dialog.getByText("Some details need fixing. A passed call needs every confirmation ticked.").waitFor();
  assert.equal(await dialog.getByRole("checkbox").first().isChecked(), true, "a refused result keeps what was entered");
  refuse = false;
  await save.dblclick();
  await dialog.waitFor({ state: "detached" });
  const sent = posts.filter((p) => p.path.endsWith("/video/outcome"));
  assert.equal(sent.length, 2, "one refused, one saved, none twice");
  assert.deepEqual(sent.at(-1).body, { revision: 9, outcome: "passed", confirmations: { originalCnic: true, originalLicence: true, identityMatched: true, atBranch: true }, notes: "" });
  await page.reload();
  await page.getByRole("button", { name: "Record outcome" }).waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  await page.close();
});
