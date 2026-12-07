import React from 'react';
import {
  PhoneCall, Flame, Bot, CheckCircle2, ChevronRight, ArrowRight,
  Building2, ExternalLink, ChevronDown, Check, Phone, MessageSquare,
  Users, Home, LifeBuoy, ShieldAlert, Clock, Sparkles, Search, Settings, Plus
} from 'lucide-react';
import N8nLogo from '../N8nLogo';
import { FEATURE_SECTIONS } from '../../utils/featureAccessService';
import { TICKET_STATUSES, TICKET_PRIORITIES } from '../../utils/ticketService';

const STATUS_MAP = Object.fromEntries(TICKET_STATUSES.map((s) => [s.id, s]));
const PRIORITY_MAP = Object.fromEntries(TICKET_PRIORITIES.map((p) => [p.id, p]));

const ICON_COMPONENTS = {
  Users,
  Building2,
  Search,
  ExternalLink,
  Sparkles,
  Home,
  PhoneCall,
  Bot,
  Clock,
  LifeBuoy,
  ShieldAlert,
  Settings,
};

const METRIC_TONE_CLASSES = {
  emerald: 'text-emerald-300',
  amber: 'text-amber-300',
  gold: 'text-[#e2e0cc]',
  default: 'text-white',
};

/**
 * Unified KPI card strictly honoring clickability only when destination is accessible.
 * Supports optional multi-metric breakdown tiles, action descriptions, and external links.
 */
export function KpiStatCard({
  label,
  value,
  subtitle,
  badge,
  metrics,
  description,
  ctaLabel,
  href,
  onClick,
  loading = false,
}) {
  const isExternal = typeof href === 'string' && href.length > 0;
  const interactive = isExternal || typeof onClick === 'function';

  const content = (
    <>
      <div className="flex items-start justify-between gap-2 mb-2">
        <span className="text-xs font-semibold text-[#94a3b8] group-hover:text-slate-200 transition-colors">
          {label}
        </span>
        {badge && (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#b7a990]/15 text-[#e2e0cc] border border-[#b7a990]/30 shrink-0">
            {badge}
          </span>
        )}
      </div>

      {loading ? (
        <div className="h-12 w-full rounded-lg bg-white/10 animate-pulse my-2" />
      ) : Array.isArray(metrics) && metrics.length > 0 ? (
        <div
          className={`grid my-1.5 ${
            metrics.length === 3 ? 'grid-cols-3 gap-2' : metrics.length === 2 ? 'grid-cols-2 gap-3' : 'grid-cols-1 gap-3'
          }`}
        >
          {metrics.map((m) => (
            <div key={m.label} className="min-w-0">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 truncate" title={m.label}>
                {m.label}
              </div>
              <div
                className={`${
                  metrics.length >= 3 ? 'text-base sm:text-[17px]' : 'text-xl sm:text-2xl'
                } font-bold tracking-tight mt-1 font-sans tabular-nums truncate ${
                  METRIC_TONE_CLASSES[m.tone] || METRIC_TONE_CLASSES.default
                }`}
                title={String(m.value)}
              >
                {m.value}
              </div>
            </div>
          ))}
        </div>
      ) : description ? (
        <div className="my-1.5 text-sm font-medium text-slate-200 leading-relaxed">
          {description}
        </div>
      ) : (
        <div className="text-3xl sm:text-4xl font-bold text-white tracking-tight my-1.5 font-sans tabular-nums">
          {value}
        </div>
      )}

      {ctaLabel ? (
        <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs font-semibold text-[#e2e0cc] group-hover:text-white transition-colors">
          <span>{ctaLabel}</span>
          {isExternal ? (
            <ExternalLink className="w-3.5 h-3.5 text-[#b7a990] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#b7a990] group-hover:translate-x-0.5 transition-transform shrink-0" />
          )}
        </div>
      ) : subtitle ? (
        <div className="text-[11px] text-slate-400 font-medium leading-snug mt-1.5 pt-2.5 border-t border-white/[0.06] flex items-end justify-between gap-2">
          <span className="break-words tabular-nums">{subtitle}</span>
          {isExternal ? (
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#b7a990] transition-colors shrink-0 mb-0.5" />
          ) : interactive ? (
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#b7a990] group-hover:translate-x-0.5 transition-all shrink-0 mb-0.5" />
          ) : null}
        </div>
      ) : null}
    </>
  );

  if (isExternal) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="ds-card p-6 flex flex-col justify-between ds-card-interactive cursor-pointer group"
      >
        {content}
      </a>
    );
  }

  return (
    <div
      onClick={interactive ? onClick : undefined}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`ds-card p-6 flex flex-col justify-between ${
        interactive ? 'ds-card-interactive cursor-pointer group' : ''
      }`}
    >
      {content}
    </div>
  );
}

/**
 * Support Tickets summary card (Admin inbox or Agent reporter-scoped list).
 */
export function SupportQueueCard({
  title = 'Support Tickets',
  ticketsState,
  loading = false,
  isAdminRole = false,
  onNavigate,
  onOpenRaiseTicket,
}) {
  const { openTotal = 0, unreadCount = 0, resolvedCount = 0, recentTickets = [] } = ticketsState || {};

  return (
    <div className="ds-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4 pb-3.5 border-b border-[#1b2b3d]">
        <div className="flex items-center gap-2.5 min-w-[180px] flex-1">
          <div className="p-2 rounded-xl bg-[#122238] border border-[#b7a990]/30 text-[#b7a990] shrink-0">
            <LifeBuoy className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white tracking-tight leading-tight">{title}</h3>
            <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {openTotal} active · {unreadCount} unread · {resolvedCount} resolved
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenRaiseTicket && (
            <button
              type="button"
              onClick={onOpenRaiseTicket}
              className="px-2.5 py-1.5 rounded-lg bg-[#183153]/80 hover:bg-[#183153] border border-[#b7a990]/40 text-[#e2e0cc] text-xs font-semibold inline-flex items-center gap-1 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Raise</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('tickets')}
            className="ds-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <span>{isAdminRole ? 'Inbox' : 'View'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 ds-subcard animate-pulse" />
          ))}
        </div>
      ) : recentTickets.length === 0 ? (
        <div className="p-6 text-center ds-subcard text-slate-400 text-xs flex flex-col items-center gap-2">
          <CheckCircle2 className="w-6 h-6 text-emerald-400/80" />
          <p className="font-semibold text-white">No Tickets Logged Yet</p>
          <p className="text-slate-400">
            {isAdminRole
              ? 'All incoming team support requests have been resolved.'
              : 'Need help with data, CRM access, or a bug? Raise a ticket anytime.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {recentTickets.map((t) => {
            const st = STATUS_MAP[t.status] || { label: t.status || 'Open', badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30' };
            const pr = PRIORITY_MAP[t.priority] || PRIORITY_MAP.normal;
            return (
              <div
                key={t.id}
                onClick={() => onNavigate && onNavigate('tickets')}
                className="p-3.5 ds-subcard ds-subcard-interactive cursor-pointer flex items-start justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-bold text-[#b7a990] tabular-nums">
                      {t.ticket_code || 'TICKET'}
                    </span>
                    <span className={`w-1.5 h-1.5 rounded-full ${pr.dot}`} />
                    <span className="text-[10px] text-slate-400 capitalize">
                      {(t.category || 'general').replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white group-hover:text-[#e2e0cc] truncate transition-colors">
                    {t.subject}
                  </div>
                  {isAdminRole && t.reporter_name && (
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      From {t.reporter_name}
                    </div>
                  )}
                </div>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${st.badge}`}>
                  {st.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Listing Studio pulse card displaying recent/assigned real_estate_listings rows.
 */
export function ListingsPulseCard({
  listingsState,
  loading = false,
  prioritizeMine = false,
  onNavigate,
  onSelectListing,
}) {
  const { totalCount = 0, activeCount = 0, completedCount = 0, assignedCount = 0, recentListings = [] } = listingsState || {};

  const formatPrice = (p) => {
    const num = Number(String(p || '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(num) || num <= 0) return null;
    if (num >= 1000000) return `AED ${(num / 1000000).toFixed(2)}M`;
    return `AED ${Math.round(num).toLocaleString()}`;
  };

  return (
    <div className="ds-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4 pb-3.5 border-b border-[#1b2b3d]">
        <div className="flex items-center gap-2.5 min-w-[180px] flex-1">
          <div className="p-2 rounded-xl bg-[#122238] border border-[#b7a990]/30 text-[#b7a990] shrink-0">
            <Home className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white tracking-tight leading-tight">
              {prioritizeMine ? 'Recent Studio Listings' : 'Listings Studio Pulse'}
            </h3>
            <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {totalCount} total · {activeCount} active · {completedCount} completed
              {prioritizeMine && assignedCount > 0 ? ` · ${assignedCount} yours` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate && onNavigate('listing')}
          className="ds-btn-secondary px-2.5 py-1.5 text-xs shrink-0"
        >
          <span>Studio</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 ds-subcard animate-pulse" />
          ))}
        </div>
      ) : recentListings.length === 0 ? (
        <div className="p-6 text-center ds-subcard text-slate-400 text-xs">
          No property listings available yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {recentListings.map((l) => {
            const priceText = formatPrice(l.price);
            return (
              <div
                key={l.id}
                onClick={() => (onSelectListing ? onSelectListing(l) : onNavigate && onNavigate('listing'))}
                className="p-3.5 ds-subcard ds-subcard-interactive cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <span className="text-xs font-bold text-white group-hover:text-[#e2e0cc] truncate max-w-[210px] transition-colors">
                      {l.name}
                    </span>
                    {l.isMine && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-[#b7a990]/20 text-[#e2e0cc] border border-[#b7a990]/40 shrink-0">
                        Assigned
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {l.propertyType} · {l.purpose}
                    {l.bedrooms ? ` · ${l.bedrooms}` : ''}
                    {priceText ? ` · ${priceText}` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase tracking-wider shrink-0 ${
                    l.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                  }`}
                >
                  {l.status}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Permitted modules quick launcher strictly filtered by active role permissions.
 */
export function QuickAccessStrip({ can, onNavigate, onOpenRaiseTicket, excludeKeys = ['overview', 'tickets', 'settings'] }) {
  const allowedTools = FEATURE_SECTIONS.flatMap((section) =>
    section.features.filter(
      (f) => !excludeKeys.includes(f.key) && can(f.key)
    )
  );

  if (allowedTools.length === 0 && !can('tickets')) {
    return null;
  }

  return (
    <div className="ds-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-bold text-white tracking-tight">Permitted Workspace Modules</h3>
          <p className="text-[11px] text-slate-400">Quick shortcuts filtered to your active role permissions</p>
        </div>
        {can('tickets') && onOpenRaiseTicket && (
          <button
            type="button"
            onClick={onOpenRaiseTicket}
            className="ds-btn-secondary text-xs shrink-0"
          >
            <LifeBuoy className="w-3.5 h-3.5 text-[#b7a990]" />
            <span>Raise Support Ticket</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {allowedTools.map((tool) => {
          const IconComp = ICON_COMPONENTS[tool.iconName] || Sparkles;
          if (tool.isExternal) {
            return (
              <a
                key={tool.key}
                href="https://transactionaldashboard.asquared.ae/"
                target="_blank"
                rel="noreferrer"
                className="p-3.5 ds-subcard ds-subcard-interactive flex items-center justify-between gap-2.5 group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#122238] border border-[#b7a990]/25 flex items-center justify-center text-[#b7a990] shrink-0">
                    <IconComp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white group-hover:text-[#e2e0cc] truncate">{tool.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">DLD Portal</div>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#b7a990] shrink-0" />
              </a>
            );
          }

          return (
            <button
              key={tool.key}
              type="button"
              onClick={() => onNavigate && onNavigate(tool.tab)}
              className="p-3.5 ds-subcard ds-subcard-interactive flex items-center justify-between gap-2.5 text-left group cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#122238] border border-[#b7a990]/25 flex items-center justify-center text-[#b7a990] shrink-0">
                  <IconComp className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white group-hover:text-[#e2e0cc] truncate">{tool.label}</div>
                  <div className="text-[10px] text-slate-400 truncate">{tool.description}</div>
                </div>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-[#b7a990] shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Immediate Action Required panel for AI Voice qualified/callback leads.
 * Render ONLY when can('voice') is true.
 */
export function VoiceImmediateActionCard({
  activities = [],
  loading = false,
  onNavigate,
  onCompleteLead,
  compactGrid = false,
}) {
  const displayedActivities = compactGrid ? activities.slice(0, 4) : activities;

  return (
    <div className="ds-card p-6 sm:p-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-[#1b2b3d]">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc]">
            <Flame className="w-5 h-5 text-[#b7a990]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Immediate Action Required</h3>
            <p className="text-[11px] text-slate-400">Priority callbacks surfaced from AI Voice dialers</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate && onNavigate('voice')}
          className="ds-btn-secondary inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>{activities.length > displayedActivities.length ? `View all (${activities.length})` : 'View all'}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <div className={`grid grid-cols-1 ${compactGrid ? '' : 'lg:grid-cols-2'} gap-4`}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="p-5 ds-subcard animate-pulse h-44" />
          ))}
        </div>
      ) : displayedActivities.length === 0 ? (
        <div className="p-10 text-center ds-subcard text-slate-400 text-sm flex flex-col items-center justify-center gap-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400/80 mb-1" />
          <p className="font-semibold text-white">All Clear — No Pending Action Required</p>
          <p className="text-xs text-slate-400">All hot voice leads have been handled or moved forward.</p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${compactGrid ? '' : 'lg:grid-cols-2'} gap-4`}>
          {displayedActivities.map((act) => (
            <div
              key={act.id}
              onClick={() => onNavigate && onNavigate(act.targetTab || 'voice')}
              className="p-5 ds-subcard ds-subcard-interactive overflow-hidden min-w-0 cursor-pointer flex flex-col justify-between gap-3.5 group"
            >
              <div className="min-w-0">
                <div className="flex items-start justify-between gap-3 mb-1.5">
                  <h4
                    className="font-bold text-white text-sm sm:text-base leading-snug group-hover:text-blue-300 transition-colors tracking-tight break-words min-w-0"
                    title={act.title}
                  >
                    {act.title}
                  </h4>
                  <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border shrink-0 tracking-wide shadow-sm ${act.badgeStyle}`}>
                    {act.badge}
                  </span>
                </div>

                <div className="text-xs sm:text-sm text-amber-200/90 font-semibold mb-2.5 truncate" title={act.subtitle}>
                  {act.subtitle}
                </div>

                <div className="p-3.5 rounded-xl bg-[#050d18]/65 border border-white/5 text-xs text-slate-200 leading-relaxed min-h-[60px] flex items-center">
                  <span className="line-clamp-3">{act.description}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10 mt-auto">
                <span className="text-slate-300 flex items-center gap-1.5 font-sans font-medium text-xs min-w-0">
                  <Bot className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">{act.agent ? act.agent.replace(/\s*\(Line\s*\d+[^)]*\)/gi, '').replace(/\s*·\s*Connected/gi, '') : 'Sarah'}</span>
                </span>

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  {act.cleanPhone && (
                    <a
                      href={`https://wa.me/${act.cleanPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 text-xs font-semibold transition-all"
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  {act.phone && (
                    <a
                      href={`tel:${act.phone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 flex items-center gap-1 text-xs font-semibold transition-all"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>Call</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={(e) => onCompleteLead && onCompleteLead(act.id, act.phone, e)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-emerald-500/25 hover:border-emerald-500/40 hover:text-emerald-300 text-slate-200 border border-slate-700/80 flex items-center gap-1 text-xs font-semibold transition-all cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Done</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Voice Agents fleet card strip. Render ONLY when can('voice') is true.
 */
export function VoiceFleetCard({ agents = [], onNavigate }) {
  return (
    <div className="ds-card p-6 sm:p-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-400">
            <PhoneCall className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Voice Agents</h3>
            <p className="text-[11px] text-slate-400">Live outbound dialer fleet activity for today</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate && onNavigate('voice')}
          className="ds-btn-secondary inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>View all dialers</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {agents.map((agent, idx) => (
          <div
            key={agent.id}
            onClick={() => onNavigate && onNavigate('voice')}
            className="p-4 sm:p-5 ds-subcard ds-subcard-interactive cursor-pointer flex items-center justify-between group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#122238] border border-[#1b2b3d] flex items-center justify-center text-[#e2e0cc] font-bold text-sm shadow-inner shrink-0 group-hover:border-[#b7a990]/40 transition-colors">
                {idx + 1}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-white group-hover:text-[#e2e0cc] transition-colors truncate">
                    {agent.name}
                  </h4>
                  <span
                    className={`w-2 h-2 rounded-full inline-block shrink-0 ${
                      agent.health === 'Active Running' || agent.callsToday > 0
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-slate-500'
                    }`}
                  />
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">{agent.role}</div>
              </div>
            </div>

            <div className="text-right shrink-0 pl-2">
              <div className="text-xl sm:text-2xl font-extrabold text-white font-sans tabular-nums tracking-tight leading-none">
                {(agent.callsToday || 0).toLocaleString()}
              </div>
              <div className="text-[10px] uppercase font-semibold text-slate-400 mt-1">Calls</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Automated Workflows (n8n) panel. Render ONLY when can('workflows') is true.
 */
export function WorkflowsOverviewCard({
  n8nData,
  loading = false,
  compact = false,
  showAllWorkflows,
  setShowAllWorkflows,
  onNavigate,
  formatTimeAgo,
}) {
  const workflows = n8nData?.workflows || [];
  const summary = n8nData?.summary || {};
  const visibleCount = compact ? 4 : 8;
  const displayed = showAllWorkflows ? workflows : workflows.slice(0, visibleCount);

  return (
    <div className="ds-card p-6 sm:p-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-[#1b2b3d]">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#ff6d5a]/15 border border-[#ff6d5a]/30 shadow-sm flex items-center justify-center shrink-0">
            <N8nLogo className="w-5 h-5" color="#FF6D5A" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Automated Workflows</h3>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {summary.activeWorkflows || 0} active · {summary.healthyWorkflows || 0} healthy · {summary.errorWorkflows || 0} with errors · {summary.totalExecutionsToday || 0} runs today
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('workflows')}
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <a
            href="https://n8n.asquared.ae/executions"
            target="_blank"
            rel="noreferrer"
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <span>Executions Log</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </a>
          <a
            href="https://n8n.asquared.ae"
            target="_blank"
            rel="noreferrer"
            className="h-9 px-3.5 rounded-xl bg-[#ff6d5a] hover:bg-[#ff553d] text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-[#ff6d5a]/25"
          >
            <span>n8n Console</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="p-5 ds-subcard animate-pulse h-24" />
          ))}
        </div>
      ) : workflows.length === 0 ? (
        <div className="p-8 text-center ds-subcard text-slate-400 text-sm">No workflows found.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {displayed.map((wf) => (
              <a
                key={wf.id}
                href={wf.n8nUrl || `https://n8n.asquared.ae/workflow/${wf.id}`}
                target="_blank"
                rel="noreferrer"
                className="p-5 ds-subcard ds-subcard-interactive hover:border-[#ff6d5a]/40 flex flex-col justify-between gap-3 transition-all group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border mt-0.5 ${
                        wf.status === 'healthy'
                          ? 'bg-[#ff6d5a]/10 border-[#ff6d5a]/25'
                          : wf.status === 'running'
                          ? 'bg-blue-500/10 border-blue-500/20'
                          : wf.status === 'error'
                          ? 'bg-rose-500/10 border-rose-500/20'
                          : 'bg-slate-500/10 border-slate-500/20'
                      }`}
                    >
                      <N8nLogo className="w-4 h-4" color={wf.status === 'error' ? '#f43f5e' : '#FF6D5A'} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-white text-sm font-bold leading-snug group-hover:text-orange-300 transition-colors break-words">
                        {wf.name}
                      </h4>
                      <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-1.5 font-sans tabular-nums">
                        <span className="text-slate-300">
                          Last run: <strong className="text-white">{formatTimeAgo(wf.lastExecutedAt)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border capitalize shrink-0 ${
                      wf.status === 'healthy'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : wf.status === 'running'
                        ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                        : wf.status === 'error'
                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                    }`}
                  >
                    {wf.status || 'Active'}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-[#18283a] flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-300">
                    <strong className="text-white">{wf.executionsToday}</strong> runs today
                    {wf.errorToday > 0 ? (
                      <span className="text-rose-400 font-bold"> · {wf.errorToday} error{wf.errorToday > 1 ? 's' : ''}</span>
                    ) : null}
                  </span>
                  <span className="text-[#ff6d5a] group-hover:text-orange-300 font-semibold inline-flex items-center gap-1">
                    <span>Open workflow</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </a>
            ))}
          </div>

          {workflows.length > visibleCount && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setShowAllWorkflows(!showAllWorkflows)}
                className="ds-btn-secondary inline-flex items-center gap-2 hover:border-[#ff6d5a]/40"
              >
                <span>{showAllWorkflows ? 'Show Less' : `Show All (${workflows.length})`}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${showAllWorkflows ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
