import React, { useState } from 'react';
import { Folder, FolderPlus, Check, X } from 'lucide-react';
import { crmApi, type CrmLeadFolder } from '@/api/crm';

interface LeadFolderSelectProps {
  folders: CrmLeadFolder[];
  value: string;
  onChange: (folderId: string) => void;
  canCreate?: boolean;
  onFolderCreated?: (folder: CrmLeadFolder) => void;
  label?: string;
}

/**
 * Compact folder dropdown with optional inline quick-folder creation.
 */
export default function LeadFolderSelect({
  folders,
  value,
  onChange,
  canCreate = false,
  onFolderCreated,
  label = 'Folder',
}: LeadFolderSelectProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setErr('Enter folder name');
      return;
    }
    try {
      setSaving(true);
      setErr('');
      const res = await crmApi.createFolder({ name: trimmed });
      if (res.success && res.data) {
        onFolderCreated?.(res.data);
        onChange(res.data.id);
        setNewName('');
        setIsCreating(false);
      } else {
        setErr((res as any)?.error?.message || 'Failed to create folder');
      }
    } catch (e: any) {
      setErr(e?.message || 'Failed to create folder');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Folder size={13} className="text-[#2648E7]" />
          <span>{label}</span>
        </label>
        {canCreate && !isCreating && (
          <button
            type="button"
            onClick={() => {
              setIsCreating(true);
              setErr('');
            }}
            className="text-[11px] font-bold text-[#2648E7] hover:underline flex items-center gap-1"
          >
            <FolderPlus size={12} />
            <span>New Folder</span>
          </button>
        )}
      </div>

      {isCreating ? (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreate();
                } else if (e.key === 'Escape') {
                  setIsCreating(false);
                }
              }}
              placeholder="Folder name (e.g. Meta Ads Dec)"
              className="flex-1 px-3 py-2 text-xs font-semibold bg-white border border-[#2648E7] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleCreate}
              className="p-2 rounded-xl bg-[#2648E7] text-white hover:bg-[#1e3bbd] disabled:opacity-50"
              title="Create Folder"
            >
              <Check size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setErr('');
              }}
              className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200"
              title="Cancel"
            >
              <X size={14} />
            </button>
          </div>
          {err && <p className="text-[11px] font-semibold text-red-600">{err}</p>}
        </div>
      ) : (
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3.5 py-2.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#2648E7]"
        >
          <option value="">Unfiled (No Folder)</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
