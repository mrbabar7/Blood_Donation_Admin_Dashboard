// Single source of truth for navigation: powers the sidebar, the ⌘K palette and permission hiding.
// `perm` values mirror the backend's config/adminPermissions.js — the server remains the real gate.
export type NavItem = { label: string; to: string; icon: string; perm?: string; /** Or any one of these. */ anyPerm?: string[]; badge?: "unreadChats" | "pendingBloodBanks" | "pendingOthers" | "staleRequests" | "openFlags" | "missedCalls"; keywords?: string };
export type NavGroup = { title: string; items: NavItem[] };

/** The Blood Banks area's own menu. */
export const BLOOD_BANKS: NavItem[] = [
  { label: "Overview", to: "/blood-banks", icon: "drop", perm: "monitor_organizations", keywords: "attention monitoring" },
  { label: "Applications", to: "/blood-banks/applications", icon: "drop", perm: "approve_verification", badge: "pendingBloodBanks", keywords: "review verify pbta licence video call approve reject corrections verification queue" },
  { label: "Licences", to: "/blood-banks/licences", icon: "drop", perm: "monitor_organizations", keywords: "pbta expiry renewal expired" },
  { label: "Organizations", to: "/blood-banks/organizations", icon: "drop", perm: "monitor_organizations", keywords: "verified blood banks branches team suspend" },
  { label: "Stock health", to: "/blood-banks/stock", icon: "drop", perm: "monitor_organizations", keywords: "bags units inventory expiring" },
  { label: "Requests", to: "/blood-banks/requests", icon: "drop", perm: "monitor_organizations", keywords: "blood requests waiting held" },
  { label: "Reports", to: "/blood-banks/reports", icon: "drop", perm: "monitor_organizations", keywords: "csv period collected" },
  { label: "Activity", to: "/blood-banks/activity", icon: "drop", perm: "monitor_organizations", keywords: "log history feed" },
];

/** Whether someone with these permissions sees an entry. */
export const mayOpen = (item: NavItem, hasPermission: (p: string) => boolean) => (item.anyPerm ? item.anyPerm.some(hasPermission) : !item.perm || hasPermission(item.perm));

export const NAV: NavGroup[] = [
  { title: "Overview", items: [
    { label: "Dashboard", to: "/", icon: "grid", perm: "view_donors_requests", keywords: "home live overview" },
    { label: "Notifications", to: "/notifications", icon: "bell", keywords: "alerts feed inbox preferences sound desktop" },
    { label: "Analytics", to: "/analytics", icon: "trend", perm: "view_donors_requests", keywords: "reports charts statistics" },
  ]},
  { title: "Support", items: [
    { label: "Live support", to: "/support", icon: "chat", perm: "support_inbox", badge: "unreadChats", keywords: "chat inbox help tickets messages" },
    { label: "Support calls", to: "/calls", icon: "phone", perm: "support_calls", badge: "missedCalls", keywords: "phone voice ring incoming missed" },
    { label: "Chat monitor", to: "/chat-monitor", icon: "eye", perm: "monitor_chats", badge: "openFlags", keywords: "conversations flagged moderation messages personal abuse" },
  ]},
  { title: "People", items: [
    { label: "Users", to: "/users", icon: "users", perm: "view_donors_requests", keywords: "accounts seekers donors ban" },
    { label: "Donors", to: "/donors", icon: "drop", perm: "view_donors_requests", keywords: "blood donors suspend flag" },
    { label: "Blood requests", to: "/requests", icon: "heart", perm: "view_donors_requests", badge: "staleRequests", keywords: "emergency seeker" },
    { label: "Request cases", to: "/cases", icon: "alert", perm: "handle_cases", keywords: "needs attention failure appeal evidence restriction outcome admin review" },
    { label: "Blood Banks", to: "/blood-banks", icon: "drop", anyPerm: ["approve_verification", "monitor_organizations"], badge: "pendingBloodBanks", keywords: "applications licences stock requests reports activity pbta" },
    { label: "Organization applications", to: "/organization-applications", icon: "building", perm: "approve_verification", badge: "pendingOthers", keywords: "ambulance hospital phc rescue 1122 verify licence video call approve reject corrections organization applications verification queue organisations" },
    { label: "Organization requests", to: "/organization-requests", icon: "key", perm: "approve_verification", keywords: "licence renewal ownership transfer new branch owner organization requests blood bank ambulance hospital" },
    { label: "Verified ambulance services", to: "/ambulance-services", icon: "truck", perm: "monitor_organizations", keywords: "ambulance oversight fleet vehicles rescue 1122 registration drivers dispatch trips emergency verified organizations" },
    { label: "Verified hospitals", to: "/hospital-services", icon: "hospital", perm: "monitor_organizations", keywords: "hospital oversight departments services beds patient requests phc punjab healthcare commission licence verified organizations" },
  ]},
  { title: "Locations", items: [
    { label: "Regions & cities", to: "/regions", icon: "pin", perm: "view_donors_requests", keywords: "provinces districts" },
  ]},
  { title: "Content & reach", items: [
    { label: "Community", to: "/community", icon: "users", perm: "manage_content", keywords: "overview members growth organisations testimonials hub" },
    { label: "Reviews", to: "/content?tab=reviews", icon: "star", perm: "manage_content", keywords: "customer reviews testimonials approve reject reply moderate ratings" },
    { label: "Our heroes", to: "/content?tab=heroes", icon: "heart", perm: "manage_content", keywords: "heroes featured community partners volunteers" },
    { label: "Popups & banners", to: "/content?tab=popups", icon: "layers", perm: "manage_content", keywords: "popup announcement banner modal show again schedule" },
    { label: "Site pages", to: "/content", icon: "file", perm: "manage_content", keywords: "cms pages terms privacy about legal content" },
    { label: "Push broadcasts", to: "/broadcasts", icon: "megaphone", perm: "send_broadcasts", keywords: "notification send message campaign" },
    { label: "Email center", to: "/email", icon: "mail", perm: "manage_content", keywords: "smtp email templates mail delivery log alerts" },
  ]},
  { title: "App control", items: [
    { label: "App control", to: "/app-control", icon: "toggle", perm: "view_donors_requests", keywords: "feature flags maintenance version update remote config" },
  ]},
  { title: "SEO", items: [
    { label: "SEO overview", to: "/seo", icon: "globe", perm: "manage_content" },
    { label: "Page meta", to: "/seo/meta", icon: "tag", perm: "manage_content" },
    { label: "Technical SEO", to: "/seo/technical", icon: "code", perm: "manage_content" },
    { label: "Redirects & 404s", to: "/seo/redirects", icon: "link", perm: "manage_content" },
  ]},
  { title: "Trust & safety", items: [
    { label: "Security center", to: "/security", icon: "lock", perm: "manage_security" },
    { label: "Privacy & compliance", to: "/privacy", icon: "fingerprint", perm: "manage_security" },
    { label: "Fraud & abuse", to: "/fraud", icon: "alert", perm: "manage_security" },
    { label: "Platform health", to: "/health", icon: "activity", perm: "view_donors_requests" },
    { label: "Backups", to: "/backups", icon: "database", perm: "manage_security" },
  ]},
  { title: "Admin", items: [
    { label: "Team & roles", to: "/team", icon: "key", perm: "manage_team" },
    { label: "Audit log", to: "/audit-log", icon: "history", perm: "view_donors_requests" },
    { label: "Settings", to: "/settings", icon: "settings", perm: "edit_settings", keywords: "blood bank time limits hold requests retention language security" },
  ]},
];
