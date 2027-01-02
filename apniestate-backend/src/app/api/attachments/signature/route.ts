import { allowedParent } from "@/modules/documents/access";
import { forbidden, ok, badRequest, serverError } from "@/lib/response";
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { getCloudinarySignature } from "@/lib/cloudinary";

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    const body = await req.json().catch(() => ({}));
    const { folder } = body;

    if (!folder) {
      return badRequest("Folder is required");
    }

    const match = typeof folder === "string" && /^ApniEstate\/([A-Za-z_]+)\/([a-zA-Z0-9_-]+)$/.exec(folder);
    const normalizedEntity = match ? match[1].toUpperCase() : "";
    if (!match || !await allowedParent(normalizedEntity, match[2], user)) {
      return forbidden();
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) {
      return badRequest("Cloud storage is not configured.");
    }

    const signatureData = getCloudinarySignature(
      `ApniEstate/${user.company_id || "shared"}/${normalizedEntity}/${match[2]}`
    );

    return ok({
      signature: signatureData.signature,
      timestamp: signatureData.timestamp,
      folder: signatureData.folder,
      cloudName,
      apiKey,
    });
  } catch (err: any) {
    console.error("Attachment signature error:", err);
    return serverError(err?.message || "Failed to prepare attachment upload");
  }
});
