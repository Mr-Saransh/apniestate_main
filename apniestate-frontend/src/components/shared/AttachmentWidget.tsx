import React, { useState, useEffect, useRef } from 'react';
import { Paperclip, Upload, X, File, Image, FileText, Download, Eye, Trash2, AlertCircle } from 'lucide-react';
import { apiClient } from '@/api/client';
import Modal from './Modal';
import { uploadFileSmart, inferMimeType } from '@/utils/fileUpload';

interface Attachment {
  id: string;
  file_name: string;
  secure_url?: string;
  file_url?: string;
  mime_type?: string;
  file_type?: string;
  file_size?: number;
  created_at: string;
}

interface AttachmentWidgetProps {
  entityType: string;
  entityId: string;
  readOnly?: boolean;
}

function resolveAttachmentUrl(att: Attachment) {
  return att.secure_url || att.file_url || '';
}

function resolveAttachmentMime(att: Attachment) {
  return inferMimeType(att.file_name, att.mime_type || att.file_type || '');
}

function getFileIcon(fileType: string) {
  if (fileType.startsWith('image/')) return <Image size={20} color="#3B82F6" />;
  if (fileType === 'application/pdf') return <FileText size={20} color="#EF4444" />;
  return <File size={20} color="#6B7280" />;
}

function formatFileSize(bytes?: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageType(fileType: string, fileName?: string) {
  if (fileType.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|heic|heif|bmp|svg)$/i.test(fileName || '');
}

function isPdfType(fileType: string, fileName?: string, url?: string) {
  if (fileType === 'application/pdf') return true;
  const cleanUrl = (url || '').split('?')[0];
  return /\.pdf$/i.test(fileName || '') || /\.pdf$/i.test(cleanUrl);
}

export default function AttachmentWidget({ entityType, entityId, readOnly = false }: AttachmentWidgetProps) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const blobUrlRef = useRef<string | null>(null);

  const loadAttachments = async () => {
    if (!entityId) return;
    setLoading(true);
    try {
      const res = await apiClient.get<Attachment[]>(`/attachments?entity_type=${entityType}&entity_id=${entityId}`);
      if (res.data) setAttachments(res.data);
    } catch (err) {
      console.error('Failed to load attachments:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (entityId) loadAttachments();
  }, [entityId, entityType]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const closePreview = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setPreviewAttachment(null);
    setPreviewUrl(null);
    setPreviewLoading(false);
  };

  const openPreview = async (att: Attachment) => {
    closePreview();
    setPreviewAttachment(att);
    const mime = resolveAttachmentMime(att);
    const rawUrl = resolveAttachmentUrl(att);
    if (isImageType(mime, att.file_name) && (rawUrl.startsWith('http') || rawUrl.startsWith('data:'))) {
      setPreviewUrl(rawUrl);
      return;
    }
    if (!isPdfType(mime, att.file_name, rawUrl)) {
      setPreviewUrl(rawUrl);
      return;
    }
    try {
      setPreviewLoading(true);
      const res = await apiClient.fetchWithAuth(`/attachments/${att.id}/file`);
      if (!res.ok) throw new Error('Preview load failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      blobUrlRef.current = objUrl;
      setPreviewUrl(objUrl);
    } catch {
      setPreviewUrl(rawUrl);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (att: Attachment) => {
    try {
      const res = await apiClient.fetchWithAuth(`/attachments/${att.id}/file?download=1`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = att.file_name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
    } catch {
      const rawUrl = resolveAttachmentUrl(att);
      if (rawUrl) window.open(rawUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadError(null);

    try {
      for (const file of Array.from(files)) {
        const uploaded = await uploadFileSmart(file, { entityType, entityId });
        await apiClient.post('/attachments', {
          entity_type: entityType,
          entity_id: entityId,
          category: 'General',
          file_name: uploaded.fileName || file.name,
          original_name: file.name,
          mime_type: uploaded.mimeType,
          file_size: uploaded.fileSize || file.size,
          image_width: uploaded.width ?? null,
          image_height: uploaded.height ?? null,
          cloudinary_public_id: uploaded.publicId || null,
          secure_url: uploaded.secureUrl,
          thumbnail_url: uploaded.secureUrl,
        });
      }
      await loadAttachments();
    } catch (err: any) {
      console.error('Failed to upload attachment:', err);
      setUploadError(err?.message || 'Failed to upload attachment.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/attachments/${id}`);
      setAttachments(prev => prev.filter(a => a.id !== id));
    } catch (err) {
      console.error('Failed to delete attachment:', err);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleUpload(e.dataTransfer.files);
  };

  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginBottom: '12px',
        fontSize: '13px',
        fontWeight: 600,
        color: 'var(--color-text)'
      }}>
        <Paperclip size={14} />
        Attachments ({attachments.length})
      </div>

      {/* Upload Zone */}
      {!readOnly && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: `2px dashed ${dragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
            borderRadius: '12px',
            padding: '16px',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragOver ? 'rgba(59, 130, 246, 0.04)' : 'transparent',
            transition: 'all 0.2s ease',
            marginBottom: '12px'
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.xlsx,.xls,.csv,.txt,.dwg,.dxf,.zip"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = '';
            }}
          />
          <Upload size={20} color="var(--color-text-muted)" style={{ margin: '0 auto 8px' }} />
          <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', margin: 0 }}>
            {uploading ? 'Uploading...' : 'Drop files here or click to upload'}
          </p>
          <p style={{ fontSize: '10px', color: 'var(--color-text-muted)', margin: '4px 0 0', opacity: 0.7 }}>
            Photos, PDFs, Documents · Max 20MB
          </p>
        </div>
      )}

      {uploadError && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 12px',
          marginBottom: '10px',
          borderRadius: '8px',
          background: '#FEF2F2',
          border: '1px solid #FECACA',
          color: '#B91C1C',
          fontSize: '12px'
        }}>
          <AlertCircle size={14} />
          <span style={{ flex: 1 }}>{uploadError}</span>
        </div>
      )}

      {/* Attachment Thumbnails */}
      {loading ? (
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', padding: '8px 0' }}>Loading...</div>
      ) : attachments.length === 0 ? (
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', padding: '8px 0', fontStyle: 'italic' }}>
          No attachments yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '8px' }}>
          {attachments.map(att => {
            const attUrl = resolveAttachmentUrl(att);
            const attMime = resolveAttachmentMime(att);
            return (
            <div
              key={att.id}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: '10px',
                overflow: 'hidden',
                background: 'var(--color-surface)',
                position: 'relative'
              }}
            >
              {/* Thumbnail */}
              {isImageType(attMime, att.file_name) ? (
                <div
                  style={{
                    width: '100%',
                    height: '80px',
                    backgroundImage: `url(${attUrl})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    cursor: 'pointer'
                  }}
                  onClick={() => void openPreview(att)}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '80px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--color-bg)',
                    cursor: 'pointer'
                  }}
                  onClick={() => void openPreview(att)}
                >
                  {getFileIcon(attMime)}
                </div>
              )}
              {/* Info */}
              <div style={{ padding: '6px 8px' }}>
                <div style={{
                  fontSize: '11px',
                  fontWeight: 500,
                  color: 'var(--color-text)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {att.file_name}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                  {formatFileSize(att.file_size)}
                </div>
              </div>
              {/* Actions */}
              <div style={{
                position: 'absolute',
                top: '4px',
                right: '4px',
                display: 'flex',
                gap: '4px'
              }}>
                <button
                  type="button"
                  onClick={() => void openPreview(att)}
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    background: 'rgba(255,255,255,0.85)',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                  title="Preview"
                >
                  <Eye size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownload(att)}
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    background: 'rgba(255,255,255,0.85)',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'inherit'
                  }}
                  title="Download"
                >
                  <Download size={12} />
                </button>
                {!readOnly && (
                  <button
                    onClick={() => handleDelete(att.id)}
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '6px',
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#EF4444'
                    }}
                    title="Delete"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      <Modal
        isOpen={!!previewAttachment}
        onClose={closePreview}
        title={previewAttachment?.file_name || 'Attachment Preview'}
        footer={
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn btn-secondary" onClick={closePreview}>
              Close
            </button>
            {previewAttachment && (
              <button
                type="button"
                onClick={() => void handleDownload(previewAttachment)}
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Download size={16} /> Download
              </button>
            )}
          </div>
        }
      >
        {previewAttachment && (
          <div style={{ textAlign: 'center' }}>
            {previewLoading ? (
              <div style={{ padding: '40px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
                Loading preview...
              </div>
            ) : isImageType(resolveAttachmentMime(previewAttachment), previewAttachment.file_name) && previewUrl ? (
              <img src={previewUrl} alt={previewAttachment.file_name} style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: '8px' }} />
            ) : isPdfType(resolveAttachmentMime(previewAttachment), previewAttachment.file_name, resolveAttachmentUrl(previewAttachment)) && previewUrl ? (
              <iframe src={previewUrl} title={previewAttachment.file_name} style={{ width: '100%', height: '70vh', border: 'none', borderRadius: '8px' }} />
            ) : (
              <div style={{ padding: '40px', color: 'var(--color-text-muted)' }}>
                <File size={48} style={{ margin: '0 auto 16px', display: 'block' }} />
                <p>Preview not available for this file type.</p>
                <p style={{ fontSize: '12px' }}>Click Download to view the file.</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
