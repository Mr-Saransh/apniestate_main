import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import cloudinary, { configureCloudinary, isAllowedUpload, isImageUpload } from "@/lib/cloudinary";

export const maxDuration = 60;

function sanitizePublicIdSegment(rawName: string): string {
  const base = String(rawName || "file")
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${base || "upload"}_${Date.now()}_${rand}`;
}

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    configureCloudinary();
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const scopeRaw = String(formData.get("scope") || "dpr").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase() || "dpr";
    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    if (!isAllowedUpload(file.name, file.type, 20 * 1024 * 1024, file.size)) {
      return NextResponse.json(
        { success: false, error: "Unsupported file format or size exceeds 20 MB." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const folder = `apniestate/${user.company_id || "shared"}/${scopeRaw}`;
    const isImage = isImageUpload(file.name, file.type);
    const safePublicId = sanitizePublicIdSegment(file.name);

    const uploadWithType = (resourceType: "image" | "raw" | "auto") =>
      new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder,
            public_id: safePublicId,
            resource_type: resourceType,
            unique_filename: true,
            overwrite: false,
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        uploadStream.end(buffer);
      });

    let result: any;
    try {
      result = await uploadWithType(isImage ? "image" : "raw");
    } catch (primaryErr) {
      result = await uploadWithType("auto").catch(() => {
        throw primaryErr;
      });
    }

    return NextResponse.json({
      success: true,
      result,
      data: {
        secure_url: result?.secure_url,
        file_url: result?.secure_url,
        public_id: result?.public_id,
        resource_type: result?.resource_type,
        file_name: file.name,
        file_size: result?.bytes ?? file.size,
        mime_type: file.type || (isImage ? "image/jpeg" : "application/octet-stream"),
      },
    });
  } catch (error: any) {
    console.error("Cloudinary upload error:", error);
    const status =
      typeof error?.http_code === "number" && error.http_code >= 400 && error.http_code < 500
        ? 400
        : 500;
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to upload file" },
      { status }
    );
  }
});
