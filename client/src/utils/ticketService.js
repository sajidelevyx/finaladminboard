import { SUPABASE_BASE_URL, SUPABASE_STORAGE_URL, SUPABASE_KEY } from './supabaseClient';
import { normalizeRole } from './featureAccessService';

export const TICKETS_UPDATED_EVENT = 'asq-tickets-updated';

export const TICKET_CATEGORIES = [
  { id: 'bug', label: 'Problem / Bug', placeholder: 'e.g., Search filter freezes when typing Emirates ID on Owners Data' },
  { id: 'suggestion', label: 'Suggestion', placeholder: 'e.g., Add a 1-click button to filter Dubai Marina 2BR villas' },
  { id: 'data_issue', label: 'Data Issue', placeholder: 'e.g., Incorrect owner phone listed for Marina Gate Tower 1 Unit 1402' },
  { id: 'crm_access', label: 'CRM / Access', placeholder: 'e.g., Bitrix lead push did not sync or need access to Building 360' },
];

export const TICKET_PRIORITIES = [
  { id: 'low', label: 'Low', color: 'text-slate-300 bg-slate-500/15 border-slate-500/30', dot: 'bg-slate-400' },
  { id: 'normal', label: 'Normal', color: 'text-blue-300 bg-blue-500/15 border-blue-500/30', dot: 'bg-blue-400' },
  { id: 'high', label: 'High', color: 'text-amber-300 bg-amber-500/15 border-amber-500/30', dot: 'bg-amber-400' },
  { id: 'urgent', label: 'Urgent', color: 'text-rose-300 bg-rose-500/15 border-rose-500/35', dot: 'bg-rose-400' },
];

export const TICKET_STATUSES = [
  { id: 'open', label: 'Open', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
  { id: 'in_progress', label: 'In Progress', badge: 'bg-blue-500/15 text-blue-300 border-blue-500/35' },
  { id: 'resolved', label: 'Resolved', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
  { id: 'closed', label: 'Closed', badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
];

export const TAB_LABELS = {
  overview: 'Overview',
  owners: 'Owners Data',
  buildings: 'Buildings',
  search: 'Search Engine',
  workflows: 'Workflows',
  leads: 'Data Cleaning',
  sources: 'Data Library',
  listing: 'Listing Studio',
  new: 'New Listing',
  detail: 'Listing Detail',
  voice: 'Voice Agent Centre',
  agent: 'AI Agent',
  activity: 'My Activity',
  roles: 'Roles & Permissions',
  settings: 'Account & Settings',
  tickets: 'Support Tickets',
};

export function isAdminTicketRole(role) {
  const norm = normalizeRole(role);
  return norm === 'superadmin' || norm === 'admin';
}

const sbHeaders = (extra = {}) => ({
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  'Content-Type': 'application/json',
  ...extra,
});

function notifyTicketsUpdated(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TICKETS_UPDATED_EVENT, { detail }));
  }
}

export const ticketService = {
  async uploadTicketAttachment(file, userKey = 'agent') {
    const cleanUser = String(userKey || 'agent').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    const mimeExtMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const fallbackExt = mimeExtMap[file.type] || 'bin';
    const rawName = file.name || `screenshot_${Date.now()}.${fallbackExt}`;
    const cleanName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `support-tickets/${cleanUser}/${Date.now()}_${cleanName}`;
    const uploadUrl = `${SUPABASE_STORAGE_URL}/object/property-images/${path}`;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: file,
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Attachment upload failed (${res.status}): ${errText}`);
    }

    return `${SUPABASE_STORAGE_URL}/object/public/property-images/${path}`;
  },

  async createTicket({
    user,
    category = 'bug',
    priority = 'normal',
    subject,
    description,
    pageTab,
    pageUrl,
    attachments = [],
    contextMetadata = {},
  }) {
    const uploaderKey = user?.id || user?.email || 'agent';
    const uploadedUrls = [];

    for (const item of attachments) {
      if (typeof item === 'string') {
        uploadedUrls.push(item);
      } else if (item?.file) {
        const url = await this.uploadTicketAttachment(item.file, uploaderKey);
        uploadedUrls.push(url);
      }
    }

    const reporterRole = normalizeRole(user?.role);
    const isAdminCreator = isAdminTicketRole(reporterRole);

    const payload = {
      reporter_id: user?.id ? String(user.id) : null,
      reporter_name: user?.name || user?.email?.split('@')[0] || 'Dashboard User',
      reporter_email: (user?.email || 'unknown@asquared.ae').toLowerCase(),
      reporter_role: reporterRole,
      category,
      priority,
      subject: String(subject || '').trim(),
      description: String(description || '').trim(),
      page_tab: pageTab || 'overview',
      page_url: pageUrl || '',
      context_metadata: contextMetadata || {},
      attachment_urls: uploadedUrls,
      status: 'open',
      is_read_by_admin: isAdminCreator,
      is_read_by_reporter: true,
    };

    const res = await fetch(`${SUPABASE_BASE_URL}/support_tickets_v1`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to submit ticket (${res.status}): ${errText}`);
    }

    const rows = await res.json();
    const created = Array.isArray(rows) ? rows[0] : rows;
    notifyTicketsUpdated();

    // Non-blocking optional external webhook dispatch if configured in asq_dashboard_state
    this.dispatchOptionalWebhook(created).catch(() => {});

    return created;
  },

  async dispatchOptionalWebhook(ticket) {
    if (!ticket) return;
    try {
      const res = await fetch(
        `${SUPABASE_BASE_URL}/asq_dashboard_state?key=eq.support_ticket_webhook&select=value&limit=1`,
        { headers: sbHeaders() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      const webhookUrl = rows?.[0]?.value?.url;
      if (!webhookUrl || typeof webhookUrl !== 'string' || !webhookUrl.startsWith('http')) return;

      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'ticket_created', ticket }),
      });
    } catch {
      // Never block user feedback on optional external notification webhook
    }
  },

  async listTickets({ user, status = 'all', category = 'all' } = {}) {
    const isAdmin = isAdminTicketRole(user?.role);
    const params = ['select=*', 'order=created_at.desc', 'limit=250'];

    if (!isAdmin) {
      const cleanEmail = (user?.email || '').trim().toLowerCase();
      if (!cleanEmail) return [];
      params.push(`reporter_email=eq.${encodeURIComponent(cleanEmail)}`);
    }
    if (status && status !== 'all') {
      params.push(`status=eq.${encodeURIComponent(status)}`);
    }
    if (category && category !== 'all') {
      params.push(`category=eq.${encodeURIComponent(category)}`);
    }

    const res = await fetch(`${SUPABASE_BASE_URL}/support_tickets_v1?${params.join('&')}`, {
      headers: sbHeaders(),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to load tickets (${res.status}): ${errText}`);
    }
    return (await res.json()) || [];
  },

  async getUnreadTicketCount(user) {
    if (!user) return 0;
    try {
      const isAdmin = isAdminTicketRole(user.role);
      const cleanEmail = (user.email || '').trim().toLowerCase();
      if (!isAdmin && !cleanEmail) return 0;
      const filter = isAdmin
        ? 'or=(is_read_by_admin.eq.false,status.eq.open)'
        : `reporter_email=eq.${encodeURIComponent(cleanEmail)}&is_read_by_reporter=eq.false`;

      const res = await fetch(`${SUPABASE_BASE_URL}/support_tickets_v1?${filter}&select=id&limit=1`, {
        headers: sbHeaders({ Prefer: 'count=exact' }),
      });
      if (!res.ok) return 0;
      const contentRange = res.headers.get('content-range');
      if (contentRange && contentRange.includes('/')) {
        const total = parseInt(contentRange.split('/')[1], 10);
        return isNaN(total) ? 0 : total;
      }
      const rows = await res.json();
      return Array.isArray(rows) ? rows.length : 0;
    } catch {
      return 0;
    }
  },

  async updateTicket(ticketId, updates, { skipInboxReload = false } = {}) {
    const patch = {
      ...updates,
      updated_at: new Date().toISOString(),
    };
    if (updates.status === 'resolved' || updates.status === 'closed') {
      patch.resolved_at = patch.resolved_at || new Date().toISOString();
    } else if (updates.status === 'open' || updates.status === 'in_progress') {
      patch.resolved_at = null;
    }

    const res = await fetch(`${SUPABASE_BASE_URL}/support_tickets_v1?id=eq.${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      headers: sbHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to update ticket (${res.status}): ${errText}`);
    }
    const rows = await res.json();
    notifyTicketsUpdated({ skipInboxReload });
    return Array.isArray(rows) ? rows[0] : rows;
  },

  async markTicketRead(ticketId, isAdmin) {
    const patch = isAdmin ? { is_read_by_admin: true } : { is_read_by_reporter: true };
    try {
      await fetch(`${SUPABASE_BASE_URL}/support_tickets_v1?id=eq.${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        headers: sbHeaders(),
        body: JSON.stringify(patch),
      });
      notifyTicketsUpdated({ skipInboxReload: true });
    } catch {
      // Non-critical read marker failure
    }
  },

  async getTicketReplies(ticketId, isAdmin) {
    const params = [
      `ticket_id=eq.${encodeURIComponent(ticketId)}`,
      'select=*',
      'order=created_at.asc',
    ];
    if (!isAdmin) {
      params.push('is_internal_note=eq.false');
    }
    const res = await fetch(`${SUPABASE_BASE_URL}/support_ticket_replies_v1?${params.join('&')}`, {
      headers: sbHeaders(),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to load replies (${res.status}): ${errText}`);
    }
    return (await res.json()) || [];
  },

  async addTicketReply({ ticket, user, message, isInternalNote = false, attachments = [] }) {
    const isAdmin = isAdminTicketRole(user?.role);
    const uploaderKey = user?.id || user?.email || 'user';
    const uploadedUrls = [];

    for (const item of attachments) {
      if (typeof item === 'string') {
        uploadedUrls.push(item);
      } else if (item?.file) {
        const url = await this.uploadTicketAttachment(item.file, uploaderKey);
        uploadedUrls.push(url);
      }
    }

    const replyPayload = {
      ticket_id: ticket.id,
      author_name: user?.name || user?.email?.split('@')[0] || 'User',
      author_email: (user?.email || 'unknown@asquared.ae').toLowerCase(),
      author_role: normalizeRole(user?.role),
      message: String(message || '').trim(),
      is_internal_note: isAdmin ? Boolean(isInternalNote) : false,
      attachment_urls: uploadedUrls,
    };

    const res = await fetch(`${SUPABASE_BASE_URL}/support_ticket_replies_v1`, {
      method: 'POST',
      headers: sbHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify(replyPayload),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to send reply (${res.status}): ${errText}`);
    }
    const rows = await res.json();
    const createdReply = Array.isArray(rows) ? rows[0] : rows;

    // Update parent ticket timestamps & opposite-party unread marker
    const ticketUpdate = {
      updated_at: new Date().toISOString(),
    };
    if (isAdmin && !replyPayload.is_internal_note) {
      ticketUpdate.is_read_by_reporter = false;
      ticketUpdate.is_read_by_admin = true;
    } else if (!isAdmin) {
      ticketUpdate.is_read_by_admin = false;
      ticketUpdate.is_read_by_reporter = true;
    }
    await this.updateTicket(ticket.id, ticketUpdate, { skipInboxReload: true }).catch(() => {});

    return createdReply;
  },

  async listAdminHandlers() {
    try {
      const res = await fetch(
        `${SUPABASE_BASE_URL}/dashboard_users?or=(role.eq.admin,role.eq.superadmin)&select=id,name,email,role&order=name.asc`,
        { headers: sbHeaders() }
      );
      if (!res.ok) return [];
      return (await res.json()) || [];
    } catch {
      return [];
    }
  },
};
