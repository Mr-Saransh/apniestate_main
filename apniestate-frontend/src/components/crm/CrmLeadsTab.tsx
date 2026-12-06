import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search, Filter, Plus, UploadCloud, Phone, MessageCircle,
  Building2, Trash2, CheckCircle2, LayoutGrid, List, UserCheck,
  Sparkles, CheckSquare, UserPlus, UserX, ChevronDown, AlertCircle,
  X, Flame, Zap, Sprout, User as UserIcon, Users, MoreVertical,
  ThumbsUp, ThumbsDown, PhoneOff, CalendarPlus, Folder, FolderPlus,
  FolderOpen, Calendar, Pencil, Layers, Edit3
} from 'lucide-react';
import { type CrmLead, type CrmTeamMember, type CrmLeadFolder, crmApi } from '@/api/crm';
import { useProject } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { getUserCrmRole } from '@/config/crm-permissions';
import { getLocalDateKey, formatUploadDateLabel } from '@/utils/dateFilter';
import DistributeLeadsModal from './DistributeLeadsModal';

interface CrmLeadsTabProps {
  leads: CrmLead[];
  folders?: CrmLeadFolder[];
  activeFolderId?: string;
  onSelectFolder?: (folderId: string) => void;
  loading: boolean;
  onOpenAddLead: () => void;
  onOpenImportLeads?: () => void;
  onSelectLead: (leadId: string) => void;
  onOpenEditLead: (lead: CrmLead) => void;
  onRefreshLeads?: () => void;
  onOpenAddFollowup?: (leadId: string) => void;
}

const FOLDER_COLORS = [
  '#2648E7',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
];

export default function CrmLeadsTab({
  leads,
  folders = [],
  activeFolderId = 'ALL',
  onSelectFolder,
  loading,
  onOpenAddLead,
  onOpenImportLeads,
  onSelectLead,
  onOpenEditLead,
  onRefreshLeads,
  onOpenAddFollowup,
}: CrmLeadsTabProps) {
  const { projects } = useProject();
  const { user } = useAuth();
  const crmRole = getUserCrmRole(user);
  const isManagerOrBuilder =
    crmRole === 'BUILDER' || crmRole === 'CRM_MANAGER' || user?.role === 'BUILDER' || user?.role === 'ADMIN';

  // Controlled/uncontrolled folder selection fallback
  const [internalFolderId, setInternalFolderId] = useState<string>('ALL');
  const selectedFolderId = onSelectFolder ? activeFolderId : internalFolderId;
  const setSelectedFolderId = (id: string) => {
    if (onSelectFolder) onSelectFolder(id);
    else setInternalFolderId(id);
    setUploadDateFilter('ALL');
    setSelectedLeadIds([]);
  };

  // Date-wise filter ('ALL' or 'YYYY-MM-DD')
  const [uploadDateFilter, setUploadDateFilter] = useState<string>('ALL');

  // Workspace Segmented View (for Managers/Builders)
  const [workspaceFilter, setWorkspaceFilter] = useState<'ALL' | 'MINE' | 'UNASSIGNED'>('ALL');

  // Search & secondary filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'grid';
    }
    return 'table';
  });
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);

  // Selection & Bulk Assignment state
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkTelecallerId, setBulkTelecallerId] = useState<string>('');
  const [isDistributeModalOpen, setIsDistributeModalOpen] = useState(false);

  // Folder Create / Rename modal state
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<CrmLeadFolder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderColorInput, setFolderColorInput] = useState(FOLDER_COLORS[0]);
  const [folderSaving, setFolderSaving] = useState(false);
  const [folderError, setFolderError] = useState('');

  // Team state
  const [teamMembers, setTeamMembers] = useState<CrmTeamMember[]>([]);
  const [quickAssignLeadId, setQuickAssignLeadId] = useState<string | null>(null);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState('');

  // Clean confirmation modal for Delete actions
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Quick action menu state
  const [quickActionLeadId, setQuickActionLeadId] = useState<string | null>(null);
  const quickActionRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(''), 3000);
  };

  // Close quick action menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickActionRef.current && !quickActionRef.current.contains(e.target as Node)) {
        setQuickActionLeadId(null);
      }
    };
    if (quickActionLeadId) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [quickActionLeadId]);

  // Fetch active team members
  const fetchTeamMembers = async () => {
    try {
      const res = await crmApi.getTeam();
      if (res.success && res.data) {
        setTeamMembers(res.data.members.filter((m) => m.status === 'ACTIVE' && m.crm_role !== 'BUILDER'));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isManagerOrBuilder) {
      fetchTeamMembers();
    }
  }, [isManagerOrBuilder]);

  // ─── Folder Stats & Computed Leads ─────────────────────────
  const folderCounts = useMemo(() => {
    const map = new Map<string, { total: number; unassigned: number }>();
    let unfiledTotal = 0;
    let unfiledUnassigned = 0;
    let allUnassigned = 0;

    for (const l of leads) {
      if (!l.assigned_to) allUnassigned++;
      if (!l.folder_id) {
        unfiledTotal++;
        if (!l.assigned_to) unfiledUnassigned++;
      } else {
        const cur = map.get(l.folder_id) || { total: 0, unassigned: 0 };
        cur.total++;
        if (!l.assigned_to) cur.unassigned++;
        map.set(l.folder_id, cur);
      }
    }
    return { map, unfiledTotal, unfiledUnassigned, allUnassigned };
  }, [leads]);

  // Visible folders (Telecallers see folders containing their leads; Admin sees all folders)
  const visibleFolders = useMemo(() => {
    if (isManagerOrBuilder) return folders;
    return folders.filter((f) => (folderCounts.map.get(f.id)?.total || 0) > 0);
  }, [folders, isManagerOrBuilder, folderCounts]);

  // Leads scoped to selected Folder
  const folderScopedLeads = useMemo(() => {
    if (selectedFolderId === 'ALL') return leads;
    if (selectedFolderId === 'UNFILED') return leads.filter((l) => !l.folder_id);
    return leads.filter((l) => l.folder_id === selectedFolderId);
  }, [leads, selectedFolderId]);

  // Distinct upload dates inside the selected Folder (newest first)
  const uploadDateBuckets = useMemo(() => {
    const buckets = new Map<string, { dateKey: string; total: number; unassigned: number }>();
    for (const l of folderScopedLeads) {
      const key = getLocalDateKey(l.upload_date || l.created_at);
      if (!key) continue;
      const cur = buckets.get(key) || { dateKey: key, total: 0, unassigned: 0 };
      cur.total++;
      if (!l.assigned_to) cur.unassigned++;
      buckets.set(key, cur);
    }
    return Array.from(buckets.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [folderScopedLeads]);

  // Leads scoped to Folder + Upload Date
  const folderAndDateLeads = useMemo(() => {
    if (uploadDateFilter === 'ALL') return folderScopedLeads;
    return folderScopedLeads.filter((l) => getLocalDateKey(l.upload_date || l.created_at) === uploadDateFilter);
  }, [folderScopedLeads, uploadDateFilter]);

  // Counts for Segmented Tabs (based on active Folder + Date)
  const myLeadsCount = folderAndDateLeads.filter(
    (l) => l.assigned_to === user?.id || (user as any)?.sub === l.assigned_to
  ).length;
  const unassignedCount = folderAndDateLeads.filter((l) => !l.assigned_to).length;

  const activeFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (priorityFilter !== 'ALL' ? 1 : 0) +
    (projectFilter !== 'ALL' ? 1 : 0);

  const handleResetAllFilters = () => {
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setProjectFilter('ALL');
  };

  // Final Filtering (Folder + Upload Date + Scope + Secondary Filters + Search)
  const filteredLeads = useMemo(() => {
    return folderAndDateLeads.filter((lead) => {
      if (workspaceFilter === 'MINE') {
        const isMine = lead.assigned_to === user?.id || (user as any)?.sub === lead.assigned_to;
        if (!isMine) return false;
      } else if (workspaceFilter === 'UNASSIGNED') {
        if (lead.assigned_to) return false;
      }

      if (statusFilter !== 'ALL' && lead.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && lead.priority !== priorityFilter) return false;
      if (projectFilter !== 'ALL' && lead.project_id !== projectFilter) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = lead.name.toLowerCase().includes(q);
        const matchPhone = lead.phone?.toLowerCase().includes(q);
        const matchEmail = lead.email?.toLowerCase().includes(q);
        const matchCity = lead.city?.toLowerCase().includes(q);
        const matchTags = lead.tags?.some((t) => t.toLowerCase().includes(q));
        const matchAssignee = lead.assignee?.name.toLowerCase().includes(q);
        const matchFolder = lead.folder?.name.toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchEmail && !matchCity && !matchTags && !matchAssignee && !matchFolder) {
          return false;
        }
      }

      return true;
    });
  }, [folderAndDateLeads, workspaceFilter, user, statusFilter, priorityFilter, projectFilter, search]);

  const activeFolderObj = folders.find((f) => f.id === selectedFolderId);

  // ─── Folder CRUD Handlers ──────────────────────────────────
  const openCreateFolderModal = () => {
    setEditingFolder(null);
    setFolderNameInput('');
    setFolderColorInput(FOLDER_COLORS[0]);
    setFolderError('');
    setFolderModalOpen(true);
  };

  const openRenameFolderModal = (folder: CrmLeadFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingFolder(folder);
    setFolderNameInput(folder.name);
    setFolderColorInput(folder.color || FOLDER_COLORS[0]);
    setFolderError('');
    setFolderModalOpen(true);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = folderNameInput.trim();
    if (!trimmed) {
      setFolderError('Folder name is required');
      return;
    }

    try {
      setFolderSaving(true);
      setFolderError('');
      if (editingFolder) {
        const res = await crmApi.updateFolder(editingFolder.id, {
          name: trimmed,
          color: folderColorInput,
        });
        if (!res.success) {
          setFolderError((res as any)?.error?.message || 'Failed to update folder');
          return;
        }
        showToast(`Renamed folder to "${trimmed}"`);
      } else {
        const res = await crmApi.createFolder({
          name: trimmed,
          color: folderColorInput,
        });
        if (!res.success) {
          setFolderError((res as any)?.error?.message || 'Failed to create folder');
          return;
        }
        if (res.data) {
          setSelectedFolderId(res.data.id);
        }
        showToast(`Folder "${trimmed}" created`);
      }
      setFolderModalOpen(false);
      onRefreshLeads?.();
    } catch (err: any) {
      setFolderError(err?.message || 'Failed to save folder');
    } finally {
      setFolderSaving(false);
    }
  };

  const handleRequestDeleteFolder = (folder: CrmLeadFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    const count = folderCounts.map.get(folder.id)?.total || 0;
    setConfirmState({
      title: `Delete "${folder.name}"?`,
      message: count > 0
        ? `${count} lead${count === 1 ? '' : 's'} inside this folder will be moved to Unfiled (none deleted).`
        : 'This empty folder will be removed.',
      confirmLabel: 'Delete Folder',
      onConfirm: async () => {
        await crmApi.deleteFolder(folder.id);
        if (selectedFolderId === folder.id) {
          setSelectedFolderId('ALL');
        }
        showToast(`Folder "${folder.name}" deleted`);
        onRefreshLeads?.();
      },
    });
  };

  // ─── Quick Action Handlers ─────────────────────────────────
  const handleQuickInterested = async (lead: CrmLead) => {
    try {
      await crmApi.updateLead(lead.id, {
        status: 'QUALIFIED',
        activity_title: 'Marked as Interested (Qualified)',
        activity_type: 'NOTE',
      });
      showToast(`${lead.name} marked as Interested`);
      setQuickActionLeadId(null);
      onRefreshLeads?.();
    } catch (err: any) {
      alert(err.message || 'Failed to update lead');
    }
  };

  const handleQuickNotInterested = async (lead: CrmLead) => {
    try {
      await crmApi.updateLead(lead.id, {
        status: 'LOST',
        activity_title: 'Marked as Not Interested (Lost)',
        activity_type: 'NOTE',
      });
      showToast(`${lead.name} marked as Not Interested`);
      setQuickActionLeadId(null);
      onRefreshLeads?.();
    } catch (err: any) {
      alert(err.message || 'Failed to update lead');
    }
  };

  const handleQuickCallNotReceived = async (lead: CrmLead) => {
    try {
      await crmApi.updateLead(lead.id, {
        status: 'CONTACTED',
        last_contacted_at: new Date().toISOString(),
        activity_title: `Call Not Received — Attempted call to ${lead.phone || 'lead'}`,
        activity_type: 'CALL',
      } as any);
      showToast(`${lead.name} — Call Not Received logged`);
      setQuickActionLeadId(null);
      onRefreshLeads?.();
    } catch (err: any) {
      alert(err.message || 'Failed to update lead');
    }
  };

  const handleOutboundCallClick = (lead: CrmLead) => {
    crmApi.createActivity({
      lead_id: lead.id,
      type: 'CALL',
      title: `Outbound phone call dialed to ${lead.name} (${lead.phone || 'No phone'})`,
    }).catch(() => {});
  };

  // ─── Multi-select Handlers ─────────────────────────────────
  const handleToggleSelect = (leadId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedLeadIds((prev) =>
      prev.includes(leadId) ? prev.filter((id) => id !== leadId) : [...prev, leadId]
    );
  };

  const handleSelectAllFiltered = () => {
    if (selectedLeadIds.length === filteredLeads.length && filteredLeads.length > 0) {
      setSelectedLeadIds([]);
    } else {
      setSelectedLeadIds(filteredLeads.map((l) => l.id));
    }
  };

  const handleClearSelection = () => {
    setSelectedLeadIds([]);
    setBulkTelecallerId('');
  };

  // 1-tap Priority toggle
  const handleCyclePriority = async (lead: CrmLead, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextPriority: Record<string, 'LOW' | 'MEDIUM' | 'HIGH'> = {
      LOW: 'MEDIUM',
      MEDIUM: 'HIGH',
      HIGH: 'LOW',
    };
    const newPriority = nextPriority[lead.priority || 'MEDIUM'] || 'HIGH';
    try {
      await crmApi.updateLead(lead.id, { priority: newPriority });
      onRefreshLeads?.();
    } catch {
      // ignore
    }
  };

  // Quick single assign
  const handleQuickAssignSingle = async (leadId: string, targetUserId: string | null) => {
    try {
      if (targetUserId) {
        await crmApi.bulkUpdateLeads({
          lead_ids: [leadId],
          action: 'ASSIGN',
          assigned_to: targetUserId,
        });
      } else {
        await crmApi.bulkUpdateLeads({
          lead_ids: [leadId],
          action: 'UNASSIGN',
        });
      }
      setQuickAssignLeadId(null);
      onRefreshLeads?.();
    } catch (err: any) {
      alert(err.message || 'Failed to update lead assignee');
    }
  };

  // Bulk Assign to Telecaller
  const handleBulkAssign = async (targetUserId: string) => {
    if (!targetUserId || selectedLeadIds.length === 0) return;
    setBulkActionLoading(true);
    try {
      const res = await crmApi.bulkUpdateLeads({
        lead_ids: selectedLeadIds,
        action: 'ASSIGN',
        assigned_to: targetUserId,
      });
      if (res.success) {
        showToast(res.data?.message || `Assigned ${selectedLeadIds.length} leads`);
        setSelectedLeadIds([]);
        setBulkTelecallerId('');
        onRefreshLeads?.();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to assign leads');
    } finally {
      setBulkActionLoading(false);
    }
  };

  // Bulk Move to Folder
  const handleBulkMoveFolder = async (targetFolderId: string | null) => {
    if (selectedLeadIds.length === 0) return;
    setBulkActionLoading(true);
    try {
      const res = await crmApi.bulkUpdateLeads({
        lead_ids: selectedLeadIds,
        action: 'MOVE_FOLDER',
        folder_id: targetFolderId,
      });
      if (res.success) {
        showToast(res.data?.message || `Moved ${selectedLeadIds.length} leads`);
        setSelectedLeadIds([]);
        onRefreshLeads?.();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to move leads');
    } finally {
      setBulkActionLoading(false);
    }
  };

  // Bulk Unassign
  const handleBulkUnassign = async () => {
    if (selectedLeadIds.length === 0) return;
    setConfirmState({
      title: `Unassign ${selectedLeadIds.length} leads?`,
      message: 'Selected leads will be moved back to the Unassigned pool.',
      confirmLabel: 'Unassign',
      onConfirm: async () => {
        const res = await crmApi.bulkUpdateLeads({
          lead_ids: selectedLeadIds,
          action: 'UNASSIGN',
        });
        if (res.success) {
          showToast(`Unassigned ${selectedLeadIds.length} leads`);
          setSelectedLeadIds([]);
          onRefreshLeads?.();
        }
      },
    });
  };

  // Bulk Delete
  const handleBulkDelete = () => {
    if (selectedLeadIds.length === 0) return;
    setConfirmState({
      title: `Delete ${selectedLeadIds.length} lead${selectedLeadIds.length === 1 ? '' : 's'}?`,
      message: 'This permanently deletes the selected leads and cannot be undone.',
      confirmLabel: `Delete ${selectedLeadIds.length}`,
      onConfirm: async () => {
        const res = await crmApi.bulkUpdateLeads({
          lead_ids: selectedLeadIds,
          action: 'DELETE',
        });
        if (res.success) {
          showToast(`Deleted ${selectedLeadIds.length} leads`);
          setSelectedLeadIds([]);
          onRefreshLeads?.();
        }
      },
    });
  };

  // Single Delete with confirmation modal
  const handleSingleDelete = (lead: CrmLead, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmState({
      title: `Delete "${lead.name}"?`,
      message: 'This lead will be permanently removed.',
      confirmLabel: 'Delete Lead',
      onConfirm: async () => {
        await crmApi.deleteLead(lead.id);
        setSelectedLeadIds((prev) => prev.filter((id) => id !== lead.id));
        showToast(`Deleted "${lead.name}"`);
        onRefreshLeads?.();
      },
    });
  };

  const openWhatsApp = (phone: string, name: string, leadId?: string) => {
    const cleanPhone = phone.replace(/[^\d]/g, '');
    const message = encodeURIComponent(
      `Hello ${name}, thank you for your interest with Apni Estate. How can I assist you today?`
    );
    if (leadId) {
      crmApi.createActivity({
        lead_id: leadId,
        type: 'NOTE',
        title: `WhatsApp conversation initiated with ${name} (${cleanPhone})`,
      }).catch(() => {});
    }
    window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
  };

  const STATUS_PILLS = [
    { id: 'ALL', label: 'All Leads' },
    { id: 'NEW', label: 'New' },
    { id: 'CONTACTED', label: 'Contacted' },
    { id: 'QUALIFIED', label: 'Qualified' },
    { id: 'SITE_VISIT', label: 'Site Visit' },
    { id: 'NEGOTIATION', label: 'Negotiation' },
    { id: 'BOOKED', label: 'Booked' },
    { id: 'LOST', label: 'Lost' },
  ];

  const isFilteredScope = selectedFolderId !== 'ALL' || uploadDateFilter !== 'ALL' || activeFilterCount > 0 || Boolean(search.trim());

  return (
    <div className="space-y-4 relative">
      {/* Toast Notification */}
      {actionSuccessMsg && (
        <div className="fixed top-20 right-6 z-50 p-3.5 rounded-2xl bg-slate-900 text-white shadow-2xl flex items-center gap-2.5 border border-slate-700 animate-in slide-in-from-top-4 duration-200">
          <div className="size-7 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 size={16} />
          </div>
          <p className="text-xs font-bold">{actionSuccessMsg}</p>
        </div>
      )}

      {/* ─── 1. TOP HEADER & ACTION BUTTONS ───────────────────────── */}
      <div className="p-4 sm:p-5 bg-white rounded-3xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
            Leads
          </h2>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            {filteredLeads.length}
            {filteredLeads.length !== leads.length ? ` / ${leads.length}` : ''}
          </span>
          {activeFolderObj && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border bg-blue-50/70 text-[#2648E7] border-blue-200/80"
            >
              <Folder size={12} style={{ color: activeFolderObj.color || '#2648E7' }} />
              <span>{activeFolderObj.name}</span>
            </span>
          )}
          {uploadDateFilter !== 'ALL' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
              <Calendar size={12} />
              <span>{formatUploadDateLabel(uploadDateFilter)}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onOpenImportLeads && (
            <button
              type="button"
              onClick={onOpenImportLeads}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-all active:scale-95"
            >
              <UploadCloud size={14} className="text-[#2648E7]" />
              <span>Import</span>
            </button>
          )}

          {isManagerOrBuilder && (
            <button
              type="button"
              onClick={() => setIsDistributeModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold text-[#2648E7] bg-blue-50/80 hover:bg-blue-100 border border-blue-200/80 transition-all active:scale-95"
              title="Distribute Leads"
            >
              <Sparkles size={14} className="text-[#2648E7] shrink-0" />
              <span>Distribute</span>
              {unassignedCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-[#2648E7] text-white">
                  {unassignedCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAddLead}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-black text-white bg-gradient-to-r from-[#2648E7] to-[#4F6DFF] hover:opacity-95 shadow-md shadow-[#2648E7]/25 transition-all active:scale-95 shrink-0"
          >
            <Plus size={15} strokeWidth={2.5} className="shrink-0" />
            <span>Add Lead</span>
          </button>
        </div>
      </div>

      {/* ─── 2. LEAD FOLDERS (Clean, Structured, Zero Subtitles) ─── */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Folder size={15} className="text-[#2648E7]" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-700">
              Folders
            </span>
          </div>
          {isManagerOrBuilder && (
            <button
              type="button"
              onClick={openCreateFolderModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#2648E7] bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-all active:scale-95"
            >
              <FolderPlus size={14} />
              <span>New Folder</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {/* All Leads Folder */}
          <div
            onClick={() => setSelectedFolderId('ALL')}
            role="button"
            tabIndex={0}
            className={`group p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
              selectedFolderId === 'ALL'
                ? 'border-[#2648E7] bg-blue-50/50 ring-2 ring-[#2648E7]/15 shadow-xs'
                : 'border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-8 rounded-xl bg-[#2648E7]/10 text-[#2648E7] flex items-center justify-center shrink-0">
                <Layers size={16} />
              </div>
              <div className="min-w-0">
                <p className={`text-xs font-bold truncate ${selectedFolderId === 'ALL' ? 'text-[#2648E7]' : 'text-slate-900'}`}>
                  All Leads
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[11px] font-black text-slate-700">{leads.length}</span>
                  {isManagerOrBuilder && folderCounts.allUnassigned > 0 && (
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800">
                      {folderCounts.allUnassigned} free
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Custom Folders */}
          {visibleFolders.map((folder) => {
            const stats = folderCounts.map.get(folder.id) || { total: 0, unassigned: 0 };
            const isSelected = selectedFolderId === folder.id;
            const fColor = folder.color || '#2648E7';

            return (
              <div
                key={folder.id}
                onClick={() => setSelectedFolderId(folder.id)}
                role="button"
                tabIndex={0}
                className={`group relative p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'border-[#2648E7] bg-blue-50/50 ring-2 ring-[#2648E7]/15 shadow-xs'
                    : 'border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="size-8 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${fColor}18`, color: fColor }}
                  >
                    <Folder size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className={`text-xs font-bold truncate ${isSelected ? 'text-[#2648E7]' : 'text-slate-900'}`}>
                      {folder.name}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[11px] font-black text-slate-700">{stats.total}</span>
                      {isManagerOrBuilder && stats.unassigned > 0 && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800">
                          {stats.unassigned} free
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isManagerOrBuilder && (
                  <div
                    className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => openRenameFolderModal(folder, e)}
                      className="p-1 rounded-lg text-slate-400 hover:text-[#2648E7] hover:bg-blue-50 transition-colors"
                      title="Rename Folder"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleRequestDeleteFolder(folder, e)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="Delete Folder"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Unfiled Bucket (when unorganized leads exist) */}
          {folderCounts.unfiledTotal > 0 && (
            <div
              onClick={() => setSelectedFolderId('UNFILED')}
              role="button"
              tabIndex={0}
              className={`group p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                selectedFolderId === 'UNFILED'
                  ? 'border-[#2648E7] bg-blue-50/50 ring-2 ring-[#2648E7]/15 shadow-xs'
                  : 'border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 rounded-xl bg-slate-200/70 text-slate-600 flex items-center justify-center shrink-0">
                  <FolderOpen size={16} />
                </div>
                <div className="min-w-0">
                  <p className={`text-xs font-bold truncate ${selectedFolderId === 'UNFILED' ? 'text-[#2648E7]' : 'text-slate-700'}`}>
                    Unfiled
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[11px] font-black text-slate-700">{folderCounts.unfiledTotal}</span>
                    {isManagerOrBuilder && folderCounts.unfiledUnassigned > 0 && (
                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800">
                        {folderCounts.unfiledUnassigned} free
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ─── DATE-WISE RECORDS BAR (Scoped to Active Folder) ────── */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5 flex-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
              <Calendar size={13} className="text-[#2648E7]" />
              <span>Upload Date:</span>
            </span>

            <button
              type="button"
              onClick={() => {
                setUploadDateFilter('ALL');
                setSelectedLeadIds([]);
              }}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                uploadDateFilter === 'ALL'
                  ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All ({folderScopedLeads.length})
            </button>

            {uploadDateBuckets.map((b) => {
              const isActive = uploadDateFilter === b.dateKey;
              return (
                <button
                  key={b.dateKey}
                  type="button"
                  onClick={() => {
                    setUploadDateFilter(b.dateKey);
                    setSelectedLeadIds([]);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                    isActive
                      ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{formatUploadDateLabel(b.dateKey)}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {b.total}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Direct Date Picker for jumping to any specific date */}
          <div className="flex items-center gap-1.5 shrink-0">
            <input
              type="date"
              value={uploadDateFilter === 'ALL' ? '' : uploadDateFilter}
              onChange={(e) => {
                setUploadDateFilter(e.target.value || 'ALL');
                setSelectedLeadIds([]);
              }}
              className="px-2.5 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#2648E7] text-slate-700"
              title="Filter by exact upload date"
            />
            {uploadDateFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => {
                  setUploadDateFilter('ALL');
                  setSelectedLeadIds([]);
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Clear date filter"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ─── 3. WORKSPACE SEGMENTED SWITCHER (Manager / Builder) ─── */}
      {isManagerOrBuilder && (
        <div className="flex bg-slate-200/70 p-1 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => setWorkspaceFilter('ALL')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all ${
              workspaceFilter === 'ALL'
                ? 'bg-white text-[#2648E7] shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users size={14} />
            <span>All</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700">
              {folderAndDateLeads.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceFilter('MINE')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all ${
              workspaceFilter === 'MINE'
                ? 'bg-white text-[#2648E7] shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserIcon size={14} />
            <span>Mine</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                myLeadsCount > 0 ? 'bg-blue-100 text-[#2648E7] font-black' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {myLeadsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceFilter('UNASSIGNED')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all ${
              workspaceFilter === 'UNASSIGNED'
                ? 'bg-white text-amber-700 shadow-sm font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertCircle size={14} />
            <span>Unassigned</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                unassignedCount > 0 ? 'bg-amber-100 text-amber-800 font-black' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {unassignedCount}
            </span>
          </button>
        </div>
      )}

      {/* ─── 4. SEARCH, FILTERS & SELECT ALL BAR ──────────────────── */}
      <div className="bg-white p-3 sm:p-4 rounded-3xl border border-slate-200/80 shadow-sm space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, city, telecaller..."
              className="w-full pl-9 pr-8 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] transition-all font-medium"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsFilterModalOpen(true)}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all border shrink-0 active:scale-95 ${
              activeFilterCount > 0
                ? 'bg-blue-50 text-[#2648E7] border-blue-200 shadow-sm'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-sm'
            }`}
          >
            <Filter size={15} className={activeFilterCount > 0 ? 'text-[#2648E7]' : 'text-slate-500'} />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="size-4.5 px-1 rounded-full bg-[#2648E7] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {activeFilterCount}
              </span>
            )}
          </button>

          <div className="flex items-center bg-slate-100 p-1 rounded-2xl shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 sm:px-2 rounded-xl transition-all flex items-center justify-center ${
                viewMode === 'table' ? 'bg-white text-[#2648E7] shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
              title="Table View"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 sm:px-2 rounded-xl transition-all flex items-center justify-center ${
                viewMode === 'grid' ? 'bg-white text-[#2648E7] shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
              title="Grid View"
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>

        {/* Active Secondary Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5 text-xs">
            {statusFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-50 text-[#2648E7] text-[11px] font-bold border border-blue-200/80">
                <span>Status: {statusFilter}</span>
                <button type="button" onClick={() => setStatusFilter('ALL')} className="hover:opacity-75">
                  <X size={12} />
                </button>
              </span>
            )}
            {priorityFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200/80">
                <span>Priority: {priorityFilter}</span>
                <button type="button" onClick={() => setPriorityFilter('ALL')} className="hover:opacity-75">
                  <X size={12} />
                </button>
              </span>
            )}
            {projectFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-50 text-purple-700 text-[11px] font-bold border border-purple-200/80">
                <span>Project: {projects.find((p) => p.id === projectFilter)?.name || 'Selected'}</span>
                <button type="button" onClick={() => setProjectFilter('ALL')} className="hover:opacity-75">
                  <X size={12} />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="text-[11px] font-bold text-red-600 hover:underline ml-1"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Select All Row */}
        {isManagerOrBuilder && filteredLeads.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              className="flex items-center gap-2 font-bold text-slate-700 hover:text-[#2648E7]"
            >
              <div
                className={`size-4 rounded border flex items-center justify-center transition-all ${
                  selectedLeadIds.length === filteredLeads.length && filteredLeads.length > 0
                    ? 'bg-[#2648E7] border-[#2648E7] text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {selectedLeadIds.length === filteredLeads.length && filteredLeads.length > 0 && (
                  <CheckSquare size={13} className="text-white" />
                )}
              </div>
              <span>
                {selectedLeadIds.length === filteredLeads.length && filteredLeads.length > 0
                  ? 'Deselect All'
                  : `Select All (${filteredLeads.length})`}
              </span>
            </button>

            {selectedLeadIds.length > 0 && (
              <span className="font-black text-[#2648E7]">
                {selectedLeadIds.length} selected
              </span>
            )}
          </div>
        )}
      </div>

      {/* ─── 5. STICKY BULK ASSIGNMENT & DELETE BAR ────────────────── */}
      {selectedLeadIds.length > 0 && isManagerOrBuilder && (
        <div className="sticky top-4 z-40 p-3.5 rounded-3xl bg-slate-900 text-white shadow-2xl border border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3 animate-in slide-in-from-top-3 duration-200">
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-xl bg-[#2648E7] text-white font-black text-xs flex items-center justify-center shrink-0">
              {selectedLeadIds.length}
            </div>
            <p className="text-xs font-bold text-white">
              {selectedLeadIds.length} Lead{selectedLeadIds.length > 1 ? 's' : ''} Selected
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Assign to Specific Telecaller */}
            <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-xl p-1">
              <select
                disabled={bulkActionLoading}
                value={bulkTelecallerId}
                onChange={(e) => setBulkTelecallerId(e.target.value)}
                className="px-2 py-1 text-xs font-bold bg-slate-800 text-white focus:outline-none cursor-pointer"
              >
                <option value="">Select Telecaller...</option>
                {user && <option value={user.id}>Myself ({user.name})</option>}
                {teamMembers
                  .filter((m) => m.id !== user?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.assigned_leads_count})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={bulkActionLoading || !bulkTelecallerId}
                onClick={() => handleBulkAssign(bulkTelecallerId)}
                className="px-3 py-1 rounded-lg text-xs font-black bg-[#2648E7] hover:bg-[#1e3bbd] text-white disabled:opacity-40 transition-colors"
              >
                Assign
              </button>
            </div>

            {/* Move to Folder */}
            <select
              disabled={bulkActionLoading}
              defaultValue=""
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                handleBulkMoveFolder(val === '__UNFILED__' ? null : val);
                e.target.value = '';
              }}
              className="px-3 py-1.5 text-xs font-bold bg-slate-800 text-white border border-slate-700 rounded-xl focus:outline-none cursor-pointer"
            >
              <option value="">Move to Folder...</option>
              <option value="__UNFILED__">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            {/* Smart Distribute */}
            <button
              type="button"
              disabled={bulkActionLoading}
              onClick={() => setIsDistributeModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 transition-all"
            >
              <Sparkles size={13} />
              <span>Distribute</span>
            </button>

            {/* Unassign */}
            <button
              type="button"
              disabled={bulkActionLoading}
              onClick={handleBulkUnassign}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-colors"
              title="Unassign selected leads"
            >
              <UserX size={13} />
              <span>Unassign</span>
            </button>

            {/* Bulk Delete */}
            <button
              type="button"
              disabled={bulkActionLoading}
              onClick={handleBulkDelete}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 transition-colors"
              title="Delete Selected Leads"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>

            <button
              type="button"
              onClick={handleClearSelection}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              title="Deselect All"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ─── 6. LEADS DIRECTORY CONTENT ───────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200">
          <div className="w-8 h-8 rounded-full border-4 border-[#2648E7] border-t-transparent animate-spin" />
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 text-center">
          <UserCheck size={36} className="text-slate-300 mb-3" />
          <h3 className="text-sm font-bold text-slate-800">No leads found</h3>
          <div className="flex items-center gap-2 mt-4">
            {(selectedFolderId !== 'ALL' || uploadDateFilter !== 'ALL' || activeFilterCount > 0 || search) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFolderId('ALL');
                  setUploadDateFilter('ALL');
                  handleResetAllFilters();
                  setSearch('');
                }}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAddLead}
              className="px-4 py-2 text-xs font-bold text-white bg-[#2648E7] rounded-xl hover:bg-[#1e3bbd] shadow-sm"
            >
              Add Lead
            </button>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        /* ─── TABLE VIEW ─────────────────────────── */
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200/80">
                <tr>
                  {isManagerOrBuilder && <th className="py-3.5 pl-4 pr-1 w-10"></th>}
                  <th className="p-3.5">Lead</th>
                  <th className="p-3.5">Contact</th>
                  <th className="p-3.5">Folder & Upload Date</th>
                  <th className="p-3.5">Telecaller</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-center">Priority</th>
                  <th className="p-3.5">Budget / Project</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => {
                  const isSelected = selectedLeadIds.includes(lead.id);
                  const uploadDateStr = formatUploadDateLabel(lead.upload_date || lead.created_at);

                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50/80 transition-colors group cursor-pointer ${
                        isSelected ? 'bg-blue-50/40' : ''
                      }`}
                      onClick={() => onSelectLead(lead.id)}
                    >
                      {/* Checkbox */}
                      {isManagerOrBuilder && (
                        <td className="py-3.5 pl-4 pr-1" onClick={(e) => handleToggleSelect(lead.id, e)}>
                          <div
                            className={`size-4 rounded border flex items-center justify-center transition-all ${
                              isSelected
                                ? 'bg-[#2648E7] border-[#2648E7] text-white'
                                : 'border-slate-300 hover:border-slate-400 bg-white'
                            }`}
                          >
                            {isSelected && <CheckSquare size={13} className="text-white" />}
                          </div>
                        </td>
                      )}

                      {/* Lead Name + Avatar */}
                      <td className="p-3.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-black text-[11px] shrink-0 shadow-xs"
                            style={{ backgroundColor: lead.avatar_color || '#2648E7' }}
                          >
                            {lead.initials || lead.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 group-hover:text-[#2648E7] transition-colors truncate max-w-[160px]">
                              {lead.name}
                            </p>
                            {lead.city && <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{lead.city}</p>}
                          </div>
                        </div>
                      </td>

                      {/* Quick Call & WA */}
                      <td className="p-3.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          {lead.phone ? (
                            <>
                              <a
                                href={`tel:${lead.phone}`}
                                onClick={() => handleOutboundCallClick(lead)}
                                className="p-1.5 rounded-lg bg-blue-50 text-[#2648E7] hover:bg-blue-100 transition-colors"
                                title={`Call ${lead.phone}`}
                              >
                                <Phone size={13} />
                              </a>
                              <button
                                onClick={() => openWhatsApp(lead.phone!, lead.name, lead.id)}
                                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors"
                                title={`WhatsApp ${lead.phone}`}
                              >
                                <MessageCircle size={13} />
                              </button>
                              <span className="text-slate-700 font-semibold whitespace-nowrap">{lead.phone}</span>
                            </>
                          ) : (
                            <span className="text-slate-400 italic">No phone</span>
                          )}
                        </div>
                      </td>

                      {/* Folder & Upload Date */}
                      <td className="p-3.5">
                        <div className="space-y-1">
                          {lead.folder ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border bg-slate-50 border-slate-200/80 text-slate-700 max-w-[140px]"
                            >
                              <span
                                className="size-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: lead.folder.color || '#2648E7' }}
                              />
                              <span className="truncate">{lead.folder.name}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500">
                              Unfiled
                            </span>
                          )}
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium whitespace-nowrap">
                            <Calendar size={11} className="text-slate-400" />
                            <span>{uploadDateStr}</span>
                          </div>
                        </div>
                      </td>

                      {/* Assigned Telecaller */}
                      <td className="p-3.5" onClick={(e) => e.stopPropagation()}>
                        {isManagerOrBuilder ? (
                          <div className="relative inline-block">
                            {quickAssignLeadId === lead.id ? (
                              <div className="flex items-center gap-1 bg-white border border-[#2648E7] rounded-xl p-1 shadow-lg z-30">
                                <select
                                  autoFocus
                                  defaultValue={lead.assigned_to || ''}
                                  onChange={(e) => handleQuickAssignSingle(lead.id, e.target.value || null)}
                                  className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none pr-1"
                                >
                                  <option value="">Unassigned</option>
                                  {user && <option value={user.id}>Myself ({user.name})</option>}
                                  {teamMembers
                                    .filter((m) => m.id !== user?.id)
                                    .map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.name} ({m.assigned_leads_count})
                                      </option>
                                    ))}
                                </select>
                                <button
                                  onClick={() => setQuickAssignLeadId(null)}
                                  className="p-1 text-slate-400 hover:text-slate-600"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : lead.assignee ? (
                              <button
                                onClick={() => setQuickAssignLeadId(lead.id)}
                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#2648E7] transition-colors border border-slate-200/60"
                                title="Click to reassign"
                              >
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                <span className="font-bold text-xs truncate max-w-[110px]">{lead.assignee.name}</span>
                                <ChevronDown size={11} className="text-slate-400" />
                              </button>
                            ) : (
                              <button
                                onClick={() => setQuickAssignLeadId(lead.id)}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold border border-amber-200 transition-colors text-xs"
                                title="Assign telecaller"
                              >
                                <UserPlus size={12} className="text-amber-600" />
                                <span>Assign</span>
                              </button>
                            )}
                          </div>
                        ) : lead.assignee ? (
                          <span className="font-bold text-slate-800">{lead.assignee.name}</span>
                        ) : (
                          <span className="text-amber-600 font-bold italic">Unassigned</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap ${
                            lead.status === 'BOOKED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : lead.status === 'SITE_VISIT'
                              ? 'bg-amber-100 text-amber-800'
                              : lead.status === 'CONTACTED'
                              ? 'bg-purple-100 text-purple-800'
                              : lead.status === 'QUALIFIED'
                              ? 'bg-indigo-100 text-indigo-800'
                              : lead.status === 'NEGOTIATION'
                              ? 'bg-orange-100 text-orange-800'
                              : lead.status === 'LOST'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {lead.status}
                        </span>
                      </td>

                      {/* Priority */}
                      <td className="p-3.5 text-center" onClick={(e) => handleCyclePriority(lead, e)}>
                        <button
                          type="button"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-black transition-all hover:scale-105 ${
                            lead.priority === 'HIGH'
                              ? 'bg-red-50 text-red-600 border border-red-200'
                              : lead.priority === 'MEDIUM'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                          title="Tap to cycle Priority"
                        >
                          {lead.priority === 'HIGH' ? (
                            <>
                              <Flame size={11} className="text-red-500" />
                              <span>Hot</span>
                            </>
                          ) : lead.priority === 'MEDIUM' ? (
                            <>
                              <Zap size={11} className="text-amber-500" />
                              <span>Warm</span>
                            </>
                          ) : (
                            <>
                              <Sprout size={11} className="text-emerald-500" />
                              <span>Cold</span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* Budget / Project */}
                      <td className="p-3.5">
                        <p className="font-bold text-slate-800 truncate max-w-[120px]">{lead.budget || '—'}</p>
                        <p className="text-[10px] text-slate-400 truncate max-w-[120px]">
                          {lead.project?.name || lead.type}
                        </p>
                      </td>

                      {/* Actions */}
                      <td className="p-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="relative flex items-center justify-end gap-1">
                          <button
                            onClick={() => setQuickActionLeadId(quickActionLeadId === lead.id ? null : lead.id)}
                            className="p-1.5 rounded-xl text-slate-500 hover:text-[#2648E7] hover:bg-slate-100 transition-colors"
                            title="Quick Actions"
                          >
                            <MoreVertical size={15} />
                          </button>
                          {isManagerOrBuilder && (
                            <button
                              onClick={(e) => handleSingleDelete(lead, e)}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              title="Delete Lead"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}

                          {quickActionLeadId === lead.id && (
                            <div
                              ref={quickActionRef}
                              className="absolute right-0 top-full mt-1 z-50 w-52 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-top-1 duration-150"
                            >
                              <div className="py-1">
                                <button
                                  onClick={() => handleQuickInterested(lead)}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors text-left"
                                >
                                  <ThumbsUp size={14} className="text-emerald-600" />
                                  <span>Interested</span>
                                </button>
                                <button
                                  onClick={() => handleQuickNotInterested(lead)}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 transition-colors text-left"
                                >
                                  <ThumbsDown size={14} className="text-red-600" />
                                  <span>Not Interested</span>
                                </button>
                                <div className="border-t border-slate-100 my-0.5" />
                                {lead.phone && (
                                  <button
                                    onClick={() => {
                                      openWhatsApp(lead.phone!, lead.name, lead.id);
                                      setQuickActionLeadId(null);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors text-left"
                                  >
                                    <MessageCircle size={14} className="text-emerald-600" />
                                    <span>WhatsApp</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    onOpenAddFollowup?.(lead.id);
                                    setQuickActionLeadId(null);
                                  }}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-[#2648E7] hover:bg-blue-50 transition-colors text-left"
                                >
                                  <CalendarPlus size={14} className="text-[#2648E7]" />
                                  <span>Follow Up</span>
                                </button>
                                <div className="border-t border-slate-100 my-0.5" />
                                <button
                                  onClick={() => handleQuickCallNotReceived(lead)}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-amber-700 hover:bg-amber-50 transition-colors text-left"
                                >
                                  <PhoneOff size={14} className="text-amber-600" />
                                  <span>Call Not Received</span>
                                </button>
                                <div className="border-t border-slate-100 my-0.5" />
                                <button
                                  onClick={() => {
                                    onOpenEditLead(lead);
                                    setQuickActionLeadId(null);
                                  }}
                                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors text-left"
                                >
                                  <Edit3 size={14} className="text-slate-500" />
                                  <span>Edit Lead</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ─── GRID CARD VIEW ─────────────────────────── */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredLeads.map((lead) => {
            const isSelected = selectedLeadIds.includes(lead.id);
            const uploadDateStr = formatUploadDateLabel(lead.upload_date || lead.created_at);

            return (
              <div
                key={lead.id}
                onClick={() => onSelectLead(lead.id)}
                className={`p-4 rounded-3xl bg-white border shadow-sm hover:shadow-md cursor-pointer transition-all space-y-3 flex flex-col justify-between relative ${
                  isSelected
                    ? 'border-[#2648E7] ring-2 ring-[#2648E7]/20 bg-blue-50/20'
                    : 'border-slate-200/80 hover:border-[#2648E7]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isManagerOrBuilder && (
                        <div
                          className={`size-5 rounded-lg border flex items-center justify-center transition-all shrink-0 ${
                            isSelected
                              ? 'bg-[#2648E7] border-[#2648E7] text-white'
                              : 'border-slate-300 bg-white hover:border-slate-400'
                          }`}
                          onClick={(e) => handleToggleSelect(lead.id, e)}
                        >
                          {isSelected && <CheckSquare size={13} className="text-white" />}
                        </div>
                      )}

                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-xs shrink-0 shadow-xs"
                        style={{ backgroundColor: lead.avatar_color || '#2648E7' }}
                      >
                        {lead.initials || lead.name.slice(0, 2).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <p className="font-black text-slate-900 text-sm hover:text-[#2648E7] transition-colors truncate">
                          {lead.name}
                        </p>
                        {lead.city && <p className="text-[11px] text-slate-400 truncate">{lead.city}</p>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleCyclePriority(lead, e)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0 ${
                        lead.priority === 'HIGH'
                          ? 'bg-red-50 text-red-600 border border-red-200'
                          : lead.priority === 'MEDIUM'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {lead.priority === 'HIGH' ? 'Hot' : lead.priority === 'MEDIUM' ? 'Warm' : 'Cold'}
                    </button>
                  </div>

                  {/* Folder & Upload Date Pills */}
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                    {lead.folder ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold bg-slate-50 border border-slate-200/80 text-slate-700 truncate">
                        <span
                          className="size-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: lead.folder.color || '#2648E7' }}
                        />
                        <span className="truncate">{lead.folder.name}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md font-semibold bg-slate-100 text-slate-500">
                        Unfiled
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-slate-500 font-medium shrink-0">
                      <Calendar size={11} className="text-slate-400" />
                      <span>{uploadDateStr}</span>
                    </span>
                  </div>

                  {/* Assignee Badge */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs" onClick={(e) => e.stopPropagation()}>
                    <span className="text-slate-400 font-medium">Telecaller:</span>
                    {isManagerOrBuilder && quickAssignLeadId === lead.id ? (
                      <div className="flex items-center gap-1 bg-white border border-[#2648E7] rounded-lg px-1.5 py-0.5">
                        <select
                          autoFocus
                          defaultValue={lead.assigned_to || ''}
                          onChange={(e) => handleQuickAssignSingle(lead.id, e.target.value || null)}
                          className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none"
                        >
                          <option value="">Unassigned</option>
                          {user && <option value={user.id}>Myself ({user.name})</option>}
                          {teamMembers
                            .filter((m) => m.id !== user?.id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                        <button onClick={() => setQuickAssignLeadId(null)} className="text-slate-400">
                          <X size={12} />
                        </button>
                      </div>
                    ) : lead.assignee ? (
                      <button
                        type="button"
                        onClick={() => isManagerOrBuilder && setQuickAssignLeadId(lead.id)}
                        className="font-bold text-slate-800 flex items-center gap-1.5 hover:text-[#2648E7]"
                      >
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        <span>{lead.assignee.name}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => isManagerOrBuilder && setQuickAssignLeadId(lead.id)}
                        className="text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 text-[11px]"
                      >
                        {isManagerOrBuilder ? 'Assign' : 'Unassigned'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {lead.phone && (
                      <>
                        <a
                          href={`tel:${lead.phone}`}
                          onClick={() => handleOutboundCallClick(lead)}
                          className="p-1.5 rounded-xl bg-blue-50 text-[#2648E7] hover:bg-blue-100 transition-colors"
                        >
                          <Phone size={13} />
                        </a>
                        <button
                          onClick={() => openWhatsApp(lead.phone!, lead.name, lead.id)}
                          className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle size={13} />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1 relative" onClick={(e) => e.stopPropagation()}>
                    {isManagerOrBuilder && (
                      <button
                        onClick={(e) => handleSingleDelete(lead, e)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Delete Lead"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => setQuickActionLeadId(quickActionLeadId === lead.id ? null : lead.id)}
                      className="p-1.5 rounded-xl text-slate-500 hover:text-[#2648E7] hover:bg-slate-100 transition-colors"
                      title="Quick Actions"
                    >
                      <MoreVertical size={16} />
                    </button>

                    {quickActionLeadId === lead.id && (
                      <div
                        ref={quickActionRef}
                        className="absolute right-0 bottom-full mb-1 z-50 w-52 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-bottom-1 duration-150"
                      >
                        <div className="py-1">
                          <button
                            onClick={() => handleQuickInterested(lead)}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors text-left"
                          >
                            <ThumbsUp size={14} className="text-emerald-600" />
                            <span>Interested</span>
                          </button>
                          <button
                            onClick={() => handleQuickNotInterested(lead)}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 transition-colors text-left"
                          >
                            <ThumbsDown size={14} className="text-red-600" />
                            <span>Not Interested</span>
                          </button>
                          <div className="border-t border-slate-100 my-0.5" />
                          {lead.phone && (
                            <button
                              onClick={() => {
                                openWhatsApp(lead.phone!, lead.name, lead.id);
                                setQuickActionLeadId(null);
                              }}
                              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors text-left"
                            >
                              <MessageCircle size={14} className="text-emerald-600" />
                              <span>WhatsApp</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              onOpenAddFollowup?.(lead.id);
                              setQuickActionLeadId(null);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-[#2648E7] hover:bg-blue-50 transition-colors text-left"
                          >
                            <CalendarPlus size={14} className="text-[#2648E7]" />
                            <span>Follow Up</span>
                          </button>
                          <div className="border-t border-slate-100 my-0.5" />
                          <button
                            onClick={() => handleQuickCallNotReceived(lead)}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-amber-700 hover:bg-amber-50 transition-colors text-left"
                          >
                            <PhoneOff size={14} className="text-amber-600" />
                            <span>Call Not Received</span>
                          </button>
                          <div className="border-t border-slate-100 my-0.5" />
                          <button
                            onClick={() => {
                              onOpenEditLead(lead);
                              setQuickActionLeadId(null);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors text-left"
                          >
                            <Edit3 size={14} className="text-slate-500" />
                            <span>Edit Lead</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── CREATE / RENAME FOLDER MODAL ─────────────────────────── */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <form
            onSubmit={handleSaveFolder}
            className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2">
                <FolderPlus size={17} className="text-[#2648E7]" />
                <h3 className="text-sm font-black text-slate-900">
                  {editingFolder ? 'Rename Folder' : 'New Folder'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {folderError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {folderError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Folder Name *</label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  placeholder="e.g. Meta Ads - Dec"
                  className="w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Color Tag</label>
                <div className="flex items-center gap-2.5">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFolderColorInput(c)}
                      className={`size-7 rounded-full transition-transform ${
                        folderColorInput === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={folderSaving}
                className="px-5 py-2 rounded-xl text-xs font-black text-white bg-[#2648E7] hover:bg-[#1e3bbd] shadow-sm disabled:opacity-50"
              >
                {folderSaving ? 'Saving...' : editingFolder ? 'Save' : 'Create Folder'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ─── DELETE CONFIRMATION MODAL ────────────────────────────── */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 space-y-2">
              <h3 className="text-base font-black text-slate-900">{confirmState.title}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{confirmState.message}</p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmLoading}
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmLoading}
                onClick={async () => {
                  try {
                    setConfirmLoading(true);
                    await confirmState.onConfirm();
                    setConfirmState(null);
                  } catch (err: any) {
                    alert(err?.message || 'Action failed');
                  } finally {
                    setConfirmLoading(false);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-black text-white bg-red-600 hover:bg-red-700 shadow-sm disabled:opacity-50"
              >
                {confirmLoading ? 'Working...' : confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── SMART LEAD DISTRIBUTION WIZARD MODAL ─────────────────── */}
      <DistributeLeadsModal
        isOpen={isDistributeModalOpen}
        onClose={() => setIsDistributeModalOpen(false)}
        onSuccess={() => {
          setSelectedLeadIds([]);
          onRefreshLeads?.();
          showToast('Leads distributed across the sales team');
        }}
        selectedLeadIds={selectedLeadIds}
        allLeads={filteredLeads}
        unassignedCount={unassignedCount}
        isFilteredView={isFilteredScope}
      />

      {/* ─── FILTER MODAL / BOTTOM SHEET ──────────────────────────── */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh] animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <div className="flex items-center gap-2">
                <Filter size={18} className="text-[#2648E7]" />
                <h3 className="text-base font-black text-slate-900">Filter Leads</h3>
                {activeFilterCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#2648E7] text-white">
                    {activeFilterCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetAllFilters}
                    className="text-xs font-bold text-red-600 hover:underline px-2 py-1"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2.5">
                  Stage
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STATUS_PILLS.map((p) => {
                    const count = p.id === 'ALL'
                      ? folderAndDateLeads.length
                      : folderAndDateLeads.filter((l) => l.status === p.id).length;
                    const isSelected = statusFilter === p.id;

                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setStatusFilter(p.id)}
                        className={`p-2.5 rounded-2xl text-xs font-bold transition-all flex items-center justify-between border ${
                          isSelected
                            ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-md shadow-[#2648E7]/25 font-black'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80'
                        }`}
                      >
                        <span className="truncate">{p.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded-full ml-1 ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2.5">
                  Priority
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'ALL', label: 'All' },
                    { id: 'HIGH', label: 'Hot' },
                    { id: 'MEDIUM', label: 'Warm' },
                    { id: 'LOW', label: 'Cold' },
                  ].map((p) => {
                    const isSelected = priorityFilter === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPriorityFilter(p.id)}
                        className={`p-2.5 rounded-2xl text-xs font-bold transition-all flex items-center justify-center border ${
                          isSelected
                            ? 'bg-[#2648E7] text-white border-[#2648E7] shadow-md shadow-[#2648E7]/25 font-black'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80'
                        }`}
                      >
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2.5">
                  Project
                </label>
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7]"
                >
                  <option value="ALL">All Projects ({projects.length})</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/50 shrink-0">
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="flex-1 px-5 py-2.5 rounded-2xl text-xs font-black text-white bg-[#2648E7] hover:bg-[#1f3bbd] shadow-md shadow-[#2648E7]/25 transition-all text-center"
              >
                Show {filteredLeads.length} Leads
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
