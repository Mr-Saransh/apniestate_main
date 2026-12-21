import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";
import type { JWTPayload } from "@/types";

type Args = Record<string, any>;
type Scope = {
  actor: JWTPayload;
  project: Args;
  site: Args;
  field: boolean;
  checked: Set<string>;
  transaction?: PrismaClient;
  projects?: Promise<string[]>;
};
const context = new AsyncLocalStorage<Scope>();
const models = new Map(Prisma.dmmf.datamodel.models.map(m => [m.name, m]));
export class AccessDenied extends Error {
  constructor() { super("Resource unavailable in this workspace"); }
}

export function inWorkspace<T>(actor: JWTPayload, run: () => T) {
  const company_id = actor.company_id!;
  const user_id = actor.sub;
  const field = ["PROJECT_MANAGER", "SITE_SUPERVISOR", "WORKER"].includes(actor.role);
  const assigned = { user_id, company_id, role: actor.role };
  const direct = [
    { project_assignments: { some: assigned } },
    ...(actor.role === "PROJECT_MANAGER" ? [{ manager_id: user_id }] : []),
  ];
  const sites = [
    { site_assignments: { some: assigned } },
    ...(actor.role === "SITE_SUPERVISOR" ? [{ supervisor_id: user_id }] : []),
  ];
  const project: Args = { company_id };
  const site: Args = { project: { company_id }, AND: [{ OR: [{ company_id }, { company_id: null }] }] };
  if (field) {
    project.OR = [...direct, { sites: { some: { ...site, OR: sites } } }];
    site.OR = [...sites, { project: { company_id, OR: direct } }];
  }
  if (actor.role === "SUB_CONTRACTOR") {
    project.subcontractor_assignments = { some: { user_id, company_id } };
    site.project = project;
  }
  return context.run({ actor, project, site, field, checked: new Set() }, run);
}

// Records without a tenant column inherit ownership from a mandatory parent.
const parent: Record<string, string> = {
  TaskComment: "task", TaskAttachment: "task", TaskDependency: "task",
  WorkerDocument: "worker", WorkerWage: "worker", WorkerTransfer: "worker",
  WorkerEmergencyContact: "worker", WorkerAttendance: "worker", SiteAttendance: "worker",
  Leave: "worker", InventoryTransaction: "item", PurchaseRequestItem: "request",
  PurchaseOrderItem: "purchase_order", RFQItem: "rfq", Quotation: "rfq", QuotationItem: "quotation",
  GoodsReceiptNoteItem: "grn", MaterialIssueItem: "issue", VendorRating: "vendor",
  EquipmentLog: "equipment", DocumentVersion: "document", DocumentTag: "document",
  ApprovalStep: "chain", BOQCategory: "boq", BOQItem: "category",
  SubContractorExpense: "assignment", SubContractorTask: "assignment",
  CrmFollowup: "lead", CrmDeal: "lead", HrmSalary: "employee", HrmAttendance: "employee", HrmLeave: "employee",
};

async function boundary(db: PrismaClient, s: Scope, name: string): Promise<Args> {
  const { actor, project, site, field } = s;
  const company_id = actor.company_id!;
  if (name === "Company") return { id: company_id };
  if (name === "Project") return project;
  if (name === "Site") return site;
  if (name === "User") return { memberships: { some: { company_id, status: "ACTIVE" } } };
  if (name === "RefreshToken") return { user: { memberships: { some: { company_id } } } };
  if (["Permission", "RolePermission"].includes(name)) return {};
  const fields = models.get(name)!.fields;
  const has = (key: string) => fields.some(f => f.name === key);
  const clauses: Args[] = [];
  if (has("company_id")) {
    // Older budgets and project records can have a null tenant. Only a verified
    // parent may confer access to such records.
    const legacy = fields.some(f => ["project", "site"].includes(f.name) && f.isRequired)
      && !fields.find(f => f.name === "company_id")!.isRequired;
    clauses.push(legacy ? { OR: [{ company_id }, { company_id: null }] } : { company_id });
  }
  if (name === "Notification" || (name === "SubContractorProjectAssignment" && actor.role === "SUB_CONTRACTOR")) {
    clauses.push({ user_id: actor.sub });
  }
  if (name === "LabourLog") clauses.push({ category: { company_id } });
  if (name === "PurchaseRequest") clauses.push({ requester: await boundary(db, s, "User") });
  if (name === "Document" && field) {
    s.projects ??= db.project.findMany({ where: project, select: { id: true } }).then(rows => rows.map(r => r.id));
    clauses.push({ OR: [{ entity_type: "COMPANY" }, { entity_type: "PROJECT", entity_id: { in: await s.projects } }] });
  }
  if (name === "IntelligenceSuggestion") {
    s.projects ??= db.project.findMany({ where: project, select: { id: true } }).then(rows => rows.map(r => r.id));
    clauses.push({ project_id: { in: await s.projects } });
  }
  for (const f of fields) {
    if (f.name === parent[name]) clauses.push({ [f.name]: await boundary(db, s, f.type) });
    if (f.name !== "project" && f.name !== "site") continue;
    const relation = { [f.name]: f.name === "site" ? site : project };
    clauses.push(f.isRequired ? relation : { OR: [{ [f.name]: null }, relation] });
  }
  if (field && fields.filter(f => ["project_id", "site_id"].includes(f.name) && !f.isRequired).length === 2 && !name.startsWith("Crm")) {
    clauses.push({ OR: [{ project_id: { not: null } }, { site_id: { not: null } }] });
  }
  if (!clauses.length) throw new AccessDenied();
  return { AND: clauses };
}

function intersect(args: Args, filter: Args) {
  const { AND, ...where } = args.where || {};
  args.where = { ...where, AND: [...(AND ? [AND].flat() : []), filter] };
}

async function scopeLists(db: PrismaClient, s: Scope, name: string, args: Args) {
  const selection = args.include || args.select;
  if (!selection) return;
  for (const f of models.get(name)!.fields) {
    if (f.kind !== "object" || !selection[f.name]) continue;
    if (selection[f.name] === true) {
      if (!f.isList) continue;
      selection[f.name] = {};
    }
    const sub = selection[f.name];
    if (f.isList) intersect(sub, await boundary(db, s, f.type));
    await scopeLists(db, s, f.type, sub);
  }
}

async function checkReference(db: PrismaClient, s: Scope, name: string, id: unknown) {
  if (typeof id !== "string" || !id) throw new AccessDenied();
  if (name === "User" && id === s.actor.sub) return;
  if (s.checked.has(name + ":" + id)) return;
  const table = (db as any)[name === "BOQ" ? "bOQ" : name[0].toLowerCase() + name.slice(1)];
  const found = await table.findFirst({
    where: { id, ...await boundary(db, s, name) }, select: { id: true },
  });
  if (!found) throw new AccessDenied();
  s.checked.add(name + ":" + id);
}

async function validateWrite(db: PrismaClient, s: Scope, name: string, row: Args, create: boolean) {
  const fields = models.get(name)!.fields;
  if (row.id !== undefined && !create) throw new AccessDenied();
  if (fields.some(f => f.name === "company_id") && name !== "RefreshToken") {
    if (row.company_id != null && row.company_id !== s.actor.company_id) throw new AccessDenied();
    if ((create || row.company_id !== undefined) && !row.company && !row.owner_company && !(name === "User" && !create && row.company_id === null)) row.company_id = s.actor.company_id;
  }
  if (name === "MaterialConsumption" && row.boq_id) await checkReference(db, s, "BOQ", row.boq_id);
  if (name === "Expense" && row.invoice_id) await checkReference(db, s, "Invoice", row.invoice_id);
  if (name === "WorkerTransfer" && row.from_site_id) await checkReference(db, s, "Site", row.from_site_id);
  if (name === "IntelligenceSuggestion" && row.milestone_id) await checkReference(db, s, "Milestone", row.milestone_id);
  if (name === "IntelligenceSuggestion" && row.project_id) await checkReference(db, s, "Project", row.project_id);
  if (row.project_id && row.site_id && !s.checked.has("new:Site:" + row.site_id)) {
    if (!await db.site.count({ where: { id: row.site_id, project_id: row.project_id } })) throw new AccessDenied();
  }
  for (const f of fields) {
    if (f.kind !== "object") continue;
    const key = f.relationFromFields?.[0];
    if (key && key !== "company_id" && row[key] != null) {
      if (name === "Notification" && key === "user_id") {
        if (!await db.companyMembership.count({ where: { company_id: s.actor.company_id!, user_id: row[key] } })) throw new AccessDenied();
      } else await checkReference(db, s, f.type, row[key]);
    }
    const nested = row[f.name];
    if (!nested) continue;
    for (const [action, input] of Object.entries(nested)) {
      if (action === "connect") {
        for (const item of [input].flat() as Args[]) await checkReference(db, s, f.type, item.id);
      } else if (action === "create" || action === "createMany") {
        for (const item of [action === "create" ? input : (input as Args).data].flat() as Args[]) {
          await validateWrite(db, s, f.type, item, true);
        }
      } else throw new AccessDenied();
    }
  }
}

export function scopedClient(base: PrismaClient) {
  const client = base.$extends({
    query: { $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const scope = context.getStore();
        if (!scope) return query(args);
        const db = scope.transaction || base;
        const input = args as Args;
        const creating = operation.startsWith("create");
        if (model==="PlatformAction") throw new AccessDenied();
        if (model==="User") {
          const data=input.data||input.update||{};
          if (data.platform_controlled!==undefined) throw new AccessDenied();
          if (!creating && (operation.startsWith("delete") || ["is_active","email","username","role","password_hash"].some(k=>data[k]!==undefined)))
            intersect(input,{platform_controlled:false});
        }
        if (model==="CompanyMembership" && !creating &&
          (operation.startsWith("delete")||input.data?.roles!==undefined||input.data?.status!==undefined||input.update?.roles||input.update?.status))
          intersect(input,{user:{platform_controlled:false}});
        if (!creating) intersect(input, await boundary(db, scope, model));
        await scopeLists(db, scope, model, input);
        for (const item of [input.data, input.create].flat().filter(Boolean)) {
          await validateWrite(db, scope, model, item, creating || operation === "upsert");
        }
        if (input.update) await validateWrite(db, scope, model, input.update, false);
        const result: any = await query(args);
        if ((creating || operation === "upsert") && result?.id) {
          scope.checked.add(model + ":" + result.id);
          scope.checked.add("new:" + model + ":" + result.id);
        }
        return result;
      },
    } },
  }) as unknown as PrismaClient;
  // FK validation must see earlier uncommitted inserts and must not borrow
  // another connection from a small pool during an interactive transaction.
  return new Proxy(client, {
    get(target, key, receiver) {
      if (key !== "$transaction") return Reflect.get(target, key, receiver);
      return (work: any, options: any) => {
        const scope = context.getStore();
        if (!scope || typeof work !== "function") return target.$transaction(work, options);
        return target.$transaction(tx => context.run({
          ...scope, checked: new Set(), transaction: tx as PrismaClient,
        }, () => work(tx)), options);
      };
    },
  });
}

// Check login identifier collisions globally without disclosing account data.
export async function identityExists(ids: string[]) {
  const { prisma } = await import("./prisma");
  return context.exit(() => prisma.user.count({ where: { OR: [
    { email: { in: ids, mode: "insensitive" } }, { username: { in: ids, mode: "insensitive" } },
  ] } }));
}

export async function validateAssignments(company_id: string, projects: string[] = [], sites: string[] = [], tx?: Prisma.TransactionClient) {
  const prisma = tx || (await import("./prisma")).prisma;
  if (!Array.isArray(projects) || !Array.isArray(sites) || [...projects, ...sites].some(id => typeof id !== "string"))
    throw new AccessDenied();
  if (projects.length && await prisma.project.count({ where: { company_id, id: { in: projects } } }) !== new Set(projects).size)
    throw new AccessDenied();
  if (sites.length && await prisma.site.count({ where: { id: { in: sites }, project: { company_id },
      OR: [{ company_id }, { company_id: null }] } }) !== new Set(sites).size) throw new AccessDenied();
}
