import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/middleware/auth.middleware";
import cloudinary, { configureCloudinary } from "@/lib/cloudinary";

export const POST = withAuth(async (req: NextRequest, user) => {
  try {
    configureCloudinary();
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024 || !/^(image\/(png|jpeg|webp|gif)|application\/(pdf|msword|vnd\.[\w.-]+)|text\/plain)$/.test(file.type)) {
      return NextResponse.json({ success: false, error: "Invalid upload" }, { status: 400 });
    }
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    let secureUrl: string | null = null;

    // 1. Try Cloudinary if credentials exist
    {
      try {
        const cloudRes: any = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder: "apniestate/" + user.company_id + "/documents",
              resource_type: "auto",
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

        if (cloudRes?.secure_url) {
          secureUrl = cloudRes.secure_url;
        }
      } catch (cloudErr) {
        console.warn("Cloudinary upload with auto resource_type failed, attempting raw:", cloudErr);
        try {
          const rawRes: any = await new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
              {
                folder: "apniestate/" + user.company_id + "/documents",
                resource_type: "raw",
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

          if (rawRes?.secure_url) {
            secureUrl = rawRes.secure_url;
          }
        } catch (rawErr) {
          console.warn("Cloudinary upload failed completely:", rawErr);
        }
      }
    }

    if (!secureUrl) throw new Error("Upload unavailable");
    return NextResponse.json({
      success: true,
      data: {
        file_url: secureUrl,
        file_name: file.name,
        file_size: file.size,
        mime_type: file.type || "application/octet-stream",
      },
    });
  } catch (err: any) {
    console.error("Document upload route error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to process document upload" },
      { status: 500 }
    );
  }
});
