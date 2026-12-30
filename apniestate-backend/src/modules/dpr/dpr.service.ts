import { prisma } from "../../lib/prisma";
import { CreateDprInput, UpdateDprInput } from "./dpr.schema";

const STOCK_IN_TYPES = ["IN", "GRN_RECEIPT", "RETURN", "TRANSFER_IN"];
const STOCK_OUT_TYPES = ["OUT", "MATERIAL_ISSUE", "DAMAGE", "TRANSFER_OUT"];

export interface ResolvedDprPhoto {
  id: string;
  url: string;
  thumbnail_url?: string;
  name?: string;
  category?: string;
  created_at?: string;
}

function normalizeLegacyPhotoUrls(photos: unknown): string[] {
  if (!photos) return [];
  let arr: unknown = photos;
  if (typeof arr === "string") {
    const rawStr = arr;
    try {
      arr = JSON.parse(rawStr);
    } catch {
      return rawStr.trim() ? [rawStr.trim()] : [];
    }
  }
  if (!Array.isArray(arr) && typeof arr === "object" && arr !== null) {
    arr = (arr as { urls?: unknown }).urls || [];
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => (typeof item === "string" ? item : (item as { url?: string; secure_url?: string })?.url || (item as { secure_url?: string })?.secure_url || ""))
    .filter((u): u is string => typeof u === "string" && u.trim().length > 0);
}

export async function getDprs(filters?: {
  project_id?: string;
  site_id?: string;
  date?: string;
  start_date?: string;
  end_date?: string;
  status?: string;
  limit?: number;
  company_id?: string;
}) {
  const where: any = { deleted_at: null };
  if (filters?.site_id) where.site_id = filters.site_id;
  if (filters?.project_id) where.project_id = filters.project_id;
  if (filters?.company_id) where.company_id = filters.company_id;
  if (filters?.status && ["DRAFT", "SUBMITTED", "APPROVED"].includes(filters.status)) {
    where.status = filters.status;
  }

  if (filters?.date) {
    const start = new Date(filters.date);
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(filters.date);
    end.setUTCHours(23, 59, 59, 999);
    where.report_date = { gte: start, lte: end };
  } else if (filters?.start_date || filters?.end_date) {
    const range: { gte?: Date; lte?: Date } = {};
    if (filters.start_date) {
      const s = new Date(filters.start_date);
      s.setUTCHours(0, 0, 0, 0);
      if (Number.isFinite(s.getTime())) range.gte = s;
    }
    if (filters.end_date) {
      const e = new Date(filters.end_date);
      e.setUTCHours(23, 59, 59, 999);
      if (Number.isFinite(e.getTime())) range.lte = e;
    }
    if (range.gte || range.lte) where.report_date = range;
  }

  const take = Math.min(300, Math.max(1, filters?.limit || 120));

  const dprs = await prisma.dailyReport.findMany({
    where,
    take,
    include: {
      site: { select: { id: true, name: true, project: { select: { id: true, name: true } } } },
      submitter: { select: { id: true, name: true } },
      milestone: { select: { id: true, name: true, status: true, progress_percentage: true, total_area: true, completed_area: true, area_unit: true } },
      material_consumptions: {
        include: {
          material: { select: { id: true, name: true, unit: true, category: true } }
        }
      }
    },
    orderBy: [{ report_date: "desc" }, { created_at: "desc" }]
  });

  if (dprs.length === 0) return [];

  const dprIds = dprs.map((d) => d.id);
  const attachments = await prisma.attachment.findMany({
    where: {
      entity_type: "DPR",
      entity_id: { in: dprIds },
      deleted_at: null,
    },
    select: {
      id: true,
      entity_id: true,
      category: true,
      file_name: true,
      original_name: true,
      mime_type: true,
      secure_url: true,
      thumbnail_url: true,
      created_at: true,
    },
    orderBy: { created_at: "desc" },
  });

  const attByDpr = new Map<string, typeof attachments>();
  for (const att of attachments) {
    const list = attByDpr.get(att.entity_id) || [];
    list.push(att);
    attByDpr.set(att.entity_id, list);
  }

  return dprs.map((dpr) => {
    const attRows = attByDpr.get(dpr.id) || [];
    const seenUrls = new Set<string>();
    const resolvedPhotos: ResolvedDprPhoto[] = [];

    for (const att of attRows) {
      if (att.mime_type?.startsWith("image/") && att.secure_url && !seenUrls.has(att.secure_url)) {
        seenUrls.add(att.secure_url);
        resolvedPhotos.push({
          id: att.id,
          url: att.secure_url,
          thumbnail_url: att.thumbnail_url || att.secure_url,
          name: att.original_name || att.file_name,
          category: att.category || "Progress Photo",
          created_at: att.created_at.toISOString(),
        });
      }
    }

    const legacyUrls = normalizeLegacyPhotoUrls(dpr.photos);
    legacyUrls.forEach((url, idx) => {
      if (!seenUrls.has(url)) {
        seenUrls.add(url);
        resolvedPhotos.push({
          id: `legacy-${dpr.id}-${idx}`,
          url,
          thumbnail_url: url,
          name: `Photo ${idx + 1}`,
          category: "Progress Photo",
          created_at: dpr.report_date.toISOString(),
        });
      }
    });

    return {
      ...dpr,
      attachments: attRows,
      resolved_photos: resolvedPhotos,
    };
  });
}

export async function getCombinedDprReport(filters?: {
  project_id?: string;
  site_id?: string;
  start_date?: string;
  end_date?: string;
  status?: string;
  company_id?: string;
}) {
  const effectiveEnd = filters?.end_date || new Date().toISOString().slice(0, 10);
  const dprs = await getDprs({
    project_id: filters?.project_id,
    site_id: filters?.site_id,
    start_date: filters?.start_date,
    end_date: effectiveEnd,
    status: filters?.status,
    company_id: filters?.company_id,
    limit: 300,
  });

  const materialTotalsMap = new Map<string, { material_id: string; name: string; unit: string; total_quantity: number }>();
  const milestonesMap = new Map<
    string,
    {
      id: string;
      name: string;
      status: string;
      progress_percentage: number;
      area_unit: string;
      total_area: number;
      completed_area: number;
      reported_area_in_range: number;
    }
  >();

  let approvedCount = 0;
  let submittedCount = 0;
  let draftCount = 0;
  let totalPresent = 0;
  let totalAbsent = 0;
  let totalOvertimeHours = 0;
  let earliestDate: Date | null = null;
  let latestDate: Date | null = null;

  const photos: Array<
    ResolvedDprPhoto & { dpr_id: string; report_date: string; site_name: string; project_name: string }
  > = [];

  const entries = dprs.map((dpr: any) => {
    if (dpr.status === "APPROVED") approvedCount++;
    else if (dpr.status === "SUBMITTED") submittedCount++;
    else draftCount++;

    const rd = new Date(dpr.report_date);
    if (!earliestDate || rd < earliestDate) earliestDate = rd;
    if (!latestDate || rd > latestDate) latestDate = rd;

    if (dpr.attendance_data && typeof dpr.attendance_data === "object") {
      totalPresent += Number(dpr.attendance_data.workersPresent || 0);
      totalAbsent += Number(dpr.attendance_data.workersAbsent || 0);
      totalOvertimeHours += Number(dpr.attendance_data.totalOvertime || 0);
    }

    if (Array.isArray(dpr.material_consumptions)) {
      for (const mc of dpr.material_consumptions) {
        const name = mc.material?.name || "Material";
        const unit = mc.material?.unit || mc.unit || "";
        const key = `${mc.material_id || name}::${unit}`;
        const existing = materialTotalsMap.get(key);
        if (existing) {
          existing.total_quantity += Number(mc.quantity || 0);
        } else {
          materialTotalsMap.set(key, {
            material_id: mc.material_id || key,
            name,
            unit,
            total_quantity: Number(mc.quantity || 0),
          });
        }
      }
    }

    if (dpr.milestone) {
      const m = dpr.milestone;
      const existing = milestonesMap.get(m.id);
      if (existing) {
        existing.reported_area_in_range += Number(dpr.work_completed_area || 0);
      } else {
        milestonesMap.set(m.id, {
          id: m.id,
          name: m.name,
          status: m.status || "IN_PROGRESS",
          progress_percentage: Number(m.progress_percentage || 0),
          area_unit: m.area_unit || "sq m",
          total_area: Number(m.total_area || 0),
          completed_area: Number(m.completed_area || 0),
          reported_area_in_range: Number(dpr.work_completed_area || 0),
        });
      }
    }

    const dprPhotos: ResolvedDprPhoto[] = dpr.resolved_photos || [];
    for (const p of dprPhotos) {
      photos.push({
        ...p,
        dpr_id: dpr.id,
        report_date: dpr.report_date,
        site_name: dpr.site?.name || "Site",
        project_name: dpr.site?.project?.name || "Project",
      });
    }

    return {
      id: dpr.id,
      report_date: dpr.report_date,
      site_name: dpr.site?.name || "Site",
      project_name: dpr.site?.project?.name || "Project",
      submitter_name: dpr.submitter?.name || "Staff",
      status: dpr.status,
      summary: dpr.summary,
      work_completed: dpr.work_completed,
      work_in_progress: dpr.work_in_progress,
      tomorrow_plan: dpr.tomorrow_plan,
      reasons_for_delay: dpr.reasons_for_delay,
      weather: dpr.weather,
      milestone_name: dpr.milestone?.name || null,
      work_completed_area: dpr.work_completed_area ?? null,
      area_unit: dpr.milestone?.area_unit || "sq m",
      completion_percentage: dpr.completion_percentage ?? null,
      photos_count: dprPhotos.length,
    };
  });

  return {
    range: {
      start_date: filters?.start_date || (earliestDate ? (earliestDate as Date).toISOString().slice(0, 10) : effectiveEnd),
      end_date: effectiveEnd,
    },
    totals: {
      total_reports: dprs.length,
      approved_reports: approvedCount,
      submitted_reports: submittedCount,
      draft_reports: draftCount,
      total_present: totalPresent,
      total_absent: totalAbsent,
      total_overtime_hours: totalOvertimeHours,
      total_photos: photos.length,
      total_materials_entries: materialTotalsMap.size,
    },
    materials_consumed: Array.from(materialTotalsMap.values()).sort((a, b) => b.total_quantity - a.total_quantity),
    milestones_summary: Array.from(milestonesMap.values()),
    entries,
    photos,
  };
}

function parseReportCalendarDate(raw?: string | null): Date {
  if (!raw) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    return d;
  }
  const isoDay = String(raw).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) {
    const parsed = new Date(`${isoDay}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

async function attachResolvedPhotos(dpr: any) {
  if (!dpr) return dpr;
  const attRows = await prisma.attachment.findMany({
    where: {
      entity_type: "DPR",
      entity_id: dpr.id,
      deleted_at: null,
    },
    select: {
      id: true,
      entity_id: true,
      category: true,
      file_name: true,
      original_name: true,
      mime_type: true,
      secure_url: true,
      thumbnail_url: true,
      created_at: true,
    },
    orderBy: { created_at: "desc" },
  });

  const seenUrls = new Set<string>();
  const resolvedPhotos: ResolvedDprPhoto[] = [];

  for (const att of attRows) {
    if (att.mime_type?.startsWith("image/") && att.secure_url && !seenUrls.has(att.secure_url)) {
      seenUrls.add(att.secure_url);
      resolvedPhotos.push({
        id: att.id,
        url: att.secure_url,
        thumbnail_url: att.thumbnail_url || att.secure_url,
        name: att.original_name || att.file_name,
        category: att.category || "Progress Photo",
        created_at: att.created_at.toISOString(),
      });
    }
  }

  const legacyUrls = normalizeLegacyPhotoUrls(dpr.photos);
  legacyUrls.forEach((url, idx) => {
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      resolvedPhotos.push({
        id: `legacy-${dpr.id}-${idx}`,
        url,
        thumbnail_url: url,
        name: `Photo ${idx + 1}`,
        category: "Progress Photo",
        created_at: new Date(dpr.report_date).toISOString(),
      });
    }
  });

  return {
    ...dpr,
    attachments: attRows,
    resolved_photos: resolvedPhotos,
  };
}

export async function getDprById(id: string, companyId?: string) {
  const where: any = { id, deleted_at: null };
  if (companyId) where.company_id = companyId;

  const dpr = await prisma.dailyReport.findUnique({
    where,
    include: {
      site: { select: { id: true, name: true, project: { select: { id: true, name: true } } } },
      submitter: { select: { id: true, name: true } },
      milestone: { select: { id: true, name: true, status: true, progress_percentage: true, total_area: true, completed_area: true, area_unit: true } },
      material_consumptions: {
        include: {
          material: { select: { id: true, name: true, unit: true, category: true } }
        }
      }
    }
  });
  return attachResolvedPhotos(dpr);
}

export async function generateDailySummaries(siteId: string, date: Date) {
  const startOfDay = new Date(date);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setUTCHours(23, 59, 59, 999);

  // Labour
  const attendances = await prisma.workerAttendance.findMany({
    where: { site_id: siteId, date: startOfDay },
    include: { worker: { select: { id: true, name: true, trade: true } } }
  });

  const workersPresent = attendances.filter(a => a.status === 'PRESENT').length;
  const workersAbsent = attendances.filter(a => a.status === 'ABSENT').length;
  const halfDays = attendances.filter(a => a.is_half_day).length;
  const totalOvertime = attendances.reduce((acc, a) => acc + (a.overtime_hours || 0), 0);
  const labourCost = attendances.reduce((acc, a) => acc + (a.daily_wage_snapshot || 0), 0);

  const attendance_data = {
    workersPresent, workersAbsent, halfDays, totalOvertime, labourCost,
    details: attendances.map(a => ({
      name: a.worker.name,
      trade: a.worker.trade,
      status: a.status,
      is_half_day: a.is_half_day,
      overtime: a.overtime_hours
    }))
  };

  // Materials
  const materialTxns = await prisma.inventoryTransaction.findMany({
    where: { 
      item: { site_id: siteId },
      created_at: { gte: startOfDay, lte: endOfDay }
    },
    include: { item: { include: { material: { select: { name: true, unit: true } } } } }
  });

  const materials_consumed = {
    consumed: materialTxns.filter(t => t.type === 'OUT').map(t => ({ name: t.item.material.name, quantity: t.quantity, unit: t.item.material.unit })),
    received: materialTxns.filter(t => t.type === 'IN').map(t => ({ name: t.item.material.name, quantity: t.quantity, unit: t.item.material.unit }))
  };

  // Tasks
  const tasks = await prisma.task.findMany({
    where: { site_id: siteId }
  });
  
  const issues_faced = {
    completed_tasks: tasks.filter(t => t.status === 'DONE' && t.updated_at >= startOfDay && t.updated_at <= endOfDay).map(t => t.title),
    pending_tasks: tasks.filter(t => t.status === 'TODO' || t.status === 'IN_PROGRESS').map(t => t.title),
    delayed_tasks: tasks.filter(t => t.due_date && t.due_date < new Date() && t.status !== 'DONE').map(t => t.title)
  };

  return { attendance_data, materials_consumed, issues_faced };
}

/**
 * Validates available stock for requested materials and commits transactions atomically.
 * Updates: InventoryItem, InventoryTransaction, MaterialConsumption, and BOQItem used_quantity.
 */
async function validateAndCommitConsumptions(
  tx: any,
  siteId: string,
  projectId: string,
  consumptions: Array<{ material_id: string; quantity: number; notes?: string | null; name?: string | null; unit?: string | null }>,
  dprId: string,
  reportDate: Date,
  userId: string,
  dprSummary: string
) {
  if (!consumptions || consumptions.length === 0) return [];

  // Group total requested consumption by material_id
  const totalRequestedMap = new Map<string, number>();
  for (const c of consumptions) {
    const qty = Number(c.quantity);
    if (qty > 0) {
      totalRequestedMap.set(c.material_id, (totalRequestedMap.get(c.material_id) || 0) + qty);
    }
  }

  let resolvedProjectId = projectId;
  if (!resolvedProjectId) {
    const siteRec = await tx.site.findUnique({
      where: { id: siteId },
      select: { project_id: true },
    });
    resolvedProjectId = siteRec?.project_id || "";
  }

  // 1. Strict Validation: Ensure every material exists in project inventory and has sufficient stock
  const candidateItemsMap = new Map<string, any[]>();
  const remainingByInvId = new Map<string, number>();

  for (const [matId, reqTotal] of Array.from(totalRequestedMap.entries())) {
    const invItems = await tx.inventoryItem.findMany({
      where: resolvedProjectId
        ? { material_id: matId, site: { project_id: resolvedProjectId } }
        : { material_id: matId, site_id: siteId },
      include: {
        material: { select: { id: true, name: true, unit: true, code: true } },
      },
    });

    if (invItems.length === 0) {
      const mat = await tx.material.findUnique({ where: { id: matId }, select: { name: true } });
      throw new Error(`Material "${mat?.name || matId}" is not available in this project's inventory.`);
    }

    // Prioritize the DPR's own site first, then highest stocked sibling site within the project
    invItems.sort((a: any, b: any) => {
      if (a.site_id === siteId && b.site_id !== siteId) return -1;
      if (b.site_id === siteId && a.site_id !== siteId) return 1;
      return (Number(b.quantity) || 0) - (Number(a.quantity) || 0);
    });

    let availableStock = 0;
    for (const inv of invItems) {
      const qtyAvail = Math.max(0, Number(inv.quantity) || 0);
      remainingByInvId.set(inv.id, qtyAvail);
      availableStock += qtyAvail;
    }

    const matUnit = invItems[0]?.material?.unit || "units";
    const matName = invItems[0]?.material?.name || "Material";
    if (reqTotal > availableStock) {
      throw new Error(
        `Insufficient stock for ${matName}. Available: ${availableStock} ${matUnit}, Requested: ${reqTotal} ${matUnit}`
      );
    }

    candidateItemsMap.set(matId, invItems);
  }

  // 2. Perform Deductions and Propagate to Modules
  const committedConsumptions = [];
  for (const c of consumptions) {
    const qty = Number(c.quantity);
    if (qty <= 0) continue;

    const candidates = candidateItemsMap.get(c.material_id);
    if (!candidates || candidates.length === 0) continue;

    const primaryInv = candidates[0];
    let remainingToDeduct = qty;

    // 2a & 2b. Decrement stock & create InventoryTransaction across candidate site(s) in this project
    for (const inv of candidates) {
      if (remainingToDeduct <= 0) break;
      const availHere = remainingByInvId.get(inv.id) || 0;
      const take = Math.min(remainingToDeduct, availHere);
      if (take <= 0) continue;

      remainingByInvId.set(inv.id, availHere - take);
      remainingToDeduct -= take;

      await tx.inventoryItem.update({
        where: { id: inv.id },
        data: { quantity: { decrement: take } },
      });

      await tx.inventoryTransaction.create({
        data: {
          item_id: inv.id,
          type: "OUT",
          quantity: take,
          notes: `Smart DPR consumption on ${reportDate.toISOString().split("T")[0]}: ${c.notes || dprSummary}`,
          user_id: userId,
        },
      });
    }

    // 2c. Create MaterialConsumption record
    const consumptionRecord = await tx.materialConsumption.create({
      data: {
        site_id: siteId,
        material_id: c.material_id,
        quantity: qty,
        dpr_id: dprId,
        date: reportDate,
      },
      include: {
        material: { select: { id: true, name: true, unit: true } },
      },
    });
    committedConsumptions.push(consumptionRecord);

    // 2d. Update BOQ used_quantity if item matches project BOQ
    if (resolvedProjectId && primaryInv?.material?.name) {
      try {
        const cleanMatName = primaryInv.material.name.trim();
        const boqItems = await tx.bOQItem.findMany({
          where: {
            category: { boq: { project_id: resolvedProjectId } },
            OR: [
              { material_id: c.material_id },
              { description: { contains: cleanMatName, mode: "insensitive" } },
              { code: { equals: primaryInv.material.code || cleanMatName, mode: "insensitive" } },
            ],
          },
        });

        if (boqItems.length > 0) {
          await tx.bOQItem.update({
            where: { id: boqItems[0].id },
            data: { used_quantity: { increment: qty } },
          });
        }
      } catch (boqErr) {
        console.warn("[SmartDPR] Could not update BOQ item used_quantity:", boqErr);
      }
    }
  }

  return committedConsumptions;
}

export async function createDpr(data: CreateDprInput, userId: string, companyId?: string) {
  const reportDate = parseReportCalendarDate(data.date);

  // Get project_id from site if not provided
  const site = await prisma.site.findUnique({ where: { id: data.site_id }, select: { project_id: true } });
  const effectiveProjectId = data.project_id || site?.project_id || "";

  // Check duplicate
  const existing = await prisma.dailyReport.findFirst({
    where: { site_id: data.site_id, report_date: reportDate, deleted_at: null }
  });
  
  if (existing) {
    if (existing.status === 'DRAFT') {
      // If it was a draft, update it instead of throwing error
      return updateDpr(existing.id, data, companyId, userId);
    }
    throw new Error(
      `A Daily Progress Report for this site on ${reportDate.toISOString().slice(0, 10)} already exists (${existing.status}). Open it from the DPR list to view or add photos.`
    );
  }

  // Fetch daily summaries (labour attendance, existing material txns, tasks)
  const summaries = await generateDailySummaries(data.site_id, reportDate);

  const isApproved = data.status === "APPROVED";
  const consumptionsList = Array.isArray(data.consumptions) ? data.consumptions : [];

  const createdDpr = await prisma.$transaction(async (tx) => {
    // 1. Create the DailyReport
    const dpr = await tx.dailyReport.create({
      data: {
        company_id: companyId,
        project_id: effectiveProjectId || null,
        milestone_id: data.milestone_id,
        site_id: data.site_id,
        submitted_by: userId,
        report_date: reportDate,
        summary: data.summary,
        weather: data.weather,
        temperature: data.temperature,
        start_time: data.start_time ? new Date(data.start_time) : null,
        end_time: data.end_time ? new Date(data.end_time) : null,
        work_completed: data.work_completed,
        work_in_progress: data.work_in_progress,
        tomorrow_plan: data.tomorrow_plan,
        completion_percentage: data.completion_percentage,
        work_completed_area: data.work_completed_area !== undefined && data.work_completed_area !== null ? Number(data.work_completed_area) : null,
        reasons_for_delay: data.reasons_for_delay,
        safety_observations: data.safety_observations,
        quality_observations: data.quality_observations,
        visitor_notes: data.visitor_notes,
        remarks: data.remarks,
        status: data.status || "DRAFT",
        
        attendance_data: summaries.attendance_data as any,
        materials_consumed: {
          ...summaries.materials_consumed,
          pending_consumptions: !isApproved ? consumptionsList : [],
        } as any,
        issues_faced: summaries.issues_faced as any,
        photos: data.photos,
      },
      include: {
        site: { select: { id: true, name: true, project: { select: { id: true, name: true } } } },
        submitter: { select: { id: true, name: true } },
      }
    });

    // 2. If status is APPROVED, commit consumptions & milestone updates atomically
    if (isApproved && consumptionsList.length > 0) {
      await validateAndCommitConsumptions(
        tx,
        data.site_id,
        effectiveProjectId,
        consumptionsList,
        dpr.id,
        reportDate,
        userId,
        data.summary
      );
    }

    // 3. Update milestone progress based on actual completed area (only once committed, not while DRAFT)
    const isCommitted = (data.status || "DRAFT") !== "DRAFT";
    if (data.milestone_id && isCommitted) {
      const milestone = await tx.milestone.findUnique({ where: { id: data.milestone_id } });
      if (milestone) {
        const areaDone = data.work_completed_area !== undefined && data.work_completed_area !== null ? Number(data.work_completed_area) : null;
        let newCompletedArea = milestone.completed_area || 0;
        let newProgress = milestone.progress_percentage || 0;
        const totalArea = milestone.total_area || 0;

        if (areaDone !== null && areaDone > 0) {
          newCompletedArea = (milestone.completed_area || 0) + areaDone;
          if (totalArea > 0) {
            newProgress = Math.min(100, Math.round((newCompletedArea / totalArea) * 100));
          } else {
            newProgress = Math.min(100, (milestone.progress_percentage || 0) + areaDone);
          }
        } else if (data.completion_percentage && data.completion_percentage > 0) {
          newProgress = Math.min(100, Math.max(milestone.progress_percentage || 0, data.completion_percentage));
        }

        const isCompleted = newProgress >= 100;
        await tx.milestone.update({
          where: { id: milestone.id },
          data: {
            completed_area: newCompletedArea,
            progress_percentage: isCompleted ? 100 : newProgress,
            status: isCompleted ? 'COMPLETED' : newProgress > 0 ? 'IN_PROGRESS' : milestone.status,
            ...(isCompleted ? { actual_date: reportDate, actual_end_date: reportDate } : {})
          }
        });

        if (newProgress !== data.completion_percentage) {
          await tx.dailyReport.update({
            where: { id: dpr.id },
            data: { completion_percentage: newProgress }
          });
        }
      }
    }

    // Refetch the complete DPR with all relations
    return tx.dailyReport.findUnique({
      where: { id: dpr.id },
      include: {
        site: { select: { id: true, name: true, project: { select: { id: true, name: true } } } },
        submitter: { select: { id: true, name: true } },
        milestone: { select: { id: true, name: true, status: true, progress_percentage: true, total_area: true, completed_area: true, area_unit: true } },
        material_consumptions: {
          include: {
            material: { select: { id: true, name: true, unit: true, category: true } }
          }
        }
      }
    });
  }, { maxWait: 15000, timeout: 30000 });

  return attachResolvedPhotos(createdDpr);
}

export async function updateDpr(id: string, data: UpdateDprInput, companyId?: string, actingUserId?: string) {
  const existing = await getDprById(id, companyId);
  if (!existing) throw new Error("DPR not found");

  const effectiveUserId = actingUserId || existing.submitted_by;
  const siteId = data.site_id || existing.site_id;
  const effectiveProjectId = data.project_id || existing.project_id || existing.site?.project?.id || "";
  const reportDate = new Date(existing.report_date);

  const isTransitioningToApproved = data.status === "APPROVED" && existing.status !== "APPROVED";
  const consumptionsList = Array.isArray(data.consumptions)
    ? data.consumptions
    : (existing.materials_consumed as any)?.pending_consumptions || [];

  const updatedDpr = await prisma.$transaction(async (tx) => {
    // 1. Commit consumptions if transitioning to APPROVED
    if (isTransitioningToApproved && consumptionsList.length > 0) {
      await validateAndCommitConsumptions(
        tx,
        siteId,
        effectiveProjectId,
        consumptionsList,
        existing.id,
        reportDate,
        effectiveUserId,
        data.summary || existing.summary
      );
    }

    // 2. Update Milestone on DRAFT promotion or when committed milestone/area genuinely changes
    const targetMilestoneId = data.milestone_id !== undefined ? data.milestone_id : existing.milestone_id;
    const areaChanged = data.work_completed_area !== undefined && Number(data.work_completed_area ?? 0) !== Number(existing.work_completed_area ?? 0);
    const milestoneChanged = data.milestone_id !== undefined && data.milestone_id !== existing.milestone_id;
    const targetAreaDone = data.work_completed_area !== undefined ? Number(data.work_completed_area ?? 0) : Number(existing.work_completed_area ?? 0);
    const wasCommitted = existing.status !== "DRAFT";
    const willBeCommitted = (data.status || existing.status) !== "DRAFT";
    const promotingFromDraft = !wasCommitted && willBeCommitted;

    if (targetMilestoneId && willBeCommitted && (promotingFromDraft || areaChanged || milestoneChanged)) {
      const milestone = await tx.milestone.findUnique({ where: { id: targetMilestoneId } });
      if (milestone) {
        const prevDprArea = !promotingFromDraft && !milestoneChanged ? Number(existing.work_completed_area || 0) : 0;
        const newCompletedArea = Math.max(0, (milestone.completed_area || 0) - prevDprArea + targetAreaDone);
        const totalArea = milestone.total_area || 0;
        let newProgress = milestone.progress_percentage || 0;

        if (totalArea > 0) {
          newProgress = Math.min(100, Math.round((newCompletedArea / totalArea) * 100));
        } else if (targetAreaDone > 0) {
          const areaDelta = targetAreaDone - prevDprArea;
          newProgress = Math.min(100, Math.max(0, (milestone.progress_percentage || 0) + areaDelta));
        } else if (data.completion_percentage !== undefined && data.completion_percentage !== null) {
          newProgress = Math.min(100, Math.max(0, Number(data.completion_percentage)));
        }

        const isCompleted = newProgress >= 100;
        await tx.milestone.update({
          where: { id: milestone.id },
          data: {
            completed_area: newCompletedArea,
            progress_percentage: isCompleted ? 100 : newProgress,
            status: isCompleted ? 'COMPLETED' : newProgress > 0 ? 'IN_PROGRESS' : milestone.status,
            ...(isCompleted ? { actual_date: reportDate, actual_end_date: reportDate } : {})
          }
        });
      }
    }

    // 3. Update the DailyReport fields
    const updateData: any = { ...data };
    delete updateData.consumptions;
    delete updateData.date;
    if (data.date) {
      updateData.report_date = parseReportCalendarDate(data.date);
    }
    if (data.start_time) updateData.start_time = new Date(data.start_time);
    if (data.end_time) updateData.end_time = new Date(data.end_time);

    if (isTransitioningToApproved) {
      // Clear pending consumptions once approved
      updateData.materials_consumed = {
        ...(existing.materials_consumed as any),
        pending_consumptions: [],
      };
    }

    return tx.dailyReport.update({
      where: { id },
      data: updateData,
      include: {
        site: { select: { id: true, name: true, project: { select: { id: true, name: true } } } },
        submitter: { select: { id: true, name: true } },
        milestone: { select: { id: true, name: true, status: true, progress_percentage: true, total_area: true, completed_area: true, area_unit: true } },
        material_consumptions: {
          include: {
            material: { select: { id: true, name: true, unit: true, category: true } }
          }
        }
      }
    });
  }, { maxWait: 15000, timeout: 30000 });

  return attachResolvedPhotos(updatedDpr);
}

export async function deleteDpr(id: string, companyId?: string) {
  const existing = await getDprById(id, companyId);
  if (!existing) throw new Error("DPR not found");

  return prisma.dailyReport.update({
    where: { id },
    data: { deleted_at: new Date() }
  });
}

// ─── Weekly Reports ─────────────────────────────────────────────

export async function generateWeeklyReport(data: { project_id: string; site_id?: string; start_date: string; end_date: string }, userId: string, companyId?: string) {
  const startDate = new Date(data.start_date);
  startDate.setUTCHours(0, 0, 0, 0);
  const endDate = new Date(data.end_date);
  endDate.setUTCHours(23, 59, 59, 999);

  // Fetch all DPRs for this week
  const where: any = { 
    project_id: data.project_id, 
    report_date: { gte: startDate, lte: endDate },
    deleted_at: null 
  };
  if (data.site_id) where.site_id = data.site_id;
  if (companyId) where.company_id = companyId;

  const dprs = await prisma.dailyReport.findMany({ where });

  // Aggregate Data
  let totalWorkers = 0;
  let totalLabourCost = 0;
  
  dprs.forEach(dpr => {
    if (dpr.attendance_data && typeof dpr.attendance_data === 'object') {
      const att = dpr.attendance_data as any;
      totalWorkers += (att.workersPresent || 0);
      totalLabourCost += (att.labourCost || 0);
    }
  });

  const attendance_summary = {
    total_workers_present: totalWorkers,
    total_labour_cost: totalLabourCost,
    days_reported: dprs.length
  };

  const completed_work = dprs.map(d => d.work_completed).filter(Boolean).join("\n\n");
  const delay_summary = dprs.map(d => d.reasons_for_delay).filter(Boolean).join("\n\n");
  const pending_work = dprs.length > 0 ? dprs[dprs.length - 1].tomorrow_plan : "";

  return prisma.weeklyReport.create({
    data: {
      company_id: companyId,
      project_id: data.project_id,
      site_id: data.site_id,
      generated_by: userId,
      week_start_date: startDate,
      week_end_date: endDate,
      completed_work,
      pending_work,
      delay_summary,
      attendance_summary,
      status: "GENERATED",
      site_health: delay_summary.length > 10 ? "AT_RISK" : "ON_TRACK"
    }
  });
}

export async function getWeeklyReports(filters?: { project_id?: string; site_id?: string; company_id?: string }) {
  const where: any = { deleted_at: null };
  if (filters?.site_id) where.site_id = filters.site_id;
  if (filters?.project_id) where.project_id = filters.project_id;
  if (filters?.company_id) where.company_id = filters.company_id;

  return prisma.weeklyReport.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
      site: { select: { id: true, name: true } },
      generator: { select: { id: true, name: true } }
    },
    orderBy: { week_start_date: "desc" }
  });
}
