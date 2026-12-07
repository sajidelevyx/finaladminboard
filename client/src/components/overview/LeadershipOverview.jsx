import React from 'react';
import { ShieldAlert, ChevronRight } from 'lucide-react';
import {
  BITRIX_PROPERTY_LISTINGS_URL,
  TRANSACTIONAL_DASHBOARD_URL,
} from '../../utils/overviewRoleService';
import {
  KpiStatCard,
  SupportQueueCard,
  ListingsPulseCard,
  QuickAccessStrip,
  VoiceImmediateActionCard,
  VoiceFleetCard,
  WorkflowsOverviewCard,
} from './OverviewShared';

function formatUsd(val, decimals = 2) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '$0.00';
  return `$${num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * SuperAdmin (Executive Command) & Admin (Operations Command) Overview
 * Strictly gates every KPI, panel, and telemetry block by featureAccessService permissions.
 */
export default function LeadershipOverview({
  isSuperAdmin,
  can,
  portfolio,
  listings,
  tickets,
  teamSummary,
  voiceData,
  voiceCostSummary,
  loadingVoiceSummary,
  bitrixListings,
  loadingBitrixListings,
  immediateActivities,
  n8nData,
  loadingPortfolio,
  loadingListings,
  loadingTickets,
  loadingTeam,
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
  // Build top 4 KPI slots: dedicated executive cards for SuperAdmin, role-gated ops cards for Admin
  const kpiCards = [];

  if (isSuperAdmin) {
    if (can('voice')) {
      const dailyCalls = Number(voiceCostSummary?.dailyCalls ?? voiceData?.totalCallsToday ?? 0);
      const dailyCost = Number(voiceCostSummary?.dailyCost || 0);
      const dailyPerCall = Number(voiceCostSummary?.dailyCostPerCall || 0);
      const allTimeCalls = Number(voiceCostSummary?.allTimeCalls || 0);
      const allTimeCost = Number(voiceCostSummary?.allTimeCost || 0);
      const allTimePerCall = Number(voiceCostSummary?.allTimeCostPerCall || 0);

      kpiCards.push({
        key: 'superadmin-voice-cost',
        label: 'Voice Calls',
        metrics: [
          { label: 'Total Calls', value: dailyCalls.toLocaleString(), tone: 'default' },
          { label: 'Total Cost', value: formatUsd(dailyCost, 2), tone: 'gold' },
          { label: 'Cost / Call', value: formatUsd(dailyPerCall, 3), tone: 'emerald' },
        ],
        subtitle:
          allTimeCalls > 0
            ? `All-Time: ${allTimeCalls.toLocaleString()} · ${formatUsd(allTimeCost, 2)} (${formatUsd(allTimePerCall, 4)}/call)`
            : 'Daily · Dubai GST',
        loading: loadingVoiceSummary,
        onClick: () => onNavigate && onNavigate('voice'),
      });
    }

    if (can('listing')) {
      const activeListings = Number(bitrixListings?.activeCount || 0);
      const published = Number(bitrixListings?.publishedCount || 0);
      const pipeline = Number(bitrixListings?.pipelineCount || 0);

      kpiCards.push({
        key: 'superadmin-live-listings',
        label: 'Live Listings',
        value: activeListings.toLocaleString(),
        subtitle: `${published.toLocaleString()} published · ${pipeline.toLocaleString()} in pipeline`,
        loading: loadingBitrixListings,
        href: BITRIX_PROPERTY_LISTINGS_URL,
      });
    }

    if (can('tickets')) {
      const totalTickets = Number(tickets?.total || 0);
      const resolvedCount = Number(tickets?.resolvedCount || 0);
      const unresolvedCount = Number(tickets?.openTotal || 0);

      kpiCards.push({
        key: 'superadmin-tickets',
        label: 'Support Tickets',
        badge: tickets?.unreadCount > 0 ? `${tickets.unreadCount} unread` : undefined,
        metrics: [
          { label: 'Total', value: totalTickets.toLocaleString(), tone: 'default' },
          { label: 'Resolved', value: resolvedCount.toLocaleString(), tone: 'emerald' },
          { label: 'Unresolved', value: unresolvedCount.toLocaleString(), tone: 'amber' },
        ],
        subtitle: `${tickets?.openCount || 0} open · ${tickets?.inProgressCount || 0} in progress`,
        loading: loadingTickets,
        onClick: () => onNavigate && onNavigate('tickets'),
      });
    }

    if (can('transactions')) {
      kpiCards.push({
        key: 'superadmin-transactions',
        label: 'Transactional Dashboard',
        description: 'Dubai Land Department market & historical sales analytics.',
        ctaLabel: 'Open Dashboard',
        href: TRANSACTIONAL_DASHBOARD_URL,
      });
    }
  } else {
    if (can('owners')) {
      kpiCards.push({
        key: 'owners-ops',
        label: 'Reachable Owners',
        value: Number(portfolio?.reachableOwnersCount || 0).toLocaleString(),
        subtitle: `of ${Number(portfolio?.verifiedOwnersCount || 0).toLocaleString()} verified`,
        loading: loadingPortfolio,
        onClick: () => onNavigate && onNavigate('owners'),
      });
    } else if (can('buildings')) {
      kpiCards.push({
        key: 'buildings-fallback',
        label: 'Buildings',
        value: Number(portfolio?.buildingsCount || 0).toLocaleString(),
        subtitle: 'Dubai towers & projects',
        loading: loadingPortfolio,
        onClick: () => onNavigate && onNavigate('buildings'),
      });
    }

    if (can('voice')) {
      kpiCards.push({
        key: 'voice',
        label: 'Voice Calls Today',
        value: Number(voiceData?.totalCallsToday || 0).toLocaleString(),
        subtitle: `${Number(voiceData?.answeredCallsToday || 0).toLocaleString()} connected · ${Number(
          voiceData?.qualifiedLeadsToday || 0
        ).toLocaleString()} qualified`,
        onClick: () => onNavigate && onNavigate('voice'),
      });
    } else if (can('buildings') && can('owners')) {
      kpiCards.push({
        key: 'buildings-secondary',
        label: 'Buildings',
        value: Number(portfolio?.buildingsCount || 0).toLocaleString(),
        subtitle: 'Indexed Dubai towers & projects',
        loading: loadingPortfolio,
        onClick: () => onNavigate && onNavigate('buildings'),
      });
    }

    if (can('listing')) {
      kpiCards.push({
        key: 'listing',
        label: 'Listings Studio',
        value: Number(listings?.totalCount || 0).toLocaleString(),
        subtitle: `${listings?.activeCount || 0} active · ${listings?.completedCount || 0} completed`,
        loading: loadingListings,
        onClick: () => onNavigate && onNavigate('listing'),
      });
    }

    if (can('tickets')) {
      kpiCards.push({
        key: 'tickets',
        label: 'Support Inbox',
        badge: tickets?.unreadCount > 0 ? `${tickets.unreadCount} unread` : undefined,
        value: Number(tickets?.openTotal || 0).toLocaleString(),
        subtitle: `${tickets?.openCount || 0} open · ${tickets?.resolvedCount || 0} resolved`,
        loading: loadingTickets,
        onClick: () => onNavigate && onNavigate('tickets'),
      });
    } else if (can('workflows')) {
      kpiCards.push({
        key: 'workflows-kpi',
        label: 'Active Workflows',
        value: Number(n8nData?.summary?.activeWorkflows || 0).toLocaleString(),
        subtitle: `${n8nData?.summary?.totalExecutionsToday || 0} runs today`,
        loading: loadingN8n,
        onClick: () => onNavigate && onNavigate('workflows'),
      });
    }
  }

  const showGovernanceCard = isSuperAdmin || can('roles');
  const hasLeftColumn = can('voice') || can('listing');
  const hasRightColumn = can('tickets') || showGovernanceCard || (can('voice') && can('listing'));

  return (
    <div className="flex flex-col gap-6">
      {/* Top 4 KPI Metrics */}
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
              description={card.description}
              ctaLabel={card.ctaLabel}
              href={card.href}
              subtitle={card.subtitle}
              badge={card.badge}
              loading={card.loading}
              onClick={card.onClick}
            />
          ))}
        </div>
      )}

      {/* Priority Command / Operations Split */}
      {(hasLeftColumn || hasRightColumn) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Voice Immediate Action (if Voice enabled), otherwise Listings Pulse */}
          {hasLeftColumn && (
            <div className={hasRightColumn ? 'xl:col-span-7' : 'xl:col-span-12'}>
              {can('voice') ? (
                <VoiceImmediateActionCard
                  activities={immediateActivities}
                  loading={loadingActivities}
                  onNavigate={onNavigate}
                  onCompleteLead={onCompleteLead}
                  compactGrid={hasRightColumn}
                />
              ) : (
                <ListingsPulseCard
                  listingsState={listings}
                  loading={loadingListings}
                  onNavigate={onNavigate}
                  onSelectListing={onSelectListing}
                />
              )}
            </div>
          )}

          {/* Right: Support Queue + Governance / Listings Triage */}
          {hasRightColumn && (
            <div className={`${hasLeftColumn ? 'xl:col-span-5' : 'xl:col-span-12'} flex flex-col gap-6`}>
              {can('tickets') && (
                <SupportQueueCard
                  title={isSuperAdmin ? 'Support Inbox Queue' : 'Team Support Triage'}
                  ticketsState={tickets}
                  loading={loadingTickets}
                  isAdminRole={true}
                  onNavigate={onNavigate}
                  onOpenRaiseTicket={onOpenRaiseTicket}
                />
              )}

              {showGovernanceCard && (
                <div className="ds-card p-6">
                  <div className="flex items-center justify-between gap-3 mb-4 pb-3.5 border-b border-[#1b2b3d]">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#122238] border border-[#b7a990]/30 text-[#b7a990]">
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                      <h3 className="text-base font-bold text-white tracking-tight">
                        Team &amp; Roles
                      </h3>
                    </div>
                    {can('roles') && (
                      <button
                        type="button"
                        onClick={() => onNavigate && onNavigate('roles')}
                        className="ds-btn-secondary px-2.5 py-1.5 text-xs"
                      >
                        <span>Roles</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { label: 'SuperAdmin', val: teamSummary?.superadmins ?? 0 },
                      { label: 'Admin', val: teamSummary?.admins ?? 0 },
                      { label: 'Agents', val: teamSummary?.agents ?? 0 },
                    ].map((r) => (
                      <div key={r.label} className="p-3 ds-subcard text-center">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{r.label}</div>
                        <div className="text-xl font-extrabold text-white tabular-nums mt-0.5">
                          {loadingTeam ? '—' : r.val}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* When Voice is enabled on left, also surface recent Listings Studio pulse concisely */}
              {can('voice') && can('listing') && (
                <ListingsPulseCard
                  listingsState={listings}
                  loading={loadingListings}
                  onNavigate={onNavigate}
                  onSelectListing={onSelectListing}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Voice Agents Fleet (Strictly when Voice enabled) */}
      {can('voice') && (
        <VoiceFleetCard agents={voiceData?.agents || []} onNavigate={onNavigate} />
      )}

      {/* Automated Workflows (Full for SuperAdmin, Compact Summary for Admin) */}
      {can('workflows') && (
        <WorkflowsOverviewCard
          n8nData={n8nData}
          loading={loadingN8n}
          compact={!isSuperAdmin}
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
