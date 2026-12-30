import {withAuth} from "@/middleware/auth.middleware";
import {prisma} from "@/lib/prisma";
import {forbidden,notFound} from "@/lib/response";
import {privatePhotos} from "@/storage/evidence";

export const GET=withAuth(async(req,user,ctx)=>{
  if(!["ADMIN","BUILDER","SITE_SUPERVISOR"].includes(user.role)) return forbidden();
  const record=await prisma.labourEvidence.findFirst({
    where:{id:(await ctx.params).id,company_id:user.company_id||undefined,expires_at:{gt:new Date()},purged_at:null},
  });
  if(!record||!await prisma.site.count({where:{id:record.site_id,project_id:record.project_id}})) return notFound();
  const file=await prisma.attachment.findFirstOrThrow({where:{id:record.attachment_id,entity_type:"LABOUR_EVIDENCE",
    entity_id:record.id,deleted_at:null}});
  const bytes=await privatePhotos.read(file.secure_url);
  return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff",
    "Cache-Control":"private, no-store"}});
});
