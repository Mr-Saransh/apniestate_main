import { secret } from "@/lib/jwt";
import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";
import { unauthorized, serverError } from "@/lib/response";


interface AdminPayload {
  sub: string;
  role: string;
  username: string;
}

type AdminRouteHandler = (req: NextRequest, admin: AdminPayload, context?: any) => Promise<Response>;

export function withAdminAuth(handler: AdminRouteHandler) {
  return async (req: NextRequest, context?: any): Promise<Response> => {
    const authHeader = req.headers.get("authorization");
    const token = /^Bearer (\S+)$/.exec(authHeader || "")?.[1];
    if (!token) return unauthorized("Unauthorized: missing admin token");

    let payload:AdminPayload;
    try {
      const adminUsername = process.env.ADMIN_PANEL_USERNAME?.trim();
      const adminPassword = process.env.ADMIN_PANEL_PASSWORD?.replace(/\r$/, "");
      payload = jwt.verify(token, secret("ADMIN_JWT_SECRET"), { algorithms: ["HS256"] }) as AdminPayload;
      if (
        !adminPassword ||
        !adminUsername ||
        payload.sub !== "admin_panel" ||
        payload.username !== adminUsername ||
        payload.role !== "SUPER_ADMIN"
      ) {
        return unauthorized("Unauthorized: invalid admin session");
      }
    } catch { return unauthorized("Unauthorized: invalid or expired admin token"); }
    try {
      const response=await handler(req, payload, context);
      response.headers.set("Cache-Control","private, no-store");
      return response;
    } catch {
      return serverError();
    }
  };
}
