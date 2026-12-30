import {withAuth} from "@/middleware/auth.middleware";
import {prisma} from "@/lib/prisma";
import {ok,forbidden,badRequest} from "@/lib/response";
import {retentionDays} from "@/storage/evidence";
import {assertProjectAccess} from "@/modules/finance/expense-auth";

export const GET=withAuth(async(req,user)=>{
  if(!["ADMIN","BUILDER","SITE_SUPERVISOR"].includes(user.role)) return forbidden();

  const site_id=req.nextUrl.searchParams.get("site_id")||undefined;
  const project_id=req.nextUrl.searchParams.get("project_id")||undefined;
  const rawDate=req.nextUrl.searchParams.get("date");

  let parsedDate: Date | undefined;
  if(rawDate){
    const d=new Date(rawDate);
    if(!Number.isFinite(+d)) return badRequest("Invalid date");
    parsedDate=d;
  }

  if(!project_id&&(!site_id||!parsedDate)){
    return badRequest("Provide site_id and date, or project_id");
  }

  if(project_id){
    const access=await assertProjectAccess(user,project_id);
    if(!access.ok) return forbidden();
  }

  if(site_id){
    const siteRow=await prisma.site.findFirst({
      where:{id:site_id,...(project_id?{project_id}:{}),company_id:user.company_id||undefined},
      select:{project_id:true},
    });
    if(!siteRow) return forbidden();
    if(!project_id){
      const access=await assertProjectAccess(user,siteRow.project_id);
      if(!access.ok) return forbidden();
    }
  }

  const where: any = {
    company_id: user.company_id || undefined,
    purged_at: null,
    expires_at: { gt: new Date() },
  };
  if(project_id) where.project_id = project_id;
  if(site_id) where.site_id = site_id;
  if(parsedDate) where.date = parsedDate;

  const rawItems=await prisma.labourEvidence.findMany({
    where,
    take: site_id && parsedDate ? 4 : 40,
    orderBy: [{date:"desc"},{captured_at:"asc"}],
    select:{
      id:true,
      project_id:true,
      site_id:true,
      date:true,
      supervisor_id:true,
      kind:true,
      result:true,
      review:true,
      captured_at:true,
      received_at:true,
      latitude:true,
      longitude:true,
      distance_m:true,
      accuracy:true,
      reason:true,
      expires_at:true,
    },
  });

  // Attach site name and day headcount summary cleanly for Admin structured gallery
  const siteIds = Array.from(new Set(rawItems.map((i) => i.site_id)));
  const dates = Array.from(new Set(rawItems.map((i) => i.date.toISOString().slice(0, 10)))).map((d) => new Date(d));
  const countsMap = new Map<string, { present: number; halfDay: number; otHours: number }>();
  const siteNameMap = new Map<string, string>();

  if (rawItems.length > 0 && siteIds.length > 0 && dates.length > 0) {
    const [logs, siteRows] = await Promise.all([
      prisma.labourLog.findMany({
        where: { site_id: { in: siteIds }, date: { in: dates } },
        select: { site_id: true, date: true, present_count: true, half_day_count: true, ot_hours: true },
      }),
      prisma.site.findMany({
        where: { id: { in: siteIds } },
        select: { id: true, name: true },
      }),
    ]);
    for (const s of siteRows) {
      siteNameMap.set(s.id, s.name);
    }
    for (const l of logs) {
      const key = `${l.site_id}_${l.date.toISOString().slice(0, 10)}`;
      const cur = countsMap.get(key) || { present: 0, halfDay: 0, otHours: 0 };
      cur.present += Number(l.present_count) || 0;
      cur.halfDay += Number(l.half_day_count) || 0;
      cur.otHours += Number(l.ot_hours) || 0;
      countsMap.set(key, cur);
    }
  }

  const items = rawItems.map((item) => {
    const dateKey = item.date.toISOString().slice(0, 10);
    const counts = countsMap.get(`${item.site_id}_${dateKey}`) || null;
    const siteName = siteNameMap.get(item.site_id) || "Site";
    return {
      ...item,
      date_key: dateKey,
      site_name: siteName,
      site: { id: item.site_id, name: siteName },
      workers_summary: counts,
    };
  });

  return ok({days:retentionDays(),items});
});
