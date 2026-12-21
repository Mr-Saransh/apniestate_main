import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import ProjectCommandCenter from '@/pages/ProjectCommandCenter';

export default function DashboardPage() {
  const { user } = useAuth();
  if (user?.role === 'SUB_CONTRACTOR') {
    return <Navigate to="/subcontractor/dashboard" replace />;
  }
  return <>
    {["BUILDER","ADMIN","SITE_SUPERVISOR"].includes(user?.role || "") &&
      <Link to="/workforce" className="flex items-center justify-between bg-white border rounded-xl px-4 py-3 mb-3 text-blue-800">
        <strong>Site Workforce</strong><span className="text-sm">View map &rsaquo;</span>
      </Link>}
    <ProjectCommandCenter />
  </>;
}

