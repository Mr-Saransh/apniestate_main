import jwt from "jsonwebtoken";
import { randomUUID, createHmac } from "node:crypto";
import type { JWTPayload } from "@/types";

export function secret(key: "JWT_SECRET" | "JWT_REFRESH_SECRET" | "ADMIN_JWT_SECRET"): string {
  const value = process.env[key];
  if (key === "ADMIN_JWT_SECRET" && !value && process.env.ADMIN_PANEL_PASSWORD && process.env.ADMIN_PANEL_USERNAME) {
    // Existing installations can keep their secrets. The panel has an independent
    // signing domain and changing the panel password invalidates its tokens.
    return createHmac("sha256", secret("JWT_SECRET")).update("apniestate/panel/v1\0")
      .update(process.env.ADMIN_PANEL_PASSWORD).digest("hex");
  }
  if (!value || Buffer.byteLength(value) < 32 ||
    [process.env.JWT_SECRET, process.env.JWT_REFRESH_SECRET, process.env.ADMIN_JWT_SECRET]
      .filter(v => v === value).length !== 1) throw new Error("Invalid signing configuration");
  return value;
}

export function signAccessToken(payload: Omit<JWTPayload, "iat" | "exp">) {
  if (!payload.sid) throw new Error("Missing session");
  return jwt.sign({ ...payload, kind: "access" }, secret("JWT_SECRET"), {
    algorithm: "HS256", expiresIn: process.env.JWT_EXPIRES_IN || "15m", jwtid: randomUUID(),
  } as jwt.SignOptions);
}

export function signRefreshToken(sub: string, sid: string) {
  return jwt.sign({ sub, sid, kind: "refresh" }, secret("JWT_REFRESH_SECRET"), {
    algorithm: "HS256", expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "30d", jwtid: randomUUID(),
  } as jwt.SignOptions);
}

function verify(token: string, kind: "access" | "refresh") {
  try {
    const key = secret(kind === "access" ? "JWT_SECRET" : "JWT_REFRESH_SECRET");
    const data = jwt.verify(token, key, { algorithms: ["HS256"] });
    if (typeof data !== "string" && data.kind === kind && data.exp && data.sub && data.sid) return data;
  } catch { /* Invalid or expired token */ }
  return null;
}

export const verifyAccessToken = (token: string) => verify(token, "access") as JWTPayload | null;
export const verifyRefreshToken = (token: string) => verify(token, "refresh");
