import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { CreateMilestoneSchema, UpdateMilestoneSchema } from "./milestones.schema";
import { calculateScheduleStatus } from "@/lib/schedule";

export async function getMilestones(projectId?: string, allowedProjectIds?: string[]) {
  const where: any = {};
  if (projectId) {
    where.project_id = projectId;
  } else if (allowedProjectIds) {
    where.project_id = { in: allowedProjectIds };
  }

  const milestones = await prisma.milestone.findMany({
    where,
    include: {
      project: { select: { id: true, name: true } },
    },
    orderBy: { target_date: "asc" },
  });

  const msIds = milestones.map((m) => m.id);
  const attachments =
    msIds.length > 0
      ? await prisma.attachment.findMany({
          where: {
            entity_type: "MILESTONE",
            entity_id: { in: msIds },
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
        })
      : [];

  const attMap = new Map<string, typeof attachments>();
  for (const att of attachments) {
    const list = attMap.get(att.entity_id) || [];
    list.push(att);
    attMap.set(att.entity_id, list);
  }

  return milestones.map(m => {
    const schedule = calculateScheduleStatus({
      status: m.status,
      planned_start_date: m.planned_start_date,
      planned_end_date: m.planned_end_date || m.target_date,
      target_date: m.target_date,
      actual_start_date: m.actual_start_date,
      actual_end_date: m.actual_end_date || m.actual_date,
      actual_date: m.actual_date,
      progress_percentage: m.progress_percentage
    });

    return {
      ...m,
      attachments: attMap.get(m.id) || [],
      planned_start_date: m.planned_start_date,
      planned_end_date: m.planned_end_date || m.target_date,
      actual_start_date: m.actual_start_date,
      actual_end_date: m.actual_end_date || m.actual_date,
      schedule_status: schedule.scheduleStatus,
      scheduleStatus: schedule.scheduleStatus,
      days_variance: schedule.daysVariance,
      daysVariance: schedule.daysVariance,
    };
  });
}

export async function getMilestoneById(id: string) {
  const m = await prisma.milestone.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  if (!m) return null;

  const attachments = await prisma.attachment.findMany({
    where: {
      entity_type: "MILESTONE",
      entity_id: m.id,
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

  const schedule = calculateScheduleStatus({
    status: m.status,
    planned_start_date: m.planned_start_date,
    planned_end_date: m.planned_end_date || m.target_date,
    target_date: m.target_date,
    actual_start_date: m.actual_start_date,
    actual_end_date: m.actual_end_date || m.actual_date,
    actual_date: m.actual_date,
    progress_percentage: m.progress_percentage
  });

  return {
    ...m,
    attachments,
    planned_start_date: m.planned_start_date,
    planned_end_date: m.planned_end_date || m.target_date,
    actual_start_date: m.actual_start_date,
    actual_end_date: m.actual_end_date || m.actual_date,
    schedule_status: schedule.scheduleStatus,
    scheduleStatus: schedule.scheduleStatus,
    days_variance: schedule.daysVariance,
    daysVariance: schedule.daysVariance,
  };
}

function parseOptionalDate(val: unknown): Date | null {
  if (!val || typeof val !== "string" || !val.trim()) return null;
  const d = new Date(val.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createMilestone(data: z.infer<typeof CreateMilestoneSchema>) {
  const rawPlannedEnd = data.planned_end_date || data.plannedEndDate || data.target_date;
  const rawPlannedStart = data.planned_start_date || data.plannedStartDate;
  const rawActualStart = data.actual_start_date || data.actualStartDate;
  const rawActualEnd = data.actual_end_date || data.actualEndDate;

  const plannedEndDate = parseOptionalDate(rawPlannedEnd) || new Date();
  const plannedStartDate = parseOptionalDate(rawPlannedStart);

  let actualStartDate: Date | null = parseOptionalDate(rawActualStart);
  let actualEndDate: Date | null = parseOptionalDate(rawActualEnd);

  const totalArea = Number(data.total_area) || 0;
  const completedArea = Number(data.completed_area) || 0;
  const areaUnit = data.area_unit?.trim() || 'sq m';

  let calculatedProgress = data.progress_percentage ?? 0;
  if (totalArea > 0) {
    calculatedProgress = Math.min(100, Math.round((completedArea / totalArea) * 100));
  } else if (data.status === 'COMPLETED') {
    calculatedProgress = 100;
  }

  const status = calculatedProgress >= 100
    ? 'COMPLETED'
    : calculatedProgress > 0
    ? 'IN_PROGRESS'
    : (data.status || 'PENDING');

  if (status === 'IN_PROGRESS' && !actualStartDate) {
    actualStartDate = new Date();
  } else if (status === 'COMPLETED') {
    if (!actualStartDate) actualStartDate = new Date();
    if (!actualEndDate) actualEndDate = new Date();
  }

  const milestone = await prisma.milestone.create({
    data: {
      project_id: data.project_id,
      name: data.name,
      description: data.description || null,
      target_date: plannedEndDate,
      planned_start_date: plannedStartDate,
      planned_end_date: plannedEndDate,
      actual_start_date: actualStartDate,
      actual_end_date: actualEndDate,
      actual_date: actualEndDate,
      weight: data.weight || 1,
      progress_percentage: calculatedProgress,
      total_area: totalArea,
      completed_area: completedArea,
      area_unit: areaUnit,
      status,
      work_details: data.work_details?.trim() || null,
      pending_reason: data.pending_reason?.trim() || null,
      problem_statement: data.problem_statement?.trim() || null,
    },
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  if (milestone.project_id) {
    await recalculateProjectProgress(milestone.project_id);
  }

  const schedule = calculateScheduleStatus({
    status: milestone.status,
    planned_start_date: milestone.planned_start_date,
    planned_end_date: milestone.planned_end_date,
    actual_start_date: milestone.actual_start_date,
    actual_end_date: milestone.actual_end_date,
    progress_percentage: milestone.progress_percentage
  });

  return {
    ...milestone,
    schedule_status: schedule.scheduleStatus,
    scheduleStatus: schedule.scheduleStatus,
    days_variance: schedule.daysVariance,
  };
}

export async function updateMilestone(id: string, data: z.infer<typeof UpdateMilestoneSchema>) {
  const existing = await prisma.milestone.findUnique({ where: { id } });
  if (!existing) throw new Error("Milestone not found");

  const updateData: any = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.weight !== undefined) updateData.weight = data.weight;
  if (data.progress_percentage !== undefined) updateData.progress_percentage = data.progress_percentage;
  if (data.work_details !== undefined) {
    updateData.work_details = data.work_details ? data.work_details.trim() : null;
  }
  if (data.pending_reason !== undefined) {
    updateData.pending_reason = data.pending_reason ? data.pending_reason.trim() : null;
  }
  if (data.problem_statement !== undefined) {
    updateData.problem_statement = data.problem_statement ? data.problem_statement.trim() : null;
  }
  if (
    data.work_details !== undefined ||
    data.pending_reason !== undefined ||
    data.problem_statement !== undefined ||
    data.status !== undefined
  ) {
    updateData.supervisor_submitted_at = new Date();
  }

  if (data.total_area !== undefined) updateData.total_area = data.total_area !== null ? Number(data.total_area) : 0;
  if (data.completed_area !== undefined) updateData.completed_area = data.completed_area !== null ? Number(data.completed_area) : 0;
  if (data.area_unit !== undefined) updateData.area_unit = data.area_unit ? data.area_unit.trim() : 'sq m';

  // Area-based progress calculation (only recompute when area changes and not explicitly completed)
  const effectiveTotalArea = updateData.total_area !== undefined ? updateData.total_area : (existing.total_area || 0);
  const effectiveCompletedArea = updateData.completed_area !== undefined ? updateData.completed_area : (existing.completed_area || 0);

  if (
    effectiveTotalArea > 0 &&
    data.status !== 'COMPLETED' &&
    (data.completed_area !== undefined || data.total_area !== undefined)
  ) {
    const calcProgress = Math.min(100, Math.round((effectiveCompletedArea / effectiveTotalArea) * 100));
    updateData.progress_percentage = calcProgress;
    if (calcProgress >= 100) {
      updateData.status = 'COMPLETED';
    } else if (calcProgress > 0 && (!data.status || data.status === 'PENDING')) {
      updateData.status = 'IN_PROGRESS';
    }
  }

  // Planned dates update
  const rawPlannedEnd = data.planned_end_date ?? data.plannedEndDate ?? data.target_date;
  if (rawPlannedEnd !== undefined) {
    const parsed = parseOptionalDate(rawPlannedEnd);
    if (parsed) {
      updateData.planned_end_date = parsed;
      updateData.target_date = parsed;
    }
  }

  const rawPlannedStart = data.planned_start_date ?? data.plannedStartDate;
  if (rawPlannedStart !== undefined) {
    updateData.planned_start_date = parseOptionalDate(rawPlannedStart);
  }

  // Explicit actual dates if provided
  const rawActualStart = data.actual_start_date ?? data.actualStartDate;
  if (rawActualStart !== undefined) {
    updateData.actual_start_date = parseOptionalDate(rawActualStart);
  }

  const rawActualEnd = data.actual_end_date ?? data.actualEndDate;
  if (rawActualEnd !== undefined) {
    const parsed = parseOptionalDate(rawActualEnd);
    updateData.actual_end_date = parsed;
    updateData.actual_date = parsed;
  }

  // Status transitions
  if (data.status !== undefined && updateData.status === undefined) {
    updateData.status = data.status;

    // Rule: actualStartDate is recorded when work genuinely moves into IN_PROGRESS
    if (data.status === "IN_PROGRESS" && !existing.actual_start_date && !updateData.actual_start_date) {
      updateData.actual_start_date = new Date();
    }

    // Rule: actualEndDate is recorded when work becomes COMPLETED
    if (data.status === "COMPLETED") {
      if (!existing.actual_end_date && !updateData.actual_end_date) {
        const completedDate = new Date();
        updateData.actual_end_date = completedDate;
        updateData.actual_date = completedDate;
      }
      if (!existing.actual_start_date && !updateData.actual_start_date) {
        updateData.actual_start_date = existing.created_at || new Date();
      }
      if (updateData.progress_percentage === undefined && (existing.progress_percentage || 0) < 100) {
        updateData.progress_percentage = 100;
      }
    }
  }

  if (updateData.status === "COMPLETED" && !existing.actual_end_date && !updateData.actual_end_date) {
    const completedDate = new Date();
    updateData.actual_end_date = completedDate;
    updateData.actual_date = completedDate;
  }

  // Rule: Re-opening an activity must not silently destroy historical actual dates
  // If status moves back from COMPLETED to IN_PROGRESS or PENDING, preserve actual_start_date and actual_end_date

  const milestone = await prisma.milestone.update({
    where: { id },
    data: updateData,
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  if (milestone.project_id) {
    await recalculateProjectProgress(milestone.project_id);
  }

  const schedule = calculateScheduleStatus({
    status: milestone.status,
    planned_start_date: milestone.planned_start_date,
    planned_end_date: milestone.planned_end_date || milestone.target_date,
    actual_start_date: milestone.actual_start_date,
    actual_end_date: milestone.actual_end_date || milestone.actual_date,
    progress_percentage: milestone.progress_percentage
  });

  return {
    ...milestone,
    schedule_status: schedule.scheduleStatus,
    scheduleStatus: schedule.scheduleStatus,
    days_variance: schedule.daysVariance,
  };
}

export async function deleteMilestone(id: string) {
  const milestone = await prisma.milestone.delete({ where: { id } });
  if (milestone.project_id) {
    await recalculateProjectProgress(milestone.project_id);
  }
  return milestone;
}

async function recalculateProjectProgress(projectId: string) {
  const milestones = await prisma.milestone.findMany({
    where: { project_id: projectId },
  });

  if (milestones.length === 0) return;

  const totalWeight = milestones.reduce((sum, m) => sum + (m.weight || 1), 0);
  const completedWeight = milestones
    .filter(m => m.status === "COMPLETED")
    .reduce((sum, m) => sum + (m.weight || 1), 0);

  const progress = Math.round((completedWeight / totalWeight) * 100);

  await prisma.project.update({
    where: { id: projectId },
    data: { progress_percentage: progress },
  });
}
