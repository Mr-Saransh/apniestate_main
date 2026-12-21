import {withAuth} from "@/middleware/auth.middleware";
import {prisma} from "@/lib/prisma";
import {ok,forbidden,badRequest} from "@/lib/response";
import {retentionDays} from "@/storage/evidence";

export const GET=withAuth(async(req,user)=>{
  const site_id=req.nextUrl.searchParams.get("site_id");
  const date=new Date(req.nextUrl.searchParams.get("date")||"");
  if(!Number.isFinite(+date)) return badRequest("Select a date");
  if(!site_id||!["ADMIN","BUILDER","SITE_SUPERVISOR"].includes(user.role)||
    !await prisma.site.count({where:{id:site_id}})) return forbidden();
  const items=await prisma.labourEvidence.findMany({where:{site_id,date},take:2,orderBy:{captured_at:"asc"},
    select:{id:true,supervisor_id:true,kind:true,result:true,review:true,captured_at:true,received_at:true,
      latitude:true,longitude:true,distance_m:true,accuracy:true,reason:true,expires_at:true}});
  return ok({days:retentionDays(),items});
});
