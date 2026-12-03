import { Navigate, Route, Routes } from 'react-router';
import Layout from '../components/Layout.jsx';
import ProtectedRoute from '../auth/ProtectedRoute.jsx';
import HomePage from '../features/home/HomePage.jsx';
import LoginPage from '../features/auth/LoginPage.jsx';
import RegisterPage from '../features/auth/RegisterPage.jsx';
import DashboardPage from '../features/dashboard/DashboardPage.jsx';
import ProfilePage from '../features/profile/ProfilePage.jsx';
import AdminHomePage from '../features/admin/AdminHomePage.jsx';
import UnderwritingPage from '../features/admin/UnderwritingPage.jsx';
import AdminUsersPage from '../features/admin/AdminUsersPage.jsx';
import { AdminNotificationsPage, AdminPaymentsPage, AdminProductsPage } from '../features/admin/AdminMiscPages.jsx';
import ProductsPage from '../features/products/ProductsPage.jsx';
import ProductDetailPage from '../features/products/ProductDetailPage.jsx';
import QuotePage from '../features/quotes/QuotePage.jsx';
import MyQuotesPage from '../features/quotes/MyQuotesPage.jsx';
import QuoteDetailPage from '../features/quotes/QuoteDetailPage.jsx';
import ApplicationsListPage from '../features/applications/ApplicationsListPage.jsx';
import ApplicationPage from '../features/applications/ApplicationPage.jsx';
import CheckoutPage from '../features/payments/CheckoutPage.jsx';
import PaymentsPage from '../features/payments/PaymentsPage.jsx';
import PoliciesPage from '../features/policies/PoliciesPage.jsx';
import PolicyDetailPage from '../features/policies/PolicyDetailPage.jsx';
import ClaimsListPage from '../features/claims/ClaimsListPage.jsx';
import NewClaimPage from '../features/claims/NewClaimPage.jsx';
import ClaimDetailPage from '../features/claims/ClaimDetailPage.jsx';
import NotificationsPage from '../features/notifications/NotificationsPage.jsx';
import AssistantPage from '../features/assistant/AssistantPage.jsx';
import NotFoundPage from './NotFoundPage.jsx';

// Route table: docs/FRONTEND.md "Routes"
export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:code" element={<ProductDetailPage />} />
        <Route path="quote/:productCode" element={<QuotePage />} />

        {/* any logged-in user */}
        <Route element={<ProtectedRoute />}>
          <Route path="app/profile" element={<ProfilePage />} />
          <Route path="app/quotes/:id" element={<QuoteDetailPage />} />
          <Route path="app/notifications" element={<NotificationsPage />} />
          <Route path="app/assistant" element={<AssistantPage />} />
        </Route>

        {/* customers */}
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}>
          <Route path="app" element={<DashboardPage />} />
          <Route path="app/quotes" element={<MyQuotesPage />} />
          <Route path="app/applications" element={<ApplicationsListPage />} />
          <Route path="app/applications/:id" element={<ApplicationPage />} />
          <Route path="app/checkout/:paymentId" element={<CheckoutPage />} />
          <Route path="app/payments" element={<PaymentsPage />} />
          <Route path="app/policies" element={<PoliciesPage />} />
          <Route path="app/policies/:id" element={<PolicyDetailPage />} />
          <Route path="app/claims" element={<ClaimsListPage />} />
          <Route path="app/claims/new" element={<NewClaimPage />} />
          <Route path="app/claims/:id" element={<ClaimDetailPage />} />
        </Route>

        {/* claims officers and admins */}
        <Route element={<ProtectedRoute roles={['CLAIMS_OFFICER', 'ADMIN']} />}>
          <Route path="staff" element={<Navigate to="/staff/claims" replace />} />
          <Route path="staff/claims" element={<ClaimsListPage mode="staff" />} />
          <Route path="staff/claims/new" element={<NewClaimPage mode="staff" />} />
          <Route path="staff/claims/:id" element={<ClaimDetailPage mode="staff" />} />
        </Route>

        {/* admins */}
        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route path="admin" element={<AdminHomePage />} />
          <Route path="admin/underwriting" element={<UnderwritingPage />} />
          <Route path="admin/users" element={<AdminUsersPage />} />
          <Route path="admin/products" element={<AdminProductsPage />} />
          <Route path="admin/payments" element={<AdminPaymentsPage />} />
          <Route path="admin/notifications" element={<AdminNotificationsPage />} />
          <Route path="admin/claims" element={<Navigate to="/staff/claims" replace />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
