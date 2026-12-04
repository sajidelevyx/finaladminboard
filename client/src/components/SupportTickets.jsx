import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search, Plus, LifeBuoy, Bug, Lightbulb, Database, ShieldAlert,
  RefreshCw, Send, ExternalLink, Paperclip, Loader2, Lock,
  UserCheck, MessageSquare, X, FileText, AlertCircle
} from 'lucide-react';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TAB_LABELS,
  TICKETS_UPDATED_EVENT,
  isAdminTicketRole,
  ticketService
} from '../utils/ticketService';

const CATEGORY_ICONS = {
  bug: Bug,
  suggestion: Lightbulb,
  data_issue: Database,
  crm_access: ShieldAlert,
};

function formatRelativeTime(iso) {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function isPdfAttachment(url = '') {
  return /\.pdf(\?|#|$)/i.test(String(url));
}

function AttachmentGalleryItem({ url, label, onOpenImage, compact = false }) {
  if (isPdfAttachment(url)) {
    const rawName = String(url).split('/').pop()?.split('?')[0] || 'document.pdf';
    let fileName = rawName;
    try {
      fileName = decodeURIComponent(rawName).replace(/^\d+_/, '');
    } catch {
      fileName = rawName.replace(/^\d+_/, '');
    }

    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        title={`Open ${fileName}`}
        className={`ds-subcard ds-subcard-interactive flex items-center gap-2 text-left group ${
          compact ? 'px-2.5 py-2 h-16 max-w-[170px]' : 'p-2.5 h-24 flex-col justify-center text-center'
        }`}
      >
        <FileText className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} text-[#b7a990] shrink-0`} />
        <span className="text-[11px] font-medium text-slate-200 group-hover:text-white truncate max-w-full">
          {fileName || label}
        </span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenImage(url)}
      className={`ds-subcard ds-subcard-interactive overflow-hidden cursor-pointer group ${
        compact ? 'p-1' : 'p-1.5'
      }`}
    >
      <img
        src={url}
        alt={label}
        className={`${compact ? 'h-16 w-24' : 'w-full h-24'} object-cover rounded-lg group-hover:scale-[1.02] transition-transform`}
      />
    </button>
  );
}

export default function SupportTickets({
  currentUser,
  onOpenRaiseModal,
  onNavigateUrl,
  initialTicketId = null,
  onConsumeInitialTicket,
  unreadTicketCount = 0
}) {
  const isAdmin = isAdminTicketRole(currentUser?.role);

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(initialTicketId);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [replies, setReplies] = useState([]);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [replyFiles, setReplyFiles] = useState([]);
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingMeta, setUpdatingMeta] = useState(false);
  const [handlers, setHandlers] = useState([]);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [actionError, setActionError] = useState('');

  const replyFileInputRef = useRef(null);
  const repliesEndRef = useRef(null);
  const replyFilesRef = useRef([]);
  replyFilesRef.current = replyFiles;
  const consumedInitialIdRef = useRef(null);
  const prevUnreadRef = useRef(unreadTicketCount);

  const loadTickets = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await ticketService.listTickets({ user: currentUser });
      setTickets(list);
      if (initialTicketId && consumedInitialIdRef.current !== initialTicketId && list.some((t) => t.id === initialTicketId)) {
        consumedInitialIdRef.current = initialTicketId;
        setSelectedId(initialTicketId);
        onConsumeInitialTicket?.();
      } else {
        setSelectedId((prevSelected) => {
          if (prevSelected && list.some((t) => t.id === prevSelected)) return prevSelected;
          return list.length > 0 ? list[0].id : null;
        });
      }
    } catch (err) {
      console.error('Failed to load support tickets:', err);
      if (!silent) setActionError(err.message || 'Failed to load support tickets.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTicketId && consumedInitialIdRef.current !== initialTicketId) {
      consumedInitialIdRef.current = initialTicketId;
      setSelectedId(initialTicketId);
      onConsumeInitialTicket?.();
    }
  }, [initialTicketId, onConsumeInitialTicket]);

  useEffect(() => {
    setActionError('');
    loadTickets();
    if (isAdmin) {
      ticketService.listAdminHandlers().then(setHandlers);
    }

    const handleRefresh = (e) => {
      if (e?.detail?.skipInboxReload) return;
      loadTickets(true);
    };
    window.addEventListener(TICKETS_UPDATED_EVENT, handleRefresh);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, handleRefresh);
  }, [currentUser?.email, currentUser?.role]);

  useEffect(() => {
    if (prevUnreadRef.current !== unreadTicketCount) {
      prevUnreadRef.current = unreadTicketCount;
      loadTickets(true);
    }
  }, [unreadTicketCount]);

  useEffect(() => {
    return () => {
      replyFilesRef.current.forEach((rf) => rf.previewUrl && URL.revokeObjectURL(rf.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!lightboxUrl) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxUrl]);

  const counts = useMemo(() => {
    const c = { total: tickets.length, open: 0, in_progress: 0, resolved: 0, urgent: 0 };
    tickets.forEach((t) => {
      if (t.status === 'open') c.open++;
      if (t.status === 'in_progress') c.in_progress++;
      if (t.status === 'resolved' || t.status === 'closed') c.resolved++;
      if (t.priority === 'urgent' && t.status !== 'resolved' && t.status !== 'closed') c.urgent++;
    });
    return c;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'resolved') {
        if (t.status !== 'resolved' && t.status !== 'closed') return false;
      } else if (statusFilter !== 'all' && t.status !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (q) {
        const hay = `${t.ticket_code} ${t.subject} ${t.description} ${t.reporter_name} ${t.reporter_email} ${t.page_tab}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, statusFilter, categoryFilter, searchTerm]);

  const selectedTicket = useMemo(
    () => filteredTickets.find((t) => t.id === selectedId) || tickets.find((t) => t.id === selectedId) || null,
    [filteredTickets, tickets, selectedId]
  );

  // Reset unsent draft & clear unread flag when switching tickets
  useEffect(() => {
    setActionError('');
    setReplyText('');
    setIsInternalNote(false);
    replyFilesRef.current.forEach((rf) => rf.previewUrl && URL.revokeObjectURL(rf.previewUrl));
    setReplyFiles([]);

    if (!selectedTicket) return;
    const shouldMark = isAdmin ? !selectedTicket.is_read_by_admin : !selectedTicket.is_read_by_reporter;
    if (shouldMark) {
      ticketService.markTicketRead(selectedTicket.id, isAdmin);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id
            ? { ...t, ...(isAdmin ? { is_read_by_admin: true } : { is_read_by_reporter: true }) }
            : t
        )
      );
    }
  }, [selectedTicket?.id, isAdmin]);

  // Load replies when selecting a ticket or receiving newer ticket updates
  useEffect(() => {
    if (!selectedTicket) {
      setReplies([]);
      return;
    }

    let active = true;
    setLoadingReplies(true);
    ticketService
      .getTicketReplies(selectedTicket.id, isAdmin)
      .then((list) => {
        if (active) setReplies(list);
      })
      .catch((err) => {
        console.error('Failed to fetch replies:', err);
        if (active) setActionError(err.message || 'Failed to load replies.');
      })
      .finally(() => {
        if (active) setLoadingReplies(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTicket?.id, selectedTicket?.updated_at, isAdmin]);

  const handleUpdateTicketField = async (patch) => {
    if (!selectedTicket || !isAdmin) return;
    setUpdatingMeta(true);
    setActionError('');
    try {
      const updated = await ticketService.updateTicket(selectedTicket.id, patch, { skipInboxReload: true });
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      console.error('Ticket update failed:', err);
      setActionError(err.message || 'Failed to update ticket.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleAddReplyFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setActionError('');
    const valid = [];
    for (const file of incoming) {
      if (replyFiles.length + valid.length >= 3) {
        setActionError('Maximum 3 attachments allowed per reply.');
        break;
      }
      if (file.size > 5 * 1024 * 1024) {
        setActionError(`"${file.name}" exceeds the 5 MB attachment limit.`);
        continue;
      }
      valid.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name || 'image.png',
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      });
    }
    if (valid.length > 0) setReplyFiles((prev) => [...prev, ...valid]);
  };

  const handleRemoveReplyFile = (id) => {
    setReplyFiles((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const handleReplyPaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imgs = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          imgs.push(new File([blob], `reply_${Date.now()}.png`, { type: item.type }));
        }
      }
    }
    if (imgs.length > 0) {
      e.preventDefault();
      handleAddReplyFiles(imgs);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedTicket || sendingReply) return;
    const msg = replyText.trim();
    if (!msg && replyFiles.length === 0) return;

    setSendingReply(true);
    setActionError('');
    try {
      const created = await ticketService.addTicketReply({
        ticket: selectedTicket,
        user: currentUser,
        message: msg || 'Attached screenshot',
        isInternalNote: isAdmin ? isInternalNote : false,
        attachments: replyFiles,
      });
      setReplies((prev) => [...prev, created]);
      setReplyText('');
      setIsInternalNote(false);
      replyFiles.forEach((rf) => rf.previewUrl && URL.revokeObjectURL(rf.previewUrl));
      setReplyFiles([]);
      setTimeout(() => repliesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 60);
    } catch (err) {
      console.error('Reply failed:', err);
      setActionError(err.message || 'Failed to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col animate-fade-in text-white/85 min-h-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 shrink-0">
        <h1 className="ds-page-title">
          {isAdmin ? 'Support Inbox' : 'My Support Tickets'}
        </h1>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadTickets()}
            className="ds-btn-secondary !p-2.5"
            title="Refresh Tickets"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenRaiseModal}
            className="ds-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Raise a Ticket</span>
          </button>
        </div>
      </div>

      {/* Filter Strip & Search Toolbar */}
      <div className="ds-card p-3 sm:p-4 mb-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="ds-filter-bar flex-wrap">
              {[
                { id: 'all', label: 'All', count: counts.total, dot: null },
                { id: 'open', label: 'Open', count: counts.open, dot: 'bg-amber-400' },
                { id: 'in_progress', label: 'In Progress', count: counts.in_progress, dot: 'bg-blue-400' },
                { id: 'resolved', label: 'Resolved', count: counts.resolved, dot: 'bg-emerald-400' },
              ].map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`flex items-center gap-1.5 ${
                      active ? 'ds-filter-pill-active' : 'ds-filter-pill'
                    }`}
                  >
                    {pill.dot && <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />}
                    <span>{pill.label}</span>
                    <span className={`text-[11px] font-sans tabular-nums ${active ? 'text-[#b7a990]' : 'text-slate-500'}`}>
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>
            {counts.urgent > 0 && (
              <span className="px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-300 font-sans tabular-nums">
                {counts.urgent} Urgent
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial sm:min-w-[330px]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search TKT-# or subject..."
                className="ds-input !pl-9 !pr-3"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="ds-input !w-auto font-medium cursor-pointer shrink-0"
            >
              <option value="all" className="bg-[#0c1829]">All Types</option>
              {TICKET_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#0c1829]">
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Master-Detail Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left: Ticket Queue */}
        <div className="lg:col-span-5 ds-card flex flex-col min-h-0 max-h-60 lg:max-h-none overflow-hidden">
          <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06]">
            {loading ? (
              <div className="p-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                <span>Loading support tickets...</span>
              </div>
            ) : filteredTickets.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-xs space-y-2">
                <LifeBuoy className="w-8 h-8 text-slate-500 mx-auto opacity-60" />
                <p>No tickets match the selected filters.</p>
              </div>
            ) : (
              filteredTickets.map((t) => {
                const isSelected = selectedTicket?.id === t.id;
                const isUnread = isAdmin ? !t.is_read_by_admin : !t.is_read_by_reporter;
                const stMeta = TICKET_STATUSES.find((s) => s.id === t.status) || TICKET_STATUSES[0];
                const prMeta = TICKET_PRIORITIES.find((p) => p.id === t.priority) || TICKET_PRIORITIES[1];
                const catMeta = TICKET_CATEGORIES.find((c) => c.id === t.category) || TICKET_CATEGORIES[0];
                const CatIcon = CATEGORY_ICONS[t.category] || Bug;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3.5 transition-all cursor-pointer block ${
                      isSelected
                        ? 'bg-[#183153]/65 border-l-2 border-l-[#b7a990]'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        {isUnread && (
                          <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" title="Unread" />
                        )}
                        <span className="text-[11px] font-sans tabular-nums font-bold text-[#b7a990]">
                          {t.ticket_code}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${stMeta.badge}`}>
                          {stMeta.label}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-sans tabular-nums shrink-0">
                        {formatRelativeTime(t.created_at)}
                      </span>
                    </div>

                    <div className="font-semibold text-sm text-white line-clamp-1 mb-1">
                      {t.subject}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 text-slate-300 truncate">
                          <CatIcon className="w-3 h-3 text-[#b7a990]/85 shrink-0" />
                          <span>{catMeta.label}</span>
                        </span>
                        <span className="text-white/20">·</span>
                        <span className="truncate">{t.reporter_name}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {Array.isArray(t.attachment_urls) && t.attachment_urls.length > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-slate-400 text-[10px]">
                            <Paperclip className="w-3 h-3" />
                            {t.attachment_urls.length}
                          </span>
                        )}
                        <span className={`w-2 h-2 rounded-full ${prMeta.dot}`} title={`Priority: ${prMeta.label}`} />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Ticket Inspector & 2-Way Replies */}
        <div className="lg:col-span-7 ds-card flex flex-col min-h-0 overflow-hidden">
          {!selectedTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 text-xs">
              <MessageSquare className="w-10 h-10 text-slate-600 mb-3" />
              <p className="text-sm font-semibold text-white/80 mb-1">Select a ticket to inspect</p>
              <p>Or click "Raise a Ticket" to submit a new problem or suggestion.</p>
            </div>
          ) : (() => {
            const stMeta = TICKET_STATUSES.find((s) => s.id === selectedTicket.status) || TICKET_STATUSES[0];
            const catMeta = TICKET_CATEGORIES.find((c) => c.id === selectedTicket.category) || TICKET_CATEGORIES[0];
            const pageLabel = TAB_LABELS[selectedTicket.page_tab] || selectedTicket.page_tab || 'Dashboard';

            return (
              <>
                {/* Ticket Header + Triage Bar */}
                <div className="p-5 border-b border-white/10 bg-white/[0.02] shrink-0 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1 text-[11px] text-slate-400">
                        <span className="font-sans tabular-nums font-bold text-[#b7a990]">
                          {selectedTicket.ticket_code}
                        </span>
                        <span className="text-white/20">·</span>
                        <span className="font-medium text-slate-300">
                          {catMeta.label}
                        </span>
                        <span className="text-white/20">·</span>
                        <span>
                          Reported by <strong className="text-white">{selectedTicket.reporter_name}</strong> ({selectedTicket.reporter_role})
                        </span>
                      </div>
                      <h2 className="text-lg font-bold text-white leading-snug">{selectedTicket.subject}</h2>
                    </div>

                    {selectedTicket.page_tab && selectedTicket.page_tab !== 'tickets' && onNavigateUrl && (
                      <button
                        type="button"
                        onClick={() => onNavigateUrl(selectedTicket.page_url || `/${selectedTicket.page_tab}`, selectedTicket.page_tab)}
                        className="ds-btn-secondary !py-1.5 !px-3 shrink-0"
                        title={`Open ${selectedTicket.page_url || pageLabel}`}
                      >
                        <span>Open {pageLabel}</span>
                        <ExternalLink className="w-3 h-3 text-[#b7a990]" />
                      </button>
                    )}
                  </div>

                  {/* Triage Controls (Admin) vs Read-Only Status (Agent) */}
                  {isAdmin ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-white/[0.08] text-xs">
                      <div>
                        <label className="block ds-kicker mb-1">Status</label>
                        <select
                          value={selectedTicket.status}
                          disabled={updatingMeta}
                          onChange={(e) => handleUpdateTicketField({ status: e.target.value })}
                          className="ds-input cursor-pointer font-medium"
                        >
                          {TICKET_STATUSES.map((s) => (
                            <option key={s.id} value={s.id} className="bg-[#0c1829]">
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block ds-kicker mb-1">Priority</label>
                        <select
                          value={selectedTicket.priority}
                          disabled={updatingMeta}
                          onChange={(e) => handleUpdateTicketField({ priority: e.target.value })}
                          className="ds-input cursor-pointer font-medium"
                        >
                          {TICKET_PRIORITIES.map((p) => (
                            <option key={p.id} value={p.id} className="bg-[#0c1829]">
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block ds-kicker mb-1">Assigned Handler</label>
                        <select
                          value={selectedTicket.assigned_to_email || ''}
                          disabled={updatingMeta}
                          onChange={(e) => {
                            const email = e.target.value;
                            const found = handlers.find((h) => h.email === email);
                            handleUpdateTicketField({
                              assigned_to_email: email || null,
                              assigned_to_name: found ? found.name : null,
                            });
                          }}
                          className="ds-input cursor-pointer font-medium"
                        >
                          <option value="" className="bg-[#0c1829]">Unassigned</option>
                          {handlers.map((h) => (
                            <option key={h.id} value={h.email} className="bg-[#0c1829]">
                              {h.name} ({h.role})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 flex-wrap pt-1 text-xs">
                      <span className={`px-2.5 py-0.5 rounded-md border font-semibold ${stMeta.badge}`}>
                        Status: {stMeta.label}
                      </span>
                      {selectedTicket.assigned_to_name && (
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <UserCheck className="w-3.5 h-3.5 text-[#b7a990]" />
                          Handled by <strong className="text-white">{selectedTicket.assigned_to_name}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Scrollable Body: Description, Screenshots, Replies */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
                  {/* Main Description */}
                  <div className="ds-subcard p-4 text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {selectedTicket.description}
                    <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-3 text-[10px] text-slate-500 font-sans tabular-nums">
                      <span>Submitted: {new Date(selectedTicket.created_at).toLocaleString()}</span>
                      {selectedTicket.page_url && <span>URL: {selectedTicket.page_url}</span>}
                      {selectedTicket.context_metadata?.viewport && (
                        <span>Viewport: {selectedTicket.context_metadata.viewport}</span>
                      )}
                      {selectedTicket.context_metadata?.impersonated_by && (
                        <span className="text-amber-400">Previewed by {selectedTicket.context_metadata.impersonated_by}</span>
                      )}
                    </div>
                  </div>

                  {/* Attachments */}
                  {Array.isArray(selectedTicket.attachment_urls) && selectedTicket.attachment_urls.length > 0 && (
                    <div>
                      <div className="ds-kicker mb-2">
                        Attached Files ({selectedTicket.attachment_urls.length})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {selectedTicket.attachment_urls.map((url, idx) => (
                          <AttachmentGalleryItem
                            key={idx}
                            url={url}
                            label={`Attachment ${idx + 1}`}
                            onOpenImage={setLightboxUrl}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Conversation Thread */}
                  <div className="pt-2">
                    <div className="ds-kicker mb-2.5 flex items-center gap-2">
                      <span>Updates &amp; Replies</span>
                      {loadingReplies && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                    </div>

                    {replies.length === 0 ? (
                      <div className="ds-subcard text-xs text-slate-500 p-4 text-center">
                        No replies yet. Add a comment or update below.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {replies.map((r) => {
                          const fromAdmin = isAdminTicketRole(r.author_role);
                          return (
                            <div
                              key={r.id}
                              className={`p-3.5 rounded-xl border text-xs ${
                                r.is_internal_note
                                  ? 'bg-amber-500/10 border-amber-500/30'
                                  : fromAdmin
                                  ? 'bg-[#183153]/45 border-[#b7a990]/25'
                                  : 'ds-subcard'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-white">{r.author_name}</span>
                                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/30 text-slate-300">
                                    {r.author_role}
                                  </span>
                                  {r.is_internal_note && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                                      <Lock className="w-2.5 h-2.5" />
                                      Internal Note
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-500 font-sans tabular-nums">
                                  {formatRelativeTime(r.created_at)}
                                </span>
                              </div>

                              <div className="text-slate-200 whitespace-pre-wrap leading-relaxed">{r.message}</div>

                              {Array.isArray(r.attachment_urls) && r.attachment_urls.length > 0 && (
                                <div className="flex flex-wrap gap-2 mt-2">
                                  {r.attachment_urls.map((aUrl, aIdx) => (
                                    <AttachmentGalleryItem
                                      key={aIdx}
                                      url={aUrl}
                                      label={`Reply attachment ${aIdx + 1}`}
                                      onOpenImage={setLightboxUrl}
                                      compact={true}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <div ref={repliesEndRef} />
                      </div>
                    )}
                  </div>
                </div>

                {/* Reply Composer */}
                <form
                  onSubmit={handleSendReply}
                  onPaste={handleReplyPaste}
                  className="p-4 border-t border-white/10 bg-white/[0.02] shrink-0 space-y-2.5"
                >
                  {actionError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{actionError}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActionError('')}
                        className="text-rose-300 hover:text-white cursor-pointer shrink-0"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {replyFiles.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {replyFiles.map((rf) => (
                        <div key={rf.id} className="relative ds-subcard p-1">
                          {rf.previewUrl ? (
                            <img src={rf.previewUrl} alt={rf.name} className="h-12 w-16 object-cover rounded" />
                          ) : (
                            <span className="text-[10px] px-2 text-slate-300">{rf.name}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveReplyFile(rf.id)}
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={isInternalNote ? 'Add an internal admin-only note...' : 'Write a reply or paste screenshot (Ctrl + V)...'}
                        className="ds-input resize-none"
                      />
                    </div>

                    <input
                      ref={replyFileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        handleAddReplyFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => replyFileInputRef.current?.click()}
                      className="ds-btn-secondary !p-2.5"
                      title="Attach Screenshot"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    <button
                      type="submit"
                      disabled={sendingReply || (!replyText.trim() && replyFiles.length === 0)}
                      className="ds-btn-primary !py-2.5"
                    >
                      {sendingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>Send</span>
                    </button>
                  </div>

                  {isAdmin && (
                    <label className="inline-flex items-center gap-2 text-[11px] text-amber-300/90 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isInternalNote}
                        onChange={(e) => setIsInternalNote(e.target.checked)}
                        className="rounded border-amber-500/40 bg-[#06111e] text-amber-500"
                      />
                      <Lock className="w-3 h-3" />
                      <span>Internal note (visible to Admins only)</span>
                    </label>
                  )}
                </form>
              </>
            );
          })()}
        </div>
      </div>

      {/* Lightbox Screenshot Preview */}
      {lightboxUrl && (
        <div
          className="ds-modal-overlay !z-[130]"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-[#0c1829] border border-white/20 text-white flex items-center justify-center shadow-xl cursor-pointer hover:bg-rose-600"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={lightboxUrl} alt="Full size attachment" className="max-h-[85vh] max-w-full rounded-xl border border-white/20 shadow-2xl" />
          </div>
        </div>
      )}
    </div>
  );
}
