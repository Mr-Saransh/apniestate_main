import {withAdminAuth} from "@/middleware/admin.middleware";
import {change,modify,ActionError} from "@/modules/subscription/platform.service";
import {prisma} from "@/lib/prisma";
import {ok,badRequest,serverError} from "@/lib/response";

export const GET=withAdminAuth(async(req,admin,ctx)=>{
  const company_id=(await ctx.params).id;
  const cursor=req.nextUrl.searchParams.get("cursor");
  const actions=await prisma.platformAction.findMany({where:{company_id},
    ...(cursor?{cursor:{id:cursor},skip:1}:{}),orderBy:[{created_at:"desc"},{id:"desc"}],take:26});
  return ok({items:actions.slice(0,25),more:actions.length>25});
});
export const POST=withAdminAuth(async(req,admin,ctx)=>{
  const input=change.safeParse(await req.json().catch(()=>null));
  if(!input.success)return badRequest("Enter a reason and valid trial settings.");
  try{return ok(await modify((await ctx.params).id,admin.username,input.data));}
  catch(e){return e instanceof ActionError?badRequest(e.message):serverError();}
});
