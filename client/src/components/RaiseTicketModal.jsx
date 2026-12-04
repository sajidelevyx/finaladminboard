import React, { useState, useEffect, useRef } from 'react';
import {
  X, LifeBuoy, Bug, Lightbulb, Database, ShieldAlert,
  Paperclip, Image as ImageIcon, CheckCircle2, Loader2, Send, Trash2, AlertCircle
} from 'lucide-react';
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TAB_LABELS,
  ticketService
} from '../utils/ticketService';
import { authService } from '../utils/authService';

const CATEGORY_ICONS = {
  bug: Bug,
  suggestion: Lightbulb,
  data_issue: Database,
  crm_access: ShieldAlert,
};

export default function RaiseTicketModal({ isOpen, onClose, currentUser, activeTab, onViewTicket }) {
  const [category, setCategory] = useState('bug');
  const [priority, setPriority] = useState('normal');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState([]); // { id, file, previewUrl, name }
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const subjectInputRef = useRef(null);
  const attachmentsRef = useRef([]);
  attachmentsRef.current = attachments;

  useEffect(() => {
    return () => {
      attachmentsRef.current.forEach((a) => {
        if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      });
    };
  }, []);

  const pageTabLabel = TAB_LABELS[activeTab] || activeTab || 'Dashboard';
  const currentUrl =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : '';

  // Focus subject field on open
  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setTimeout(() => subjectInputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  const resetForm = () => {
    attachmentsRef.current.forEach((a) => {
      if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
    });
    setCategory('bug');
    setPriority('normal');
    setSubject('');
    setDescription('');
    setAttachments([]);
    setErrorMsg('');
    setSubmittedTicket(null);
  };

  const handleClose = () => {
    if (submitting) return;
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !submitting) {
        resetForm();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, submitting, onClose]);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    setErrorMsg('');
    const next = [];
    for (const file of incoming) {
      if (attachments.length + next.length >= 4) {
        setErrorMsg('Maximum 4 attachments allowed per ticket.');
        break;
      }
      if (file.size > 5 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      const isImage = file.type.startsWith('image/');
      next.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name || 'screenshot.png',
        isImage,
        previewUrl: isImage ? URL.createObjectURL(file) : null,
      });
    }

    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next]);
    }
  };

  const handleRemoveAttachment = (id) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  // Seamless Ctrl+V screenshot paste support anywhere inside modal
  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          const ext = item.type.split('/')[1] || 'png';
          const namedFile = new File([blob], `pasted_screenshot_${Date.now()}.${ext}`, { type: item.type });
          pastedImages.push(namedFile);
        }
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      addFiles(pastedImages);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanSubject = subject.trim();
    const cleanDesc = description.trim();
    if (cleanSubject.length < 3) {
      setErrorMsg('Please enter a brief subject (at least 3 characters).');
      return;
    }
    if (cleanDesc.length < 5) {
      setErrorMsg('Please describe the problem or suggestion.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const isImp = authService.isImpersonating();
      const contextMetadata = {
        page_label: pageTabLabel,
        viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : null,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        impersonated_by: isImp ? currentUser?.impersonatedBy || 'SuperAdmin' : null,
      };

      const created = await ticketService.createTicket({
        user: currentUser,
        category,
        priority,
        subject: cleanSubject,
        description: cleanDesc,
        pageTab: activeTab || 'overview',
        pageUrl: currentUrl,
        attachments,
        contextMetadata,
      });

      setSubmittedTicket(created);
    } catch (err) {
      console.error('RaiseTicketModal submit error:', err);
      setErrorMsg(err.message || 'Failed to submit ticket. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const activeCategoryMeta = TICKET_CATEGORIES.find((c) => c.id === category) || TICKET_CATEGORIES[0];

  return (
    <div
      className="ds-modal-overlay !z-[120]"
      onClick={handleClose}
      onPaste={handlePaste}
    >
      <div
        className="ds-modal !max-w-xl max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#183153]/80 border border-[#b7a990]/35 flex items-center justify-center text-[#b7a990]">
              <LifeBuoy className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Raise a Ticket</h2>
              <p className="text-[11px] text-slate-400">
                Report a problem, flag data, or suggest an improvement
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Confirmation View */}
        {submittedTicket ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg ds-subcard text-xs font-sans tabular-nums font-bold text-[#b7a990] mb-2">
                {submittedTicket.ticket_code}
              </div>
              <h3 className="text-lg font-bold text-white">Ticket Submitted</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Your submission <strong className="text-white">"{submittedTicket.subject}"</strong> has been received and logged in Support Tickets.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              {onViewTicket && (
                <button
                  type="button"
                  onClick={() => {
                    const id = submittedTicket.id;
                    resetForm();
                    onViewTicket(id);
                  }}
                  className="ds-btn-secondary"
                >
                  View in Support Tickets
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="ds-btn-primary"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="p-5 space-y-3.5 overflow-y-auto custom-scrollbar flex-1">
            {/* Auto-Captured Context Bar */}
            <div className="ds-subcard px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="truncate">
                From: <strong className="text-white">{currentUser?.name || currentUser?.email}</strong>
              </span>
              <span className="text-[#b7a990] font-semibold shrink-0">
                Page: {pageTabLabel}
              </span>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Category Selector */}
            <div>
              <label className="block ds-kicker mb-2">
                Type
              </label>
              <div className="ds-subcard p-1 grid grid-cols-2 sm:grid-cols-4 gap-1">
                {TICKET_CATEGORIES.map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.id] || Bug;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`flex items-center justify-center gap-1.5 !px-2 !py-2 text-xs transition-all cursor-pointer ${
                        active ? 'ds-filter-pill-active' : 'ds-filter-pill'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#b7a990]' : ''}`} />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Priority Selector */}
            <div>
              <label className="block ds-kicker mb-2">
                Priority
              </label>
              <div className="ds-subcard p-1 grid grid-cols-4 gap-1">
                {TICKET_PRIORITIES.map((p) => {
                  const active = priority === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPriority(p.id)}
                      className={`flex items-center justify-center gap-1.5 !py-1.5 !px-2 text-xs transition-all cursor-pointer ${
                        active ? 'ds-filter-pill-active' : 'ds-filter-pill'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${p.dot}`} />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subject */}
            <div>
              <label className="block ds-kicker mb-1.5">
                Subject
              </label>
              <input
                ref={subjectInputRef}
                type="text"
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={activeCategoryMeta.placeholder}
                className="ds-input !py-2.5 sm:!text-sm"
                required
              />
            </div>

            {/* Description */}
            <div>
              <label className="block ds-kicker mb-1.5">
                Details
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what happened, steps to reproduce, or your suggestion..."
                className="ds-input !py-2 sm:!text-sm resize-none"
                required
              />
            </div>

            {/* Screenshot Paste / Dropzone */}
            <div>
              <label className="block ds-kicker mb-1.5">
                Screenshots / Files (Optional)
              </label>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  addFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-xl border border-dashed p-3 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-[#b7a990] bg-[#183153]/60'
                    : 'ds-subcard ds-subcard-interactive !border-white/20'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Paperclip className="w-3.5 h-3.5 text-[#b7a990]" />
                  <span>Click to attach, drag &amp; drop, or paste image (Ctrl + V)</span>
                </div>
              </div>

              {attachments.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative group ds-subcard p-1.5 flex flex-col items-center justify-center"
                    >
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-full h-16 object-cover rounded-lg"
                        />
                      ) : (
                        <div className="w-full h-16 flex flex-col items-center justify-center text-slate-400 text-[10px]">
                          <ImageIcon className="w-5 h-5 mb-1 text-[#b7a990]" />
                          <span className="truncate max-w-full px-1">{att.name}</span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] shadow-md hover:bg-rose-500 cursor-pointer"
                        title="Remove attachment"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            </div>

            {/* Pinned Footer Actions */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-white/[0.02] shrink-0 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="ds-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="ds-btn-primary"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Ticket</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
