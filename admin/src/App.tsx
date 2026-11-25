import {
  AppstoreOutlined,
  BarChartOutlined,
  BulbOutlined,
  DashboardOutlined,
  FileTextOutlined,
  HistoryOutlined,
  InboxOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { Authenticated, Refine } from '@refinedev/core';
import { Layout } from '@refinedev/antd';
import routerBindings, { CatchAllNavigate } from '@refinedev/react-router-v6';
import { Outlet, Route, Routes } from 'react-router-dom';
import AdminSider from './components/AdminSider';
import ManagerGate from './components/ManagerGate';
import { authProvider } from './lib/authProvider';
import { dataProvider } from './lib/dataProvider';
import AnalyticsOverviewPage from './pages/AnalyticsOverviewPage';
import AuditLogPage from './pages/AuditLogPage';
import CategorySettingsPage from './pages/CategorySettingsPage';
import DemandGroupsPage from './pages/DemandGroupsPage';
import FeedbackAnalyticsPage from './pages/FeedbackAnalyticsPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import MatchSuggestionsPage from './pages/MatchSuggestionsPage';
import ReportsPage from './pages/ReportsPage';
import SubmissionsPage from './pages/SubmissionsPage';

const AdminTitle = () => (
  <div className="admin-brand">
    <img src="/ojaja-logo.png" alt="OjajaMore logo" />
  </div>
);

const resources = [
  {
    name: 'dashboard',
    list: '/',
    meta: { label: 'Dashboard', icon: <DashboardOutlined /> },
  },
  {
    name: 'submissions',
    list: '/submissions',
    meta: { label: 'Submissions', icon: <InboxOutlined /> },
  },
  {
    name: 'demand-groups',
    list: '/demand-groups',
    meta: { label: 'Demand groups', icon: <AppstoreOutlined /> },
  },
  {
    name: 'match-suggestions',
    list: '/match-suggestions',
    meta: { label: 'Match suggestions', icon: <BulbOutlined /> },
  },
  {
    name: 'analytics',
    list: '/analytics',
    meta: { label: 'Analytics', icon: <BarChartOutlined /> },
  },
  {
    name: 'feedback-analytics',
    list: '/analytics/feedback',
    meta: { label: 'Feedback analysis', icon: <StarOutlined /> },
  },
  {
    name: 'reports',
    list: '/reports',
    meta: { label: 'Reports', icon: <FileTextOutlined /> },
  },
  {
    name: 'category-settings',
    list: '/category-settings',
    meta: { label: 'Category settings', icon: <AppstoreOutlined /> },
  },
  {
    name: 'audit-log',
    list: '/audit-log',
    meta: { label: 'Audit log', icon: <HistoryOutlined /> },
  },
];

export default function App() {
  return (
    <Refine
      dataProvider={dataProvider}
      authProvider={authProvider}
      routerProvider={routerBindings}
      resources={resources}
      options={{ syncWithLocation: true }}
    >
      <Routes>
        <Route
          element={
            <Authenticated key="auth" fallback={<CatchAllNavigate to="/login" />}>
              <Layout Title={AdminTitle} Sider={AdminSider}>
                <ManagerGate>
                  <Outlet />
                </ManagerGate>
              </Layout>
            </Authenticated>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="/submissions" element={<SubmissionsPage />} />
          <Route path="/demand-groups" element={<DemandGroupsPage />} />
          <Route path="/match-suggestions" element={<MatchSuggestionsPage />} />
          <Route path="/analytics" element={<AnalyticsOverviewPage />} />
          <Route path="/analytics/feedback" element={<FeedbackAnalyticsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/category-settings" element={<CategorySettingsPage />} />
          <Route path="/audit-log" element={<AuditLogPage />} />
          <Route path="*" element={<HomePage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </Refine>
  );
}
