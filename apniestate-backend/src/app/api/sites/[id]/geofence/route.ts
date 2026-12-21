import {withAuth} from "@/middleware/auth.middleware";
import {fence} from "@/lib/location";
import {prisma} from "@/lib/prisma";
import {ok,badRequest,forbidden} from "@/lib/response";

export const PATCH=withAuth(async(req,user,ctx)=>{
  if(!["ADMIN","BUILDER"].includes(user.role)) return forbidden();
  const data=fence.safeParse(await req.json().catch(()=>null));
  if(!data.success) return badRequest("Enter valid coordinates and a radius from 1 to 50,000 metres.");
  return ok(await prisma.site.update({where:{id:(await ctx.params).id},data:data.data}));
});
