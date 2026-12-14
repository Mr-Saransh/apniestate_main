import { prisma } from "@/lib/prisma";

export async function getCompanySettingJson<T>(companyId: string, key: string, fallback: T): Promise<T> {
  const row = await prisma.companySetting.findUnique({
    where: { company_id_key: { company_id: companyId, key } },
  });
  if (!row?.value) return fallback;
  try {
    return typeof row.value === "string" ? (JSON.parse(row.value) as T) : (row.value as T);
  } catch {
    return fallback;
  }
}

export async function setCompanySettingJson(
  companyId: string,
  key: string,
  value: unknown,
  description?: string
) {
  const serialized = JSON.stringify(value);
  return prisma.companySetting.upsert({
    where: { company_id_key: { company_id: companyId, key } },
    update: { value: serialized, ...(description ? { description } : {}) },
    create: {
      company_id: companyId,
      key,
      value: serialized,
      description: description || null,
    },
  });
}
