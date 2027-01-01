import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/useAuthStore';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import LeadsPage from './pages/LeadsPage';
import SalesPipelinePage from './pages/SalesPipelinePage';
import LeadImportExportPage from './pages/LeadImportExportPage';
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetailPage from './pages/ProjectDetailPage';
import TasksPage from './pages/TasksPage';
import TimelinePage from './pages/TimelinePage';
import TeamsPage from './pages/TeamsPage';
import UsersPage from './pages/UsersPage';
import FinanceBudgetsPage from './pages/FinanceBudgetsPage';
import FinanceExpensesPage from './pages/FinanceExpensesPage';
import FinanceAnalyticsPage from './pages/FinanceAnalyticsPage';
import FinanceInvoicesPage from './pages/FinanceInvoicesPage';
import ChatPage from './pages/ChatPage';
import NotificationsPage from './pages/NotificationsPage';
import RolesPage from './pages/RolesPage';
import SettingsPage from './pages/SettingsPage';

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuthStore();
  if (loading) return <div className="flex h-screen items-center justify-center text-sm text-slate-500">Loading WorkSphere...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && user.role_slug !== 'super_admin' && !roles.includes(user.role_slug)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  const { init } = useAuthStore();
  useEffect(() => { init(); }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="leads" element={<ProtectedRoute roles={['manager', 'employee']}><LeadsPage /></ProtectedRoute>} />
          <Route path="leads/pipeline" element={<ProtectedRoute roles={['manager', 'employee']}><SalesPipelinePage /></ProtectedRoute>} />
          <Route path="leads/import-export" element={<ProtectedRoute roles={['manager']}><LeadImportExportPage /></ProtectedRoute>} />

          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:id" element={<ProjectDetailPage />} />
          <Route path="tasks" element={<ProtectedRoute roles={['manager', 'employee']}><TasksPage /></ProtectedRoute>} />
          <Route path="timeline" element={<ProtectedRoute roles={['manager', 'employee']}><TimelinePage /></ProtectedRoute>} />
          <Route path="teams" element={<ProtectedRoute roles={['manager', 'employee']}><TeamsPage /></ProtectedRoute>} />
          <Route path="employees" element={<ProtectedRoute roles={['manager']}><UsersPage mode="employees" /></ProtectedRoute>} />

          <Route path="finance/budgets" element={<ProtectedRoute roles={['manager']}><FinanceBudgetsPage /></ProtectedRoute>} />
          <Route path="finance/expenses" element={<ProtectedRoute roles={['manager']}><FinanceExpensesPage /></ProtectedRoute>} />
          <Route path="finance/analytics" element={<ProtectedRoute roles={['manager']}><FinanceAnalyticsPage /></ProtectedRoute>} />
          <Route path="finance/invoices" element={<FinanceInvoicesPage />} />

          <Route path="chat" element={<ChatPage />} />
          <Route path="notifications" element={<NotificationsPage />} />

          <Route path="clients" element={<ProtectedRoute roles={['manager']}><UsersPage mode="clients" /></ProtectedRoute>} />
          <Route path="settings/roles" element={<ProtectedRoute roles={['super_admin']}><RolesPage /></ProtectedRoute>} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
