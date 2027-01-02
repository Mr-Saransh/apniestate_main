import { v2 as cloudinary } from 'cloudinary';

export function configureCloudinary() {
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = process.env.CLOUDINARY_API_KEY?.trim();
  const api_secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud_name || !api_key || !api_secret) throw new Error("Storage unavailable");
  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
}

export const getCloudinarySignature = (folder: string) => {
  configureCloudinary();
  const timestamp = Math.round(new Date().getTime() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    {
      timestamp,
      folder,
    },
    process.env.CLOUDINARY_API_SECRET!.trim()
  );

  return { timestamp, signature, folder };
};

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'ps1', 'vbs', 'vbe',
  'js', 'mjs', 'cjs', 'sh', 'bash', 'zsh', 'dll', 'so', 'dylib', 'app',
  'apk', 'ipa', 'jar', 'php', 'phtml', 'jsp', 'asp', 'aspx', 'html', 'htm',
]);

const ALLOWED_IMAGE_MIME = /^image\/(png|jpe?g|webp|gif|heic|heif|bmp|tiff|avif|svg\+xml|x-icon)$/i;
const ALLOWED_IMAGE_EXT = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'avif', 'ico',
]);
const ALLOWED_DOC_EXT = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'rtf', 'odt', 'ods', 'odp',
  'dwg', 'dxf', 'cad', 'rvt', 'ifc', 'zip', 'rar', '7z', 'tar', 'gz', 'json', 'xml',
  ...ALLOWED_IMAGE_EXT,
]);
const ALLOWED_DOC_MIME = /^(image\/(png|jpe?g|webp|gif|heic|heif|bmp|tiff|avif)|application\/(pdf|msword|rtf|zip|x-zip-compressed|x-rar-compressed|x-7z-compressed|gzip|x-gzip|json|xml|octet-stream|acad|x-acad|dwg|dxf|vnd\.[\w.-]+)|text\/(plain|csv))$/i;

export function getFileExtension(name: string): string {
  const clean = String(name || '').split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function isImageUpload(fileName: string, mimeType: string): boolean {
  if (mimeType && /^image\//i.test(mimeType)) return true;
  return ALLOWED_IMAGE_EXT.has(getFileExtension(fileName));
}

export function isAllowedUpload(fileName: string, mimeType: string, maxBytes = 20 * 1024 * 1024, fileSize = 0): boolean {
  if (fileSize < 0 || fileSize > maxBytes) return false;
  const ext = getFileExtension(fileName);
  if (ext && BLOCKED_EXTENSIONS.has(ext)) return false;
  if (mimeType && (ALLOWED_IMAGE_MIME.test(mimeType) || ALLOWED_DOC_MIME.test(mimeType))) {
    // Reject empty or masked executable if extension is unknown/blocked; allow all safe extensions or matching MIME
    return !ext || ALLOWED_DOC_EXT.has(ext) || ALLOWED_IMAGE_EXT.has(ext);
  }
  if (!mimeType || mimeType === 'application/octet-stream') {
    return Boolean(ext && ALLOWED_DOC_EXT.has(ext));
  }
  return Boolean(ext && ALLOWED_DOC_EXT.has(ext));
}

export interface ParsedCloudinaryAsset {
  cloudName: string;
  resourceType: 'image' | 'raw' | 'video';
  deliveryType: 'upload' | 'authenticated' | 'private';
  publicId: string;
  format: string;
}

export function resolveCloudinaryAsset(assetUrl: string): ParsedCloudinaryAsset | null {
  try {
    const u = new URL(assetUrl);
    if (!/cloudinary\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    // Expected: /<cloudName>/<resourceType>/<deliveryType>/[s--sig--/][v1234/]<publicId...>
    if (parts.length < 4) return null;
    const cloudName = parts[0];
    const resourceType = parts[1] as 'image' | 'raw' | 'video';
    const deliveryType = parts[2] as 'upload' | 'authenticated' | 'private';
    if (!['image', 'raw', 'video'].includes(resourceType)) return null;
    if (!['upload', 'authenticated', 'private'].includes(deliveryType)) return null;

    let idx = 3;
    if (parts[idx]?.startsWith('s--') && parts[idx].endsWith('--')) idx++;
    if (parts[idx] && /^v\d+$/.test(parts[idx])) idx++;
    const tail = parts.slice(idx).join('/');
    if (!tail) return null;

    if (resourceType === 'raw') {
      return {
        cloudName,
        resourceType,
        deliveryType,
        publicId: decodeURIComponent(tail),
        format: '',
      };
    }

    const dotIdx = tail.lastIndexOf('.');
    const publicId = dotIdx > 0 ? tail.slice(0, dotIdx) : tail;
    const format = dotIdx > 0 ? tail.slice(dotIdx + 1) : '';
    return {
      cloudName,
      resourceType,
      deliveryType,
      publicId: decodeURIComponent(publicId),
      format,
    };
  } catch {
    return null;
  }
}

export function buildSignedCloudinaryDownloadUrl(
  assetUrl: string,
  explicitPublicId?: string | null
): string | null {
  configureCloudinary();
  const parsed = resolveCloudinaryAsset(assetUrl);
  const publicId = parsed?.publicId || explicitPublicId || null;
  if (!publicId) return null;
  const resourceType = parsed?.resourceType || 'raw';
  const deliveryType = parsed?.deliveryType || 'upload';
  const format = resourceType === 'raw' ? '' : (parsed?.format || '');

  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: deliveryType,
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });
}

export async function fetchAssetUpstream(
  assetUrl: string,
  explicitPublicId?: string | null
): Promise<Response> {
  const first = await fetch(assetUrl, { cache: 'no-store', signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (first && first.ok) return first;

  const signed = buildSignedCloudinaryDownloadUrl(assetUrl, explicitPublicId);
  if (signed) {
    const second = await fetch(signed, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (second.ok) return second;
  }

  if (first) return first;
  throw new Error('Asset could not be fetched from storage');
}

export default cloudinary;
