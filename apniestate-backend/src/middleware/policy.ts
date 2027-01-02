import type { JWTPayload, Role } from "@/types";
import { getRolePermissions } from "@/modules/permissions/permissions.service";

// Account routes may resolve another membership themselves. Business routes
// always run inside the current workspace's database scope.
export async function apiAccess(path: string, method: string, actor: JWTPayload, roles: Role[]) {
  const [group, section] = path.split("/");
  const { role, company_id } = actor;
  const owner = role === "ADMIN" || role === "BUILDER";
  const read = method === "GET" || method === "HEAD";
  if (["auth/logout", "auth/switch-workspace", "users/me/role", "users/me/onboard", "companies",
       "permissions/my", "invitations/my"].includes(path)) return "account";
  if (group === "invitations" && section && method === "PATCH") return "account";
  if (group === "subscription") {
    if (section === "history" && !owner) return false;
    if (section === "check-expiry") return !!company_id && owner;
    if ((!read || section === "renew") && section !== "complete-profile" && !owner) return false;
    return company_id ? "workspace" : "account";
  }
  if (path === "companies/create") {
    if (!owner || !company_id) return false;
    const { getCompanySubscription } = await import("@/modules/subscription/entitlement.service");
    return (await getCompanySubscription(company_id))?.is_active && "account";
  }
  if (!company_id) return false;
  if (group === "field") return owner || (role === "SITE_SUPERVISOR" &&
    (await getRolePermissions(role)).some(p=>p.permission.module==="attendance" && p.permission.action===(read?"read":"create")));
  if (group === "permissions") return owner && read;
  if (group === "companies") return read || owner;
  if (group === "notifications" || group === "resignations" || group === "employee-reports" || group === "cloudinary") return true;
  if (path === "documents/upload" && method === "POST") return true;
  if (group === "attachments" && (read || method === "POST" || method === "PATCH" || method === "DELETE")) return true;
  if (group === "invitations") return owner || actor.crm_role === "CRM_MANAGER";
  if (group === "crm") return section === "hrm" ? roles.includes("HR") || ["BUILDER","CRM_MANAGER"].includes(actor.crm_role || "") : !!actor.crm_role;
  if (group === "subcontractors") return owner || role === "SUB_CONTRACTOR" || role === "PROJECT_MANAGER" || (read && role === "ACCOUNTANT");
  if (group === "dashboard") return owner || section === ({ PROJECT_MANAGER: "pm", SITE_SUPERVISOR: "supervisor",
    ACCOUNTANT: "accountant" } as Record<string, string>)[role];
  if (path === "documents/snapshots" || path === "documents/templates") return owner || role === "ACCOUNTANT" || roles.includes("HR") || actor.crm_role === "CRM_MANAGER";
  if (group === "assignments" || group === "team" || group === "users") {
    if (!owner) return false;
    if (role === "ADMIN" || group === "users" && section !== undefined && !path.endsWith("/assignments")) return true;
    const required = group === "team" ? "create" : read ? "read" : "update";
    if (group === "users" && !section) return true; // withPermission in route
    return (await getRolePermissions(role)).some(p => p.permission.module === "users" && p.permission.action === required);
  }
  if (group === "approvals") return owner || (method === "POST" && ["PROJECT_MANAGER", "ACCOUNTANT", "INVENTORY_MANAGER", "SITE_SUPERVISOR"].includes(role));
  if (group === "projects" && !read && !owner) return false;
  const required = requiredGrant(group, method, role);
  if (role !== "ADMIN" && required && !(await getRolePermissions(role))
      .some(({ permission: p }) => p.module + "." + p.action === required)) return false;
  if (owner) return true;
  const pm = role === "PROJECT_MANAGER";
  const supervisor = role === "SITE_SUPERVISOR";
  const accountant = role === "ACCOUNTANT";
  const inventory = role === "INVENTORY_MANAGER";
  const field = pm || supervisor;
  if (group === "projects" && read && actor.crm_role) return true;
  if (!field && !accountant && !inventory) return false;
  switch (group) {
    case "projects": case "sites": case "units": case "project-summary": return read;
    case "activities": case "search": case "calendar": case "timeline": return read;
    case "reports": return read && !inventory && !supervisor;
    case "budgets": return accountant;
    case "payroll": case "payments": case "invoices": return accountant;
    case "cashbook": return accountant || field;
    case "leaves": return read && !inventory || method === "POST" && field;
    case "attendance": case "labour-logs": return field || read && accountant;
    case "labour-categories": return read && !inventory;
    case "tasks": case "dpr": return field || read && accountant;
    case "milestones": return pm || (supervisor && (method === "POST" || method === "PATCH")) || (read && !inventory);
    case "project-intelligence": return pm || read && !inventory;
    case "cost-intelligence": return accountant;
    case "workers": return read && !inventory;
    case "attachments": case "cloudinary": return true;
    case "documents": return !inventory;
    case "finance": {
      if (accountant) return true;
      if (!field) return false;
      // Employees (PM / Site Supervisor) may only access their operational daily site expenses, not financial summaries, dues, quotations, or org-wide finance.
      return !["summary", "dues", "quotations", "org-expenses"].includes(section || "");
    }
    case "expenses": return !inventory && (accountant || field);
    case "material-requests": return read || method === "POST" && (field || inventory) || inventory;
    case "equipment": case "equipment-logs": case "materials": case "inventory": case "grn": return read || field || inventory;
    case "vendors": case "contractors": return read || accountant || inventory || pm;
    case "purchase": return true; // action-specific checks in purchase/actions
    case "purchase-orders": case "rfqs": case "boq": return read || inventory || pm;
    default: return false;
  }
}

// Modules with database-managed grants must also pass their route policy.
// Unseeded actions (for example daily labour entry by a builder) follow
// the explicit operational role policy above.
export const WORKSPACE_ADMIN_ROLES: readonly Role[] = ["ADMIN", "BUILDER"];
export const FINANCE_PRIVILEGED_ROLES: readonly Role[] = ["ADMIN", "BUILDER", "ACCOUNTANT"];

export function isWorkspaceAdminRole(role?: string | null): boolean {
  return role === "ADMIN" || role === "BUILDER";
}

export function canViewCriticalFinance(role?: string | null): boolean {
  return role === "ADMIN" || role === "BUILDER" || role === "ACCOUNTANT";
}

function requiredGrant(group: string, method: string, role: Role): string | undefined {
  const read = ["GET", "HEAD"].includes(method);
  const field = role === "SITE_SUPERVISOR" || role === "PROJECT_MANAGER";
  const builder = role === "BUILDER";
  const accountant = role === "ACCOUNTANT";
  if (group === "budgets") return "budgets." + (read ? "read" : method === "POST" ? "create" : "update");
  if (group === "cashbook") return read ? "finance.read" : "finance.create";
  if (group === "payroll") return "finance.read";
  if (group === "leaves") return read ? (field || accountant ? "attendance.read" : "leaves.read") :
    method === "POST" ? "attendance.read" : "leaves.approve";
  if (group === "labour-logs" || group === "attendance") return !read && role === "SITE_SUPERVISOR" ? "attendance.create" : "attendance.read";
  if (group === "documents" || group === "attachments" || group === "cloudinary") {
    if (accountant) return "finance.read";
    if (role === "INVENTORY_MANAGER") return "inventory.read";
    return !read && field ? "documents.create" : "documents.read";
  }
  if (group === "reports") return "reports.read";
  if (group === "tasks" && !accountant) return "tasks." + (read || builder ? "read" :
    method === "POST" ? "create" : method === "DELETE" ? "delete" : "update");
  if (group === "projects") {
    if (!read && builder) {
      return method === "POST" ? "projects.create" : method === "DELETE" ? "projects.delete" : "projects.update";
    }
    if (read && (builder || field)) return "projects.read";
    return undefined;
  }
  if (group === "sites" && (builder || field))
    return "sites." + (read ? "read" : method === "POST" ? "create" : "update");
  if (group === "inventory" && !accountant) return "inventory.read";
  if (group === "payments" || group === "invoices") {
    return group + "." + (read || builder ? "read" : method === "POST" ? "create" : "update");
  }
}
