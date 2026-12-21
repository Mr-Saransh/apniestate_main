import { allowedParent, canEditFile } from "@/modules/documents/access";
import { forbidden } from "@/lib/response";
import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { ok, badRequest } from "@/lib/response";
import { getCloudinarySignature } from "@/lib/cloudinary";

export const POST = withAuth(async (req: NextRequest, user) => {
  const body = await req.json();
  const { folder } = body;

  if (!folder) {
    return badRequest("Folder is required");
  }

  const match = typeof folder === "string" && /^ApniEstate\/([A-Z_]+)\/([a-zA-Z0-9_-]+)$/.exec(folder);
  if (!match || !await allowedParent(match[1], match[2], user)) return forbidden();
  // Generate signature
  const signatureData = getCloudinarySignature("ApniEstate/" + user.company_id + "/" + match[1] + "/" + match[2]);

  return ok({
    signature: signatureData.signature,
    timestamp: signatureData.timestamp,
    folder: signatureData.folder,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY
  });
});
