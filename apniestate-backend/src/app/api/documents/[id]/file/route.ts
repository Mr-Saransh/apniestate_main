import { NextRequest } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import { prisma } from "@/lib/prisma";
import { fetchAssetUpstream, getFileExtension } from "@/lib/cloudinary";
import { notFound, serverError } from "@/lib/response";

type Ctx = { params: Promise<{ id: string }> };

function guessMimeFromName(name: string): string {
  const ext = getFileExtension(name);
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "csv") return "text/csv; charset=utf-8";
  if (ext === "txt") return "text/plain; charset=utf-8";
  if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (ext === "zip") return "application/zip";
  return "application/octet-stream";
}

export const GET = withAuth(async (req: NextRequest, user, context?: Ctx) => {
  try {
    const { id } = await context!.params;
    const doc = await prisma.document.findFirst({
      where: { id, company_id: user.company_id || undefined },
    });
    if (!doc || !doc.file_url) return notFound("Document");

    const urlObj = new URL(req.url);
    const forceDownload = urlObj.searchParams.get("download") === "1";

    const upstream = await fetchAssetUpstream(doc.file_url);
    if (!upstream.ok) {
      return serverError("Unable to retrieve stored document");
    }

    const bytes = await upstream.arrayBuffer();
    const upstreamMime = upstream.headers.get("content-type");
    const ext = getFileExtension(doc.file_url) || getFileExtension(doc.name);
    const safeFileName = (doc.name.includes(".") || !ext ? doc.name : `${doc.name}.${ext}`).replace(/[\r\n"]/g, "_");

    const rawMime =
      upstreamMime && upstreamMime !== "application/octet-stream"
        ? upstreamMime
        : guessMimeFromName(safeFileName);
    const isUnsafeInline = /html|javascript|svg/i.test(rawMime);
    const disposition = forceDownload || isUnsafeInline ? "attachment" : "inline";

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": rawMime,
        "Content-Disposition": `${disposition}; filename="${safeFileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: any) {
    console.error("Document file proxy error:", err);
    return serverError(err?.message || "Failed to stream document");
  }
});
