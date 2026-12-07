import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Folder,
  Users,
  Check,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Lock,
  Shuffle,
} from 'lucide-react';
import { crmApi, type CrmLeadFolder, type CrmTeamMember } from '@/api/crm';

interface DistributeFoldersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message?: string) => void;
  folders: CrmLeadFolder[];
  /** Pass a specific folderId to manage access for a single folder; omit/null for multi-folder distribution */
  initialFolderId?: string | null;
}

export default function DistributeFoldersModal({
  isOpen,
  onClose,
  onSuccess,
  folders,
  initialFolderId = null,
}: DistributeFoldersModalProps) {
  const [telecallers, setTelecallers] = useState<CrmTeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(true);

  // Map of folderId -> Set<userId>
  const [accessMap, setAccessMap] = useState<Record<string, string[]>>({});
  // Selected telecallers for 1-click Auto-Split Round Robin
  const [splitUserIds, setSplitUserIds] = useState<string[]>([]);
  const [assignUnassignedLeads, setAssignUnassignedLeads] = useState(true);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const targetFolders = useMemo(() => {
    if (initialFolderId) {
      return folders.filter((f) => f.id === initialFolderId);
    }
    return folders;
  }, [folders, initialFolderId]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setSuccessMsg('');

    // Initialize existing folder access state from server response
    const initialMap: Record<string, string[]> = {};
    for (const f of targetFolders) {
      initialMap[f.id] = (f.access_users || []).map((u) => u.id);
    }
    setAccessMap(initialMap);

    let cancelled = false;
    const loadTelecallers = async () => {
      try {
        setLoadingTeam(true);
        const res = await crmApi.getTeam();
        if (cancelled) return;
        if (res.success && res.data) {
          const list = res.data.members.filter(
            (m) => m.status === 'ACTIVE' && m.crm_role === 'TELECALLER'
          );
          setTelecallers(list);
          setSplitUserIds(list.map((m) => m.id));
        }
      } catch {
        if (!cancelled) setErrorMsg('Failed to load telecallers');
      } finally {
        if (!cancelled) setLoadingTeam(false);
      }
    };

    loadTelecallers();
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialFolderId, targetFolders]);

  if (!isOpen) return null;

  const isSingleMode = Boolean(initialFolderId && targetFolders.length === 1);
  const singleFolder = isSingleMode ? targetFolders[0] : null;

  const toggleFolderUser = (folderId: string, userId: string) => {
    setAccessMap((prev) => {
      const cur = prev[folderId] || [];
      const exists = cur.includes(userId);
      return {
        ...prev,
        [folderId]: exists ? cur.filter((id) => id !== userId) : [...cur, userId],
      };
    });
  };

  const toggleSplitUser = (userId: string) => {
    setSplitUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  // 1-Click Auto-Split: distribute folders evenly 1-by-1 across selected telecallers
  const handleAutoSplitFolders = () => {
    if (splitUserIds.length === 0 || targetFolders.length === 0) return;
    const next: Record<string, string[]> = {};
    targetFolders.forEach((folder, idx) => {
      const targetUserId = splitUserIds[idx % splitUserIds.length];
      next[folder.id] = [targetUserId];
    });
    setAccessMap(next);
  };

  // 1-Click Grant All Selected Telecallers on All Folders (or clear)
  const handleSelectAllForFolder = (folderId: string) => {
    setAccessMap((prev) => {
      const cur = prev[folderId] || [];
      const allIds = telecallers.map((t) => t.id);
      return {
        ...prev,
        [folderId]: cur.length === allIds.length ? [] : allIds,
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (isSingleMode && singleFolder) {
        const res = await crmApi.updateFolderAccess(singleFolder.id, {
          user_ids: accessMap[singleFolder.id] || [],
          distribute_leads: assignUnassignedLeads,
        });
        if (res.success) {
          const msg = res.message || `Updated access for "${singleFolder.name}"`;
          setSuccessMsg(msg);
          setTimeout(() => {
            onSuccess(msg);
            onClose();
          }, 500);
        } else {
          setErrorMsg(res.message || 'Failed to update folder access');
        }
      } else {
        const assignments = targetFolders.map((f) => ({
          folder_id: f.id,
          user_ids: accessMap[f.id] || [],
        }));
        const res = await crmApi.distributeFolders({
          assignments,
          assign_unassigned_leads: assignUnassignedLeads,
        });
        if (res.success) {
          const msg = res.message || 'Folders distributed successfully';
          setSuccessMsg(msg);
          setTimeout(() => {
            onSuccess(msg);
            onClose();
          }, 500);
        } else {
          setErrorMsg(res.message || 'Failed to distribute folders');
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update folder permissions');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-white to-blue-50/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-[#2648E7] text-white flex items-center justify-center shadow-sm">
              {isSingleMode ? <Lock size={16} /> : <Users size={17} />}
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {isSingleMode ? `Folder Access — ${singleFolder?.name}` : 'Distribute Folders to Telecallers'}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                Builders & CRM Managers see all folders; telecallers only see folders granted here.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2 font-bold">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-2 font-bold">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {loadingTeam ? (
            <div className="py-10 text-center">
              <div className="inline-block size-6 border-2 border-[#2648E7] border-t-transparent rounded-full animate-spin" />
              <p className="text-slate-400 font-medium mt-2">Loading telecallers...</p>
            </div>
          ) : telecallers.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-1.5">
              <Users size={28} className="text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">No active telecallers found</p>
              <p className="text-[11px] text-slate-500">
                Create Sales Executives / Telecallers in the Team tab first to assign folders.
              </p>
            </div>
          ) : targetFolders.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center">
              <Folder size={28} className="text-slate-300 mx-auto mb-1" />
              <p className="font-bold text-slate-700">No folders created yet</p>
            </div>
          ) : (
            <>
              {/* Quick 1-Click Auto-Split Toolbar for Multi-Folder Mode */}
              {!isSingleMode && (
                <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-extrabold text-slate-800">
                      <Sparkles size={14} className="text-[#2648E7]" />
                      <span>Quick Distribute ({targetFolders.length} folders)</span>
                    </div>
                    <button
                      type="button"
                      disabled={splitUserIds.length === 0}
                      onClick={handleAutoSplitFolders}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-[#2648E7] hover:bg-[#1e3bbd] text-white shadow-xs disabled:opacity-40 transition-colors shrink-0"
                    >
                      <Shuffle size={12} />
                      <span>Auto-Split Evenly</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">Include:</span>
                    {telecallers.map((t) => {
                      const active = splitUserIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleSplitUser(t.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                            active
                              ? 'bg-white text-[#2648E7] border-[#2648E7] shadow-2xs'
                              : 'bg-white/60 text-slate-500 border-slate-200 hover:bg-white'
                          }`}
                        >
                          {active && <Check size={11} className="text-[#2648E7]" />}
                          <span>{t.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Folder List with Per-Folder Telecaller Permissions */}
              <div className="space-y-2.5">
                {targetFolders.map((folder) => {
                  const selectedIds = accessMap[folder.id] || [];
                  const fColor = folder.color || '#2648E7';

                  return (
                    <div
                      key={folder.id}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="size-8 rounded-xl flex items-center justify-center shrink-0"
                            style={{ backgroundColor: `${fColor}18`, color: fColor }}
                          >
                            <Folder size={15} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-extrabold text-slate-900 truncate">{folder.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {folder.total_leads || 0} leads
                              {(folder.unassigned_leads || 0) > 0 && ` • ${folder.unassigned_leads} unassigned`}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSelectAllForFolder(folder.id)}
                          className="text-[11px] font-bold text-[#2648E7] hover:underline shrink-0"
                        >
                          {selectedIds.length === telecallers.length ? 'Revoke All' : 'Grant All'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
                        {telecallers.map((t) => {
                          const hasAccess = selectedIds.includes(t.id);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => toggleFolderUser(folder.id, t.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                                hasAccess
                                  ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-2xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#2648E7]/40 hover:bg-blue-50/40'
                              }`}
                            >
                              <span
                                className={`size-3.5 rounded flex items-center justify-center border ${
                                  hasAccess
                                    ? 'bg-white/20 border-white/40 text-white'
                                    : 'bg-white border-slate-300'
                                }`}
                              >
                                {hasAccess && <Check size={10} />}
                              </span>
                              <span>{t.name}</span>
                              <span
                                className={`text-[10px] ${
                                  hasAccess ? 'text-blue-100' : 'text-slate-400'
                                }`}
                              >
                                ({t.assigned_leads_count})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Option to also assign unassigned leads inside those folders */}
              <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignUnassignedLeads}
                  onChange={(e) => setAssignUnassignedLeads(e.target.checked)}
                  className="size-4 rounded accent-[#2648E7]"
                />
                <span className="text-xs font-bold text-slate-800">
                  Also assign unassigned leads in each folder equally to the selected telecaller(s)
                </span>
              </label>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 sm:flex-none px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || loadingTeam || telecallers.length === 0 || targetFolders.length === 0}
            onClick={handleSave}
            className="flex-1 sm:flex-none px-5 py-2.5 sm:py-2 rounded-xl text-xs font-black text-white bg-[#2648E7] hover:bg-[#1e3bbd] shadow-sm disabled:opacity-40"
          >
            {saving ? 'Saving...' : isSingleMode ? 'Save Access' : 'Apply Distribution'}
          </button>
        </div>
      </div>
    </div>
  );
}
