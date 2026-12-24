import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { useAuthSession } from './hooks/useAuthSession';
import { AppDetailPage } from './pages/AppDetailPage';
import { AppsPage } from './pages/AppsPage';
import { AuditPage } from './pages/AuditPage';
import { DeploysPage } from './pages/DeploysPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { ServersPage } from './pages/ServersPage';
import { UsersPage } from './pages/UsersPage';
import { canConfigureIntegrations, canManageUsers } from './utils/rbac';

export default function App() {
  const {
    user,
    refreshKey,
    magicToken,
    handleAuthenticated,
    handleLogout,
    handleRefreshKey,
  } = useAuthSession();

  if (!user) {
    return <LoginPage onAuthenticated={handleAuthenticated} initialToken={magicToken} />;
  }

  return (
    <BrowserRouter key={refreshKey}>
      <Routes>
        <Route
          element={
            <AppLayout
              user={user}
              onLogout={handleLogout}
              onSwitchUser={handleAuthenticated}
              onRefreshKey={handleRefreshKey}
            />
          }
        >
          <Route index element={<OverviewPage user={user} />} />
          <Route path="servers" element={<ServersPage user={user} />} />
          <Route path="apps" element={<AppsPage user={user} />} />
          <Route path="apps/:appId" element={<AppDetailPage user={user} />} />
          <Route path="deploys" element={<DeploysPage user={user} />} />
          <Route path="audit" element={<AuditPage />} />
          <Route
            path="users"
            element={
              canManageUsers(user.role) ? (
                <UsersPage user={user} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="integrations"
            element={
              canConfigureIntegrations(user.role) ? (
                <IntegrationsPage user={user} />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
