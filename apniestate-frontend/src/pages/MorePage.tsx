import { NavLink } from 'react-router-dom';
import {
  Wallet,
  FileText,
  BarChart3,
  Truck,
  Users,
  Settings,
  MapPin,
  UserCheck,
  Boxes,
  Bell,
  Calendar,
  Layers,
  ClipboardList,
  Calculator
} from 'lucide-react';

const moreItems = [
  { to: '/finance', icon: Wallet, label: 'Expenses', color: '#059669', bg: '#ECFDF5' },
  { to: '/invoices', icon: FileText, label: 'Invoices', color: '#8B5CF6', bg: '#F5F3FF' },
  { to: '/payments', icon: Wallet, label: 'Payments', color: '#0D9488', bg: '#CCFBF1' },
  { to: '/budgets', icon: BarChart3, label: 'Budgets', color: '#EA580C', bg: '#FFEDD5' },
  { to: '/vendors', icon: Truck, label: 'Vendors', color: '#D97706', bg: '#FFFBEB' },
  { to: '/workers', icon: Users, label: 'Workers', color: '#10B981', bg: '#E6F4EA' },
  { to: '/contractors', icon: Layers, label: 'Contractors', color: '#9333EA', bg: '#F3E8FF' },
  { to: '/leaves', icon: Calendar, label: 'Leaves', color: '#F59E0B', bg: '#FEF3C7' },
  { to: '/payroll', icon: Calculator, label: 'Payroll', color: '#10B981', bg: '#D1FAE5' },
  { to: '/progress?tab=dpr', icon: ClipboardList, label: 'Daily Progress Report', color: '#475569', bg: '#F1F5F9' },
  { to: '/attendance', icon: UserCheck, label: 'Attendance', color: '#1B6EF3', bg: 'rgba(27,110,243,0.06)' },
  { to: '/materials', icon: Boxes, label: 'Materials', color: '#7C3AED', bg: '#F5F3FF' },
  { to: '/sites', icon: MapPin, label: 'Sites', color: '#0EA5E9', bg: '#F0F9FF' },
  { to: '/documents', icon: FileText, label: 'Documents', color: '#6366F1', bg: '#EEF2FF' },
  { to: '/reports', icon: BarChart3, label: 'Reports', color: '#EC4899', bg: '#FDF2F8' },
  { to: '/notifications', icon: Bell, label: 'Notifications', color: '#EF4444', bg: '#FEF2F2' },
  { to: '/users', icon: Users, label: 'Users', color: '#14B8A6', bg: '#F0FDFA' },
  { to: '/settings', icon: Settings, label: 'Settings', color: '#64748B', bg: '#F8FAFC' },
];

import { useAuth } from '@/context/AuthContext';
import { canViewCriticalFinance } from '@/utils/rbac';

export default function MorePage() {
  const { hasPermission, user } = useAuth();
  const canSeeFinance = canViewCriticalFinance(user);

  const checkAccess = (path: string) => {
    if (user?.role === 'SITE_SUPERVISOR' && (path === '/reports' || path === '/milestone-report')) {
      return false;
    }
    if (path === '/reports' || path === '/milestone-report') {
      return hasPermission('reports.read');
    }
    if (['/invoices', '/payments', '/budgets', '/payroll'].includes(path)) {
      return canSeeFinance;
    }
    if (path === '/users') {
      return user?.role === 'ADMIN' || user?.role === 'BUILDER';
    }
    return true;
  };

  const availableItems = moreItems.filter(item => checkAccess(item.to));

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Management</h1>
          <p className="page-subtitle">All ERP business modules and configuration settings</p>
        </div>
      </div>

      <div className="more-grid">
        {availableItems.map(({ to, icon: Icon, label, color, bg }) => (
          <NavLink key={to} to={to} className="more-item" id={`more-${label.toLowerCase()}`}>
            <div className="more-item-icon" style={{ background: bg, color }}>
              <Icon size={24} />
            </div>
            <span className="more-item-label">{label}</span>
          </NavLink>
        ))}
      </div>
    </div>
  );
}

