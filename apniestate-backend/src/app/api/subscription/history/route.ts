import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";

export const GET = withAuth(async (req, user) => {
  const cursor = new URL(req.url).searchParams.get("cursor");
  if (!user.company_id) return ok([]);
  return ok(await prisma.subscription.findMany({
    where: { company_id: user.company_id }, orderBy: [{created_at:"desc"},{id:"desc"}],
    ...(cursor ? {cursor:{id:cursor},skip:1} : {}),take:20,
    select:{id:true,plan:true,duration_months:true,status:true,type:true,price:true,currency:true,start_date:true,end_date:true},
  }));
});
