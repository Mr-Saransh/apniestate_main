import { allowAttempt } from "@/modules/auth/token.util";
import { secret } from "@/lib/jwt";
import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";
import { ok, unauthorized, badRequest } from "@/lib/response";


export async function POST(req: NextRequest) {
  let body;
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid request body");
  }

  const { username, password } = body;

  if (!username || !password) {
    return badRequest("Username and password are required");
  }

  const { ADMIN_PANEL_USERNAME: ADMIN_USERNAME, ADMIN_PANEL_PASSWORD: ADMIN_PASSWORD } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || typeof username !== "string" || typeof password !== "string" ||
      !await allowAttempt("admin", "panel", 12)) return unauthorized();
  if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
    return unauthorized();
  }

  const token = jwt.sign(
    { sub: "admin_panel", role: "SUPER_ADMIN", username },
    secret("ADMIN_JWT_SECRET"),
    { expiresIn: "1h" }
  );

  return ok({ token, username }, "Admin login successful");
}
