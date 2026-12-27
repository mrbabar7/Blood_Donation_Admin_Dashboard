import React, { Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AdminAuthProvider } from "./context/AdminAuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { RealtimeProvider } from "./context/RealtimeContext";
import { NotificationsProvider } from "./context/NotificationsContext";
import { SupportCallProvider } from "./context/SupportCallContext";
import { OverlayProvider } from "./ui/overlays";
import { OrganizationApplications, OrganizationApplication, OrganizationRequests, OrganizationRequest } from "./lazyPages";
import { BloodBanksOverview, BloodBankLicences, BloodBankStockHealth, BloodBankActivityPage, BloodBankOrganizations, BloodBankOversightDetail, BloodBankRequests, BloodBankReports, BloodBankReview } from "./lazyPages";
import { AmbulanceOversight, AmbulanceOversightDetail, HospitalOversight, HospitalOversightDetail } from "./lazyPages";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";
import BloodBanksArea, { BloodBanksHome } from "./components/BloodBanksArea";
import ComingSoon from "./components/ComingSoon";
import PageFallback from "./components/PageFallback";

import { Login, Dashboard, Users, Donors, DonorDetail, BloodRequests, LifecycleRequestDetail, LifecycleCases, LifecycleCaseDetail, RegionsCities, SupportInbox, SupportCalls, ChatMonitor, Analytics, Broadcasts, ContentHub, AppControl, AuditLogPage, TeamRoles, Settings, SeoOverview, PageMetaEditor, TechnicalSeo, RedirectsPage, SecurityCenter, Privacy, FraudAbuse, PlatformHealth, Backups, Notifications, EmailCenter, Community } from "./lazyPages";

export default function App() {
  return (
    <ThemeProvider>
      <OverlayProvider>
        <AdminAuthProvider>
          <RealtimeProvider>
            <NotificationsProvider>
            <BrowserRouter>
              <SupportCallProvider>
              <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/login" element={<Login />} />

                <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/users" element={<Users />} />
                  <Route path="/donors" element={<Donors />} />
                  <Route path="/donors/:id" element={<DonorDetail />} />
                  <Route path="/requests" element={<BloodRequests />} />
                  <Route path="/requests/:id" element={<LifecycleRequestDetail />} />
                  <Route path="/cases" element={<LifecycleCases />} />
                  <Route path="/cases/:id" element={<LifecycleCaseDetail />} />
                  <Route path="/regions" element={<RegionsCities />} />
                  <Route path="/organization-applications" element={<OrganizationApplications />} />
                  <Route path="/organization-applications/:id" element={<OrganizationApplication />} />
                  <Route path="/organization-requests" element={<OrganizationRequests />} />
                  <Route path="/organization-requests/:id" element={<OrganizationRequest />} />
                  <Route path="/blood-banks" element={<BloodBanksArea />}>
                    <Route index element={<BloodBanksHome><BloodBanksOverview /></BloodBanksHome>} />
                    <Route path="applications" element={<OrganizationApplications key="blood-banks" bloodBanks />} />
                    <Route path="applications/:id" element={<BloodBankReview />} />
                    <Route path="licences" element={<BloodBankLicences />} />
                    <Route path="organizations" element={<BloodBankOrganizations />} />
                    <Route path="organizations/:id" element={<BloodBankOversightDetail />} />
                    <Route path="stock" element={<BloodBankStockHealth />} />
                    <Route path="requests" element={<BloodBankRequests />} />
                    <Route path="reports" element={<BloodBankReports />} />
                    <Route path="activity" element={<BloodBankActivityPage />} />
                    <Route path="*" element={<Navigate to="/blood-banks" replace />} />
                  </Route>
                  <Route path="/ambulance-services" element={<AmbulanceOversight />} />
                  <Route path="/ambulance-services/:id" element={<AmbulanceOversightDetail />} />
                  <Route path="/hospital-services" element={<HospitalOversight />} />
                  <Route path="/hospital-services/:id" element={<HospitalOversightDetail />} />
                  <Route path="/support" element={<SupportInbox />} />
                  <Route path="/calls" element={<SupportCalls />} />
                  <Route path="/chat-monitor" element={<ChatMonitor />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/broadcasts" element={<Broadcasts />} />
                  <Route path="/content" element={<ContentHub />} />
                  <Route path="/cms" element={<Navigate to="/content?tab=pages" replace />} />
                  <Route path="/app-control" element={<AppControl />} />
                  <Route path="/feature-flags" element={<Navigate to="/app-control?tab=flags" replace />} />
                  <Route path="/audit-log" element={<AuditLogPage />} />
                  <Route path="/team" element={<TeamRoles />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/seo" element={<SeoOverview />} />
                  <Route path="/seo/meta" element={<PageMetaEditor />} />
                  <Route path="/seo/technical" element={<TechnicalSeo />} />
                  <Route path="/seo/redirects" element={<RedirectsPage />} />
                  <Route path="/security" element={<SecurityCenter />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/fraud" element={<FraudAbuse />} />
                  <Route path="/health" element={<PlatformHealth />} />
                  <Route path="/backups" element={<Backups />} />
                  <Route path="/notifications" element={<Notifications />} />
                  <Route path="/email" element={<EmailCenter />} />
                  <Route path="/community" element={<Community />} />
                  <Route path="*" element={<ComingSoon />} />
                </Route>
              </Routes>
              </Suspense>
              </SupportCallProvider>
            </BrowserRouter>
            </NotificationsProvider>
          </RealtimeProvider>
        </AdminAuthProvider>
      </OverlayProvider>
    </ThemeProvider>
  );
}
