import { prisma } from "@/lib/prisma";
import { TtlMemoryCache } from "@/lib/memory-cache";

const folderAccessCache = new TtlMemoryCache<string[]>(2000);
export const crmAnalyticsCache = new TtlMemoryCache<any>(1000);

export function invalidateFolderAccessCache(companyId?: string, userId?: string) {
  if (companyId && userId) {
    folderAccessCache.delete(`${companyId}:${userId}`);
    crmAnalyticsCache.deletePrefix(`${companyId}_`);
  } else if (companyId) {
    folderAccessCache.deletePrefix(`${companyId}:`);
    crmAnalyticsCache.deletePrefix(`${companyId}_`);
  } else {
    folderAccessCache.clear();
    crmAnalyticsCache.clear();
  }
}

/**
 * Returns folder IDs explicitly permitted for a telecaller inside a company (15s TTL cache).
 */
export async function getTelecallerPermittedFolderIds(
  userId: string,
  companyId: string
): Promise<string[]> {
  return folderAccessCache.getOrFetch(`${companyId}:${userId}`, 15_000, async () => {
    const rows = await prisma.crmLeadFolderAccess.findMany({
      where: { company_id: companyId, user_id: userId },
      select: { folder_id: true },
    });
    return rows.map((r) => r.folder_id);
  });
}

/**
 * Builds Prisma lead filter scoping a Telecaller strictly to:
 *  - Leads in folders where they were granted permission (assigned to them, created by them, or unassigned in that folder)
 *  - Unfiled leads (folder_id = null) assigned to or created by them
 */
export function buildTelecallerLeadScope(userId: string, permittedFolderIds: string[]) {
  const scopes: any[] = [
    {
      folder_id: null,
      OR: [{ assigned_to: userId }, { created_by: userId }],
    },
  ];

  if (permittedFolderIds.length > 0) {
    scopes.unshift({
      folder_id: { in: permittedFolderIds },
      OR: [{ assigned_to: userId }, { created_by: userId }, { assigned_to: null }],
    });
  }

  return scopes.length === 1 ? scopes[0] : { OR: scopes };
}

export function canTelecallerAccessLead(
  userId: string,
  permittedFolderIds: string[],
  lead: { folder_id: string | null; assigned_to: string | null; created_by: string }
): boolean {
  if (lead.folder_id) {
    if (!permittedFolderIds.includes(lead.folder_id)) {
      return false;
    }
    return (
      lead.assigned_to === userId ||
      lead.created_by === userId ||
      lead.assigned_to === null
    );
  }
  return lead.assigned_to === userId || lead.created_by === userId;
}
