import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isRouteVisible } from '@/config/navigation.config';
import { isHrOnlyUser } from '@/config/crm-permissions';
import AccessDeniedPage from '@/pages/AccessDeniedPage';

interface RouteGuardProps {
  permission?: string;
}

export default function RouteGuard({ permission }: RouteGuardProps) {
  const { hasPermission, permissionsReady, isAuthenticated, user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading || !isAuthenticated || (permission && !permissionsReady)) {
    return (
      <div className="loading-page" style={{ minHeight: '100vh' }}>
        <div className="spinner spinner-lg" />
      </div>
    );
  }

  // Strict role enforcement for SUB_CONTRACTOR: cannot access ERP/CRM modules
  if (user?.role === 'SUB_CONTRACTOR') {
    const allowed = ['/subcontractor', '/profile', '/notifications'];
    const isAllowed = allowed.some((prefix) => location.pathname.startsWith(prefix));
    if (!isAllowed) {
      return <AccessDeniedPage />;
    }
  }

  // Strict role enforcement for HR: HRM workspace only (no ERP/Admin modules)
  if (isHrOnlyUser(user)) {
    const allowed = ['/crm', '/hrm', '/profile', '/notifications'];
    const isAllowed = allowed.some((prefix) => location.pathname.startsWith(prefix));
    if (!isAllowed) {
      return <AccessDeniedPage />;
    }
  }

  if (permission && !hasPermission(permission)) return <AccessDeniedPage />;
  return <Outlet />;
}
