import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import ProjectCommandCenter from '@/pages/ProjectCommandCenter';

export default function DashboardPage() {
  const { user } = useAuth();
  if (user?.role === 'SUB_CONTRACTOR') {
    return <Navigate to="/subcontractor/dashboard" replace />;
  }
  return <>
    {["BUILDER","ADMIN","SITE_SUPERVISOR"].includes(user?.role || "") && (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 -mb-2">
        <Link to="/workforce" className="flex items-center justify-between bg-white border border-border rounded-xl px-4 py-3 text-blue-800 hover:border-[#2648E7]/40 transition-colors">
          <strong>Site Workforce</strong><span className="text-sm">View map &rsaquo;</span>
        </Link>
      </div>
    )}
    <ProjectCommandCenter />
  </>;
}

