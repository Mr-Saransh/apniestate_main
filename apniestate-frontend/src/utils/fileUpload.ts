import imageCompression from 'browser-image-compression';
import { apiClient } from '@/api/client';

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'ps1', 'vbs', 'vbe',
  'js', 'mjs', 'cjs', 'sh', 'bash', 'zsh', 'dll', 'so', 'dylib', 'app',
  'apk', 'ipa', 'jar', 'php', 'phtml', 'jsp', 'asp', 'aspx', 'html', 'htm',
]);

const IMAGE_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'avif',
]);

export function getFileExtension(name: string): string {
  const clean = String(name || '').split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXTENSIONS.has(getFileExtension(file.name));
}

export function inferMimeType(fileName: string, rawMime?: string): string {
  if (rawMime && rawMime !== 'application/octet-stream') return rawMime;
  const ext = getFileExtension(fileName);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'txt') return 'text/plain';
  if (ext === 'doc') return 'application/msword';
  if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === 'zip') return 'application/zip';
  return rawMime || 'application/octet-stream';
}

export async function prepareUploadFile(file: File): Promise<File> {
  const ext = getFileExtension(file.name);
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error(`File type ".${ext}" is not permitted for security reasons.`);
  }
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }

  const shouldCompressImage =
    isImageFile(file) &&
    ext !== 'gif' &&
    ext !== 'svg' &&
    file.size > 350 * 1024;

  if (!shouldCompressImage) {
    return file;
  }

  try {
    const forceJpeg = ext === 'heic' || ext === 'heif' || ext === 'bmp' || ext === 'tif' || ext === 'tiff';
    let compressed = await imageCompression(file, {
      maxSizeMB: 0.9,
      maxWidthOrHeight: 1920,
      useWebWorker: false,
      initialQuality: 0.85,
      ...(forceJpeg ? { fileType: 'image/jpeg' } : {}),
    });

    if (compressed.size > 1.2 * 1024 * 1024) {
      compressed = await imageCompression(compressed, {
        maxSizeMB: 0.65,
        maxWidthOrHeight: 1600,
        useWebWorker: false,
        initialQuality: 0.72,
        fileType: 'image/jpeg',
      });
    }

    const effectiveForceJpeg = forceJpeg || compressed.type === 'image/jpeg';
    const targetExt = effectiveForceJpeg ? 'jpg' : ext || 'jpg';
    const baseName =
      (file.name.replace(/\.[^/.]+$/, '') || 'upload')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'upload';
    const finalName = `${baseName}.${targetExt}`;
    return new File([compressed], finalName, {
      type: compressed.type || (forceJpeg ? 'image/jpeg' : file.type || 'image/jpeg'),
      lastModified: Date.now(),
    });
  } catch {
    // Graceful fallback if browser canvas cannot decode uncommon format (e.g. HEIC on Windows)
    return file;
  }
}

export interface SmartUploadOptions {
  scope?: string;
  entityType?: string;
  entityId?: string;
  onProgress?: (progress: number) => void;
}

export interface SmartUploadResult {
  secureUrl: string;
  publicId?: string;
  resourceType?: string;
  mimeType: string;
  fileSize: number;
  fileName: string;
  width?: number | null;
  height?: number | null;
}

export async function uploadFileSmart(
  rawFile: File,
  options?: SmartUploadOptions
): Promise<SmartUploadResult> {
  const prepared = await prepareUploadFile(rawFile);
  options?.onProgress?.(20);

  const isImg = isImageFile(prepared) && getFileExtension(prepared.name) !== 'svg';
  const resolvedMime = inferMimeType(prepared.name, prepared.type);

  // 1. Direct signed upload to Cloudinary (bypasses Vercel 4.5 MB request body limit)
  try {
    const sigRes: any =
      options?.entityType && options?.entityId
        ? await apiClient.post('/attachments/signature', {
            folder: `ApniEstate/${options.entityType}/${options.entityId}`,
          })
        : await apiClient.post('/cloudinary/signature', {
            scope: options?.scope || 'general',
          });

    const sigData = sigRes?.data || sigRes;
    const { signature, timestamp, folder, cloudName, apiKey } = sigData || {};

    if (signature && timestamp && folder && cloudName && apiKey) {
      options?.onProgress?.(45);
      const fd = new FormData();
      fd.append('file', prepared, prepared.name);
      fd.append('api_key', String(apiKey));
      fd.append('timestamp', String(timestamp));
      fd.append('signature', String(signature));
      fd.append('folder', String(folder));

      // Images -> /image/upload; PDFs & docs -> /raw/upload (prevents strict PDF rejections)
      const resourceEndpoint = isImg ? 'image' : 'raw';
      const cloudRes = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${resourceEndpoint}/upload`,
        { method: 'POST', body: fd }
      );

      if (cloudRes.ok) {
        const cloudJson = await cloudRes.json();
        options?.onProgress?.(90);
        if (cloudJson?.secure_url) {
          return {
            secureUrl: cloudJson.secure_url,
            publicId: cloudJson.public_id,
            resourceType: cloudJson.resource_type || resourceEndpoint,
            mimeType: resolvedMime,
            fileSize: cloudJson.bytes || prepared.size,
            fileName: prepared.name,
            width: cloudJson.width ?? null,
            height: cloudJson.height ?? null,
          };
        }
      } else {
        const errBody = await cloudRes.json().catch(() => null);
        console.warn('Direct Cloudinary upload failed, attempting server fallback:', errBody?.error?.message || cloudRes.status);
      }
    }
  } catch (directErr: any) {
    // Re-throw clear authorization errors (e.g. 403 parent permission) rather than masking them
    if (directErr?.status === 401 || directErr?.status === 403) {
      throw directErr;
    }
    console.warn('Direct signed upload unavailable, using server upload fallback:', directErr);
  }

  // 2. Server-assisted fallback (for local/dev or when api.cloudinary.com is blocked by firewall)
  options?.onProgress?.(55);
  const VERCEL_SAFE_LIMIT = 4.3 * 1024 * 1024;
  if (
    typeof window !== 'undefined' &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname) &&
    prepared.size > VERCEL_SAFE_LIMIT
  ) {
    throw new Error(
      'File exceeds 4.5 MB server fallback limit and direct cloud upload was blocked. Please check your connection or use a file under 4.5 MB.'
    );
  }

  const serverFormData = new FormData();
  serverFormData.append('file', prepared, prepared.name);
  if (options?.scope) serverFormData.append('scope', options.scope);

  const serverRes: any = await apiClient.upload('/cloudinary/upload', serverFormData);
  const r = serverRes?.result || serverRes?.data || serverRes;
  const secureUrl = r?.secure_url || r?.file_url || r?.url;
  if (!secureUrl) {
    throw new Error(serverRes?.error || serverRes?.message || 'Upload did not return a file URL.');
  }

  options?.onProgress?.(90);
  return {
    secureUrl,
    publicId: r?.public_id,
    resourceType: r?.resource_type,
    mimeType: r?.mime_type || resolvedMime,
    fileSize: r?.bytes || r?.file_size || prepared.size,
    fileName: prepared.name,
    width: r?.width ?? null,
    height: r?.height ?? null,
  };
}

export async function uploadAssetFile(
  file: File,
  options?: { scope?: string; allowDataUrlFallback?: boolean }
): Promise<string> {
  try {
    const res = await uploadFileSmart(file, { scope: options?.scope || 'general' });
    return res.secureUrl;
  } catch (err) {
    if (!options?.allowDataUrlFallback) throw err;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read selected file'));
      reader.readAsDataURL(file);
    });
  }
}
