export const ROLE_DISPLAY_LABELS: Record<string, string> = {
  BUILDER: 'Builder',
  ADMIN: 'Admin',
  PROJECT_MANAGER: 'Project Manager',
  SITE_SUPERVISOR: 'Site Supervisor / Engineer',
  ACCOUNTANT: 'Accountant',
  INVENTORY_MANAGER: 'Inventory Manager',
  HR: 'HR',
  SUB_CONTRACTOR: 'Sub Contractor',
  WORKER: 'Worker',
  CRM_MANAGER: 'CRM Manager',
  TELECALLER: 'Sales Executive',
};

/**
 * Formats an internal role enum (and optional CRM role) into a clean user-facing label.
 * Keeps underlying enum identifiers intact for backend/DB authorization.
 */
export function formatRoleLabel(role?: string | null, crmRole?: string | null): string {
  if (!role && !crmRole) return 'Member';
  const normalized = (role || '').toUpperCase();
  const normalizedCrm = (crmRole || '').toUpperCase();

  if (normalized === 'SUB_CONTRACTOR') return ROLE_DISPLAY_LABELS.SUB_CONTRACTOR;
  if (normalizedCrm === 'CRM_MANAGER' && (!normalized || normalized === 'TELECALLER' || normalized === 'CRM_MANAGER')) {
    return ROLE_DISPLAY_LABELS.CRM_MANAGER;
  }
  if (normalizedCrm === 'TELECALLER' && (!normalized || normalized === 'TELECALLER')) {
    return ROLE_DISPLAY_LABELS.TELECALLER;
  }

  return (
    ROLE_DISPLAY_LABELS[normalized] ||
    normalized
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}
