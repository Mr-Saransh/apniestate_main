import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { allowedParent } from "@/modules/documents/access";
import { fetchAssetUpstream, getFileExtension } from "@/lib/cloudinary";
import { forbidden, notFound, serverError } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withAuth(async (req: NextRequest, user, context?: Ctx) => {
  try {
    const { id } = await context!.params;
    const attachment = await prisma.attachment.findUnique({
      where: { id, deleted_at: null },
    });
    if (!attachment) return notFound("Attachment");

    if (!await allowedParent(attachment.entity_type, attachment.entity_id, user)) {
      return forbidden();
    }

    const forceDownload = new URL(req.url).searchParams.get("download") === "1";
    const upstream = await fetchAssetUpstream(attachment.secure_url, attachment.cloudinary_public_id);
    if (!upstream.ok) {
      return serverError("Unable to retrieve attachment file");
    }

    const bytes = await upstream.arrayBuffer();
    const safeName = (attachment.original_name || attachment.file_name || "attachment").replace(/[\r\n"]/g, "_");
    const ext = getFileExtension(safeName);
    const mime =
      attachment.mime_type && attachment.mime_type !== "application/octet-stream"
        ? attachment.mime_type
        : ext === "pdf"
        ? "application/pdf"
        : upstream.headers.get("content-type") || "application/octet-stream";
    const isUnsafeInline = /html|javascript|svg/i.test(mime);
    const disposition = forceDownload || isUnsafeInline ? "attachment" : "inline";

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: any) {
    console.error("Attachment file proxy error:", err);
    return serverError(err?.message || "Failed to stream attachment");
  }
});
