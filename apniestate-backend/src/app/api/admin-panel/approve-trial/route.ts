import {withAdminAuth} from "@/middleware/admin.middleware";
import {approveTrial} from "@/modules/subscription/subscription.service";
import {ActionError} from "@/modules/subscription/platform.service";
import {ok,badRequest,serverError} from "@/lib/response";
import {z} from "zod";

export const POST=withAdminAuth(async(req,admin)=>{
  const body=z.object({user_id:z.string().min(1),reason:z.string().trim().min(3).max(400)}).safeParse(await req.json().catch(()=>null));
  if(!body.success)return badRequest("Builder and reason are required.");
  try{return ok(await approveTrial(body.data.user_id,admin.username,body.data.reason));}
  catch(e){return e instanceof ActionError?badRequest(e.message):serverError();}
});
