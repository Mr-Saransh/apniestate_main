import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import cloudinary, { configureCloudinary } from "@/lib/cloudinary";

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    configureCloudinary();
    const formData = await req.formData();
    const file = formData.get("file") as File;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024 || !/^(image\/(png|jpeg|webp|gif)|application\/(pdf|msword|vnd\.[\w.-]+)|text\/plain)$/.test(file.type)) {
      return NextResponse.json({ success: false, error: "Invalid upload" }, { status: 400 });
    }
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const result = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { folder: "apniestate/" + user.company_id + "/dpr" },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(buffer);
    });

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    console.error("Cloudinary upload error:", error);
    return NextResponse.json({ error: "Failed to upload image" }, { status: 500 });
  }
});
