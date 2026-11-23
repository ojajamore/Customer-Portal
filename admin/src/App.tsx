import { Authenticated, Refine } from '@refinedev/core';
import { Layout } from '@refinedev/antd';
import routerBindings, { CatchAllNavigate } from '@refinedev/react-router-v6';
import { Outlet, Route, Routes } from 'react-router-dom';
import ManagerGate from './components/ManagerGate';
import { authProvider } from './lib/authProvider';
import { dataProvider } from './lib/dataProvider';
import DemandGroupsPage from './pages/DemandGroupsPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import PlaceholderPage from './pages/PlaceholderPage';
import SubmissionsPage from './pages/SubmissionsPage';

const resources = [
  { name: 'dashboard', list: '/', meta: { label: 'Dashboard' } },
  { name: 'submissions', list: '/submissions', meta: { label: 'Submissions' } },
  { name: 'demand-groups', list: '/demand-groups', meta: { label: 'Demand groups' } },
  { name: 'match-suggestions', list: '/match-suggestions', meta: { label: 'Match suggestions' } },
  { name: 'analytics', list: '/analytics', meta: { label: 'Analytics' } },
  { name: 'reports', list: '/reports', meta: { label: 'Reports' } },
  { name: 'audit-log', list: '/audit-log', meta: { label: 'Audit log' } },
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
              <Layout>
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
          <Route
            path="/match-suggestions"
            element={<PlaceholderPage title="Match suggestions" />}
          />
          <Route path="/analytics" element={<PlaceholderPage title="Analytics" />} />
          <Route path="/reports" element={<PlaceholderPage title="Reports" />} />
          <Route path="/audit-log" element={<PlaceholderPage title="Audit log" />} />
          <Route path="*" element={<HomePage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </Refine>
  );
}
