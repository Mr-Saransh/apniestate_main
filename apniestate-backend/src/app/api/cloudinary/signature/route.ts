import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getCloudinarySignature } from "@/lib/cloudinary";
import { ok, badRequest, serverError } from "@/lib/response";

const ALLOWED_SCOPES = new Set([
  "dpr",
  "documents",
  "milestones",
  "receipts",
  "reports",
  "branding",
  "quotations",
  "materials",
  "general",
]);

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    const body = await req.json().catch(() => ({}));
    const rawScope = String(body?.scope || "general")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "");
    const scope = ALLOWED_SCOPES.has(rawScope) ? rawScope : "general";

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) {
      return badRequest("Cloud storage is not configured.");
    }

    const folder = `apniestate/${user.company_id || "shared"}/${scope}`;
    const sig = getCloudinarySignature(folder);

    return ok({
      signature: sig.signature,
      timestamp: sig.timestamp,
      folder: sig.folder,
      cloudName,
      apiKey,
    });
  } catch (err: any) {
    console.error("Cloudinary signature error:", err);
    return serverError(err?.message || "Failed to generate upload signature");
  }
});
