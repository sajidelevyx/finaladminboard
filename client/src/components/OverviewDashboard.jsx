import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RefreshCw, LifeBuoy, Eye, Shield } from 'lucide-react';
import {
  fetchVoiceOverview,
  fetchImmediateActivities,
  markLeadAsCompleted,
  AGENTS_CONFIG,
  AGENT_IDS,
  subscribeToVoiceTelemetry,
} from '../utils/voiceAgentService';
import { fetchN8nWorkflows } from '../utils/n8nService';
import {
  normalizeRole,
  featureAccessService,
  ALL_FEATURE_KEYS,
  FEATURE_ACCESS_EVENT,
} from '../utils/featureAccessService';
import {
  fetchPortfolioOverviewCounts,
  fetchListingsSnapshot,
  fetchMatchedAgentPipeline,
  fetchTicketsSummary,
  fetchTeamRoleSummary,
  fetchSuperadminVoiceSummary,
  fetchBitrixActiveListings,
} from '../utils/overviewRoleService';
import { TICKETS_UPDATED_EVENT } from '../utils/ticketService';
import AgentWorkbench from './overview/AgentWorkbench';
import LeadershipOverview from './overview/LeadershipOverview';

const ROLE_META = {
  superadmin: {
    badge: 'Executive Command',
    subtitle: 'Full portfolio, AI voice fleet, automation telemetry & governance',
  },
  admin: {
    badge: 'Operations Command',
    subtitle: 'Daily delivery, support triage, listings & permitted telemetry',
  },
  agent: {
    badge: 'Advisor Workbench',
    subtitle: 'Personal Bitrix follow-ups, reachable owners, listings & support',
  },
};

export default function OverviewDashboard({
  currentUser,
  isImpersonating = false,
  onNavigate,
  onSelectListing,
  onOpenRaiseTicket,
}) {
  const getTodayDubai = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());

  const [selectedDate] = useState(getTodayDubai);
  const [permRevision, setPermRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const telemetryRunIdRef = useRef(0);

  const role = normalizeRole(currentUser?.role);
  const roleMeta = ROLE_META[role] || ROLE_META.agent;

  // Build reactive permission map synchronized with Roles -> Feature Visibility
  const permMap = useMemo(() => {
    const map = {};
    for (const key of ALL_FEATURE_KEYS) {
      map[key] = featureAccessService.isFeatureAllowed(role, key);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, permRevision]);

  const can = useCallback((key) => Boolean(permMap[key]), [permMap]);

  // Listen for live RBAC matrix updates from SuperAdmin or cross-tab sync
  useEffect(() => {
    const bump = () => setPermRevision((r) => r + 1);
    window.addEventListener(FEATURE_ACCESS_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(FEATURE_ACCESS_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  // Scoped Dashboard State
  const [portfolio, setPortfolio] = useState({
    verifiedOwnersCount: 2151474,
    reachableOwnersCount: 1004882,
    verifiedPropertiesCount: 3039403,
    buildingsCount: 28891,
  });
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);

  const [listings, setListings] = useState({
    totalCount: 0,
    activeCount: 0,
    completedCount: 0,
    assignedCount: 0,
    recentListings: [],
  });
  const [loadingListings, setLoadingListings] = useState(false);

  const [tickets, setTickets] = useState({
    total: 0,
    openCount: 0,
    inProgressCount: 0,
    openTotal: 0,
    resolvedCount: 0,
    unreadCount: 0,
    recentTickets: [],
  });
  const [loadingTickets, setLoadingTickets] = useState(false);

  const [pipeline, setPipeline] = useState({
    matchedAgent: null,
    unlinked: false,
    total: 0,
    stageCounts: {},
    priorityFollowUps: [],
  });
  const [loadingPipeline, setLoadingPipeline] = useState(false);

  const [teamSummary, setTeamSummary] = useState({
    totalUsers: 0,
    superadmins: 0,
    admins: 0,
    agents: 0,
  });
  const [loadingTeam, setLoadingTeam] = useState(false);

  const [voiceData, setVoiceData] = useState({
    totalCallsToday: 0,
    answeredCallsToday: 0,
    qualifiedLeadsToday: 0,
    agents: AGENT_IDS.map((id) => ({
      ...AGENTS_CONFIG[id],
      callsToday: 0,
      health: 'Standby',
    })),
  });
  const [voiceCostSummary, setVoiceCostSummary] = useState({
    dailyCalls: 0,
    dailyCost: 0,
    dailyCostPerCall: 0,
    allTimeCalls: 0,
    allTimeCost: 0,
    allTimeCostPerCall: 0,
  });
  const [loadingVoiceSummary, setLoadingVoiceSummary] = useState(false);
  const [bitrixListings, setBitrixListings] = useState({
    activeCount: 0,
    publishedCount: 0,
    pipelineCount: 0,
    totalItems: 0,
  });
  const [loadingBitrixListings, setLoadingBitrixListings] = useState(false);
  const [immediateActivities, setImmediateActivities] = useState([]);
  const [loadingActivities, setLoadingActivities] = useState(false);

  const [n8nData, setN8nData] = useState({
    summary: { activeWorkflows: 0, totalExecutionsToday: 0, healthyWorkflows: 0, errorWorkflows: 0 },
    workflows: [],
  });
  const [loadingN8n, setLoadingN8n] = useState(false);
  const [showAllWorkflows, setShowAllWorkflows] = useState(false);

  const formatTimeAgo = (isoDate) => {
    if (!isoDate) return 'Awaiting trigger';
    const diffSec = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
    if (diffSec < 2592000) return `${Math.floor(diffSec / 604800)}w ago`;
    return `${Math.floor(diffSec / 2592000)}mo ago`;
  };

  const applyVoiceStats = useCallback((res) => {
    if (!res) return;
    const agents = res.agents || [];
    const parseNum = (val, fallback = 0) => {
      if (typeof val === 'number') return Number.isNaN(val) ? fallback : val;
      if (typeof val === 'string') {
        const parsed = parseInt(val.replace(/,/g, ''), 10);
        return Number.isNaN(parsed) ? fallback : parsed;
      }
      return fallback;
    };

    const totalCallsNum = res.rawTotalCalls ?? parseNum(res.totalCalls, 0);
    const answeredCallsNum = res.rawAnsweredCalls ?? parseNum(res.answeredCalls, 0);
    const qualifiedLeadsNum = res.rawQualifiedLeads ?? parseNum(res.qualifiedLeads, 0);

    const agentCards = AGENT_IDS.map((id) => {
      const agentData = agents.find((a) => a.id === id) || {};
      const calls = agentData.rawCalls ?? parseNum(agentData.calls, 0);
      return {
        ...AGENTS_CONFIG[id],
        callsToday: calls,
        health: calls > 0 ? 'Active Running' : 'Standby',
      };
    });

    setVoiceData({
      totalCallsToday: totalCallsNum,
      answeredCallsToday: answeredCallsNum,
      qualifiedLeadsToday: qualifiedLeadsNum,
      agents: agentCards,
    });
  }, []);

  /**
   * Conditional RBAC-aware loader: skips any dataset the active role cannot access,
   * and discards stale responses if the user/role switches mid-flight (e.g. View As).
   */
  const loadPermittedTelemetry = useCallback(
    async (forceRefresh = false) => {
      const runId = ++telemetryRunIdRef.current;
      const isCurrent = () => telemetryRunIdRef.current === runId;
      const tasks = [];

      const shouldFetchPortfolio = permMap.owners || permMap.buildings;
      const shouldFetchVoice = Boolean(permMap.voice);
      const shouldFetchWorkflows = Boolean(permMap.workflows);
      const shouldFetchListings = Boolean(permMap.listing);
      const shouldFetchTickets = Boolean(permMap.tickets);
      const shouldFetchPipeline = role === 'agent' && Boolean(permMap.activity);
      const shouldFetchTeam = role === 'superadmin' || Boolean(permMap.roles);

      if (shouldFetchPortfolio) {
        setLoadingPortfolio(true);
        tasks.push(
          fetchPortfolioOverviewCounts(forceRefresh)
            .then((res) => {
              if (isCurrent() && res) setPortfolio(res);
            })
            .finally(() => isCurrent() && setLoadingPortfolio(false))
        );
      } else {
        setLoadingPortfolio(false);
      }

      if (shouldFetchTickets) {
        setLoadingTickets(true);
        tasks.push(
          fetchTicketsSummary(currentUser)
            .then((res) => {
              if (isCurrent() && res) setTickets(res);
            })
            .finally(() => isCurrent() && setLoadingTickets(false))
        );
      } else {
        setLoadingTickets(false);
      }

      if (shouldFetchTeam) {
        setLoadingTeam(true);
        tasks.push(
          fetchTeamRoleSummary()
            .then((res) => {
              if (isCurrent() && res) setTeamSummary(res);
            })
            .finally(() => isCurrent() && setLoadingTeam(false))
        );
      } else {
        setLoadingTeam(false);
      }

      if (shouldFetchVoice) {
        setLoadingActivities(true);
        tasks.push(
          fetchVoiceOverview({ timeFilter: 'Daily', selectedDate }).then((res) => {
            if (isCurrent() && res) applyVoiceStats(res);
          }),
          fetchImmediateActivities()
            .then((acts) => {
              if (isCurrent() && Array.isArray(acts)) setImmediateActivities(acts);
            })
            .finally(() => isCurrent() && setLoadingActivities(false))
        );
        if (role === 'superadmin') {
          setLoadingVoiceSummary(true);
          tasks.push(
            fetchSuperadminVoiceSummary(selectedDate)
              .then((res) => {
                if (isCurrent() && res) setVoiceCostSummary(res);
              })
              .finally(() => isCurrent() && setLoadingVoiceSummary(false))
          );
        } else {
          setLoadingVoiceSummary(false);
        }
      } else {
        setLoadingActivities(false);
        setLoadingVoiceSummary(false);
      }

      if (role === 'superadmin' && shouldFetchListings) {
        setLoadingBitrixListings(true);
        tasks.push(
          fetchBitrixActiveListings()
            .then((res) => {
              if (isCurrent() && res) setBitrixListings(res);
            })
            .finally(() => isCurrent() && setLoadingBitrixListings(false))
        );
      } else {
        setLoadingBitrixListings(false);
      }

      if (shouldFetchWorkflows) {
        setLoadingN8n(true);
        tasks.push(
          fetchN8nWorkflows(forceRefresh)
            .then((res) => {
              if (isCurrent() && res) setN8nData(res);
            })
            .finally(() => isCurrent() && setLoadingN8n(false))
        );
      } else {
        setLoadingN8n(false);
      }

      if (shouldFetchPipeline) {
        setLoadingPipeline(true);
        const pipelinePromise = fetchMatchedAgentPipeline(currentUser)
          .then((res) => {
            if (isCurrent() && res) setPipeline(res);
            return res;
          })
          .finally(() => isCurrent() && setLoadingPipeline(false));
        tasks.push(pipelinePromise);

        if (shouldFetchListings) {
          setLoadingListings(true);
          tasks.push(
            pipelinePromise
              .then((pl) =>
                fetchListingsSnapshot(currentUser, pl?.matchedAgent?.id || null, forceRefresh)
              )
              .then((res) => {
                if (isCurrent() && res) setListings(res);
              })
              .finally(() => isCurrent() && setLoadingListings(false))
          );
        } else {
          setLoadingListings(false);
        }
      } else {
        setLoadingPipeline(false);
        if (shouldFetchListings) {
          setLoadingListings(true);
          tasks.push(
            fetchListingsSnapshot(currentUser, null, forceRefresh)
              .then((res) => {
                if (isCurrent() && res) setListings(res);
              })
              .finally(() => isCurrent() && setLoadingListings(false))
          );
        } else {
          setLoadingListings(false);
        }
      }

      await Promise.allSettled(tasks);
    },
    [permMap, role, currentUser, selectedDate, applyVoiceStats]
  );

  useEffect(() => {
    loadPermittedTelemetry(false);
  }, [loadPermittedTelemetry]);

  // Refresh Overview ticket counter immediately when tickets change elsewhere in UI
  useEffect(() => {
    if (!permMap.tickets) return undefined;
    const handleTicketRefresh = () => {
      fetchTicketsSummary(currentUser).then((res) => {
        if (res) setTickets(res);
      });
    };
    window.addEventListener(TICKETS_UPDATED_EVENT, handleTicketRefresh);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, handleTicketRefresh);
  }, [permMap.tickets, currentUser]);

  // Subscribe to Voice Realtime WebSocket ONLY when Voice Centre is permitted
  useEffect(() => {
    if (!permMap.voice) return undefined;

    const unsubscribe = subscribeToVoiceTelemetry(() => {
      fetchVoiceOverview({ timeFilter: 'Daily', selectedDate })
        .then((res) => {
          if (res) applyVoiceStats(res);
        })
        .catch(() => {});

      if (role === 'superadmin') {
        fetchSuperadminVoiceSummary(selectedDate)
          .then((res) => {
            if (res) setVoiceCostSummary(res);
          })
          .catch(() => {});
      }

      fetchImmediateActivities()
        .then((acts) => {
          if (Array.isArray(acts)) setImmediateActivities(acts);
        })
        .catch(() => {});
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [permMap.voice, role, selectedDate, applyVoiceStats]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadPermittedTelemetry(true);
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  const handleCompleteLead = async (leadId, phone, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setImmediateActivities((prev) => prev.filter((act) => act.id !== leadId));
    try {
      await markLeadAsCompleted(leadId, phone);
    } catch (err) {
      console.warn('Failed to mark lead as completed:', err);
    }
  };

  const safeNavigate = (tab) => {
    if (onNavigate && tab) onNavigate(tab);
  };

  const displayName = currentUser?.name || currentUser?.email?.split('@')[0] || 'Team Member';

  return (
    <div className="w-full flex flex-col gap-6 select-text text-white font-sans animate-fade-in pr-1 pb-16">
      {/* ─── TOP HEADER BAR (ROLE-AWARE) ─────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="ds-page-title">Overview</h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#183153]/85 text-[#e2e0cc] border border-[#b7a990]/40">
              <Shield className="w-3 h-3 text-[#b7a990]" />
              {roleMeta.badge}
            </span>
            {isImpersonating && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
                <Eye className="w-3 h-3" />
                Preview: {displayName}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {role === 'agent' ? `Welcome, ${displayName} · ` : ''}
            {roleMeta.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {can('tickets') && onOpenRaiseTicket && (
            <button
              type="button"
              onClick={onOpenRaiseTicket}
              className="ds-btn-secondary border-[#b7a990]/35 text-[#e2e0cc]"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-[#b7a990]" />
              <span>Raise Ticket</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="ds-btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#b7a990] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* ─── ROLE-TAILORED BODY ────────────────────────────────────────────── */}
      {role === 'agent' ? (
        <AgentWorkbench
          currentUser={currentUser}
          can={can}
          portfolio={portfolio}
          listings={listings}
          tickets={tickets}
          pipeline={pipeline}
          voiceData={voiceData}
          immediateActivities={immediateActivities}
          n8nData={n8nData}
          loadingPortfolio={loadingPortfolio}
          loadingListings={loadingListings}
          loadingTickets={loadingTickets}
          loadingPipeline={loadingPipeline}
          loadingActivities={loadingActivities}
          loadingN8n={loadingN8n}
          showAllWorkflows={showAllWorkflows}
          setShowAllWorkflows={setShowAllWorkflows}
          formatTimeAgo={formatTimeAgo}
          onCompleteLead={handleCompleteLead}
          onNavigate={safeNavigate}
          onSelectListing={onSelectListing}
          onOpenRaiseTicket={onOpenRaiseTicket}
        />
      ) : (
        <LeadershipOverview
          isSuperAdmin={role === 'superadmin'}
          can={can}
          portfolio={portfolio}
          listings={listings}
          tickets={tickets}
          teamSummary={teamSummary}
          voiceData={voiceData}
          voiceCostSummary={voiceCostSummary}
          loadingVoiceSummary={loadingVoiceSummary}
          bitrixListings={bitrixListings}
          loadingBitrixListings={loadingBitrixListings}
          immediateActivities={immediateActivities}
          n8nData={n8nData}
          loadingPortfolio={loadingPortfolio}
          loadingListings={loadingListings}
          loadingTickets={loadingTickets}
          loadingTeam={loadingTeam}
          loadingActivities={loadingActivities}
          loadingN8n={loadingN8n}
          showAllWorkflows={showAllWorkflows}
          setShowAllWorkflows={setShowAllWorkflows}
          formatTimeAgo={formatTimeAgo}
          onCompleteLead={handleCompleteLead}
          onNavigate={safeNavigate}
          onSelectListing={onSelectListing}
          onOpenRaiseTicket={onOpenRaiseTicket}
        />
      )}
    </div>
  );
}
