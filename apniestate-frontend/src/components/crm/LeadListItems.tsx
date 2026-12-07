import React from 'react';
import {
  Phone,
  MessageCircle,
  Trash2,
  CheckSquare,
  UserPlus,
  ChevronDown,
  X,
  Flame,
  Zap,
  Sprout,
  MoreVertical,
  ThumbsUp,
  ThumbsDown,
  PhoneOff,
  CalendarPlus,
  Calendar,
  Edit3,
} from 'lucide-react';
import type { CrmLead, CrmTeamMember } from '@/api/crm';

export interface LeadItemSharedProps {
  lead: CrmLead;
  uploadDateStr: string;
  isSelected: boolean;
  isManagerOrBuilder: boolean;
  isQuickAssignOpen: boolean;
  isQuickActionOpen: boolean;
  currentUserId?: string;
  currentUserName?: string;
  otherTeamMembers: CrmTeamMember[];
  quickActionRef: React.RefObject<HTMLDivElement | null>;
  onSelectLead: (leadId: string) => void;
  onToggleSelect: (leadId: string, e: React.MouseEvent) => void;
  onOutboundCallClick: (lead: CrmLead) => void;
  onOpenWhatsApp: (phone: string, name: string, leadId?: string) => void;
  onOpenQuickAssign: (leadId: string | null) => void;
  onQuickAssignSingle: (leadId: string, targetUserId: string | null) => void;
  onCyclePriority: (lead: CrmLead, e: React.MouseEvent) => void;
  onToggleQuickAction: (leadId: string) => void;
  onCloseQuickAction: () => void;
  onSingleDelete: (lead: CrmLead, e: React.MouseEvent) => void;
  onQuickInterested: (lead: CrmLead) => void;
  onQuickNotInterested: (lead: CrmLead) => void;
  onQuickCallNotReceived: (lead: CrmLead) => void;
  onOpenAddFollowup?: (leadId: string) => void;
  onOpenEditLead: (lead: CrmLead) => void;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  BOOKED: 'bg-emerald-100 text-emerald-800',
  SITE_VISIT: 'bg-amber-100 text-amber-800',
  CONTACTED: 'bg-purple-100 text-purple-800',
  QUALIFIED: 'bg-indigo-100 text-indigo-800',
  NEGOTIATION: 'bg-orange-100 text-orange-800',
  LOST: 'bg-red-100 text-red-800',
};

function QuickActionsDropdown({
  lead,
  quickActionRef,
  onQuickInterested,
  onQuickNotInterested,
  onOpenWhatsApp,
  onOpenAddFollowup,
  onQuickCallNotReceived,
  onOpenEditLead,
  onCloseQuickAction,
  positionClass,
}: {
  lead: CrmLead;
  quickActionRef: React.RefObject<HTMLDivElement | null>;
  onQuickInterested: (lead: CrmLead) => void;
  onQuickNotInterested: (lead: CrmLead) => void;
  onOpenWhatsApp: (phone: string, name: string, leadId?: string) => void;
  onOpenAddFollowup?: (leadId: string) => void;
  onQuickCallNotReceived: (lead: CrmLead) => void;
  onOpenEditLead: (lead: CrmLead) => void;
  onCloseQuickAction: () => void;
  positionClass: string;
}) {
  return (
    <div
      ref={quickActionRef}
      className={`absolute right-0 ${positionClass} z-50 w-52 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden`}
    >
      <div className="py-1">
        <button
          onClick={() => onQuickInterested(lead)}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 text-left"
        >
          <ThumbsUp size={14} className="text-emerald-600" />
          <span>Interested</span>
        </button>
        <button
          onClick={() => onQuickNotInterested(lead)}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 text-left"
        >
          <ThumbsDown size={14} className="text-red-600" />
          <span>Not Interested</span>
        </button>
        <div className="border-t border-slate-100 my-0.5" />
        {lead.phone && (
          <button
            onClick={() => {
              onOpenWhatsApp(lead.phone!, lead.name, lead.id);
              onCloseQuickAction();
            }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 text-left"
          >
            <MessageCircle size={14} className="text-emerald-600" />
            <span>WhatsApp</span>
          </button>
        )}
        <button
          onClick={() => {
            onOpenAddFollowup?.(lead.id);
            onCloseQuickAction();
          }}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-[#2648E7] hover:bg-blue-50 text-left"
        >
          <CalendarPlus size={14} className="text-[#2648E7]" />
          <span>Follow Up</span>
        </button>
        <div className="border-t border-slate-100 my-0.5" />
        <button
          onClick={() => onQuickCallNotReceived(lead)}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-amber-700 hover:bg-amber-50 text-left"
        >
          <PhoneOff size={14} className="text-amber-600" />
          <span>Call Not Received</span>
        </button>
        <div className="border-t border-slate-100 my-0.5" />
        <button
          onClick={() => {
            onOpenEditLead(lead);
            onCloseQuickAction();
          }}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 text-left"
        >
          <Edit3 size={14} className="text-slate-500" />
          <span>Edit Lead</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Memoized table row so toggling one checkbox only re-renders that single row.
 */
export const LeadTableRow = React.memo(function LeadTableRow({
  lead,
  uploadDateStr,
  isSelected,
  isManagerOrBuilder,
  isQuickAssignOpen,
  isQuickActionOpen,
  currentUserId,
  currentUserName,
  otherTeamMembers,
  quickActionRef,
  onSelectLead,
  onToggleSelect,
  onOutboundCallClick,
  onOpenWhatsApp,
  onOpenQuickAssign,
  onQuickAssignSingle,
  onCyclePriority,
  onToggleQuickAction,
  onCloseQuickAction,
  onSingleDelete,
  onQuickInterested,
  onQuickNotInterested,
  onQuickCallNotReceived,
  onOpenAddFollowup,
  onOpenEditLead,
}: LeadItemSharedProps) {
  return (
    <tr
      className={`hover:bg-slate-50/80 group cursor-pointer ${isSelected ? 'bg-blue-50/50' : ''}`}
      onClick={() => onSelectLead(lead.id)}
    >
      {/* Checkbox */}
      {isManagerOrBuilder && (
        <td className="py-3.5 pl-4 pr-1" onClick={(e) => onToggleSelect(lead.id, e)}>
          <div
            className={`size-4 rounded border flex items-center justify-center ${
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
            <p className="font-bold text-slate-900 group-hover:text-[#2648E7] truncate max-w-[160px]">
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
                onClick={() => onOutboundCallClick(lead)}
                className="p-1.5 rounded-lg bg-blue-50 text-[#2648E7] hover:bg-blue-100"
                title={`Call ${lead.phone}`}
              >
                <Phone size={13} />
              </a>
              <button
                onClick={() => onOpenWhatsApp(lead.phone!, lead.name, lead.id)}
                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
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
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border bg-slate-50 border-slate-200/80 text-slate-700 max-w-[140px]">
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
            {isQuickAssignOpen ? (
              <div className="flex items-center gap-1 bg-white border border-[#2648E7] rounded-xl p-1 shadow-lg z-30">
                <select
                  autoFocus
                  defaultValue={lead.assigned_to || ''}
                  onChange={(e) => onQuickAssignSingle(lead.id, e.target.value || null)}
                  className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none pr-1"
                >
                  <option value="">Unassigned</option>
                  {currentUserId && <option value={currentUserId}>Myself ({currentUserName})</option>}
                  {otherTeamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.assigned_leads_count})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => onOpenQuickAssign(null)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X size={12} />
                </button>
              </div>
            ) : lead.assignee ? (
              <button
                onClick={() => onOpenQuickAssign(lead.id)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#2648E7] border border-slate-200/60"
                title="Click to reassign"
              >
                <span className="size-1.5 rounded-full bg-emerald-500" />
                <span className="font-bold text-xs truncate max-w-[110px]">{lead.assignee.name}</span>
                <ChevronDown size={11} className="text-slate-400" />
              </button>
            ) : (
              <button
                onClick={() => onOpenQuickAssign(lead.id)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold border border-amber-200 text-xs"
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
            STATUS_BADGE_MAP[lead.status] || 'bg-blue-100 text-blue-800'
          }`}
        >
          {lead.status}
        </span>
      </td>

      {/* Priority */}
      <td className="p-3.5 text-center" onClick={(e) => onCyclePriority(lead, e)}>
        <button
          type="button"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-black ${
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
        <p className="text-[10px] text-slate-400 truncate max-w-[120px]">{lead.project?.name || lead.type}</p>
      </td>

      {/* Actions */}
      <td className="p-3.5 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="relative flex items-center justify-end gap-1">
          <button
            onClick={() => onToggleQuickAction(lead.id)}
            className="p-1.5 rounded-xl text-slate-500 hover:text-[#2648E7] hover:bg-slate-100"
            title="Quick Actions"
          >
            <MoreVertical size={15} />
          </button>
          {isManagerOrBuilder && (
            <button
              onClick={(e) => onSingleDelete(lead, e)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
              title="Delete Lead"
            >
              <Trash2 size={15} />
            </button>
          )}

          {isQuickActionOpen && (
            <QuickActionsDropdown
              lead={lead}
              quickActionRef={quickActionRef}
              onQuickInterested={onQuickInterested}
              onQuickNotInterested={onQuickNotInterested}
              onOpenWhatsApp={onOpenWhatsApp}
              onOpenAddFollowup={onOpenAddFollowup}
              onQuickCallNotReceived={onQuickCallNotReceived}
              onOpenEditLead={onOpenEditLead}
              onCloseQuickAction={onCloseQuickAction}
              positionClass="top-full mt-1"
            />
          )}
        </div>
      </td>
    </tr>
  );
});

/**
 * Memoized grid card with CSS content-visibility to keep large lead lists smooth.
 */
export const LeadGridCard = React.memo(function LeadGridCard({
  lead,
  uploadDateStr,
  isSelected,
  isManagerOrBuilder,
  isQuickAssignOpen,
  isQuickActionOpen,
  currentUserId,
  currentUserName,
  otherTeamMembers,
  quickActionRef,
  onSelectLead,
  onToggleSelect,
  onOutboundCallClick,
  onOpenWhatsApp,
  onOpenQuickAssign,
  onQuickAssignSingle,
  onCyclePriority,
  onToggleQuickAction,
  onCloseQuickAction,
  onSingleDelete,
  onQuickInterested,
  onQuickNotInterested,
  onQuickCallNotReceived,
  onOpenAddFollowup,
  onOpenEditLead,
}: LeadItemSharedProps) {
  return (
    <div
      onClick={() => onSelectLead(lead.id)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 230px' }}
      className={`p-4 rounded-3xl bg-white border shadow-sm hover:shadow-md cursor-pointer space-y-3 flex flex-col justify-between relative ${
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
                className={`size-5 rounded-lg border flex items-center justify-center shrink-0 ${
                  isSelected
                    ? 'bg-[#2648E7] border-[#2648E7] text-white'
                    : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
                onClick={(e) => onToggleSelect(lead.id, e)}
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
              <p className="font-black text-slate-900 text-sm hover:text-[#2648E7] truncate">{lead.name}</p>
              {lead.city && <p className="text-[11px] text-slate-400 truncate">{lead.city}</p>}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => onCyclePriority(lead, e)}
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
        <div
          className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-slate-400 font-medium">Telecaller:</span>
          {isManagerOrBuilder && isQuickAssignOpen ? (
            <div className="flex items-center gap-1 bg-white border border-[#2648E7] rounded-lg px-1.5 py-0.5">
              <select
                autoFocus
                defaultValue={lead.assigned_to || ''}
                onChange={(e) => onQuickAssignSingle(lead.id, e.target.value || null)}
                className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none"
              >
                <option value="">Unassigned</option>
                {currentUserId && <option value={currentUserId}>Myself ({currentUserName})</option>}
                {otherTeamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <button onClick={() => onOpenQuickAssign(null)} className="text-slate-400">
                <X size={12} />
              </button>
            </div>
          ) : lead.assignee ? (
            <button
              type="button"
              onClick={() => isManagerOrBuilder && onOpenQuickAssign(lead.id)}
              className="font-bold text-slate-800 flex items-center gap-1.5 hover:text-[#2648E7]"
            >
              <span className="size-1.5 rounded-full bg-emerald-500" />
              <span>{lead.assignee.name}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => isManagerOrBuilder && onOpenQuickAssign(lead.id)}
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
                onClick={() => onOutboundCallClick(lead)}
                className="p-1.5 rounded-xl bg-blue-50 text-[#2648E7] hover:bg-blue-100"
              >
                <Phone size={13} />
              </a>
              <button
                onClick={() => onOpenWhatsApp(lead.phone!, lead.name, lead.id)}
                className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
              >
                <MessageCircle size={13} />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 relative" onClick={(e) => e.stopPropagation()}>
          {isManagerOrBuilder && (
            <button
              onClick={(e) => onSingleDelete(lead, e)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
              title="Delete Lead"
            >
              <Trash2 size={14} />
            </button>
          )}
          <button
            onClick={() => onToggleQuickAction(lead.id)}
            className="p-1.5 rounded-xl text-slate-500 hover:text-[#2648E7] hover:bg-slate-100"
            title="Quick Actions"
          >
            <MoreVertical size={16} />
          </button>

          {isQuickActionOpen && (
            <QuickActionsDropdown
              lead={lead}
              quickActionRef={quickActionRef}
              onQuickInterested={onQuickInterested}
              onQuickNotInterested={onQuickNotInterested}
              onOpenWhatsApp={onOpenWhatsApp}
              onOpenAddFollowup={onOpenAddFollowup}
              onQuickCallNotReceived={onQuickCallNotReceived}
              onOpenEditLead={onOpenEditLead}
              onCloseQuickAction={onCloseQuickAction}
              positionClass="bottom-full mb-1"
            />
          )}
        </div>
      </div>
    </div>
  );
});
