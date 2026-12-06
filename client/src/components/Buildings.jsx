import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Building2, MapPin, Users, ChevronRight, Search,
  X, ChevronDown, RefreshCw, Layers,
  ChevronLeft, Compass
} from 'lucide-react';
import axios from 'axios';
import Owner360Detail from './Owner360Detail';
import Building360Detail from './Building360Detail';
import SearchableCombobox from './SearchableCombobox';
import { authService } from '../utils/authService';

const SUPABASE_API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';
const SUPABASE_BASE_URL = 'https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1';

const BUILDINGS_SELECT_FIELDS = [
  'canonical_name',
  'primary_building_name',
  'building_name',
  'master_area',
  'property_category',
  'entity_type',
  'total_owners',
  'total_units',
  'total_contacts',
  'contact_coverage',
  'source_building_names',
  'source_count',
  'norm_key',
  'individual_owners',
  'institutional_owners',
  'total_roster_rows',
  'dnc_count',
  'dld_matched_count',
  'median_sale_psf',
  'median_rent_psf',
  'implied_gross_yield_pct',
  'yoy_change_pct',
  'sales_count_total',
  'nearest_metro',
  'nearest_landmark'
].join(',');

const DEFAULT_TAB_STATS = {
  building: { label: 'Buildings & Towers', totalUnits: 0, totalOwners: 0, totalContacts: 0, count: 0 },
  community: { label: 'Communities & Districts', totalUnits: 0, totalOwners: 0, totalContacts: 0, count: 0 },
  single_unit: { label: 'Plots & Standalone Villas', totalUnits: 0, totalOwners: 0, totalContacts: 0, count: 0 }
};

function extractTowerParamFromUrl() {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search || '');
  const hash = window.location.hash || '';
  const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
  const hashParams = new URLSearchParams(hashQuery);
  return hashParams.get('tower') || searchParams.get('tower') || null;
}

function mapCanonicalRow(row) {
  const rawBn = (row.primary_building_name || row.building_name || row.canonical_name || '').trim();
  const displayName = row.canonical_name || rawBn;
  const owners = Number(row.total_owners) || 0;
  const units = Number(row.total_units) || 0;
  const contacts = Number(row.total_contacts) || 0;
  const coverage = row.contact_coverage != null
    ? Math.round(Number(row.contact_coverage))
    : (owners > 0 ? Math.min(100, Math.round((contacts / owners) * 100)) : 0);

  return {
    rawName: rawBn,
    name: displayName,
    canonical_name: row.canonical_name || displayName,
    primary_building_name: row.primary_building_name || rawBn,
    norm_key: row.norm_key || null,
    area: (row.master_area && row.master_area !== 'null' && row.master_area.toUpperCase() !== 'DUBAI')
      ? row.master_area
      : '',
    propertyType: row.property_category || (row.entity_type === 'community' ? 'Master Community' : 'Residential'),
    entityType: row.entity_type || 'building',
    ownersCount: owners,
    unitsCount: units,
    contactsCount: contacts,
    contactCoverage: coverage,
    individualOwners: Number(row.individual_owners) || owners,
    institutionalOwners: Number(row.institutional_owners) || 0,
    totalRosterRows: Number(row.total_roster_rows) || owners,
    dncCount: Number(row.dnc_count) || 0,
    dldMatchedCount: Number(row.dld_matched_count) || 0,
    medianSalePsf: row.median_sale_psf != null ? Number(row.median_sale_psf) : null,
    medianRentPsf: row.median_rent_psf != null ? Number(row.median_rent_psf) : null,
    impliedGrossYieldPct: row.implied_gross_yield_pct != null ? Number(row.implied_gross_yield_pct) : null,
    yoyChangePct: row.yoy_change_pct != null ? Number(row.yoy_change_pct) : null,
    salesCountTotal: Number(row.sales_count_total) || 0,
    nearestMetro: row.nearest_metro || null,
    nearestLandmark: row.nearest_landmark || null,
    source_building_names: Array.isArray(row.source_building_names) && row.source_building_names.length > 0
      ? row.source_building_names
      : (rawBn ? [rawBn] : []),
    sourceCount: Number(row.source_count) || 1
  };
}

export default function Buildings() {
  // Navigation & Entity Type State
  const [activeTab, setActiveTab] = useState('building'); // 'building', 'community', 'single_unit'
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCommunity, setSelectedCommunity] = useState('All');
  const [sortBy, setSortBy] = useState('most_owners');
  const [communitiesList, setCommunitiesList] = useState(['All']);
  const [tabStats, setTabStats] = useState(DEFAULT_TAB_STATS);
  const [statsLoading, setStatsLoading] = useState(true);

  // Data & Pagination State
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const itemsPerPage = 24;
  const [customPageInput, setCustomPageInput] = useState('');
  const customPageInputRef = useRef(null);

  // Detail views state
  const [selectedBuilding, setSelectedBuilding] = useState(null);
  const [selectedOwner, setSelectedOwner] = useState(null);

  // Request race-condition counter
  const requestSeqRef = useRef(0);
  const summarySeqRef = useRef(0);

  // 1. Fetch live directory totals + clean community dropdown from Postgres RPC (zero hardcoding)
  const loadDirectorySummary = useCallback(async () => {
    const seq = ++summarySeqRef.current;
    setStatsLoading(true);
    try {
      const headers = { apikey: SUPABASE_API_KEY, Authorization: `Bearer ${SUPABASE_API_KEY}` };
      const res = await axios.post(
        `${SUPABASE_BASE_URL}/rpc/get_buildings_directory_summary`,
        {
          p_master_area: selectedCommunity && selectedCommunity !== 'All' ? selectedCommunity : null,
          p_search: debouncedSearch && debouncedSearch.length >= 2 ? debouncedSearch : null
        },
        { headers }
      );
      if (seq !== summarySeqRef.current || !res.data) return;

      const tabs = res.data.tabs || {};
      setTabStats({
        building: { label: 'Buildings & Towers', ...(tabs.building || { count: 0, totalUnits: 0, totalOwners: 0, totalContacts: 0 }) },
        community: { label: 'Communities & Districts', ...(tabs.community || { count: 0, totalUnits: 0, totalOwners: 0, totalContacts: 0 }) },
        single_unit: { label: 'Plots & Standalone Villas', ...(tabs.single_unit || { count: 0, totalUnits: 0, totalOwners: 0, totalContacts: 0 }) }
      });

      if (Array.isArray(res.data.communities) && res.data.communities.length > 0) {
        setCommunitiesList(['All', ...res.data.communities]);
      }
    } catch (e) {
      console.error('Failed to load directory summary RPC:', e);
    } finally {
      if (seq === summarySeqRef.current) {
        setStatsLoading(false);
      }
    }
  }, [selectedCommunity, debouncedSearch]);

  useEffect(() => {
    loadDirectorySummary();
  }, [loadDirectorySummary]);

  // 2. Debounce search term by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Fetch specific building by canonical or source name (safe PostgREST encoding + priority ordering)
  const loadBuildingByName = useCallback(async (name) => {
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    const normTarget = trimmed.toLowerCase().replace(/^\[[^\]]+\]\s*/, '').replace(/[^a-z0-9]/g, '');
    try {
      const headers = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`
      };

      // Try indexed norm_key match first if non-empty, plus quoted canonical/primary/source matches
      const cleanQuoted = encodeURIComponent(`"${trimmed.replace(/"/g, '')}"`);
      const clauses = [
        `canonical_name.eq.${cleanQuoted}`,
        `primary_building_name.eq.${cleanQuoted}`,
        `building_name.eq.${cleanQuoted}`
      ];
      if (normTarget.length >= 2) {
        clauses.unshift(`norm_key.eq.${encodeURIComponent(normTarget)}`);
      }

      let res = await axios.get(
        `${SUPABASE_BASE_URL}/canonical_buildings?or=(${clauses.join(',')})&entity_type=neq.junk&select=${BUILDINGS_SELECT_FIELDS}&order=total_owners.desc&limit=1`,
        { headers }
      );

      // Fallback ilike search on canonical_name or source_building_names array containment if exact missed
      if ((!res.data || res.data.length === 0) && trimmed.length >= 2) {
        const cleanLike = encodeURIComponent(trimmed.replace(/[,():"]/g, ' ').replace(/\s+/g, ' ').trim());
        res = await axios.get(
          `${SUPABASE_BASE_URL}/canonical_buildings?or=(canonical_name.ilike.*${cleanLike}*,primary_building_name.ilike.*${cleanLike}*)&entity_type=neq.junk&select=${BUILDINGS_SELECT_FIELDS}&order=total_owners.desc&limit=1`,
          { headers }
        );
      }

      if (res.data && res.data.length > 0) {
        setSelectedOwner(null);
        setSelectedBuilding(mapCanonicalRow(res.data[0]));
      } else {
        setSelectedOwner(null);
        setSelectedBuilding(mapCanonicalRow({
          canonical_name: trimmed,
          primary_building_name: trimmed,
          master_area: 'Dubai',
          source_building_names: [trimmed],
          entity_type: 'building'
        }));
      }
    } catch (e) {
      console.error('Failed to load deep-linked building:', e);
    }
  }, []);

  // 3. Resilient URL Query + Hash Deep-Linking & Browser History Handling
  useEffect(() => {
    function syncTowerFromUrl() {
      const tower = extractTowerParamFromUrl();
      if (tower) {
        loadBuildingByName(tower);
      } else {
        setSelectedBuilding(null);
      }
    }

    syncTowerFromUrl();
    window.addEventListener('hashchange', syncTowerFromUrl);
    window.addEventListener('popstate', syncTowerFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncTowerFromUrl);
      window.removeEventListener('popstate', syncTowerFromUrl);
    };
  }, [loadBuildingByName]);

  // 4. Server-Side Data Fetcher with strict pagination, dynamic sorting, and dual-field search
  const fetchBuildingsData = useCallback(async () => {
    const currentSeq = ++requestSeqRef.current;
    setLoading(true);

    try {
      const headers = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`,
        Prefer: 'count=exact'
      };

      let orderParam = 'total_owners.desc.nullslast';
      if (sortBy === 'most_units') orderParam = 'total_units.desc.nullslast';
      if (sortBy === 'coverage') orderParam = 'contact_coverage.desc.nullslast';
      if (sortBy === 'sale_psf') orderParam = 'median_sale_psf.desc.nullslast';
      if (sortBy === 'name') orderParam = 'canonical_name.asc';

      const offset = (currentPage - 1) * itemsPerPage;
      let url = `${SUPABASE_BASE_URL}/canonical_buildings?entity_type=eq.${activeTab}&select=${BUILDINGS_SELECT_FIELDS}&order=${orderParam}&limit=${itemsPerPage}&offset=${offset}`;

      if (selectedCommunity && selectedCommunity !== 'All') {
        url += `&master_area=eq.${encodeURIComponent(selectedCommunity)}`;
      }

      if (debouncedSearch && debouncedSearch.length >= 2) {
        const cleanQ = debouncedSearch.replace(/[,():]/g, ' ').replace(/\s+/g, ' ').trim();
        const encQ = encodeURIComponent(cleanQ);
        url += `&or=(canonical_name.ilike.*${encQ}*,master_area.ilike.*${encQ}*,primary_building_name.ilike.*${encQ}*)`;
      }

      const res = await axios.get(url, { headers });
      if (currentSeq !== requestSeqRef.current) return;

      const cr = res.headers['content-range'] || res.headers.get?.('content-range') || '';
      let total = 0;
      if (cr.includes('/')) {
        total = parseInt(cr.split('/')[1], 10) || 0;
      } else if (res.data) {
        total = res.data.length;
      }

      if (res.data && Array.isArray(res.data)) {
        const list = res.data.map(mapCanonicalRow);
        setBuildings(list);
        setTotalCount(total);
        setTotalPages(Math.max(1, Math.ceil((total || 1) / itemsPerPage)));
      } else {
        setBuildings([]);
        setTotalCount(0);
        setTotalPages(1);
      }
    } catch (err) {
      if (currentSeq === requestSeqRef.current) {
        console.error('Error fetching canonical buildings from Supabase:', err);
        setBuildings([]);
        setTotalCount(0);
        setTotalPages(1);
      }
    } finally {
      if (currentSeq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [activeTab, currentPage, sortBy, selectedCommunity, debouncedSearch]);

  useEffect(() => {
    fetchBuildingsData();
  }, [fetchBuildingsData]);

  const handleTabChange = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setSelectedCommunity('All');
    setSearchTerm('');
    setDebouncedSearch('');
    setCurrentPage(1);
  };

  const handleExploreBuilding = (bldg) => {
    setSelectedOwner(null);
    setSelectedBuilding(bldg);
    const towerParam = encodeURIComponent(bldg.canonical_name || bldg.name);
    if (typeof window !== 'undefined') {
      window.history.pushState({ tab: 'buildings', tower: bldg.canonical_name || bldg.name }, '', `/buildings?tower=${towerParam}`);
    }
  };

  const handleBackFromBuilding = () => {
    setSelectedBuilding(null);
    setSelectedOwner(null);
    if (typeof window !== 'undefined') {
      window.history.pushState({ tab: 'buildings' }, '', '/buildings');
    }
  };

  const handleCustomPageSubmit = () => {
    const pageNum = parseInt(customPageInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      setCustomPageInput('');
    }
  };

  const getPageNumbers = () => {
    const pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) {
        if (!pages.includes(i)) pages.push(i);
      }
      if (currentPage < totalPages - 2) pages.push('...');
      if (!pages.includes(totalPages)) pages.push(totalPages);
    }
    return pages;
  };

  const activeStats = tabStats[activeTab] || DEFAULT_TAB_STATS.building;
  const activeUserName = authService.getCurrentUser()?.name || 'Unassigned';

  if (selectedOwner) {
    return (
      <Owner360Detail
        owner={selectedOwner}
        onBack={() => setSelectedOwner(null)}
        onSelectBuilding={(bldgName) => {
          setSelectedOwner(null);
          loadBuildingByName(bldgName);
        }}
        globalAgentName={activeUserName}
      />
    );
  }

  if (selectedBuilding) {
    return (
      <Building360Detail
        building={selectedBuilding}
        onBack={handleBackFromBuilding}
        onSelectOwner={(owner) => setSelectedOwner(owner)}
        onSelectSubBuilding={(bldg) => handleExploreBuilding(mapCanonicalRow(bldg))}
      />
    );
  }

  return (
    <div className="w-full flex flex-col h-full animate-fade-in text-white/90 relative">
      {/* ── Top Header Bar ─────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 flex-shrink-0">
        <div>
          <h1 className="ds-page-title">
            Buildings &amp; Communities
          </h1>
        </div>

        {/* Live Aggregate Stats Badges */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="ds-card px-3.5 py-2 flex items-center gap-2.5 shadow-xl">
            <Layers className="w-4 h-4 text-[#b7a990]" />
            <div>
              <div className="text-[11px] text-[#94a3b8] uppercase font-sans tabular-nums font-medium leading-none">Verified Units</div>
              <div className="text-sm font-bold text-white leading-tight font-sans tabular-nums mt-0.5">
                {statsLoading && activeStats.totalUnits === 0 ? '—' : activeStats.totalUnits.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="ds-card px-3.5 py-2 flex items-center gap-2.5 shadow-xl">
            <Users className="w-4 h-4 text-[#e2e0cc]" />
            <div>
              <div className="text-[11px] text-[#94a3b8] uppercase font-sans tabular-nums font-medium leading-none">Distinct Owners</div>
              <div className="text-sm font-bold text-white leading-tight font-sans tabular-nums mt-0.5">
                {statsLoading && activeStats.totalOwners === 0 ? '—' : activeStats.totalOwners.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Entity Category Filter Tabs ───────────────────────────── */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1 flex-shrink-0">
        <button
          onClick={() => handleTabChange('building')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
            activeTab === 'building'
              ? 'bg-[#183153] text-[#e2e0cc] border-[#b7a990] shadow-sm font-semibold'
              : 'bg-[#0c1829] text-[#94a3b8] hover:text-white border-[#1b2b3d] hover:bg-[#122238]'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Towers &amp; Buildings</span>
          {tabStats.building.count > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-white/70 font-sans tabular-nums">
              {tabStats.building.count.toLocaleString()}
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('community')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
            activeTab === 'community'
              ? 'bg-[#183153] text-[#e2e0cc] border-[#b7a990] shadow-sm font-semibold'
              : 'bg-[#0c1829] text-[#94a3b8] hover:text-white border-[#1b2b3d] hover:bg-[#122238]'
          }`}
        >
          <Compass className="w-4 h-4" />
          <span>Communities &amp; Districts</span>
          {tabStats.community.count > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-white/70 font-sans tabular-nums">
              {tabStats.community.count.toLocaleString()}
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('single_unit')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
            activeTab === 'single_unit'
              ? 'bg-[#183153] text-[#e2e0cc] border-[#b7a990] shadow-sm font-semibold'
              : 'bg-[#0c1829] text-[#94a3b8] hover:text-white border-[#1b2b3d] hover:bg-[#122238]'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>Plots &amp; Standalone Villas</span>
          {tabStats.single_unit.count > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-white/70 font-sans tabular-nums">
              {tabStats.single_unit.count.toLocaleString()}
            </span>
          )}
        </button>
      </div>

      {/* ── Search & Filter Controls ───────────────────────────────── */}
      <div className="ds-card relative z-30 p-4 mb-6 flex-shrink-0 flex flex-col md:flex-row items-center gap-4">
        <div className="flex-1 w-full flex items-center bg-[#06111e]/55 backdrop-blur-md border border-white/15 rounded-xl px-4 py-2.5 transition-all focus-within:border-[#b7a990] focus-within:ring-1 focus-within:ring-[#b7a990]/30">
          <Search className="w-4 h-4 text-slate-400 mr-3 flex-shrink-0" />
          <input
            type="text"
            placeholder={activeTab === 'community' ? 'Search community or district...' : 'Search tower, building name, or area...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-[14px] text-white placeholder-slate-400 focus:outline-none"
          />
          {searchTerm && (
            <button
              onClick={() => {
                setSearchTerm('');
                setDebouncedSearch('');
                setCurrentPage(1);
              }}
              className="text-slate-400 hover:text-white p-1 ml-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          {activeTab !== 'community' && (
            <div className="w-full md:w-64">
              <SearchableCombobox
                value={selectedCommunity === 'All' ? `All Communities (${Math.max(0, communitiesList.length - 1)})` : selectedCommunity}
                onChange={(val) => {
                  setSelectedCommunity(val.startsWith('All') || val === 'All' ? 'All' : val);
                  setCurrentPage(1);
                }}
                options={communitiesList.filter(c => c !== 'All')}
                placeholder="Filter by community..."
                allLabel={`All Communities (${Math.max(0, communitiesList.length - 1)})`}
                className="w-full"
                triggerClassName="w-full bg-[#06111e] hover:bg-[#122238] border border-[#1a2c42] text-white text-[13px] rounded-xl px-3.5 py-2.5 font-medium"
              />
            </div>
          )}

          <div className="relative w-full md:w-48">
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-[#06111e] border border-[#1a2c42] text-white text-[13px] rounded-xl px-3.5 py-2.5 appearance-none focus:outline-none focus:border-blue-500/60 cursor-pointer font-medium"
            >
              <option value="most_owners" className="bg-[#0c1829]">Most Owners</option>
              <option value="most_units" className="bg-[#0c1829]">Most Units</option>
              <option value="coverage" className="bg-[#0c1829]">Valid Contact Coverage</option>
              <option value="sale_psf" className="bg-[#0c1829]">Median DLD PSF</option>
              <option value="name" className="bg-[#0c1829]">Name (A-Z)</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <button
            onClick={() => {
              fetchBuildingsData();
              loadDirectorySummary();
            }}
            title="Refresh buildings data"
            className="w-10 h-10 inline-flex items-center justify-center bg-[#06111e] hover:bg-[#122238] border border-[#1a2c42] rounded-xl text-slate-400 hover:text-white transition-all flex-shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── Buildings / Communities Grid ───────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-12 pr-1 custom-scrollbar">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-white/40">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-400 mb-3" />
            <p className="text-[15px] font-medium">Loading verified {activeTab === 'community' ? 'communities' : activeTab === 'single_unit' ? 'plots & villas' : 'buildings'}...</p>
          </div>
        ) : buildings.length === 0 ? (
          <div className="bg-white/5 border border-white/10 rounded-2xl p-12 text-center text-white/50 max-w-lg mx-auto mt-12">
            <Building2 className="w-12 h-12 text-white/20 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-white mb-1">No Records Found</h3>
            <p className="text-sm text-white/50 mb-4">No records matched your search filters.</p>
            <button
              onClick={() => {
                setSearchTerm('');
                setDebouncedSearch('');
                setSelectedCommunity('All');
                setCurrentPage(1);
              }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-xs font-semibold text-white transition-all cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {buildings.map((b, i) => {
              const isPendingUnitNumbers = b.unitsCount === 1 && b.ownersCount > 5 && b.entityType === 'building';
              return (
                <div
                  key={`${b.norm_key || b.name}-${b.entityType}-${i}`}
                  onClick={() => handleExploreBuilding(b)}
                  className="ds-card ds-card-interactive p-6 flex flex-col justify-between h-full text-left group cursor-pointer"
                >
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between mb-3.5 gap-2">
                      <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center flex-shrink-0 shadow-sm backdrop-blur-sm">
                        {activeTab === 'community' ? (
                          <Compass className="w-5 h-5 text-[#b7a990] stroke-[1.8]" />
                        ) : (
                          <Building2 className="w-5 h-5 text-[#e2e0cc] stroke-[1.8]" />
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {b.medianSalePsf > 0 && (
                          <span className="text-[11px] font-sans tabular-nums font-semibold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/25">
                            AED {Math.round(b.medianSalePsf).toLocaleString()}/sf
                          </span>
                        )}
                        {b.propertyType && b.propertyType !== 'Residential' && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            {b.propertyType}
                          </span>
                        )}
                        <div className="w-8 h-8 rounded-lg bg-white/[0.03] border border-white/5 flex items-center justify-center text-slate-400 opacity-0 group-hover:opacity-100 group-hover:text-white group-hover:bg-white/10 transition-all duration-150">
                          <ChevronRight className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    <div className="h-4 flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#b7a990] font-sans tabular-nums truncate">
                        {b.area || 'Dubai'}
                      </span>
                      {b.sourceCount > 1 && (
                        <span className="text-[10px] text-white/40 font-sans shrink-0" title={`Merged ${b.sourceCount} registry variants`}>
                          {b.sourceCount} sources
                        </span>
                      )}
                    </div>

                    <div className="h-[58px] flex items-start mb-3">
                      <h3
                        className="text-2xl font-bold font-sans text-white tracking-tight leading-snug group-hover:text-[#e2e0cc] transition-colors line-clamp-2"
                        title={b.name}
                      >
                        {b.name}
                      </h3>
                    </div>

                    <div className="grid grid-cols-2 gap-4 py-3 border-t border-white/5">
                      <div>
                        <div className="text-2xl sm:text-3xl font-bold font-sans text-white leading-none tabular-nums">
                          {b.unitsCount.toLocaleString()}
                        </div>
                        <div className="text-xs text-slate-300 font-medium mt-1">
                          {isPendingUnitNumbers ? 'Units (Unnumbered)' : 'Units'}
                        </div>
                      </div>
                      <div>
                        <div className="text-2xl sm:text-3xl font-bold font-sans text-white leading-none tabular-nums">
                          {b.ownersCount.toLocaleString()}
                        </div>
                        <div className="text-xs text-slate-300 font-medium mt-1">
                          Owners
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3.5 border-t border-white/10 flex items-center justify-between gap-2 text-[12.5px] mt-auto">
                    <span className="text-slate-200 font-medium whitespace-nowrap">Reachable contacts</span>
                    <span className="font-bold text-white font-sans tabular-nums flex items-center gap-1 whitespace-nowrap shrink-0">
                      <span>{b.contactsCount.toLocaleString()} / {b.ownersCount.toLocaleString()}</span>
                      <span className="text-emerald-400 text-xs font-semibold">({b.contactCoverage}%)</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Numbered Pagination Bar ─────────────────────────────────────────── */}
        {!loading && totalPages > 1 && (
          <div className="mt-8 flex flex-col md:flex-row items-center justify-between gap-4 ds-card px-5 py-3.5">
            <div className="text-xs text-slate-400">
              Showing <span className="text-white font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="text-white font-medium">{Math.min(currentPage * itemsPerPage, totalCount)}</span> of <span className="text-white font-medium">{totalCount.toLocaleString()}</span> {activeTab === 'community' ? 'communities' : activeTab === 'single_unit' ? 'plots' : 'buildings'}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="h-8 px-2.5 rounded-lg bg-[#06111e] hover:bg-[#122238] border border-[#1b2b3d] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>

              {getPageNumbers().map((p, idx) => (
                p === '...' ? (
                  <span key={`dots-${idx}`} className="min-w-[24px] h-8 text-slate-500 font-sans tabular-nums text-xs inline-flex items-center justify-center">...</span>
                ) : (
                  <button
                    key={`page-${p}`}
                    onClick={() => setCurrentPage(p)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-sans tabular-nums font-semibold transition-all cursor-pointer inline-flex items-center justify-center ${
                      currentPage === p
                        ? 'bg-[#183153] text-[#e2e0cc] shadow-sm font-bold border border-[#b7a990]'
                        : 'bg-[#06111e] hover:bg-[#122238] border border-[#1b2b3d] text-slate-300 hover:text-white'
                    }`}
                  >
                    {p}
                  </button>
                )
              ))}

              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5 rounded-lg bg-[#06111e] hover:bg-[#122238] border border-[#1b2b3d] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1.5 ml-2 pl-2.5 border-l border-[#1b2b3d]">
                <span className="text-xs text-slate-400 whitespace-nowrap font-medium">Go to:</span>
                <input
                  ref={customPageInputRef}
                  type="number"
                  min={1}
                  max={totalPages}
                  value={customPageInput}
                  onChange={(e) => setCustomPageInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCustomPageSubmit();
                  }}
                  placeholder="Page #"
                  className="w-16 px-2 py-1 bg-[#06111e] border border-[#1b2b3d] focus:border-[#b7a990] rounded-md text-white text-xs text-center font-sans tabular-nums outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  onClick={handleCustomPageSubmit}
                  disabled={!customPageInput || isNaN(parseInt(customPageInput, 10))}
                  className="px-2.5 py-1 bg-[#183153] hover:bg-[#203a63] border border-[#b7a990]/50 text-white text-xs font-medium rounded-md transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm cursor-pointer"
                >
                  Go
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
