import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/layout/Navbar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminAuditLogsPage, AdminOverviewPage, AdminShopsPage, AdminUsersPage } from './pages/admin/AdminPages';
import { AlgorithmComparisonPage } from './pages/demo/AlgorithmComparisonPage';
import { GuestOrderPage, GuestTrackPage } from './pages/public/GuestWalkInPages';
import { LandingPage } from './pages/public/LandingPage';
import { AboutPage, PrivacyPage, TermsPage } from './pages/public/LegalInfoPages';
import { LoginPage, RegisterPage } from './pages/public/LoginRegisterPages';
import { ShopsDirectoryPage } from './pages/public/ShopsDirectoryPage';
import { ShopDashboardPage, ShopQueuePage } from './pages/shop/ShopDashboardAndQueue';
import { ShopAnalyticsPage, ShopPrintersPage, ShopScannerPage, ShopWalkInPage } from './pages/shop/ShopOperationsPages';
import { BatchDetailPage, BatchesPage } from './pages/student/BatchPages';
import { NewOrderPage } from './pages/student/NewOrderPage';
import { OrderHistoryPage, OrderTrackPage } from './pages/student/OrderTrackAndHistoryPages';
import { NotificationsPage, ProfilePage, SupportPage } from './pages/student/StudentAccountPages';
import { StudentDashboard } from './pages/student/StudentDashboard';
import type { UserRole } from './types';

const ProtectedRoute: React.FC<{ roles?: UserRole[]; children: React.ReactNode }> = ({ roles, children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="py-20 text-center text-sm text-slate-500">Loading workspace...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <div className="min-h-screen flex flex-col bg-slate-50">
            <Navbar />
            <main className="flex-1">
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/shops" element={<ShopsDirectoryPage />} />
                <Route path="/guest/order/:shopId" element={<GuestOrderPage />} />
                <Route path="/guest/track/:orderCode" element={<GuestTrackPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/demo/scheduler" element={<AlgorithmComparisonPage />} />

                {/* Student / Faculty Routes */}
                <Route
                  path="/student/dashboard"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <StudentDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/shops"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <ShopsDirectoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/order/new"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <NewOrderPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/orders"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <OrderHistoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/orders/:orderId"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <OrderTrackPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/batches"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <BatchesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/batches/:batchId"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <BatchDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/notifications"
                  element={
                    <ProtectedRoute roles={['student', 'faculty', 'admin']}>
                      <NotificationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/profile"
                  element={
                    <ProtectedRoute>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student/support"
                  element={
                    <ProtectedRoute>
                      <SupportPage />
                    </ProtectedRoute>
                  }
                />

                {/* Shop Owner / Staff Routes */}
                <Route
                  path="/shop/dashboard"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shop/queue"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopQueuePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shop/walkin"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopWalkInPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shop/printers"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopPrintersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shop/scanner"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopScannerPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/shop/analytics"
                  element={
                    <ProtectedRoute roles={['shop_owner', 'shop_staff', 'admin']}>
                      <ShopAnalyticsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Admin Routes */}
                <Route
                  path="/admin/overview"
                  element={
                    <ProtectedRoute roles={['admin']}>
                      <AdminOverviewPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/shops"
                  element={
                    <ProtectedRoute roles={['admin']}>
                      <AdminShopsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <ProtectedRoute roles={['admin']}>
                      <AdminUsersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/audit"
                  element={
                    <ProtectedRoute roles={['admin']}>
                      <AdminAuditLogsPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
          </div>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
