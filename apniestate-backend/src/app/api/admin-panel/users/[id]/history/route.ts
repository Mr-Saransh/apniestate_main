import { withAdminAuth } from "@/middleware/admin.middleware";
import { prisma } from "@/lib/prisma";
import { ok, badRequest, serverError } from "@/lib/response";

export const GET = withAdminAuth(async (req, _admin, ctx) => {
  const userId = (await ctx.params).id;
  if (!userId) return badRequest("User ID is required.");

  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { company_id: true } });
    const companyId = req.nextUrl.searchParams.get("company_id") || user?.company_id || null;
    const actions = await prisma.platformAction.findMany({
      where: {
        OR: [
          { user_id: userId },
          ...(companyId ? [{ company_id: companyId }] : []),
        ],
      },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: 50,
    });
    return ok({ items: actions });
  } catch (error) {
    console.error("Admin user history error:", error);
    return serverError("Unable to load audit history.");
  }
});
