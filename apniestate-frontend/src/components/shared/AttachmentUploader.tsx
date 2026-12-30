import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Paperclip, Upload, File, Image as ImageIcon, FileText, Download, Trash2, Camera, RefreshCw, AlertCircle, X } from 'lucide-react';
import { apiClient } from '@/api/client';
import Modal from './Modal';
import { uploadFileSmart, isImageFile, inferMimeType } from '@/utils/fileUpload';

interface Attachment {
  id: string;
  category?: string;
  file_name: string;
  original_name?: string;
  mime_type: string;
  file_size?: number;
  secure_url: string;
  thumbnail_url?: string;
  created_at: string;
}

interface AttachmentUploaderProps {
  entityType: string;
  entityId: string;
  category?: string;
  readOnly?: boolean;
  onChanged?: () => void;
}

function getFileIcon(mimeType: string, fileName?: string) {
  const resolved = inferMimeType(fileName || '', mimeType);
  if (resolved.startsWith('image/')) return <ImageIcon size={20} color="#3B82F6" />;
  if (resolved === 'application/pdf') return <FileText size={20} color="#EF4444" />;
  return <File size={20} color="#6B7280" />;
}

function formatFileSize(bytes?: number) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageType(mimeType: string, fileName?: string) {
  if (mimeType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|heic|heif|bmp|svg)$/i.test(fileName || '');
}

function isPdfType(mimeType: string, fileName?: string, url?: string) {
  if (mimeType === 'application/pdf') return true;
  const cleanUrl = (url || '').split('?')[0];
  return /\.pdf$/i.test(fileName || '') || /\.pdf$/i.test(cleanUrl);
}

export default function AttachmentUploader({ entityType, entityId, category, readOnly = false, onChanged }: AttachmentUploaderProps) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<{ id: string, name: string, progress: number }[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const previewBlobRef = useRef<string | null>(null);

  const loadAttachments = useCallback(async () => {
    if (!entityId) return;
    setLoading(true);
    try {
      const url = `/attachments?entity_type=${entityType}&entity_id=${entityId}${category ? `&category=${category}` : ''}`;
      const res = await apiClient.get<Attachment[]>(url);
      if (res.data) setAttachments(res.data);
    } catch (err) {
      console.error('Failed to load attachments:', err);
    } finally {
      setLoading(false);
    }
  }, [entityId, entityType, category]);

  useEffect(() => {
    loadAttachments();
  }, [loadAttachments]);

  useEffect(() => {
    return () => {
      if (previewBlobRef.current) {
        URL.revokeObjectURL(previewBlobRef.current);
      }
    };
  }, []);

  const closePreview = () => {
    if (previewBlobRef.current) {
      URL.revokeObjectURL(previewBlobRef.current);
      previewBlobRef.current = null;
    }
    setPreviewAttachment(null);
    setPreviewSrc(null);
    setPreviewError(null);
    setPreviewLoading(false);
  };

  const fetchAuthenticatedBlob = async (attId: string) => {
    const res = await apiClient.fetchWithAuth(`/attachments/${attId}/file`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (previewBlobRef.current) {
      URL.revokeObjectURL(previewBlobRef.current);
    }
    const objUrl = URL.createObjectURL(blob);
    previewBlobRef.current = objUrl;
    return objUrl;
  };

  const openPreview = async (att: Attachment) => {
    closePreview();
    setPreviewAttachment(att);
    const isImg = isImageType(att.mime_type, att.file_name);
    const isPdf = isPdfType(att.mime_type, att.file_name, att.secure_url);

    if (isImg && (att.secure_url.startsWith('http') || att.secure_url.startsWith('data:'))) {
      setPreviewSrc(att.secure_url);
      return;
    }

    if (!isImg && !isPdf) {
      setPreviewSrc(att.secure_url);
      return;
    }

    try {
      setPreviewLoading(true);
      const objUrl = await fetchAuthenticatedBlob(att.id);
      setPreviewSrc(objUrl);
    } catch {
      setPreviewError('Could not load preview inline. Click Download File to open.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadAttachment = async (att: Attachment) => {
    try {
      const res = await apiClient.fetchWithAuth(`/attachments/${att.id}/file?download=1`);
      if (!res.ok) throw new Error('Download request failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = att.file_name || 'attachment';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objUrl);
    } catch {
      window.open(att.secure_url, '_blank', 'noopener,noreferrer');
    }
  };

  const processAndUploadFile = async (file: File) => {
    const uploadId = Math.random().toString(36).substring(7);
    setUploadError(null);
    setUploadingFiles(prev => [...prev, { id: uploadId, name: file.name, progress: 5 }]);

    try {
      const uploaded = await uploadFileSmart(file, {
        entityType,
        entityId,
        onProgress: (progress) => {
          setUploadingFiles(prev => prev.map(u => u.id === uploadId ? { ...u, progress } : u));
        },
      });

      setUploadingFiles(prev => prev.map(u => u.id === uploadId ? { ...u, progress: 92 } : u));

      const normalizedMime = isImageFile(file)
        ? (uploaded.mimeType || inferMimeType(uploaded.fileName, file.type))
        : inferMimeType(file.name, uploaded.mimeType || file.type);

      // Save metadata to our backend
      await apiClient.post('/attachments', {
        entity_type: entityType,
        entity_id: entityId,
        category: category || null,
        file_name: uploaded.fileName || file.name,
        original_name: file.name,
        mime_type: normalizedMime,
        file_size: uploaded.fileSize || file.size,
        image_width: uploaded.width ?? null,
        image_height: uploaded.height ?? null,
        cloudinary_public_id: uploaded.publicId || null,
        secure_url: uploaded.secureUrl,
        thumbnail_url: uploaded.secureUrl,
      });

      setUploadingFiles(prev => prev.filter(u => u.id !== uploadId));
      await loadAttachments();
      onChanged?.();
    } catch (error: any) {
      console.error('Upload failed:', error);
      setUploadingFiles(prev => prev.filter(u => u.id !== uploadId));
      setUploadError(error?.message || `Failed to upload "${file.name}". Please check your connection and try again.`);
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    // Sequential processing is safer for mobile memory
    for (const file of Array.from(files)) {
      await processAndUploadFile(file);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this attachment?")) return;
    try {
      await apiClient.delete(`/attachments/${id}`);
      setAttachments(prev => prev.filter(a => a.id !== id));
      onChanged?.();
    } catch (err: any) {
      console.error('Failed to delete attachment:', err);
      setUploadError(err?.message || 'Failed to delete attachment.');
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
        justifyContent: 'space-between',
        marginBottom: '12px',
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '13px',
          fontWeight: 600,
          color: 'var(--color-text)'
        }}>
          <Paperclip size={14} />
          {category ? `${category} ` : 'Attachments '} 
          ({attachments.length})
        </div>
        
        <button 
          onClick={loadAttachments}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
          title="Refresh"
        >
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
      </div>

      {/* Upload Zone */}
      {!readOnly && (
        <div style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
          {/* Camera Button for Mobile */}
          <button
            onClick={() => cameraInputRef.current?.click()}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '16px',
              background: 'var(--color-primary)',
              color: 'white',
              borderRadius: '12px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
            }}
          >
            <Camera size={24} />
            Click Photo
          </button>
          
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Regular Upload Button */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            style={{
              flex: 2,
              border: `2px dashed ${dragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
              borderRadius: '12px',
              padding: '16px',
              textAlign: 'center',
              cursor: 'pointer',
              background: dragOver ? 'rgba(59, 130, 246, 0.04)' : 'transparent',
              transition: 'all 0.2s ease',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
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
            <Upload size={20} color="var(--color-text-muted)" style={{ margin: '0 auto 4px' }} />
            <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text)', margin: 0 }}>
              Choose from Gallery / Files
            </p>
            <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', margin: '4px 0 0' }}>
              Drag & drop or click
            </p>
          </div>
        </div>
      )}

      {/* Upload Error Alert */}
      {uploadError && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#B91C1C',
            fontSize: '12px',
            fontWeight: 500,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            {uploadError}
          </span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            style={{ background: 'none', border: 'none', color: '#B91C1C', cursor: 'pointer', padding: '2px' }}
            aria-label="Dismiss upload error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Uploading Status */}
      {uploadingFiles.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
          {uploadingFiles.map(file => (
            <div key={file.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--color-bg)', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '12px', fontWeight: 500, marginBottom: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Uploading: {file.name}
                </div>
                <div style={{ height: '4px', background: 'var(--color-border)', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${file.progress}%`, background: 'var(--color-primary)', transition: 'width 0.3s ease' }} />
                </div>
              </div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-primary)' }}>
                {file.progress}%
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Attachment Grid */}
      {loading && attachments.length === 0 ? (
        <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', padding: '16px', textAlign: 'center', background: 'var(--color-bg)', borderRadius: '12px' }}>
          Loading attachments...
        </div>
      ) : attachments.length === 0 && uploadingFiles.length === 0 ? (
        <div style={{ fontSize: '13px', color: 'var(--color-text-muted)', padding: '16px', textAlign: 'center', background: 'var(--color-bg)', borderRadius: '12px', fontStyle: 'italic' }}>
          No attachments yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px' }}>
          {attachments.map(att => (
            <div
              key={att.id}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: '12px',
                overflow: 'hidden',
                background: 'var(--color-surface)',
                position: 'relative',
                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                transition: 'transform 0.2s',
                cursor: 'pointer'
              }}
              onClick={() => void openPreview(att)}
            >
              {/* Thumbnail */}
              {isImageType(att.mime_type, att.file_name) ? (
                <div
                  style={{
                    width: '100%',
                    height: '100px',
                    backgroundImage: `url(${att.secure_url})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--color-bg)',
                  }}
                >
                  {getFileIcon(att.mime_type, att.file_name)}
                </div>
              )}
              
              {/* Info */}
              <div style={{ padding: '8px' }}>
                <div style={{
                  fontSize: '12px',
                  fontWeight: 500,
                  color: 'var(--color-text)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}>
                  {att.file_name}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                  <div style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
                    {formatFileSize(att.file_size)}
                  </div>
                  <div style={{ fontSize: '9px', padding: '2px 6px', background: 'var(--color-bg)', borderRadius: '10px', color: 'var(--color-text-muted)' }}>
                    {new Date(att.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
              
              {/* Actions Overlay */}
              <div 
                style={{
                  position: 'absolute',
                  top: '8px',
                  right: '8px',
                  display: 'flex',
                  gap: '6px',
                  opacity: 0.9
                }}
                onClick={e => e.stopPropagation()} // Prevent preview when clicking actions
              >
                <button
                  type="button"
                  onClick={() => void handleDownloadAttachment(att)}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    background: 'rgba(255,255,255,0.95)',
                    border: '1px solid rgba(0,0,0,0.1)',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--color-text)'
                  }}
                  title="Download"
                >
                  <Download size={14} />
                </button>
                {!readOnly && (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(att.id); }}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      background: 'rgba(255,255,255,0.95)',
                      border: '1px solid rgba(0,0,0,0.1)',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#EF4444'
                    }}
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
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
                onClick={() => void handleDownloadAttachment(previewAttachment)}
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Download size={16} /> Download File
              </button>
            )}
          </div>
        }
      >
        {previewAttachment && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            {previewLoading ? (
              <div style={{ padding: '48px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
                Loading preview...
              </div>
            ) : previewError ? (
              <div style={{ padding: '48px', color: 'var(--color-text-muted)', background: 'var(--color-bg)', borderRadius: '12px' }}>
                <File size={48} style={{ margin: '0 auto 16px', display: 'block', opacity: 0.5 }} />
                <p style={{ fontSize: '14px', fontWeight: 500, color: 'var(--color-text)' }}>{previewError}</p>
              </div>
            ) : isImageType(previewAttachment.mime_type, previewAttachment.file_name) && previewSrc ? (
              <img
                src={previewSrc}
                alt={previewAttachment.file_name}
                style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: '8px', objectFit: 'contain' }}
                onError={() => {
                  if (previewSrc === previewAttachment.secure_url) {
                    setPreviewLoading(true);
                    void fetchAuthenticatedBlob(previewAttachment.id)
                      .then((objUrl) => setPreviewSrc(objUrl))
                      .catch(() => setPreviewError('Image preview unavailable. Click Download File to view.'))
                      .finally(() => setPreviewLoading(false));
                  }
                }}
              />
            ) : isPdfType(previewAttachment.mime_type, previewAttachment.file_name, previewAttachment.secure_url) && previewSrc ? (
              <iframe src={previewSrc} title={previewAttachment.file_name} style={{ width: '100%', height: '65vh', border: '1px solid var(--color-border)', borderRadius: '8px' }} />
            ) : (
              <div style={{ padding: '60px', color: 'var(--color-text-muted)', background: 'var(--color-bg)', borderRadius: '12px' }}>
                <File size={64} style={{ margin: '0 auto 24px', display: 'block', opacity: 0.5 }} />
                <p style={{ fontSize: '16px', fontWeight: 500, color: 'var(--color-text)' }}>Preview not available</p>
                <p style={{ fontSize: '13px', marginTop: '8px' }}>This file type cannot be previewed in the browser. Click Download to view the file.</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
