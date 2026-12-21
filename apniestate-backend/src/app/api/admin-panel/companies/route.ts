import {withAdminAuth} from "@/middleware/admin.middleware";
import {companies} from "@/modules/subscription/platform.service";
import {ok} from "@/lib/response";

export const GET=withAdminAuth(async req=>{
  const params=req.nextUrl.searchParams;
  return ok(await companies((params.get("q")||"").trim().slice(0,150),
    Math.max(0,Math.min(100000,Number.parseInt(params.get("page")||"0",10)||0))));
});
