/**
 * Shared helper to upload an image/PDF receipt or logo via /cloudinary/upload,
 * falling back to a compressed Data URL when offline or if cloud upload is unavailable.
 */
import { API_BASE } from '@/api/client';

export async function uploadAssetFile(file: File): Promise<string> {
  const token = localStorage.getItem('access_token') || localStorage.getItem('token');
  const apiBase = API_BASE;

  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${apiBase}/cloudinary/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    if (res.ok) {
      const json = await res.json();
      const secureUrl = json?.result?.secure_url || json?.data?.secure_url || json?.url;
      if (secureUrl) return secureUrl;
    }
  } catch {
    // Fall back to Data URL below
  }

  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });
}
