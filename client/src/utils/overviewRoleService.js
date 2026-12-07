// Role-Scoped Overview Telemetry Service
// Provides lightweight, RBAC-gated data loaders for SuperAdmin, Admin, and Agent Overviews.

import { SUPABASE_BASE_URL, SUPABASE_KEY, sbFetch } from './supabaseClient';
import { activityService } from './activityService';
import { ticketService } from './ticketService';
import { authService } from './authService';
import { normalizeRole } from './featureAccessService';
import { getDateRange, triggerBackgroundVapiSync } from './voiceAgentService';

const BITRIX_DIRECT_BASE = 'https://crm.asquared.ae/rest/6/se51vx22azw2dq1s/';
export const BITRIX_PROPERTY_LISTINGS_URL = 'https://crm.asquared.ae/crm/type/1096/list/category/0/';
export const TRANSACTIONAL_DASHBOARD_URL = 'https://transactionaldashboard.asquared.ae/';

const PORTFOLIO_CACHE_TTL = 5 * 60 * 1000;
let _portfolioCache = null;
let _portfolioCacheAt = 0;

/**
 * Execute a lightweight PostgREST count query using Content-Range without transferring rows.
 */
async function fetchPostgrestCount(endpoint, mode = 'planned', fallback = null) {
  try {
    const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const res = await fetch(`${SUPABASE_BASE_URL}${cleanPath}`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        Prefer: `count=${mode}`,
      },
    });
    if (!res.ok && res.status !== 206) {
      return fallback;
    }
    const range = res.headers.get('content-range') || res.headers.get('Content-Range') || '';
    const match = range.match(/\/(\d+)/);
    if (match && match[1]) {
      const parsed = parseInt(match[1], 10);
      return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
  } catch (err) {
    console.warn(`Count query failed for ${endpoint}:`, err);
    return fallback;
  }
}

/**
 * Fetch Portfolio Scale counters across verified_canonical_owners_v1,
 * verified_owners_data_v1, and canonical_buildings.
 */
export async function fetchPortfolioOverviewCounts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _portfolioCache && now - _portfolioCacheAt < PORTFOLIO_CACHE_TTL) {
    return _portfolioCache;
  }

  const [ownersRes, reachableRes, propertiesRes, buildingsRes] = await Promise.allSettled([
    fetchPostgrestCount('/verified_canonical_owners_v1?select=verified_canonical_id&limit=1', 'planned', 2151474),
    fetchPostgrestCount('/verified_canonical_owners_v1?select=verified_canonical_id&phone_normalized=not.is.null&limit=1', 'planned', 1004882),
    fetchPostgrestCount('/verified_owners_data_v1?select=verified_record_id&limit=1', 'planned', 3039403),
    fetchPostgrestCount('/canonical_buildings?select=canonical_name&entity_type=eq.building&limit=1', 'exact', 21692),
  ]);

  const result = {
    verifiedOwnersCount: ownersRes.status === 'fulfilled' && ownersRes.value !== null ? ownersRes.value : 2151474,
    reachableOwnersCount: reachableRes.status === 'fulfilled' && reachableRes.value !== null ? reachableRes.value : 1004882,
    verifiedPropertiesCount: propertiesRes.status === 'fulfilled' && propertiesRes.value !== null ? propertiesRes.value : 3039403,
    buildingsCount: buildingsRes.status === 'fulfilled' && buildingsRes.value !== null ? buildingsRes.value : 21692,
  };

  _portfolioCache = result;
  _portfolioCacheAt = now;
  return result;
}

/**
 * Check whether a real_estate_listings row is attributed to the current user.
 */
function isListingAssignedToUser(listing, currentUser, matchedBitrixAgentId) {
  const specs = listing?.commercial_specs && typeof listing.commercial_specs === 'object' ? listing.commercial_specs : {};
  if (matchedBitrixAgentId && specs.agent_id && String(specs.agent_id) === String(matchedBitrixAgentId)) {
    return true;
  }

  const userName = (currentUser?.name || '').trim().toLowerCase();
  const brokerName = (specs.broker_agent_name || '').trim().toLowerCase();
  if (userName.length >= 3 && brokerName) {
    return brokerName === userName || brokerName.includes(userName) || userName.includes(brokerName);
  }
  return false;
}

/**
 * Fetch Listing Studio inventory & recent properties from real_estate_listings.
 */
export async function fetchListingsSnapshot(currentUser, matchedBitrixAgentId = null, forceRefresh = false) {
  try {
    const query =
      '/real_estate_listings?select=id,name,reference,property_type,status,price,purpose,bedrooms,building_name,unit_number,community,commercial_specs,created_at&order=created_at.desc.nullslast&limit=100';
    const [rows, exactTotal] = await Promise.all([
      sbFetch(query, forceRefresh ? { noCache: true } : {}),
      fetchPostgrestCount('/real_estate_listings?select=id&limit=1', 'exact', null),
    ]);

    const list = Array.isArray(rows) ? rows : [];
    const activeCount = list.filter((item) => String(item.status || '').toLowerCase() === 'active').length;
    const completedCount = list.filter((item) => String(item.status || '').toLowerCase() === 'completed').length;
    const assignedRows = list.filter((item) => isListingAssignedToUser(item, currentUser, matchedBitrixAgentId));

    const mapListingCard = (l) => {
      const specs = l?.commercial_specs && typeof l.commercial_specs === 'object' ? l.commercial_specs : {};
      return {
        id: l.id,
        name: l.name || l.building_name || l.reference || 'Dubai Property Listing',
        reference: l.reference || '',
        propertyType: l.property_type || 'Apartment',
        status: (l.status || 'active').toLowerCase(),
        purpose: l.purpose || 'For Sale',
        price: l.price || null,
        bedrooms: l.bedrooms || '',
        buildingName: l.building_name || '',
        community: l.community || 'Dubai',
        agentName: specs.broker_agent_name || '',
        isMine: isListingAssignedToUser(l, currentUser, matchedBitrixAgentId),
        createdAt: l.created_at || null,
      };
    };

    const prioritizedRecent = [...assignedRows, ...list.filter((l) => !isListingAssignedToUser(l, currentUser, matchedBitrixAgentId))]
      .slice(0, 4)
      .map(mapListingCard);

    return {
      totalCount: exactTotal !== null ? exactTotal : list.length,
      activeCount,
      completedCount,
      assignedCount: assignedRows.length,
      recentListings: prioritizedRecent,
    };
  } catch (err) {
    console.warn('Failed to fetch listings snapshot:', err);
    return {
      totalCount: 0,
      activeCount: 0,
      completedCount: 0,
      assignedCount: 0,
      recentListings: [],
    };
  }
}

const PRIORITY_STAGE_WEIGHT = {
  interested: 1,
  ready: 2,
  contacted: 3,
  has_property: 4,
  no_answer: 5,
  import: 6,
};

/**
 * Load the logged-in user's personal Bitrix24 SPA pipeline by strict email match.
 * Intentionally never falls back to another agent's ID if the email is unmapped.
 */
export async function fetchMatchedAgentPipeline(currentUser) {
  const cleanEmail = (currentUser?.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { matchedAgent: null, unlinked: true, total: 0, stageCounts: {}, priorityFollowUps: [] };
  }

  try {
    const agents = await activityService.getAgents();
    const matchedAgent = (agents || []).find(
      (a) => (a.email || '').trim().toLowerCase() === cleanEmail
    );

    if (!matchedAgent) {
      return { matchedAgent: null, unlinked: true, total: 0, stageCounts: {}, priorityFollowUps: [] };
    }

    const res = await activityService.getActivity(matchedAgent.id, { limit: 60, sortBy: 'priority' });
    const items = Array.isArray(res?.items) ? res.items : [];

    const stageCounts = {
      interested: 0,
      ready: 0,
      contacted: 0,
      has_property: 0,
      no_answer: 0,
      success: 0,
      failed: 0,
      not_interested: 0,
    };

    for (const item of items) {
      const k = item.stage_key || 'other';
      if (k in stageCounts) {
        stageCounts[k] += 1;
      }
    }

    const actionable = items.filter(
      (it) => !['failed', 'not_interested', 'success'].includes(it.stage_key)
    );

    actionable.sort((a, b) => {
      const wa = PRIORITY_STAGE_WEIGHT[a.stage_key] || 99;
      const wb = PRIORITY_STAGE_WEIGHT[b.stage_key] || 99;
      if (wa !== wb) return wa - wb;
      return (b.age_hours || 0) - (a.age_hours || 0);
    });

    return {
      matchedAgent,
      unlinked: false,
      total: Number(res?.total ?? items.length),
      sampledCount: items.length,
      stageCounts,
      priorityFollowUps: actionable.slice(0, 6),
    };
  } catch (err) {
    console.warn('Failed to fetch personal Bitrix pipeline:', err);
    return { matchedAgent: null, unlinked: true, total: 0, stageCounts: {}, priorityFollowUps: [], error: err.message };
  }
}

/**
 * Fetch role-scoped Support Tickets summary reusing ticketService.listTickets.
 */
export async function fetchTicketsSummary(currentUser) {
  if (!currentUser) {
    return { total: 0, openCount: 0, inProgressCount: 0, openTotal: 0, resolvedCount: 0, unreadCount: 0, recentTickets: [] };
  }
  try {
    const [tickets, unreadCount] = await Promise.all([
      ticketService.listTickets({ user: currentUser }),
      ticketService.getUnreadTicketCount(currentUser),
    ]);

    const list = Array.isArray(tickets) ? tickets : [];
    const openCount = list.filter((t) => t.status === 'open').length;
    const inProgressCount = list.filter((t) => t.status === 'in_progress').length;
    const resolvedCount = list.filter((t) => t.status === 'resolved' || t.status === 'closed').length;

    const statusOrder = { open: 1, in_progress: 2, resolved: 3, closed: 4 };
    const sorted = [...list].sort((a, b) => {
      const sa = statusOrder[a.status] || 9;
      const sb = statusOrder[b.status] || 9;
      if (sa !== sb) return sa - sb;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });

    return {
      total: list.length,
      openCount,
      inProgressCount,
      openTotal: openCount + inProgressCount,
      resolvedCount,
      unreadCount: Number(unreadCount || 0),
      recentTickets: sorted.slice(0, 4),
    };
  } catch (err) {
    console.warn('Failed to load tickets summary:', err);
    return { total: 0, openCount: 0, inProgressCount: 0, openTotal: 0, resolvedCount: 0, unreadCount: 0, recentTickets: [] };
  }
}

/**
 * Summarize dashboard user roles (never retains password hashes or credentials).
 */
export async function fetchTeamRoleSummary() {
  try {
    const res = await authService.getUsers();
    const users = Array.isArray(res?.users) ? res.users : [];
    let superadmins = 0;
    let admins = 0;
    let agents = 0;

    for (const u of users) {
      const r = normalizeRole(u.role);
      if (r === 'superadmin') superadmins += 1;
      else if (r === 'admin') admins += 1;
      else agents += 1;
    }

    return {
      totalUsers: users.length,
      superadmins,
      admins,
      agents,
    };
  } catch (err) {
    console.warn('Failed to summarize team roles:', err);
    return { totalUsers: 0, superadmins: 0, admins: 0, agents: 0 };
  }
}

/**
 * Fetch lightweight daily-reset + all-time voice call & cost summary for SuperAdmin Overview.
 * Synchronizes today's Vapi calls in the background and computes cost per call.
 */
export async function fetchSuperadminVoiceSummary(selectedDate = null) {
  const todayDubai = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
  const targetDate = selectedDate || todayDubai;
  const { start, end } = getDateRange({ timeFilter: 'Daily', selectedDate: targetDate });

  if (targetDate === todayDubai) {
    triggerBackgroundVapiSync(todayDubai);
  }

  try {
    const res = await fetch(`${SUPABASE_BASE_URL}/rpc/get_superadmin_voice_summary`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_start_time: start || null,
        p_end_time: end || null,
      }),
    });

    if (!res.ok) {
      throw new Error(`RPC error (${res.status})`);
    }

    const data = await res.json();
    const dailyCalls = Number(data?.daily_calls || 0);
    const dailyCost = Number(data?.daily_cost || 0);
    const allTimeCalls = Number(data?.all_time_calls || 0);
    const allTimeCost = Number(data?.all_time_cost || 0);

    return {
      dailyCalls,
      dailyCost,
      dailyCostPerCall: dailyCalls > 0 ? dailyCost / dailyCalls : 0,
      allTimeCalls,
      allTimeCost,
      allTimeCostPerCall: allTimeCalls > 0 ? allTimeCost / allTimeCalls : 0,
      dateLabel: targetDate,
    };
  } catch (err) {
    console.warn('Failed to load SuperAdmin voice summary:', err);
    return {
      dailyCalls: 0,
      dailyCost: 0,
      dailyCostPerCall: 0,
      allTimeCalls: 0,
      allTimeCost: 0,
      allTimeCostPerCall: 0,
      dateLabel: targetDate,
    };
  }
}

function summarizeBitrixListingItems(items) {
  let activeCount = 0;
  let publishedCount = 0;
  let pipelineCount = 0;

  for (const item of items) {
    const stage = String(item?.stageId || '').toUpperCase();
    const isInactive =
      stage.endsWith(':FAIL') ||
      stage.endsWith(':SAVED_AS_DRAFT') ||
      stage.endsWith(':ERRORS_IN_LISTING');
    if (isInactive) continue;

    activeCount += 1;
    if (stage.endsWith(':LISTING_PUBLISHED') || stage.endsWith(':SUCCESS')) {
      publishedCount += 1;
    } else {
      pipelineCount += 1;
    }
  }

  return {
    activeCount,
    publishedCount,
    pipelineCount,
    totalItems: items.length,
    source: 'bitrix_spa_1096',
  };
}

/**
 * Fetch live active property listings count from Bitrix24 Property Listings SPA (entityTypeId 1096).
 * Tries same-origin PHP proxy first, with direct Bitrix REST fallback.
 */
export async function fetchBitrixActiveListings() {
  const isLocal =
    typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

  const proxyUrls = isLocal
    ? ['https://dashboard.asquared.ae/dashboard/api_activity.php?action=get_active_listings']
    : [
        '/api_activity.php?action=get_active_listings',
        '/dashboard/api_activity.php?action=get_active_listings',
      ];

  for (const url of proxyUrls) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && typeof json.activeCount === 'number') {
          return {
            activeCount: json.activeCount,
            publishedCount: Number(json.publishedCount || 0),
            pipelineCount: Number(json.pipelineCount || 0),
            totalItems: Number(json.totalItems || json.activeCount),
            source: json.source || 'bitrix_spa_1096',
          };
        }
      }
    } catch (e) {
      // Fall through to next endpoint or direct Bitrix REST
    }
  }

  try {
    const allItems = [];
    let start = 0;
    for (let page = 0; page < 10; page += 1) {
      const url = `${BITRIX_DIRECT_BASE}crm.item.list.json?entityTypeId=1096&select[]=id&select[]=title&select[]=stageId&start=${start}`;
      const res = await fetch(url);
      if (!res.ok) break;
      const json = await res.json();
      const batch = Array.isArray(json?.result?.items) ? json.result.items : [];
      allItems.push(...batch);
      if (!json?.next || batch.length < 50) break;
      start = Number(json.next);
    }
    return summarizeBitrixListingItems(allItems);
  } catch (err) {
    console.warn('Failed to fetch Bitrix active listings:', err);
    return {
      activeCount: 0,
      publishedCount: 0,
      pipelineCount: 0,
      totalItems: 0,
      source: 'bitrix_spa_1096',
      error: err.message,
    };
  }
}
