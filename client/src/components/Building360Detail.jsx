import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Building2, ArrowLeft, Search, Download, Phone, Check,
  Layers, Users, ChevronRight, Copy,
  RefreshCw, ChevronLeft, SlidersHorizontal,
  LayoutGrid, ListFilter, Compass
} from 'lucide-react';
import axios from 'axios';
import Owner360Detail from './Owner360Detail';
import { featureAccessService } from '../utils/featureAccessService';
import { authService } from '../utils/authService';

const SUPABASE_BASE_URL = 'https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1';
const SUPABASE_API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';

function getVerifiedSizeMetrics(sqftRaw) {
  const sqft = Number(sqftRaw);
  if (sqft && sqft > 0) {
    const sqm = Math.round(sqft / 10.7639);
    return { sqm, sqft: Math.round(sqft), isVerified: true };
  }
  return { sqm: null, sqft: null, isVerified: false };
}

function sanitizeUnitDisplay(rawUnit) {
  if (!rawUnit) return '';
  let str = String(rawUnit).trim();
  if (!str || ['N/A', 'NA', 'NULL', '-', '—', 'UNIT UNSPECIFIED', 'UNSPECIFIED'].includes(str.toUpperCase())) {
    return '';
  }
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(str)) {
    return '';
  }
  str = str.replace(/^(\d+)-0+$/, '$1');
  str = str.replace(/^(?:APT|UNIT|FLAT|VILLA|SUITE)?\s*([A-Za-z0-9._-]+)-0+$/i, '$1');
  return str.replace(/[-_,\s]+$/, '');
}

function formatFloorLabel(floorRank, unit) {
  if (floorRank === 9999) return 'Penthouse';
  if (floorRank < 0 && unit && /^B\d/i.test(unit)) return `Basement ${Math.abs(floorRank)}`;
  if (floorRank === 0 && unit && /^TH/i.test(unit)) return 'Townhouse';
  if (floorRank === 0 && unit && /^G/i.test(unit)) return 'Ground';
  if (floorRank > 0) return `Fl. ${floorRank}`;
  return unit ? 'Ground / Podium' : '—';
}

function resolveCleanUnitType(r, building = {}) {
  const rep = (r.reported_property_type || '').trim();
  if (rep && !/^(?:owner|buyer|tenant|unit owner|unknown|nan|null|n\/a|-)$/i.test(rep)) {
    return rep;
  }
  if (r.property_category && !/^(?:null|nan|unknown|owner|buyer|tenant)$/i.test(r.property_category)) {
    return r.property_category;
  }
  return building.propertyType || 'Residential';
}

function mapRpcRowToOwner(r, canonicalName, fallbackArea, buildingMeta = {}) {
  const unit = sanitizeUnitDisplay(r.unit_key);
  const floorRank = Number(r.floor_rank ?? 0);
  const sizeMetrics = getVerifiedSizeMetrics(r.verified_size_sqft);
  const rawName = (r.full_name_clean || '').trim();
  const cleanName = (!rawName || ['_', '-', 'null', 'na', 'n/a', 'unknown'].includes(rawName.toLowerCase()))
    ? 'Unlisted Owner Name'
    : rawName;

  const isDnc = Boolean(r.is_dnc_suppressed);
  const phoneValidity = r.phone_validity || (r.phone_normalized ? 'VALID_MOBILE' : 'NO_PHONE');
  const hasAnyPhone = Boolean(r.phone_normalized && String(r.phone_normalized).trim().length >= 6);
  const hasValidCallablePhone = Boolean(r.has_valid_phone);
  const isInCrm = Boolean(r.bitrix_id && String(r.bitrix_id).trim() !== '');

  return {
    id: r.source_owner_id || r.canonical_owner_id || `${unit}-${cleanName}`,
    sample_owner_id: r.source_owner_id,
    canonical_owner_id: r.canonical_owner_id,
    emirates_id: r.emirates_id || null,
    raw_full_name: cleanName,
    match_criteria: r.emirates_id ? 'EMIRATES_ID' : (hasValidCallablePhone ? 'MOBILE_AND_NAME' : null),
    lead_id: r.lead_id || r.source_owner_id || null,
    name: cleanName,
    entity_type: r.entity_type || 'INDIVIDUAL',
    isInstitutional: Boolean(r.is_inst),
    duplicateCount: Number(r.duplicate_source_count) || 1,
    unit,
    floorLabel: formatFloorLabel(floorRank, unit),
    floorRank,
    phone: hasAnyPhone ? r.phone_normalized : null,
    phone_normalized: hasAnyPhone ? r.phone_normalized : null,
    phoneValidity,
    isDncSuppressed: isDnc,
    hasPhone: hasValidCallablePhone,
    hasAnyPhone,
    email: r.email || null,
    nationality: r.nationality || null,
    area: r.master_area && r.master_area !== 'Dubai' ? r.master_area : (fallbackArea || 'Dubai'),
    building: canonicalName,
    building_name: r.building_name || canonicalName,
    type: resolveCleanUnitType(r, buildingMeta),
    sqm: sizeMetrics.sqm,
    sqft: sizeMetrics.sqft,
    isVerifiedSize: sizeMetrics.isVerified,
    dldMatched: Boolean(r.dld_matched),
    dldDeedNumber: r.dld_deed_number || null,
    verifiedPurchasePrice: r.verified_purchase_price ? Number(r.verified_purchase_price) : null,
    verifiedPurchaseDate: r.verified_purchase_date || null,
    purchasePricePsf: r.purchase_price_psf ? Number(r.purchase_price_psf) : null,
    verifiedBedrooms: r.verified_bedrooms != null ? Number(r.verified_bedrooms) : null,
    bitrix_id: r.bitrix_id || null,
    bitrix_status: r.bitrix_status || null,
    assigned_agent: r.assigned_agent || null,
    crmStatus: isInCrm ? `In CRM (#${r.bitrix_id})` : 'Not in CRM',
    isInCrm
  };
}

export default function Building360Detail({
  building,
  onBack,
  onSelectOwner,
  onSelectSubBuilding,
  initialOwners = []
}) {
  const [resolvedBuilding, setResolvedBuilding] = useState(building || {});
  const [owners, setOwners] = useState(initialOwners);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Filters, sorting, pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('with_phone'); // 'with_phone', 'all', 'latest_per_unit', 'dld_verified', 'unlisted', 'commercial', 'residential'
  const [sortBy, setSortBy] = useState('unit_asc'); // 'unit_asc', 'unit_desc', 'floor_desc', 'price_desc', 'name_asc'
  const [includeInstitutions, setIncludeInstitutions] = useState(false);
  const [showFiltersMenu, setShowFiltersMenu] = useState(false);
  const filtersMenuRef = useRef(null);
  const [viewMode, setViewMode] = useState('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const pageSize = 50;
  const [customPageInput, setCustomPageInput] = useState('');
  const customPageInputRef = useRef(null);

  // Clipboard & nested views
  const [copiedPhone, setCopiedPhone] = useState(null);
  const [copiedTowerName, setCopiedTowerName] = useState(false);
  const [selectedOwnerFor360, setSelectedOwnerFor360] = useState(null);

  // Community child buildings
  const [subBuildings, setSubBuildings] = useState([]);

  // Server-computed aggregate KPIs (matches directory cards identically)
  const [buildingStats, setBuildingStats] = useState({
    unitsCount: building?.unitsCount || 0,
    ownersCount: building?.ownersCount || 0,
    allEntityOwners: building?.ownersCount || 0,
    rosterRows: building?.totalRosterRows || building?.ownersCount || 0,
    contactsCount: building?.contactsCount || 0,
    contactCoverage: building?.contactCoverage || 0,
    dncCount: building?.dncCount || 0,
    dldMatchedCount: building?.dldMatchedCount || 0
  });

  const rpcSeqRef = useRef(0);

  // Close compact filter menu on outside click
  useEffect(() => {
    if (!showFiltersMenu) return;
    const handleOutside = (e) => {
      if (filtersMenuRef.current && !filtersMenuRef.current.contains(e.target)) {
        setShowFiltersMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showFiltersMenu]);

  // Sync incoming building prop & reset pagination
  useEffect(() => {
    setResolvedBuilding(building || {});
    setCurrentPage(1);
    setSearchTerm('');
    setDebouncedSearch('');
    setSubBuildings([]);
  }, [building]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setCurrentPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // 1. Ensure canonical metadata, benchmarks & community sub-developments are hydrated
  useEffect(() => {
    let isMounted = true;
    async function resolveCanonicalAndBenchmarks() {
      if (!building || (!building.name && !building.rawName && !building.canonical_name)) return;

      const headers = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`
      };

      let target = building;
      // 1. Ensure canonical metadata & community sub-developments are hydrated
      const needsCanonical = !building.source_building_names || building.source_building_names.length === 0;
      const lookupName = (building.canonical_name || building.name || building.rawName || '').trim();

      if (needsCanonical && lookupName) {
        try {
          const normKey = lookupName.toLowerCase().replace(/^\[[^\]]+\]\s*/, '').replace(/[^a-z0-9]/g, '');
          const cleanQuoted = encodeURIComponent(`"${lookupName.replace(/"/g, '')}"`);
          const orClauses = [
            `canonical_name.eq.${cleanQuoted}`,
            `primary_building_name.eq.${cleanQuoted}`,
            `building_name.eq.${cleanQuoted}`
          ];
          if (normKey.length >= 2) orClauses.unshift(`norm_key.eq.${encodeURIComponent(normKey)}`);

          const res = await axios.get(
            `${SUPABASE_BASE_URL}/canonical_buildings?or=(${orClauses.join(',')})&entity_type=neq.junk&order=total_owners.desc&limit=1`,
            { headers }
          );

          if (isMounted && res.data && res.data[0]) {
            const row = res.data[0];
            target = {
              ...building,
              canonical_name: row.canonical_name,
              name: row.canonical_name,
              rawName: row.primary_building_name || row.canonical_name,
              area: (row.master_area && row.master_area.toUpperCase() !== 'DUBAI') ? row.master_area : (building.area || ''),
              propertyType: row.property_category || building.propertyType || 'Residential',
              entityType: row.entity_type || building.entityType || 'building',
              source_building_names: row.source_building_names || [row.primary_building_name || lookupName],
              norm_key: row.norm_key,
              unitsCount: Number(row.total_units) || 0,
              ownersCount: Number(row.total_owners) || 0,
              contactsCount: Number(row.total_contacts) || 0,
              contactCoverage: Number(row.contact_coverage) || 0
            };
            if (isMounted) setResolvedBuilding(target);
          }
        } catch (err) {
          console.warn('Could not resolve canonical building metadata:', err);
        }
      }

      // If viewing a Community / District, also load constituent buildings in that district for 1-click drilldown
      if ((target.entityType || building.entityType) === 'community') {
        const areaName = target.canonical_name || target.name || target.area;
        if (areaName) {
          try {
            const subRes = await axios.get(
              `${SUPABASE_BASE_URL}/canonical_buildings?entity_type=eq.building&master_area=eq.${encodeURIComponent(areaName)}&order=total_owners.desc&limit=9`,
              { headers }
            );
            if (isMounted && Array.isArray(subRes.data)) {
              setSubBuildings(subRes.data);
            }
          } catch (err) {
            console.warn('Could not load community sub-buildings:', err);
          }
        }
      }
    }

    resolveCanonicalAndBenchmarks();
    return () => { isMounted = false; };
  }, [building]);

  // 2. Fetch server-side deduplicated roster + exact aggregate KPIs from get_building_360_roster
  const loadRosterPage = useCallback(async () => {
    const sourceNames = Array.isArray(resolvedBuilding?.source_building_names) && resolvedBuilding.source_building_names.length > 0
      ? resolvedBuilding.source_building_names
      : [resolvedBuilding?.rawName || resolvedBuilding?.name || building?.rawName || building?.name].filter(Boolean);

    if (sourceNames.length === 0) return;

    const seq = ++rpcSeqRef.current;
    setLoading(true);
    try {
      const headers = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`
      };

      const res = await axios.post(
        `${SUPABASE_BASE_URL}/rpc/get_building_360_roster`,
        {
          p_source_names: sourceNames,
          p_search: debouncedSearch,
          p_filter: unitFilter,
          p_sort: sortBy,
          p_include_institutions: includeInstitutions,
          p_limit: pageSize,
          p_offset: (currentPage - 1) * pageSize
        },
        { headers }
      );

      if (seq !== rpcSeqRef.current) return;

      const payload = res.data || {};
      const stats = payload.stats || {};
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      const bDisplayName = resolvedBuilding?.name || resolvedBuilding?.canonical_name || building?.name || 'Building';
      const bArea = resolvedBuilding?.area || building?.area || 'Dubai';

      setBuildingStats({
        unitsCount: Number(stats.total_units ?? resolvedBuilding?.unitsCount ?? 0),
        ownersCount: Number(stats.distinct_owners ?? resolvedBuilding?.ownersCount ?? 0),
        allEntityOwners: Number(stats.all_entity_owners ?? stats.distinct_owners ?? 0),
        rosterRows: Number(stats.total_roster_rows ?? 0),
        contactsCount: Number(stats.reachable_owners ?? resolvedBuilding?.contactsCount ?? 0),
        contactCoverage: Number(stats.contact_coverage ?? resolvedBuilding?.contactCoverage ?? 0),
        dncCount: Number(stats.dnc_count ?? 0),
        dldMatchedCount: Number(stats.dld_matched_count ?? 0)
      });

      setFilteredTotal(Number(payload.filtered_count) || 0);
      setOwners(rows.map(r => mapRpcRowToOwner(r, bDisplayName, bArea, resolvedBuilding)));
    } catch (err) {
      if (seq === rpcSeqRef.current) {
        console.error('Failed to load Building 360 deduplicated roster:', err);
        setOwners([]);
        setFilteredTotal(0);
      }
    } finally {
      if (seq === rpcSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    resolvedBuilding,
    building,
    debouncedSearch,
    unitFilter,
    sortBy,
    includeInstitutions,
    currentPage
  ]);

  useEffect(() => {
    loadRosterPage();
  }, [loadRosterPage]);

  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));

  const handleCustomPageSubmit = () => {
    const pageNum = parseInt(customPageInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      setCustomPageInput('');
    }
  };

  const copyPhone = (phone, e) => {
    if (e) e.stopPropagation();
    if (!phone || phone === 'N/A') return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(phone)
        .then(() => {
          setCopiedPhone(phone);
          setTimeout(() => setCopiedPhone(null), 1800);
        })
        .catch(() => {});
    }
  };

  const copyBuildingName = (e) => {
    if (e) e.stopPropagation();
    const targetName = resolvedBuilding?.name || building?.name || '';
    if (!targetName) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(targetName)
        .then(() => {
          setCopiedTowerName(true);
          setTimeout(() => setCopiedTowerName(false), 1800);
        })
        .catch(() => {});
    }
  };

  const handleExportCsv = async () => {
    const activeUser = authService.getCurrentUser();
    const canExport = featureAccessService.canExport(activeUser?.role, 'buildings');
    if (!canExport || filteredTotal === 0 || exporting) return;

    const sourceNames = Array.isArray(resolvedBuilding?.source_building_names) && resolvedBuilding.source_building_names.length > 0
      ? resolvedBuilding.source_building_names
      : [resolvedBuilding?.rawName || resolvedBuilding?.name].filter(Boolean);
    if (sourceNames.length === 0) return;

    setExporting(true);
    try {
      const maxRows = featureAccessService.getMaxExportRows(activeUser?.role, 'buildings');
      const headers = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`
      };

      const res = await axios.post(
        `${SUPABASE_BASE_URL}/rpc/get_building_360_roster`,
        {
          p_source_names: sourceNames,
          p_search: debouncedSearch,
          p_filter: unitFilter,
          p_sort: sortBy,
          p_include_institutions: includeInstitutions,
          p_limit: Math.min(maxRows, 10000),
          p_offset: 0
        },
        { headers }
      );

      const bDisplayName = resolvedBuilding?.name || 'Building';
      const bArea = resolvedBuilding?.area || 'Dubai';
      const exportRows = (res.data?.rows || []).map(r => mapRpcRowToOwner(r, bDisplayName, bArea, resolvedBuilding));
      if (exportRows.length === 0) return;

      const csvHeaders = [
        'Unit Number',
        'Floor',
        'Owner Name',
        'Entity Type',
        'Lead / Source ID',
        'Canonical Owner ID',
        'Phone Number',
        'Phone Validity',
        'DNC Status',
        'DLD Verified',
        'Purchase Price (AED)',
        'Purchase Date',
        'Property Type',
        'Size SQFT',
        'Area',
        'CRM Status'
      ];

      const csvBody = exportRows.map(o => [
        `"${String(o.unit || 'Unnumbered').replace(/"/g, '""')}"`,
        `"${String(o.floorLabel || '').replace(/"/g, '""')}"`,
        `"${String(o.name || '').replace(/"/g, '""')}"`,
        `"${String(o.entity_type || '').replace(/"/g, '""')}"`,
        `"${String(o.lead_id || '').replace(/"/g, '""')}"`,
        `"${String(o.canonical_owner_id || '').replace(/"/g, '""')}"`,
        `"${o.isDncSuppressed ? 'DNC SUPPRESSED' : String(o.phone || '')}"`,
        `"${String(o.phoneValidity || '').replace(/"/g, '""')}"`,
        `"${o.isDncSuppressed ? 'DNC' : 'OK'}"`,
        `"${o.dldMatched ? 'Yes' : 'No'}"`,
        o.verifiedPurchasePrice || '',
        `"${String(o.verifiedPurchaseDate || '').replace(/"/g, '""')}"`,
        `"${String(o.type || '').replace(/"/g, '""')}"`,
        o.isVerifiedSize ? o.sqft : '',
        `"${String(o.area || '').replace(/"/g, '""')}"`,
        `"${String(o.crmStatus || '').replace(/"/g, '""')}"`
      ]);

      const csvContent = '\uFEFF' + [csvHeaders.join(','), ...csvBody.map(r => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', blobUrl);
      const fileName = (resolvedBuilding?.canonical_name || bDisplayName).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_');
      link.setAttribute('download', `${fileName}_Verified_Roster.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const handleOpenOwner = (owner) => {
    const ownerPayload = {
      ...owner,
      building: resolvedBuilding?.name || owner.building,
      area: owner.area || resolvedBuilding?.area || 'Dubai'
    };
    if (onSelectOwner) {
      onSelectOwner(ownerPayload);
    } else {
      setSelectedOwnerFor360(ownerPayload);
    }
  };

  const activeUserName = authService.getCurrentUser()?.name || 'Unassigned';

  if (selectedOwnerFor360) {
    return (
      <Owner360Detail
        owner={selectedOwnerFor360}
        onBack={() => setSelectedOwnerFor360(null)}
        onSelectBuilding={(bldgName) => {
          setSelectedOwnerFor360(null);
          if (onSelectSubBuilding) {
            onSelectSubBuilding({ canonical_name: bldgName, name: bldgName, primary_building_name: bldgName });
          } else {
            window.location.hash = `#buildings?tower=${encodeURIComponent(bldgName)}`;
          }
        }}
        globalAgentName={activeUserName}
      />
    );
  }

  const displayName = resolvedBuilding?.name || building?.name || 'Building 360';
  const displayArea = resolvedBuilding?.area || 'Dubai';
  const entityType = resolvedBuilding?.entityType || building?.entityType || 'building';
  const entityBreadcrumb = entityType === 'community' ? 'COMMUNITIES' : entityType === 'single_unit' ? 'PLOTS & VILLAS' : 'BUILDINGS';
  const institutionalHiddenCount = Math.max(0, buildingStats.allEntityOwners - (includeInstitutions ? buildingStats.allEntityOwners : buildingStats.ownersCount));
  const hasAdvancedFilterActive = includeInstitutions || unitFilter === 'latest_per_unit' || unitFilter === 'dld_verified';

  return (
    <div className="w-full flex flex-col h-full animate-fade-in text-white/90 overflow-y-auto custom-scrollbar select-text pr-1 -mr-1">
      {/* ── 1. Top Navigation & Breadcrumbs Bar ─────────────────────── */}
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10 shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070e1c] hover:bg-[#122238] text-white/90 hover:text-white border border-[#1b2b3d] text-xs font-semibold transition-all group shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-white/40 font-sans tabular-nums truncate">
            <span>{entityBreadcrumb}</span>
            {displayArea && displayArea.toUpperCase() !== displayName.toUpperCase() && (
              <>
                <span>/</span>
                <span className="text-white/60 uppercase">{displayArea}</span>
              </>
            )}
            <span>/</span>
            <span className="text-[#b7a990] font-bold truncate">{displayName}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={copyBuildingName}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#070e1c] hover:bg-[#122238] text-white/80 hover:text-white border border-[#1b2b3d] text-xs font-semibold transition-all cursor-pointer"
            title={`Copy ${entityType === 'community' ? 'Community' : 'Building'} Name`}
          >
            {copiedTowerName ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedTowerName ? 'Copied' : 'Copy Name'}</span>
          </button>

          {featureAccessService.canExport(authService.getCurrentUser()?.role, 'buildings') && (
            <button
              onClick={handleExportCsv}
              disabled={filteredTotal === 0 || exporting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#183153] hover:bg-[#203a63] text-white border border-[#b7a990]/40 text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm cursor-pointer"
            >
              <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-bounce' : ''}`} />
              <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 2. Building 360 Hero Banner ────────────────────────────── */}
      <div className="ds-card p-5 sm:p-6 mb-5 relative overflow-hidden shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          {/* Left: Building Identity */}
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#070e1c] border border-[#1b2b3d] flex items-center justify-center text-[#e2e0cc] shrink-0 shadow-lg">
              {entityType === 'community' ? <Compass className="w-7 h-7 sm:w-8 sm:h-8" /> : <Building2 className="w-7 h-7 sm:w-8 sm:h-8" />}
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-2xl sm:text-3xl font-editorial font-bold text-white tracking-tight leading-tight break-words">
                {displayName}
              </h1>

              <div className="text-slate-400 text-xs mt-1">
                {displayArea}
              </div>
            </div>
          </div>

          {/* Right: Key Metrics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:max-w-xl w-full shrink-0">
            <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3 text-center">
              <div className="text-[10px] uppercase font-sans tabular-nums text-slate-400 font-medium">Units</div>
              <div className="text-xl sm:text-2xl font-bold font-sans tabular-nums text-white mt-0.5">
                {buildingStats.unitsCount.toLocaleString()}
              </div>
            </div>

            <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3 text-center">
              <div className="text-[10px] uppercase font-sans tabular-nums text-slate-400 font-medium">Owners</div>
              <div className="text-xl sm:text-2xl font-bold font-sans tabular-nums text-white mt-0.5">
                {buildingStats.ownersCount.toLocaleString()}
              </div>
            </div>

            <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3 text-center col-span-2 sm:col-span-2">
              <div className="text-[10px] uppercase font-sans tabular-nums text-slate-400 font-medium flex items-center justify-center gap-1.5">
                <span>With Phone</span>
                <span className="text-emerald-400 font-bold">({buildingStats.contactCoverage}%)</span>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-sans tabular-nums text-white mt-0.5 flex items-baseline justify-center gap-1.5">
                <span>{buildingStats.contactsCount.toLocaleString()}</span>
                <span className="text-xs text-slate-400 font-normal">/ {buildingStats.ownersCount.toLocaleString()}</span>
              </div>
              <div className="w-full bg-[#1b2b3d] h-1.5 rounded-full mt-2 overflow-hidden">
                <div
                  className="bg-emerald-400 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, buildingStats.contactCoverage)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── 2b. Community Constituent Towers (when inspecting a Community) ── */}
      {entityType === 'community' && subBuildings.length > 0 && (
        <div className="ds-card p-4 mb-4 shrink-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#b7a990]">
              Buildings in {displayName}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {subBuildings.map((sb) => (
              <button
                key={sb.canonical_name}
                onClick={() => onSelectSubBuilding?.(sb)}
                className="flex items-center justify-between p-3 rounded-xl bg-[#06111e] hover:bg-[#122238] border border-[#1b2b3d] hover:border-[#b7a990]/50 text-left transition-all cursor-pointer group"
              >
                <div className="min-w-0 pr-2">
                  <div className="text-xs font-bold text-white group-hover:text-[#e2e0cc] truncate">{sb.canonical_name}</div>
                  <div className="text-[11px] text-slate-400 font-sans tabular-nums mt-0.5">
                    {Number(sb.total_units || 0).toLocaleString()} units · {Number(sb.total_owners || 0).toLocaleString()} owners ({sb.contact_coverage || 0}%)
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-white shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── 3. Search & Filter Bar ──────────────────────────────────── */}
      <div className="ds-card relative z-20 p-4 mb-4 shrink-0 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex-1 min-w-[200px] flex items-center bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 focus-within:border-blue-500/60 focus-within:ring-1 focus-within:ring-blue-500/30 transition-all">
          <Search className="w-4 h-4 text-white/40 mr-2.5 shrink-0" />
          <input
            type="text"
            placeholder="Search by owner name, unit #, phone number, or Lead ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-sm text-white placeholder-white/40 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-between sm:justify-end">
          <div className="h-9 flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl px-1.5 overflow-x-auto max-w-full">
            {[
              { id: 'with_phone', label: 'With Phone' },
              { id: 'all', label: 'All Units' },
              { id: 'unlisted', label: 'Unlisted' },
              { id: 'commercial', label: 'Commercial' },
              { id: 'residential', label: 'Residential' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => {
                  setUnitFilter(tab.id);
                  setCurrentPage(1);
                }}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center transition-all whitespace-nowrap border cursor-pointer ${
                  unitFilter === tab.id
                    ? 'bg-[#183153] text-[#e2e0cc] border-[#b7a990] shadow-sm font-semibold'
                    : 'text-[#94a3b8] hover:text-white hover:bg-white/5 border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Compact Extra Filters Menu (preserves Latest/Unit, DLD Verified & Institutions without bar bloat) */}
          <div className="relative" ref={filtersMenuRef}>
            <button
              type="button"
              onClick={() => setShowFiltersMenu(v => !v)}
              title="Additional roster filters"
              className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                hasAdvancedFilterActive || showFiltersMenu
                  ? 'bg-[#183153] text-[#e2e0cc] border-[#b7a990]'
                  : 'bg-black/40 text-slate-300 border-white/10 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {showFiltersMenu && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0b1728] border border-[#1b2b3d] shadow-2xl p-2 z-50 text-xs">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Roster Mode
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUnitFilter(unitFilter === 'latest_per_unit' ? 'with_phone' : 'latest_per_unit');
                    setCurrentPage(1);
                    setShowFiltersMenu(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                    unitFilter === 'latest_per_unit' ? 'bg-[#183153] text-[#e2e0cc]' : 'text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <span>Latest Buyer per Unit</span>
                  {unitFilter === 'latest_per_unit' && <Check className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnitFilter(unitFilter === 'dld_verified' ? 'with_phone' : 'dld_verified');
                    setCurrentPage(1);
                    setShowFiltersMenu(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                    unitFilter === 'dld_verified' ? 'bg-[#183153] text-[#e2e0cc]' : 'text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <span>DLD Verified Only</span>
                  {unitFilter === 'dld_verified' && <Check className="w-3.5 h-3.5" />}
                </button>
                <div className="my-1.5 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setIncludeInstitutions(prev => !prev);
                    setCurrentPage(1);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between transition-colors cursor-pointer ${
                    includeInstitutions ? 'bg-[#183153] text-[#e2e0cc]' : 'text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <span>Include Banks / Devs{institutionalHiddenCount > 0 && !includeInstitutions ? ` (${institutionalHiddenCount})` : ''}</span>
                  {includeInstitutions && <Check className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setCurrentPage(1);
            }}
            className="h-9 bg-black/40 border border-white/10 text-white text-xs rounded-xl px-3 font-medium focus:outline-none cursor-pointer flex items-center"
          >
            <option value="unit_asc" className="bg-[#0c1829]">Unit # (Asc)</option>
            <option value="unit_desc" className="bg-[#0c1829]">Unit # (Desc)</option>
            <option value="name_asc" className="bg-[#0c1829]">Owner Name (A-Z)</option>
            <option value="floor_desc" className="bg-[#0c1829]">Top Floor First</option>
            <option value="price_desc" className="bg-[#0c1829]">Highest DLD Price</option>
          </select>

          <div className="h-9 hidden sm:flex items-center bg-black/40 border border-white/10 rounded-xl px-1 gap-0.5">
            <button
              onClick={() => setViewMode('table')}
              className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${viewMode === 'table' ? 'bg-white/15 text-white' : 'text-white/40 hover:text-white'}`}
              title="Table View"
            >
              <ListFilter className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-white/15 text-white' : 'text-white/40 hover:text-white'}`}
              title="Card Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── 4. Main Units & Owners Content View ─────────────────────── */}
      <div className="ds-card overflow-hidden flex-1 flex flex-col min-h-0 mb-4">
        {loading ? (
          <div className="py-24 text-center text-slate-400 flex flex-col items-center justify-center flex-1">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-400 mb-3" />
            <p className="text-sm font-semibold">Loading unit records...</p>
          </div>
        ) : owners.length === 0 ? (
          <div className="py-20 text-center text-slate-400 flex flex-col items-center justify-center flex-1">
            <Building2 className="w-10 h-10 text-slate-600 mb-3" />
            <p className="text-sm font-semibold text-white">No matching unit records found</p>
            <p className="text-xs text-slate-400 mt-1">Try adjusting your search query or filters.</p>
          </div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto flex-1 custom-scrollbar">
            <table className="w-full min-w-[880px] table-fixed text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-[#071322] backdrop-blur-md shadow-md shadow-black/30">
                <tr className="border-b border-[#233549] bg-[#071322] text-[11.5px] uppercase font-sans tabular-nums text-slate-400 tracking-wider">
                  <th className="py-2.5 px-3 w-[14%] bg-[#071322]">Unit &amp; Floor</th>
                  <th className="py-2.5 px-3 w-[24%] bg-[#071322]">Owner Name</th>
                  <th className="py-2.5 px-3 w-[13%] bg-[#071322]">Lead ID</th>
                  <th className="py-2.5 px-3 w-[19%] bg-[#071322]">Direct Contact</th>
                  <th className="py-2.5 px-3 w-[16%] bg-[#071322]">Classification</th>
                  <th className="py-2.5 px-3 w-[14%] text-right bg-[#071322] whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b2b3d] text-xs">
                {owners.map((owner) => (
                  <tr
                    key={owner.id}
                    className="hover:bg-[#102035] transition-colors group cursor-pointer"
                    onClick={() => handleOpenOwner(owner)}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {owner.unit ? (
                          <span className="font-sans tabular-nums font-bold px-2 py-1 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[11px] whitespace-nowrap">
                            Unit {owner.unit}
                          </span>
                        ) : (
                          <span className="font-sans tabular-nums px-2 py-1 rounded bg-white/5 text-slate-400 border border-white/10 text-[11px] whitespace-nowrap">
                            —
                          </span>
                        )}
                        <span className="text-[10px] text-white/40 font-sans tabular-nums truncate">
                          {owner.floorLabel}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white group-hover:text-blue-300 transition-colors text-[13px] truncate" title={owner.name}>
                        {owner.name}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 font-sans tabular-nums text-white/60 whitespace-nowrap truncate" title={owner.lead_id || owner.sample_owner_id || ''}>
                      {owner.lead_id || owner.sample_owner_id || '—'}
                    </td>

                    <td className="py-2.5 px-3">
                      {owner.isDncSuppressed ? (
                        <span className="text-xs text-rose-400/85 font-sans whitespace-nowrap">
                          Do Not Call
                        </span>
                      ) : owner.hasPhone && owner.phone ? (
                        <button
                          onClick={(e) => copyPhone(owner.phone, e)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                        >
                          {copiedPhone === owner.phone ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Phone className="w-3.5 h-3.5 shrink-0" />}
                          <span className="font-sans tabular-nums">{copiedPhone === owner.phone ? 'Copied!' : owner.phone}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500 font-sans">
                          Unlisted
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-white/70">
                      <div className="text-[12px] font-medium truncate">{owner.type}</div>
                      <div className="text-[10.5px] text-white/40 font-sans tabular-nums mt-0.5 truncate">
                        {owner.isVerifiedSize ? (
                          `${owner.sqft.toLocaleString()} sqft (${owner.sqm} sqm)`
                        ) : (
                          <span className="text-white/30 italic">Unspecified</span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenOwner(owner);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#183153] hover:bg-[#203a63] border border-[#b7a990]/40 text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-sm transition-all cursor-pointer"
                      >
                        <span>Owner 360</span>
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 overflow-y-auto custom-scrollbar flex-1">
            {owners.map((owner) => (
              <div
                key={owner.id}
                onClick={() => handleOpenOwner(owner)}
                className="bg-black/30 border border-white/10 hover:border-blue-500/40 rounded-xl p-3.5 flex flex-col justify-between gap-3 hover:bg-white/[0.04] transition-all cursor-pointer group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-sans tabular-nums font-bold px-2 py-1 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 whitespace-nowrap">
                      {owner.unit ? `Unit ${owner.unit}` : '—'}
                    </span>
                    <span className="text-[10px] text-white/40 font-sans tabular-nums">
                      {owner.floorLabel}
                    </span>
                  </div>

                  <span className="text-[10px] text-white/40 font-sans tabular-nums">
                    {owner.lead_id || owner.sample_owner_id || '—'}
                  </span>
                </div>

                <div>
                  <h4 className="text-sm font-bold text-white group-hover:text-blue-300 transition-colors truncate">
                    {owner.name}
                  </h4>
                  <div className="text-[11px] text-white/50 flex items-center justify-between mt-1">
                    <span>{owner.type}</span>
                    <span className="font-sans tabular-nums text-white/40">
                      {owner.isVerifiedSize ? `${owner.sqft.toLocaleString()} sqft` : 'Unspecified'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/5 gap-2">
                  {owner.isDncSuppressed ? (
                    <span className="text-xs text-rose-400/85 font-sans">
                      Do Not Call
                    </span>
                  ) : owner.hasPhone && owner.phone ? (
                    <button
                      onClick={(e) => copyPhone(owner.phone, e)}
                      className="px-2 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 transition-all cursor-pointer"
                    >
                      {copiedPhone === owner.phone ? <Check className="w-3 h-3" /> : <Phone className="w-3 h-3" />}
                      <span className="font-sans tabular-nums">{copiedPhone === owner.phone ? 'Copied' : owner.phone}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 font-sans">
                      Unlisted
                    </span>
                  )}

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenOwner(owner);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#183153] hover:bg-[#203a63] border border-[#b7a990]/40 text-white flex items-center gap-1 shadow-sm transition-all cursor-pointer"
                  >
                    <span>Owner 360</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── 5. Pagination Bar ───────────────────────────────────────── */}
        <div className="p-3.5 border-t border-[#233549] bg-[#071322] flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-3 shrink-0">
          <div>
            Showing {filteredTotal === 0 ? 0 : ((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, filteredTotal)} of {filteredTotal.toLocaleString()} units
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-lg bg-[#06111e] hover:bg-[#122238] border border-[#1a2c42] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center gap-1 font-semibold text-xs cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>

            <button
              onClick={() => customPageInputRef.current?.focus()}
              title="Click to jump to custom page"
              className="h-8 px-3 rounded-lg bg-[#06111e] border border-[#1a2c42] text-slate-400 hover:text-white font-sans tabular-nums text-xs transition-colors inline-flex items-center justify-center cursor-pointer"
            >
              Page <span className="text-white font-bold ml-1 mr-1">{currentPage}</span> of {totalPages}
            </button>

            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              className="h-8 px-3 rounded-lg bg-[#06111e] hover:bg-[#122238] border border-[#1a2c42] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center gap-1 font-semibold text-xs cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1.5 ml-2 pl-2.5 border-l border-[#233549]">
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
                className="h-8 w-16 px-2 bg-[#06111e] border border-[#1b2b3d] focus:border-[#b7a990] rounded-lg text-white text-xs text-center font-sans tabular-nums outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                onClick={handleCustomPageSubmit}
                disabled={!customPageInput || isNaN(parseInt(customPageInput, 10))}
                className="h-8 px-2.5 bg-[#183153] hover:bg-[#203a63] border border-[#b7a990]/50 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm inline-flex items-center justify-center cursor-pointer"
              >
                Go
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
