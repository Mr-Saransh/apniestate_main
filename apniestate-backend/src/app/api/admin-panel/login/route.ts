import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { allowAttempt } from "@/modules/auth/token.util";
import { secret } from "@/lib/jwt";
import { ok, unauthorized, badRequest, serverError } from "@/lib/response";

function matchesSecret(input: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(input), digest(expected));
}

export async function POST(req: NextRequest) {
  let body: { username?: unknown; password?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid request body");
  }

  const { username, password } = body || {};

  if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
    return badRequest("Username and password are required");
  }

  const adminUsername = process.env.ADMIN_PANEL_USERNAME?.trim();
  const adminPassword = process.env.ADMIN_PANEL_PASSWORD?.replace(/\r$/, "");
  if (!adminUsername || !adminPassword) {
    return unauthorized();
  }

  try {
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "panel";

    if (!await allowAttempt("admin-panel", clientIp, 20)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "Too many admin login attempts. Please wait 15 minutes and try again.",
          },
        },
        { status: 429 }
      );
    }

    const userMatches = matchesSecret(username.trim().toLowerCase(), adminUsername.toLowerCase());
    const passwordMatches = matchesSecret(password, adminPassword);
    if (!userMatches || !passwordMatches) {
      return unauthorized();
    }

    const token = jwt.sign(
      { sub: "admin_panel", role: "SUPER_ADMIN", username: adminUsername },
      secret("ADMIN_JWT_SECRET"),
      { algorithm: "HS256", expiresIn: "1h" }
    );

    return ok({ token, username: adminUsername }, "Admin login successful");
  } catch (error: any) {
    console.error("[admin-panel/login] Error:", error?.code || error?.name || "UNKNOWN", error?.message);
    if (error?.message === "Invalid signing configuration") {
      return serverError(
        "Server JWT configuration error: ensure ADMIN_JWT_SECRET (if set), JWT_SECRET, and JWT_REFRESH_SECRET are distinct secrets of at least 32 characters."
      );
    }
    return serverError("Admin authentication service error. Please verify database and server configuration.");
  }
}
