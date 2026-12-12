import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v6';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { GrainLoadingScreen } from './components/GrainLoadingScreen';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsPage } from './pages/TermsPage';
import { PairRedirectPage } from './pages/PairRedirectPage';

const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ProductPage = React.lazy(() => import('./pages/ProductPage').then((m) => ({ default: m.ProductPage })));
const CategoryPage = React.lazy(() => import('./pages/CategoryPage').then((m) => ({ default: m.CategoryPage })));
const StaffPage = React.lazy(() => import('./pages/StaffPage').then((m) => ({ default: m.StaffPage })));
const StorePage = React.lazy(() => import('./pages/StorePage').then((m) => ({ default: m.StorePage })));
const ShiftsPage = React.lazy(() => import('./pages/ShiftsPage').then((m) => ({ default: m.ShiftsPage })));
const OrdersPage = React.lazy(() => import('./pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const NeedsReviewPage = React.lazy(() => import('./pages/NeedsReviewPage').then((m) => ({ default: m.NeedsReviewPage })));
const ReportsPage = React.lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const AuditLogsPage = React.lazy(() => import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const AccountSettingsPage = React.lazy(() => import('./pages/AccountSettingsPage').then((m) => ({ default: m.AccountSettingsPage })));
const TaxesPage = React.lazy(() => import('./pages/TaxesPage').then((m) => ({ default: m.TaxesPage })));
const SetupWizardPage = React.lazy(() => import('./pages/SetupWizardPage').then((m) => ({ default: m.SetupWizardPage })));

const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (!user || user.role === 'CASHIER') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NuqsAdapter>
          <Suspense fallback={<GrainLoadingScreen />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/pair" element={<PairRedirectPage />} />
              <Route path="/setup" element={<SetupWizardPage />} />
              <Route path="/p/:token" element={<PairRedirectPage />} />

              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/dashboard" element={<Navigate to="/" replace />} />
                <Route path="/products" element={<ProductPage />} />
                <Route path="/categories" element={<CategoryPage />} />
                <Route path="/staff" element={<RequireAdmin><StaffPage /></RequireAdmin>} />
                <Route path="/users" element={<Navigate to="/staff" replace />} />
                <Route path="/stores" element={<RequireAdmin><StorePage /></RequireAdmin>} />
                <Route path="/taxes" element={<RequireAdmin><TaxesPage /></RequireAdmin>} />
                <Route path="/shifts" element={<ShiftsPage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/needs-review" element={<NeedsReviewPage />} />
                <Route path="/reports" element={<RequireAdmin><ReportsPage /></RequireAdmin>} />
                <Route path="/audit-logs" element={<RequireAdmin><AuditLogsPage /></RequireAdmin>} />
                <Route path="/account" element={<RequireAdmin><AccountSettingsPage /></RequireAdmin>} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </NuqsAdapter>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
