import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import cloudinary, { configureCloudinary, isAllowedUpload, isImageUpload } from "@/lib/cloudinary";

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    configureCloudinary();
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    if (!isAllowedUpload(file.name, file.type, 20 * 1024 * 1024, file.size)) {
      return NextResponse.json(
        { success: false, error: "Unsupported file type or file size exceeds 20 MB." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const folder = `apniestate/${user.company_id || "shared"}/documents`;
    const isImage = isImageUpload(file.name, file.type);

    const uploadWithType = (resourceType: "image" | "raw" | "auto") =>
      new Promise<any>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder,
            resource_type: resourceType,
            use_filename: true,
            unique_filename: true,
          },
          (err, res) => {
            if (err) reject(err);
            else resolve(res);
          }
        );
        uploadStream.end(buffer);
      });

    let cloudRes: any = null;
    try {
      cloudRes = await uploadWithType(isImage ? "image" : "raw");
    } catch (primaryErr) {
      console.warn("Primary document Cloudinary upload failed, trying auto fallback:", primaryErr);
      cloudRes = await uploadWithType("auto");
    }

    if (!cloudRes?.secure_url) throw new Error("Upload unavailable");

    return NextResponse.json({
      success: true,
      data: {
        file_url: cloudRes.secure_url,
        file_name: file.name,
        file_size: cloudRes.bytes ?? file.size,
        mime_type: file.type || "application/octet-stream",
        public_id: cloudRes.public_id,
        resource_type: cloudRes.resource_type,
      },
    });
  } catch (err: any) {
    console.error("Document upload route error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to process document upload" },
      { status: 500 }
    );
  }
});
