import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { logoutUser } from "@/modules/auth/auth.service";
import { ok } from "@/lib/response";
import { serializeRefreshCookie } from "@/modules/auth/cookie.util";

export const POST = withAuth(async (req: NextRequest, user) => {
  const body = await req.json().catch(() => null);
  const allDevices = Boolean(body?.all_devices);
  // Revoke only the active device session (user.sid) by default so logging out
  // on one browser does not unexpectedly log out Android/iOS PWAs on other devices.
  await logoutUser(user.sub, allDevices ? undefined : user.sid);

  const clearCookie = serializeRefreshCookie(req, "", true);

  const response = ok(null, "Logged out successfully");
  response.headers.set("Set-Cookie", clearCookie);
  return response;
});
