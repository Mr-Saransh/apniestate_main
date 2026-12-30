import type { AuthUser } from '@/api/auth';

export function isAdminRole(user?: Pick<AuthUser, 'role'> | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'BUILDER';
}

export function canViewCriticalFinance(user?: Pick<AuthUser, 'role'> | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'BUILDER' || user?.role === 'ACCOUNTANT';
}

export function canManageDailyFinance(user?: Pick<AuthUser, 'role'> | null): boolean {
  return (
    canViewCriticalFinance(user) ||
    user?.role === 'PROJECT_MANAGER' ||
    user?.role === 'SITE_SUPERVISOR'
  );
}
