import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { Layers } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import AppShell from './components/AppShell.jsx';
import { LoadingState } from './components/ui.jsx';

import LandingPage from './pages/LandingPage.jsx';
import SystemStatusPage from './pages/SystemStatusPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import ProductDetailsPage from './pages/ProductDetailsPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import SuppliersPage from './pages/SuppliersPage.jsx';
import OrdersPage from './pages/OrdersPage.jsx';
import OrderDetailsPage from './pages/OrderDetailsPage.jsx';
import ProcurementPage from './pages/ProcurementPage.jsx';
import PurchaseOrdersPage from './pages/PurchaseOrdersPage.jsx';
import FinancePage from './pages/FinancePage.jsx';
import InvoicesPage from './pages/InvoicesPage.jsx';
import PaymentsPage from './pages/PaymentsPage.jsx';
import ShipmentsPage from './pages/ShipmentsPage.jsx';
import AiAssistantPage from './pages/AiAssistantPage.jsx';
import AgentActivityPage from './pages/AgentActivityPage.jsx';
import ApprovalCentrePage from './pages/ApprovalCentrePage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import UsersManagementPage from './pages/UsersManagementPage.jsx';
import OrganizationSettingsPage from './pages/OrganizationSettingsPage.jsx';
import ProfileSecurityPage from './pages/ProfileSecurityPage.jsx';

function PublicLayout() {
  const { isAuthenticated } = useAuth();
  return (
    <>
      <header className="sp-navbar">
        <div className="sp-container sp-navbar-inner">
          <NavLink to="/" className="sp-brand">
            <span className="sp-brand-badge">
              <Layers size={18} />
            </span>
            <span>StockPilot</span>
          </NavLink>
          <nav className="sp-nav-links" aria-label="Public navigation">
            <NavLink to="/" end className={({ isActive }) => `sp-nav-link${isActive ? ' active' : ''}`}>
              Overview
            </NavLink>
            <NavLink to="/status" className={({ isActive }) => `sp-nav-link${isActive ? ' active' : ''}`}>
              System Status
            </NavLink>
            {isAuthenticated ? (
              <NavLink to="/dashboard" className="sp-btn sp-btn-sm sp-btn-primary">
                Open App
              </NavLink>
            ) : (
              <>
                <NavLink to="/login" className="sp-nav-link">
                  Sign In
                </NavLink>
                <NavLink to="/register" className="sp-btn sp-btn-sm sp-btn-primary">
                  Get Started
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, bootstrapping } = useAuth();
  if (bootstrapping) {
    return (
      <div className="sp-container" style={{ paddingTop: 48 }}>
        <LoadingState label="Restoring secure session..." />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Pages */}
            <Route element={<PublicLayout />}>
              <Route path="/" element={<LandingPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/status" element={<SystemStatusPage />} />
            </Route>

            {/* Protected SaaS Workspace Pages */}
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/inventory" element={<InventoryPage />} />
              <Route path="/inventory/products/:id" element={<ProductDetailsPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/suppliers" element={<SuppliersPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:id" element={<OrderDetailsPage />} />
              <Route path="/procurement" element={<ProcurementPage />} />
              <Route path="/procurement/purchase-orders" element={<PurchaseOrdersPage />} />
              <Route path="/finance" element={<FinancePage />} />
              <Route path="/finance/invoices" element={<InvoicesPage />} />
              <Route path="/finance/payments" element={<PaymentsPage />} />
              <Route path="/shipments" element={<ShipmentsPage />} />
              <Route path="/ai-assistant" element={<AiAssistantPage />} />
              <Route path="/agents/activity" element={<AgentActivityPage />} />
              <Route path="/approvals" element={<ApprovalCentrePage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings/users" element={<UsersManagementPage />} />
              <Route path="/settings/organization" element={<OrganizationSettingsPage />} />
              <Route path="/settings/profile" element={<ProfileSecurityPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
