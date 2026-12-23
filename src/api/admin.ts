import { apiClient } from "./client";

export const adminApi = {
  bootstrap: (payload: { name: string; email: string; password: string }) =>
    apiClient.post("/admin/auth/bootstrap", payload),
  login: (email: string, password: string, otpToken?: string) =>
    apiClient.post("/admin/auth/login", { email, password, ...(otpToken ? { otpToken } : {}) }),
  me: () => apiClient.get("/admin/auth/me"),
  setupTwoFactor: () => apiClient.post("/admin/auth/2fa/setup"),
  confirmTwoFactor: (otpToken: string) => apiClient.post("/admin/auth/2fa/confirm", { otpToken }),
  disableTwoFactor: (password: string) => apiClient.post("/admin/auth/2fa/disable", { password }),

  dashboard: () => apiClient.get("/admin/dashboard"),

  listDonors: (params: { status?: string; search?: string; page?: number; limit?: number }) =>
    apiClient.get("/admin/donors", { params }),
  getDonor: (id: string) => apiClient.get(`/admin/donors/${id}`),
  updateDonorControls: (id: string, payload: Record<string, boolean>) =>
    apiClient.patch(`/admin/donors/${id}/controls`, payload),
  flagDonor: (id: string, reason: string) => apiClient.post(`/admin/donors/${id}/flag`, { reason }),
  suspendDonor: (id: string) => apiClient.post(`/admin/donors/${id}/suspend`),
  reinstateDonor: (id: string) => apiClient.post(`/admin/donors/${id}/reinstate`),

  listRequests: (params: { status?: string; page?: number; limit?: number }) =>
    apiClient.get("/admin/requests", { params }),
  getRequest: (id: string) => apiClient.get(`/admin/requests/${id}`),
  rebroadcastRequest: (id: string) => apiClient.post(`/admin/requests/${id}/rebroadcast`),
  // New Request Lifecycle monitoring (read-only, Phase 1 Step 9)
  listV2Requests: (params: { filter?: string; method?: string; page?: number; limit?: number }) =>
    apiClient.get("/admin/v2/requests", { params }),
  getV2Request: (id: string) => apiClient.get(`/admin/v2/requests/${id}`),
  v2Counters: () => apiClient.get("/admin/v2/counters"),
  // Needs Attention cases, appeals, evidence and restrictions (FD 13)
  listCases: (params: { view?: string; page?: number; limit?: number }) => apiClient.get("/admin/v2/cases", { params }),
  getCase: (id: string) => apiClient.get(`/admin/v2/cases/${id}`),
  assignCase: (id: string, adminId?: string) => apiClient.post(`/admin/v2/cases/${id}/assign`, adminId ? { adminId } : {}),
  logCaseContact: (id: string, payload: { party: string; method: string; result: string; note?: string }) =>
    apiClient.post(`/admin/v2/cases/${id}/contacts`, payload),
  addCaseEvidence: (id: string, file: File, note: string, tier: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("note", note);
    if (tier) form.append("tier", tier);
    return apiClient.post(`/admin/v2/cases/${id}/evidence`, form);
  },
  setEvidenceTier: (id: string, evidenceId: string, tier: string | null) =>
    apiClient.patch(`/admin/v2/cases/${id}/evidence/${evidenceId}`, { tier }),
  openEvidence: (id: string, evidenceId: string) => apiClient.post(`/admin/v2/cases/${id}/evidence/${evidenceId}/open`),
  decideCase: (id: string, payload: { outcome: string; basis: string; verifiedDonationDate?: string; note?: string; restrict?: string[] }) =>
    apiClient.post(`/admin/v2/cases/${id}/outcome`, payload),
  decideCaseAppeal: (id: string, appealId: string, payload: { decision: string; outcome?: string; basis?: string; verifiedDonationDate?: string; note?: string }) =>
    apiClient.post(`/admin/v2/cases/${id}/appeals/${appealId}/decide`, payload),
  liftPresumedRest: (id: string) => apiClient.post(`/admin/v2/cases/${id}/lift-presumed-rest`),
  setCaseLegalHold: (id: string, on: boolean) => apiClient.post(`/admin/v2/cases/${id}/legal-hold`, { on }),
  listRestrictions: (view: string) => apiClient.get("/admin/v2/restrictions", { params: { view } }),
  liftRestriction: (id: string, reason: string) => apiClient.post(`/admin/v2/restrictions/${id}/lift`, { reason }),
  decideRestrictionAppeal: (id: string, decision: "lift" | "uphold") => apiClient.post(`/admin/v2/restrictions/${id}/appeal-decision`, { decision }),

  verificationQueue: () => apiClient.get("/admin/verification-queue"),

  // Organization applications: review and verification (F2).
  orgAppConfig: () => apiClient.get("/admin/organization-applications/config"),
  orgApps: (params: { tab?: string; q?: string; city?: string; type?: string; page?: number; limit?: number }) =>
    apiClient.get("/admin/organization-applications", { params }),
  orgApp: (id: string) => apiClient.get(`/admin/organization-applications/${id}`),
  orgAppDocumentLink: (id: string, documentId: string) =>
    apiClient.get(`/admin/organization-applications/${id}/documents/${documentId}/link`),
  orgAppAction: (id: string, action: "claim" | "release" | "approve" | "approve/confirm" | "approve/cancel" | "reject" | "corrections" | "video" | "video/outcome" | "suspend" | "reinstate", body: Record<string, unknown> = {}) =>
    apiClient.post(`/admin/organization-applications/${id}/${action}`, body),
  orgAppCheck: (id: string, check: string, body: Record<string, unknown>) =>
    apiClient.put(`/admin/organization-applications/${id}/checks/${check}`, body),
  // Licence renewals and ownership transfers (F2).
  orgRequests: (params: { tab?: string; type?: string; page?: number; limit?: number }) => apiClient.get("/admin/organization-requests", { params }),
  orgRequest: (id: string) => apiClient.get(`/admin/organization-requests/${id}`),
  orgRequestFileLink: (id: string, fileId: string) => apiClient.get(`/admin/organization-requests/${id}/files/${fileId}/link`),
  orgRequestAction: (id: string, action: "approve" | "reject" | "approve/cancel", body: Record<string, unknown> = {}) =>
    apiClient.post(`/admin/organization-requests/${id}/${action}`, body),
  startOwnershipTransfer: (orgId: string, body: { contact: string; note: string }) => apiClient.post(`/admin/organizations/${orgId}/ownership-transfer`, body),
  // Oversight of verified blood banks (F9), read-only.
  orgOversight: (params: { status?: string; q?: string; flag?: string; page?: number }) => apiClient.get("/admin/organization-oversight", { params }),
  orgOversightDetail: (orgId: string) => apiClient.get(`/admin/organization-oversight/${orgId}`),
  orgOversightReservations: (params: { status?: string; orgId?: string; before?: string; limit?: number }) => apiClient.get("/admin/organization-oversight/reservations", { params }),
  orgOversightReport: (params: { from?: string; to?: string }) => apiClient.get("/admin/organization-oversight/report", { params }),
  orgOversightReportCsv: (params: { from?: string; to?: string }) => apiClient.get("/admin/organization-oversight/report.csv", { params, responseType: "blob" }),
  // Oversight of verified ambulance services, and the Rescue 1122 check of each vehicle.
  ambulanceOversight: (params: { status?: string; q?: string; flag?: string; page?: number }) => apiClient.get("/admin/ambulance-oversight", { params }),
  ambulanceOversightDetail: (orgId: string) => apiClient.get(`/admin/ambulance-oversight/${orgId}`),
  ambulanceTrips: (params: { status?: string; orgId?: string; before?: string; limit?: number }) => apiClient.get("/admin/ambulance-oversight/trips", { params }),
  ambulanceVehicles: (params: { status?: string }) => apiClient.get("/admin/ambulance-oversight/vehicles", { params }),
  verifyAmbulanceVehicle: (vehicleId: string, body: { result: "verified" | "rejected"; method?: string; note?: string; revision?: number }) =>
    apiClient.post(`/admin/ambulance-oversight/vehicles/${vehicleId}/verify`, body),
  // Oversight of verified hospitals and patient requests across them (no patient details).
  hospitalOversight: (params: { status?: string; q?: string; flag?: string; page?: number }) => apiClient.get("/admin/hospital-oversight", { params }),
  hospitalOversightDetail: (orgId: string) => apiClient.get(`/admin/hospital-oversight/${orgId}`),
  hospitalRequests: (params: { status?: string; orgId?: string; before?: string; limit?: number }) => apiClient.get("/admin/hospital-oversight/requests", { params }),
  approveVerification: (type: string, id: string) => apiClient.post(`/admin/verification-queue/${type}/${id}/approve`),
  rejectVerification: (type: string, id: string, reason?: string) =>
    apiClient.post(`/admin/verification-queue/${type}/${id}/reject`, { reason }),

  listRegions: () => apiClient.get("/admin/regions"),
  createRegion: (payload: { province: string; cities: string[]; status: string }) =>
    apiClient.post("/admin/regions", payload),
  updateRegion: (id: string, payload: Partial<{ province: string; cities: string[]; status: string }>) =>
    apiClient.put(`/admin/regions/${id}`, payload),
  deleteRegion: (id: string) => apiClient.delete(`/admin/regions/${id}`),

  auditLog: (params?: { category?: string; limit?: number }) => apiClient.get("/admin/audit-log", { params }),

  listDirectory: (type: string, params?: { search?: string; status?: string; city?: string; sort?: string; page?: number; limit?: number }) =>
    apiClient.get(`/admin/directories/${type}`, { params }),
  getDirectoryEntry: (type: string, id: string) => apiClient.get(`/admin/directories/${type}/${id}`),
  suspendDirectoryEntry: (type: string, id: string, reason: string) => apiClient.post(`/admin/directories/${type}/${id}/suspend`, { reason }),
  restoreDirectoryEntry: (type: string, id: string) => apiClient.post(`/admin/directories/${type}/${id}/restore`),
  bulkDirectory: (type: string, payload: { ids: string[]; action: string; reason?: string }) => apiClient.post(`/admin/directories/${type}/bulk`, payload),
  updateDirectoryEntry: (type: string, id: string, payload: Record<string, any>) => apiClient.put(`/admin/directories/${type}/${id}`, payload),
  deleteDirectoryEntry: (type: string, id: string) => apiClient.delete(`/admin/directories/${type}/${id}`),

  // ---- Live support ----
  listSupportConversations: (params?: { status?: string; q?: string; assigned?: string; priority?: string; unread?: boolean }) =>
    apiClient.get("/admin/support/conversations", { params }),
  getSupportThread: (userId: string) => apiClient.get(`/admin/support/conversations/${userId}`),
  replySupportThread: (userId: string, text: string) => apiClient.post(`/admin/support/conversations/${userId}/reply`, { text }),
  addSupportNote: (userId: string, text: string) => apiClient.post(`/admin/support/conversations/${userId}/note`, { text }),
  resolveSupportThread: (userId: string) => apiClient.post(`/admin/support/conversations/${userId}/resolve`),
  reopenSupportThread: (userId: string) => apiClient.post(`/admin/support/conversations/${userId}/reopen`),
  updateSupportThread: (userId: string, payload: { priority?: string; tags?: string[]; assignedTo?: string | null; subject?: string }) =>
    apiClient.patch(`/admin/support/conversations/${userId}`, payload),
  startSupportThread: (payload: { userId: string; text: string; subject?: string }) => apiClient.post("/admin/support/start", payload),
  supportStats: () => apiClient.get("/admin/support/stats"),
  supportAgents: () => apiClient.get("/admin/support/agents"),
  listCannedReplies: () => apiClient.get("/admin/support/canned"),
  createCannedReply: (payload: { title: string; text: string; category?: string }) => apiClient.post("/admin/support/canned", payload),
  updateCannedReply: (id: string, payload: { title?: string; text?: string; category?: string }) => apiClient.put(`/admin/support/canned/${id}`, payload),
  deleteCannedReply: (id: string) => apiClient.delete(`/admin/support/canned/${id}`),

  // ---- Users (all accounts) ----
  listUsers: (params: { q?: string; role?: string; status?: string; sort?: string; page?: number; limit?: number }) => apiClient.get("/admin/users", { params }),
  usersSummary: () => apiClient.get("/admin/users/summary"),
  getUser: (id: string) => apiClient.get(`/admin/users/${id}`),
  banUser: (id: string, reason: string) => apiClient.post(`/admin/users/${id}/ban`, { reason }),
  unbanUser: (id: string) => apiClient.post(`/admin/users/${id}/unban`),
  forceLogoutUser: (id: string) => apiClient.post(`/admin/users/${id}/force-logout`),
  notifyUser: (id: string, payload: { title: string; message: string }) => apiClient.post(`/admin/users/${id}/notify`, payload),
  saveUserNotes: (id: string, notes: string) => apiClient.patch(`/admin/users/${id}/notes`, { notes }),

  live: () => apiClient.get("/admin/live"),

  // ---- Content ----
  contentOverview: () => apiClient.get("/admin/content/overview"),
  listReviews: (params: { status?: string; rating?: number; replied?: string; q?: string; sort?: string; page?: number; limit?: number }) => apiClient.get("/admin/reviews", { params }),
  setReviewPublished: (id: string, isPublished: boolean) => apiClient.patch(`/admin/reviews/${id}/publish`, { isPublished }),
  deleteReview: (id: string) => apiClient.delete(`/admin/reviews/${id}`),

  listAnnouncements: () => apiClient.get("/admin/announcements"),
  createAnnouncement: (payload: Record<string, any>) => apiClient.post("/admin/announcements", payload),
  updateAnnouncement: (id: string, payload: Record<string, any>) => apiClient.put(`/admin/announcements/${id}`, payload),
  toggleAnnouncement: (id: string) => apiClient.patch(`/admin/announcements/${id}/toggle`),
  deleteAnnouncement: (id: string) => apiClient.delete(`/admin/announcements/${id}`),
  republishAnnouncement: (id: string) => apiClient.post(`/admin/announcements/${id}/republish`),

  // Our Heroes lives on the public router (/our-heroes) and accepts the admin token.
  listHeroes: (params?: { page?: number; limit?: number; search?: string; category?: string; featured?: boolean; isActive?: boolean }) => apiClient.get("/our-heroes", { params }),
  createHero: (payload: Record<string, any>) => apiClient.post("/our-heroes", payload),
  updateHero: (id: string, payload: Record<string, any>) => apiClient.put(`/our-heroes/${id}`, payload),
  toggleHero: (id: string) => apiClient.patch(`/our-heroes/${id}/toggle`),
  deleteHero: (id: string) => apiClient.delete(`/our-heroes/${id}`),
  uploadHeroImage: (file: File) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiClient.post("/our-heroes/upload-image", fd, { headers: { "Content-Type": "multipart/form-data" } });
  },

  analytics: () => apiClient.get("/admin/analytics"),

  listBroadcasts: () => apiClient.get("/admin/broadcasts"),
  previewBroadcast: (payload: { audience: string; bloodType?: string; city?: string }) => apiClient.post("/admin/broadcasts/preview", payload),
  sendAnnouncement: (payload: { title: string; message: string; audience?: string; bloodType?: string; city?: string }) =>
    apiClient.post("/admin/broadcasts/announcement", payload),

  listPages: () => apiClient.get("/admin/cms/pages"),
  getPage: (slug: string) => apiClient.get(`/admin/cms/pages/${slug}`),
  upsertPage: (slug: string, payload: { title: string; contentEn: string; contentUr?: string }) =>
    apiClient.put(`/admin/cms/pages/${slug}`, payload),

  listFeatureFlags: () => apiClient.get("/admin/feature-flags"),
  upsertFeatureFlag: (payload: { key: string; label: string; status: string; rolloutPercent: number }) =>
    apiClient.put("/admin/feature-flags", payload),
  deleteFeatureFlag: (id: string) => apiClient.delete(`/admin/feature-flags/${id}`),

  listTeam: () => apiClient.get("/admin/team"),
  inviteTeamMember: (payload: { name: string; email: string; role: string }) => apiClient.post("/admin/team/invite", payload),
  updateTeamMember: (id: string, payload: { name?: string; role?: string; status?: string }) => apiClient.patch(`/admin/team/${id}`, payload),
  removeTeamMember: (id: string) => apiClient.delete(`/admin/team/${id}`),
  resetTeamPassword: (id: string) => apiClient.post(`/admin/team/${id}/reset-password`),
  forceLogoutTeamMember: (id: string) => apiClient.post(`/admin/team/${id}/force-logout`),
  teamMemberActivity: (id: string) => apiClient.get(`/admin/team/${id}/activity`),
  createRole: (payload: { name: string; description?: string; permissions: string[] }) => apiClient.post("/admin/roles", payload),
  updateRole: (id: string, payload: { name?: string; description?: string; permissions?: string[] }) => apiClient.put(`/admin/roles/${id}`, payload),
  deleteRole: (id: string) => apiClient.delete(`/admin/roles/${id}`),

  // ---- Chat monitoring ----
  listChats: (params: { q?: string; flagged?: boolean; user?: string; page?: number; limit?: number }) => apiClient.get("/admin/chats", { params }),
  getChat: (requestId: string) => apiClient.get(`/admin/chats/${requestId}`),
  deleteChatMessage: (id: string, reason?: string) => apiClient.delete(`/admin/chat-messages/${id}`, { data: { reason } }),
  flagChatMessage: (messageId: string, note?: string) => apiClient.post("/admin/chat-messages/flag", { messageId, note }),
  listChatFlags: (params: { status?: string; severity?: string; reason?: string; page?: number; limit?: number }) => apiClient.get("/admin/chat-flags", { params }),
  resolveChatFlag: (id: string, payload: { action: string; hours?: number; note?: string; removeMessage?: boolean }) => apiClient.post(`/admin/chat-flags/${id}/resolve`, payload),
  bulkDismissFlags: (ids: string[]) => apiClient.post("/admin/chat-flags/bulk-dismiss", { ids }),
  muteChatUser: (id: string, payload: { hours: number; reason?: string }) => apiClient.post(`/admin/chat-users/${id}/mute`, payload),
  unmuteChatUser: (id: string) => apiClient.post(`/admin/chat-users/${id}/unmute`),
  warnChatUser: (id: string, message?: string) => apiClient.post(`/admin/chat-users/${id}/warn`, { message }),
  getChatRules: () => apiClient.get("/admin/chat-rules"),
  updateChatRules: (payload: Record<string, any>) => apiClient.put("/admin/chat-rules", payload),
  chatStats: () => apiClient.get("/admin/chat-stats"),
  chatImage: (messageId: string) => apiClient.get(`/admin/chat-images/${messageId}`, { responseType: "blob" }),
  serviceChatReports: (params: { status?: string; page?: number }) => apiClient.get("/admin/service-chat-reports", { params }),
  serviceChatReport: (id: string) => apiClient.get(`/admin/service-chat-reports/${id}`),
  resolveServiceChatReport: (id: string, payload: { action: string; hours?: number; note?: string }) => apiClient.post(`/admin/service-chat-reports/${id}/resolve`, payload),

  // ---- Support calls ----
  listSupportCalls: (params: { status?: string; q?: string; mine?: boolean; userId?: string; needsAction?: boolean; page?: number; limit?: number }) => apiClient.get("/admin/support-calls", { params }),
  supportCallStats: () => apiClient.get("/admin/support-calls/stats", { params: { tz: Intl.DateTimeFormat().resolvedOptions().timeZone } }),
  supportCallerContext: (userId: string) => apiClient.get(`/admin/support-calls/caller/${userId}`),
  supportCallIce: () => apiClient.get("/admin/support-calls/ice-config"),
  getSupportCall: (id: string) => apiClient.get(`/admin/support-calls/${id}`),
  updateSupportCall: (id: string, payload: { notes?: string; disposition?: string; tags?: string[] }) => apiClient.patch(`/admin/support-calls/${id}`, payload),
  supportCallCallback: (id: string) => apiClient.post(`/admin/support-calls/${id}/callback`),

  getSettings: () => apiClient.get("/admin/settings"),
  updateSettings: (payload: Record<string, any>) => apiClient.put("/admin/settings", payload),

  seoOverview: () => apiClient.get("/admin/seo/overview"),
  listPageMeta: () => apiClient.get("/admin/seo/pages"),
  upsertPageMeta: (payload: Record<string, any>) => apiClient.put("/admin/seo/pages", payload),
  deletePageMeta: (id: string) => apiClient.delete(`/admin/seo/pages/${id}`),
  listRedirects: () => apiClient.get("/admin/seo/redirects"),
  createRedirect: (payload: { from: string; to: string; type: number }) => apiClient.post("/admin/seo/redirects", payload),
  deleteRedirect: (id: string) => apiClient.delete(`/admin/seo/redirects/${id}`),

  security: () => apiClient.get("/admin/security"),
  addAllowlistEntry: (payload: { cidr: string; label?: string }) => apiClient.post("/admin/security/allowlist", payload),
  removeAllowlistEntry: (id: string) => apiClient.delete(`/admin/security/allowlist/${id}`),

  privacy: () => apiClient.get("/admin/privacy"),
  logDataRequest: (payload: { userId: string; type: "export" | "deletion" }) => apiClient.post("/admin/privacy/requests", payload),
  fulfillDataRequest: (id: string) => apiClient.post(`/admin/privacy/requests/${id}/fulfill`),

  fraud: () => apiClient.get("/admin/fraud"),
  mergeDonors: (keepId: string, removeId: string) => apiClient.post("/admin/fraud/merge", { keepId, removeId }),

  platformHealth: () => apiClient.get("/admin/health"),
  createIncident: (title: string) => apiClient.post("/admin/health/incidents", { title }),
  resolveIncident: (id: string) => apiClient.post(`/admin/health/incidents/${id}/resolve`),

  listBackups: () => apiClient.get("/admin/backups"),
  triggerBackup: () => apiClient.post("/admin/backups/trigger"),

  // ---- Review moderation ----
  approveReview: (id: string) => apiClient.post(`/admin/reviews/${id}/approve`),
  rejectReview: (id: string, reason: string) => apiClient.post(`/admin/reviews/${id}/reject`, { reason }),
  editReview: (id: string, payload: { comment?: string; city?: string; name?: string; role?: string }) => apiClient.patch(`/admin/reviews/${id}`, payload),
  replyToReview: (id: string, text: string) => apiClient.post(`/admin/reviews/${id}/reply`, { text }),
  deleteReviewReply: (id: string) => apiClient.delete(`/admin/reviews/${id}/reply`),
  bulkReviews: (ids: string[], action: string, reason?: string) => apiClient.post("/admin/reviews/bulk", { ids, action, reason }),

  // ---- Our Heroes extras ----
  heroStats: () => apiClient.get("/our-heroes/admin/stats"),
  reorderHeroes: (ids: string[]) => apiClient.post("/our-heroes/admin/reorder", { ids }),
  bulkHeroes: (ids: string[], action: string) => apiClient.post("/our-heroes/admin/bulk", { ids, action }),
  featureHero: (id: string, isFeatured?: boolean) => apiClient.post(`/our-heroes/${id}/feature`, isFeatured === undefined ? {} : { isFeatured }),

  // ---- Community hub ----
  communityOverview: () => apiClient.get("/admin/community/overview"),

  // ---- Notification center ----
  listNotifications: (params: { filter?: string; category?: string; page?: number; limit?: number }) => apiClient.get("/admin/notifications", { params }),
  notificationUnreadCount: () => apiClient.get("/admin/notifications/unread-count"),
  markNotificationRead: (id: string) => apiClient.post(`/admin/notifications/${id}/read`),
  markAllNotificationsRead: () => apiClient.post("/admin/notifications/read-all"),
  dismissNotification: (id: string) => apiClient.delete(`/admin/notifications/${id}`),
  clearReadNotifications: () => apiClient.delete("/admin/notifications"),
  getNotificationPrefs: () => apiClient.get("/admin/notification-preferences"),
  updateNotificationPrefs: (payload: Record<string, any>) => apiClient.put("/admin/notification-preferences", payload),

  // ---- Email center ----
  getEmailSettings: () => apiClient.get("/admin/email/settings"),
  updateEmailSettings: (payload: Record<string, any>) => apiClient.put("/admin/email/settings", payload),
  testSmtpConnection: (payload: Record<string, any>) => apiClient.post("/admin/email/test-connection", payload),
  sendSmtpTestEmail: (payload: Record<string, any>) => apiClient.post("/admin/email/send-test", payload),
  getEmailLog: (params: { status?: string; q?: string; page?: number; limit?: number }) => apiClient.get("/admin/email/log", { params }),
  listEmailTemplates: () => apiClient.get("/admin/email/templates"),
  getEmailTemplate: (key: string) => apiClient.get(`/admin/email/templates/${key}`),
  saveEmailTemplate: (key: string, payload: Record<string, any>) => apiClient.put(`/admin/email/templates/${key}`, payload),
  resetEmailTemplate: (key: string, lang: string) => apiClient.delete(`/admin/email/templates/${key}/${lang}`),
  previewEmailTemplate: (key: string, payload: Record<string, any>) => apiClient.post(`/admin/email/templates/${key}/preview`, payload),
  sendEmailTemplateTest: (key: string, payload: Record<string, any>) => apiClient.post(`/admin/email/templates/${key}/send-test`, payload),
};
