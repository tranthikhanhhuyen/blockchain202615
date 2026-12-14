import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { WalletProvider } from "./context/WalletContext";
import { PublicLayout } from "./components/layout/PublicLayout";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { LoadingState } from "./components/ui/Primitives";

import { HomePage } from "./pages/public/HomePage";
import { VerifyProductPage } from "./pages/public/VerifyProductPage";
import { HowItWorksPage } from "./pages/public/HowItWorksPage";
import { TraceabilityPage } from "./pages/public/TraceabilityPage";
import { ReportCounterfeitPage } from "./pages/public/ReportCounterfeitPage";
import { AboutPage } from "./pages/public/AboutPage";
import { LoginPage } from "./pages/public/LoginPage";

import { AdminOverviewPage } from "./pages/admin/AdminOverviewPage";
import { AdminOrganizationsPage } from "./pages/admin/AdminOrganizationsPage";
import { AdminUsersPage } from "./pages/admin/AdminUsersPage";
import { AdminProductsPage } from "./pages/admin/AdminProductsPage";
import { AdminCounterfeitPage } from "./pages/admin/AdminCounterfeitPage";
import { AdminExplorerPage } from "./pages/admin/AdminExplorerPage";
import { AdminReportsPage } from "./pages/admin/AdminReportsPage";
import { AdminAuditLogsPage } from "./pages/admin/AdminAuditLogsPage";
import { AdminSettingsPage } from "./pages/admin/AdminSettingsPage";

import { MfgOverviewPage } from "./pages/manufacturer/MfgOverviewPage";
import { MfgCompanyProfilePage } from "./pages/manufacturer/MfgCompanyProfilePage";
import { MfgProductsPage } from "./pages/manufacturer/MfgProductsPage";
import { MfgRegisterProductPage } from "./pages/manufacturer/MfgRegisterProductPage";
import { MfgQRManagementPage } from "./pages/manufacturer/MfgQRManagementPage";
import { MfgSupplyChainPage } from "./pages/manufacturer/MfgSupplyChainPage";
import { MfgBlockchainTxPage } from "./pages/manufacturer/MfgBlockchainTxPage";
import { MfgAnalyticsPage } from "./pages/manufacturer/MfgAnalyticsPage";
import { MfgRecallsPage } from "./pages/manufacturer/MfgRecallsPage";
import { MfgSettingsPage } from "./pages/manufacturer/MfgSettingsPage";

function ProtectedRoute({
  role,
  children
}: {
  role: "ADMIN" | "MANUFACTURER";
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState message="Verifying session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) {
    const fallback =
      user.role === "ADMIN" ? "/admin" : user.role === "MANUFACTURER" ? "/manufacturer" : "/verify";
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <WalletProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Consumer Portal */}
            <Route element={<PublicLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/verify" element={<VerifyProductPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />
              <Route path="/traceability" element={<TraceabilityPage />} />
              <Route path="/report" element={<ReportCounterfeitPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/login" element={<LoginPage />} />
            </Route>

            {/* Admin Console (9 Modules) */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute role="ADMIN">
                  <DashboardLayout role="ADMIN" />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="organizations" element={<AdminOrganizationsPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="products" element={<AdminProductsPage />} />
              <Route path="counterfeit" element={<AdminCounterfeitPage />} />
              <Route path="explorer" element={<AdminExplorerPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>

            {/* Manufacturer Portal (10 Modules) */}
            <Route
              path="/manufacturer"
              element={
                <ProtectedRoute role="MANUFACTURER">
                  <DashboardLayout role="MANUFACTURER" />
                </ProtectedRoute>
              }
            >
              <Route index element={<MfgOverviewPage />} />
              <Route path="profile" element={<MfgCompanyProfilePage />} />
              <Route path="products" element={<MfgProductsPage />} />
              <Route path="register" element={<MfgRegisterProductPage />} />
              <Route path="qr" element={<MfgQRManagementPage />} />
              <Route path="supply-chain" element={<MfgSupplyChainPage />} />
              <Route path="transactions" element={<MfgBlockchainTxPage />} />
              <Route path="analytics" element={<MfgAnalyticsPage />} />
              <Route path="recalls" element={<MfgRecallsPage />} />
              <Route path="settings" element={<MfgSettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </WalletProvider>
    </AuthProvider>
  );
}
