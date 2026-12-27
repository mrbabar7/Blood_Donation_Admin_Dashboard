import { ComponentType, lazy } from "react";

// Every screen is its own downloadable chunk. Before, App.tsx imported all ~35 pages up front, so each admin
// downloaded and parsed the whole dashboard (inbox, email center, chat monitor…) before the first screen showed.
//
//  - lazy(): a page's code is fetched the first time it's opened.
//  - preloadRoute(): the sidebar calls it on hover/focus, so the chunk is usually already downloaded by the time
//    the click lands.
//  - After a new deploy, an already-open tab still points at chunk files that no longer exist. That surfaces as a
//    failed dynamic import; we reload ONCE (guarded, so it can never loop) to pick up the new build.
type Loader = () => Promise<{ default: ComponentType<any> }>;
const loaders = new Map<string, Loader>();

const RELOAD_FLAG = "bd_admin_chunk_reload";
function withRecovery(load: Loader): Loader {
  return () =>
    load().then(
      (m) => { try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* ignore */ } return m; },
      (err) => {
        let alreadyTried = false;
        try { alreadyTried = sessionStorage.getItem(RELOAD_FLAG) === "1"; sessionStorage.setItem(RELOAD_FLAG, "1"); } catch { /* ignore */ }
        if (!alreadyTried) { window.location.reload(); return new Promise<never>(() => {}); }
        throw err;
      },
    );
}

function page(paths: string[], load: Loader) {
  const safe = withRecovery(load);
  paths.forEach((p) => loaders.set(p, safe));
  return lazy(safe);
}

export const Login = page([], () => import("./pages/Login"));
export const Dashboard = page(["/"], () => import("./pages/Dashboard"));
export const Users = page(["/users"], () => import("./pages/Users"));
export const Donors = page(["/donors"], () => import("./pages/Donors"));
export const DonorDetail = page([], () => import("./pages/DonorDetail"));
export const BloodRequests = page(["/requests"], () => import("./pages/BloodRequests"));
export const LifecycleRequestDetail = page([], () => import("./pages/LifecycleRequestDetail"));
export const LifecycleCases = page(["/cases"], () => import("./pages/LifecycleCases"));
export const LifecycleCaseDetail = page([], () => import("./pages/LifecycleCaseDetail"));
export const OrganizationApplications = page(["/organization-applications"], () => import("./pages/OrganizationApplications"));
export const OrganizationRequests = page(["/organization-requests"], () => import("./pages/OrganizationRequests"));
export const OrganizationRequest = page([], () => import("./pages/OrganizationRequest"));
const oversight = () => import("./pages/BloodBankOversight");
const monitoring = () => import("./pages/BloodBankMonitoring");
export const BloodBanksOverview = page(["/blood-banks"], () => monitoring().then((m) => ({ default: m.BloodBanksOverview })));
export const BloodBankLicences = page(["/blood-banks/licences"], () => monitoring().then((m) => ({ default: m.BloodBankLicences })));
export const BloodBankStockHealth = page(["/blood-banks/stock"], () => monitoring().then((m) => ({ default: m.BloodBankStockHealth })));
export const BloodBankActivityPage = page(["/blood-banks/activity"], () => monitoring().then((m) => ({ default: m.BloodBankActivityPage })));
export const BloodBankOrganizations = page(["/blood-banks/organizations"], () => oversight().then((m) => ({ default: m.BloodBankOrganizations })));
export const BloodBankRequests = page(["/blood-banks/requests"], () => oversight().then((m) => ({ default: m.BloodBankRequests })));
export const BloodBankReports = page(["/blood-banks/reports"], () => oversight().then((m) => ({ default: m.BloodBankReports })));
export const BloodBankReview = page([], () => import("./pages/BloodBankReview"));
export const BloodBankOversightDetail = page([], () => import("./pages/BloodBankOversightDetail"));
export const AmbulanceOversight = page(["/ambulance-services"], () => import("./pages/AmbulanceOversight"));
export const AmbulanceOversightDetail = page([], () => import("./pages/AmbulanceOversightDetail"));
export const HospitalOversight = page(["/hospital-services"], () => import("./pages/HospitalOversight"));
export const HospitalOversightDetail = page([], () => import("./pages/HospitalOversightDetail"));
export const OrganizationApplication = page([], () => import("./pages/OrganizationApplication"));
export const RegionsCities = page(["/regions"], () => import("./pages/RegionsCities"));
export const SupportInbox = page(["/support"], () => import("./pages/SupportInbox"));
export const SupportCalls = page(["/calls"], () => import("./pages/SupportCalls"));
export const ChatMonitor = page(["/chat-monitor"], () => import("./pages/ChatMonitor"));
export const Analytics = page(["/analytics"], () => import("./pages/Analytics"));
export const Broadcasts = page(["/broadcasts"], () => import("./pages/Broadcasts"));
export const ContentHub = page(["/content"], () => import("./pages/ContentHub"));
export const AppControl = page(["/app-control"], () => import("./pages/AppControl"));
export const AuditLogPage = page(["/audit-log"], () => import("./pages/AuditLogPage"));
export const TeamRoles = page(["/team"], () => import("./pages/TeamRoles"));
export const Settings = page(["/settings"], () => import("./pages/Settings"));
export const SeoOverview = page(["/seo"], () => import("./pages/SeoOverview"));
export const PageMetaEditor = page(["/seo/meta"], () => import("./pages/PageMetaEditor"));
export const TechnicalSeo = page(["/seo/technical"], () => import("./pages/TechnicalSeo"));
export const RedirectsPage = page(["/seo/redirects"], () => import("./pages/RedirectsPage"));
export const SecurityCenter = page(["/security"], () => import("./pages/SecurityCenter"));
export const Privacy = page(["/privacy"], () => import("./pages/Privacy"));
export const FraudAbuse = page(["/fraud"], () => import("./pages/FraudAbuse"));
export const PlatformHealth = page(["/health"], () => import("./pages/PlatformHealth"));
export const Backups = page(["/backups"], () => import("./pages/Backups"));
export const Notifications = page(["/notifications"], () => import("./pages/Notifications"));
export const EmailCenter = page(["/email"], () => import("./pages/EmailCenter"));
export const Community = page(["/community"], () => import("./pages/Community"));

/** Starts downloading the page behind a menu link (ignored for unknown paths). Safe to call repeatedly. */
export function preloadRoute(to: string) {
  const loader = loaders.get(to.split("?")[0]);
  if (loader) loader().catch(() => { /* a real navigation will surface the error */ });
}
