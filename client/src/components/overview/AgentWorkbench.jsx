import React from 'react';
import {
  Phone, MessageSquare, ChevronRight, CheckCircle2, UserCheck, Clock, ExternalLink, AlertCircle
} from 'lucide-react';
import {
  KpiStatCard,
  SupportQueueCard,
  ListingsPulseCard,
  QuickAccessStrip,
  VoiceImmediateActionCard,
  VoiceFleetCard,
  WorkflowsOverviewCard,
} from './OverviewShared';

/**
 * Agent / Advisor Workbench Overview
 * Shows strictly personal Bitrix CRM follow-ups, reachable owners, listings, and support requests.
 * Voice and Workflows remain hidden (with zero API calls) unless explicitly granted by SuperAdmin.
 */
export default function AgentWorkbench({
  currentUser,
  can,
  portfolio,
  listings,
  tickets,
  pipeline,
  voiceData,
  immediateActivities,
  n8nData,
  loadingPortfolio,
  loadingListings,
  loadingTickets,
  loadingPipeline,
  loadingActivities,
  loadingN8n,
  showAllWorkflows,
  setShowAllWorkflows,
  formatTimeAgo,
  onCompleteLead,
  onNavigate,
  onSelectListing,
  onOpenRaiseTicket,
}) {
  const counts = pipeline?.stageCounts || {};

  // Build top KPI strip solely from features permitted to the agent
  const kpiCards = [];

  if (can('activity')) {
    kpiCards.push({
      key: 'pipeline',
      label: 'My Pipeline',
      value: loadingPipeline
        ? '—'
        : pipeline?.unlinked
        ? 'Unlinked'
        : Number(pipeline?.total || 0).toLocaleString(),
      metrics: pipeline?.unlinked
        ? undefined
        : [
            { label: 'Interested', value: (counts.interested || 0).toLocaleString(), tone: 'emerald' },
            { label: 'Ready', value: (counts.ready || 0).toLocaleString(), tone: 'gold' },
          ],
      loading: loadingPipeline,
      onClick: () => onNavigate && onNavigate('activity'),
    });
  }

  if (can('owners')) {
    kpiCards.push({
      key: 'owners',
      label: 'Reachable Owners',
      value: Number(portfolio?.reachableOwnersCount || 0).toLocaleString(),
      metrics: [
        {
          label: 'Verified',
          value: Number(portfolio?.verifiedOwnersCount || 0).toLocaleString(),
          tone: 'emerald',
        },
      ],
      loading: loadingPortfolio,
      onClick: () => onNavigate && onNavigate('owners'),
    });
  } else if (can('buildings')) {
    kpiCards.push({
      key: 'buildings',
      label: 'Buildings',
      value: Number(portfolio?.buildingsCount || 0).toLocaleString(),
      loading: loadingPortfolio,
      onClick: () => onNavigate && onNavigate('buildings'),
    });
  }

  if (can('listing')) {
    kpiCards.push({
      key: 'listing',
      label: 'Listings Studio',
      value: Number(listings?.totalCount || 0).toLocaleString(),
      metrics: [
        { label: 'Assigned', value: Number(listings?.assignedCount || 0).toLocaleString(), tone: 'gold' },
        { label: 'Active', value: Number(listings?.activeCount || 0).toLocaleString(), tone: 'emerald' },
      ],
      loading: loadingListings,
      onClick: () => onNavigate && onNavigate('listing'),
    });
  }

  if (can('tickets')) {
    kpiCards.push({
      key: 'tickets',
      label: 'My Open Tickets',
      badge: tickets?.unreadCount > 0 ? `${tickets.unreadCount} unread` : undefined,
      value: Number(tickets?.openTotal || 0).toLocaleString(),
      metrics: [
        { label: 'Resolved', value: Number(tickets?.resolvedCount || 0).toLocaleString(), tone: 'emerald' },
        { label: 'Total', value: Number(tickets?.total || 0).toLocaleString(), tone: 'default' },
      ],
      loading: loadingTickets,
      onClick: () => onNavigate && onNavigate('tickets'),
    });
  }

  // Fill up to 4 cards if optional modules are granted dynamically (e.g. voice or workflows)
  if (kpiCards.length < 4 && can('voice')) {
    kpiCards.push({
      key: 'voice',
      label: 'Voice Calls',
      value: Number(voiceData?.totalCallsToday || 0).toLocaleString(),
      metrics: [
        { label: 'Connected', value: Number(voiceData?.answeredCallsToday || 0).toLocaleString(), tone: 'emerald' },
        { label: 'Qualified', value: Number(voiceData?.qualifiedLeadsToday || 0).toLocaleString(), tone: 'gold' },
      ],
      onClick: () => onNavigate && onNavigate('voice'),
    });
  }

  if (kpiCards.length < 4 && can('buildings') && can('owners')) {
    kpiCards.push({
      key: 'buildings-extra',
      label: 'Buildings',
      value: Number(portfolio?.buildingsCount || 0).toLocaleString(),
      loading: loadingPortfolio,
      onClick: () => onNavigate && onNavigate('buildings'),
    });
  }

  const showRightColumn = can('listing') || can('tickets');
  const followUps = pipeline?.priorityFollowUps || [];

  return (
    <div className="flex flex-col gap-6">
      {/* KPI Strip */}
      {kpiCards.length > 0 && (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            kpiCards.length >= 4 ? 'lg:grid-cols-4' : kpiCards.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
          } gap-5`}
        >
          {kpiCards.slice(0, 4).map((card) => (
            <KpiStatCard
              key={card.key}
              label={card.label}
              value={card.value}
              metrics={card.metrics}
              badge={card.badge}
              loading={card.loading}
              onClick={card.onClick}
            />
          ))}
        </div>
      )}

      {/* Main Advisor Workspace */}
      {(can('activity') || showRightColumn) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: My Priority Follow-Ups (Bitrix SPA) */}
          {can('activity') && (
            <div className={showRightColumn ? 'xl:col-span-7' : 'xl:col-span-12'}>
              <div className="ds-card p-6 sm:p-7">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-[#1b2b3d]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-[#122238] border border-[#b7a990]/30 text-[#b7a990] shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-white tracking-tight truncate">
                        My Priority Follow-Ups
                      </h3>
                      {pipeline?.matchedAgent?.name && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {pipeline.matchedAgent.name}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate && onNavigate('activity')}
                    className="ds-btn-secondary inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                  >
                    <span>Open Pipeline</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Stage Summary Strip when Linked */}
                {!loadingPipeline && !pipeline?.unlinked && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
                    {[
                      { label: 'Interested', val: counts.interested || 0, cls: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/10' },
                      { label: 'Ready', val: counts.ready || 0, cls: 'text-sky-300 border-sky-500/25 bg-sky-500/10' },
                      { label: 'Contacted', val: counts.contacted || 0, cls: 'text-cyan-300 border-cyan-500/25 bg-cyan-500/10' },
                      { label: 'Has Property', val: counts.has_property || 0, cls: 'text-blue-300 border-blue-500/25 bg-blue-500/10' },
                    ].map((st) => (
                      <button
                        key={st.label}
                        type="button"
                        onClick={() => onNavigate && onNavigate('activity')}
                        className={`px-3 py-2 rounded-xl border text-left transition-all hover:brightness-110 cursor-pointer ${st.cls}`}
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wide opacity-85 whitespace-nowrap">{st.label}</div>
                        <div className="text-lg font-extrabold tabular-nums mt-0.5">{st.val}</div>
                      </button>
                    ))}
                  </div>
                )}

                {loadingPipeline ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="p-5 ds-subcard animate-pulse h-36" />
                    ))}
                  </div>
                ) : pipeline?.unlinked ? (
                  <div className="p-8 ds-subcard text-center flex flex-col items-center justify-center gap-3">
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <div className="max-w-md">
                      <h4 className="text-sm font-bold text-white mb-1">No Bitrix24 Telesales Profile Linked</h4>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        No active Bitrix24 agent matches <strong className="text-slate-200">{currentUser?.email || 'your account'}</strong>.
                        Personal CRM leads stay isolated to their assigned broker.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap justify-center mt-1">
                      {can('owners') && (
                        <button
                          type="button"
                          onClick={() => onNavigate && onNavigate('owners')}
                          className="ds-btn-secondary text-xs"
                        >
                          Browse Owners Data
                        </button>
                      )}
                      {can('tickets') && onOpenRaiseTicket && (
                        <button
                          type="button"
                          onClick={onOpenRaiseTicket}
                          className="ds-btn-secondary text-xs border-[#b7a990]/40 text-[#e2e0cc]"
                        >
                          Request CRM Linking
                        </button>
                      )}
                    </div>
                  </div>
                ) : followUps.length === 0 ? (
                  <div className="p-10 text-center ds-subcard text-slate-400 text-xs flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400/80" />
                    <p className="font-semibold text-white text-sm">All Follow-Ups Cleared</p>
                    <p>You have no overdue leads in active callback stages right now.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {followUps.map((item) => (
                      <div
                        key={item.id}
                        className="p-4.5 ds-subcard ds-subcard-interactive flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <h4 className="text-sm font-bold text-white leading-snug truncate" title={item.project_name}>
                              {item.project_name}
                            </h4>
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0"
                              style={{
                                backgroundColor: `${item.stage_color || '#385175'}18`,
                                borderColor: `${item.stage_color || '#385175'}45`,
                                color: item.stage_color || '#e2e0cc',
                              }}
                            >
                              {item.stage_name}
                            </span>
                          </div>

                          <div className="text-xs text-[#e2e0cc] font-medium truncate">
                            {item.owner_name}
                            {item.unit_number ? ` · Unit ${item.unit_number}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2 tabular-nums">
                            <span className="truncate">{item.location}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 text-slate-300 shrink-0">
                              <Clock className="w-3 h-3 text-[#b7a990]" />
                              {item.waiting_human}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                          <div className="flex items-center gap-1.5">
                            {item.whatsapp_link && (
                              <a
                                href={item.whatsapp_link}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold inline-flex items-center gap-1 transition-all"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                            {item.contact_number && (
                              <a
                                href={`tel:${item.contact_number}`}
                                className="px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 text-[11px] font-semibold inline-flex items-center gap-1 transition-all"
                              >
                                <Phone className="w-3 h-3" />
                                <span>Call</span>
                              </a>
                            )}
                          </div>

                          {item.crm_link && (
                            <a
                              href={item.crm_link}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-semibold text-[#b7a990] hover:text-[#e2e0cc] inline-flex items-center gap-1 shrink-0"
                            >
                              <span>Bitrix</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Right Column: Listings + Personal Support Requests */}
          {showRightColumn && (
            <div className={`${can('activity') ? 'xl:col-span-5' : 'xl:col-span-12'} flex flex-col gap-6`}>
              {can('listing') && (
                <ListingsPulseCard
                  listingsState={listings}
                  loading={loadingListings}
                  prioritizeMine={true}
                  onNavigate={onNavigate}
                  onSelectListing={onSelectListing}
                />
              )}

              {can('tickets') && (
                <SupportQueueCard
                  title="My Support Requests"
                  ticketsState={tickets}
                  loading={loadingTickets}
                  isAdminRole={false}
                  onNavigate={onNavigate}
                  onOpenRaiseTicket={onOpenRaiseTicket}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Optional Dynamic Elevation: Only renders if SuperAdmin grants Voice or Workflows to Agent */}
      {can('voice') && (
        <>
          <VoiceImmediateActionCard
            activities={immediateActivities}
            loading={loadingActivities}
            onNavigate={onNavigate}
            onCompleteLead={onCompleteLead}
          />
          <VoiceFleetCard agents={voiceData?.agents || []} onNavigate={onNavigate} />
        </>
      )}

      {can('workflows') && (
        <WorkflowsOverviewCard
          n8nData={n8nData}
          loading={loadingN8n}
          compact={true}
          showAllWorkflows={showAllWorkflows}
          setShowAllWorkflows={setShowAllWorkflows}
          onNavigate={onNavigate}
          formatTimeAgo={formatTimeAgo}
        />
      )}

      {/* Workspace Shortcuts */}
      <QuickAccessStrip
        can={can}
        onNavigate={onNavigate}
        excludeKeys={['overview', 'tickets', 'settings']}
      />
    </div>
  );
}
