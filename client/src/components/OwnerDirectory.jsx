import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Search, SlidersHorizontal, ChevronDown, List, LayoutGrid,
  X, Building2, Phone, MapPin, ExternalLink, Share2, 
  MoreHorizontal, UserCheck, RefreshCw, ChevronLeft, ChevronRight,
  MessageSquare, Download, Eye
} from 'lucide-react';
import axios from 'axios';
import Owner360Detail from './Owner360Detail';
import SearchableCombobox from './SearchableCombobox';
import ownerFiltersMetadata from '../data/ownerFiltersMetadata.json';
import { parseIdQuery } from '../utils/idParser';
import { featureAccessService } from '../utils/featureAccessService';
import { authService } from '../utils/authService';

const SUPABASE_API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';

const BITRIX_STATUSES = [
  { id: 'Any', name: 'Any' },
  { id: 'NEW', name: 'Fresh leads' },
  { id: 'IN_PROCESS', name: 'Assigned' },
  { id: 'PROCESSED', name: 'No Answer' },
  { id: 'UC_K6BE93', name: 'Contacted — Qualifying' },
  { id: 'UC_ASQ_OWNER', name: 'Owner / Listing Qualification' },
  { id: 'UC_YYWHDB', name: 'Meeting and Viewing' },
  { id: 'UC_AU79U4', name: 'Qualified / Hot' },
  { id: 'UC_5A11LD', name: 'Offer / Negotiation' },
  { id: 'UC_2GDUWK', name: 'Deal Closed' },
  { id: '1', name: 'Not Interested' },
  { id: '2', name: 'Wrong Contact Details' },
  { id: '3', name: 'Broker/Agent' },
  { id: '4', name: "Don't Call Again" },
  { id: '5', name: 'Budget Issues' },
  { id: '6', name: 'Unreachable — Closed' },
  { id: 'JUNK', name: 'Junk Lead' },
  { id: 'CONVERTED', name: 'Booking' }
];

const PROPERTY_SUBTYPES = [
  'Any',
  'Flat',
  'Unit',
  'Residential',
  'Villa',
  'Land',
  'Commercial',
  'Office',
  'Building',
  'Hotel Apartment',
  'Shop',
  'Hotel Rooms',
  'Industrial',
  'Warehouse',
  'Apartments',
  'Duplex'
];

// Clean valuation formatter with support for Billions (B) and Millions (M)
function formatValuationShort(val) {
  if (!val || val <= 0) return null;
  const num = parseFloat(val);
  if (num >= 1000000000) {
    return `AED ${(num / 1000000000).toFixed(1)}B`;
  }
  if (num >= 1000000) {
    return `AED ${(num / 1000000).toFixed(1)}M`;
  }
  return `AED ${Math.round(num).toLocaleString()}`;
}

// Robust name formatting helper to normalize spacing, strip stray symbols, and format title case cleanly
function formatOwnerName(rawName, buildingName, unitNumber) {
  if (!rawName) {
    if (buildingName && unitNumber) {
      const uClean = String(unitNumber).replace(/^unit\s*[:#-]?\s*/i, '').replace(/[\s\-_/]+$/, '').trim();
      return `Owner (${buildingName} Unit ${uClean})`;
    } else if (buildingName && buildingName !== 'Dubai' && buildingName !== '1') {
      return `Property Owner (${buildingName})`;
    }
    return 'Verified Property Owner';
  }

  let s = String(rawName).trim();
  const lowerRaw = s.toLowerCase();

  // 1. Check dummy values first
  if (!s || 
      /^[\s,.;:\-_~?!@#$%^&*()[\]{}"'/]+$/.test(s) ||
      /\?{2,}/.test(s) ||
      ['null', 'n/a', 'na', 'none', 'unknown', 'nil', 'undefined', 'nan', '-ls', '1 nos', 'nos', '-', '--'].includes(lowerRaw)) {
    if (buildingName && unitNumber) {
      const uClean = String(unitNumber).replace(/^unit\s*[:#-]?\s*/i, '').replace(/[\s\-_/]+$/, '').trim();
      return `Owner (${buildingName} Unit ${uClean})`;
    } else if (buildingName && buildingName !== 'Dubai' && buildingName !== '1') {
      return `Property Owner (${buildingName})`;
    }
    return 'Verified Property Owner';
  }

  // 2. Replace semicolons, underscores, pipes, and slashes with clean single spaces
  s = s.replace(/[;_|\\/]+/g, ' ');

  // 3. Replace commas with single space
  s = s.replace(/,\s*/g, ' ');

  // 4. Clean up multiple dots or dashes like "..", "--"
  s = s.replace(/\.{2,}/g, '.').replace(/-{2,}/g, '-');

  // 5. Strip leading/trailing punctuation & symbols
  s = s.replace(/^[\s,.;:\-_~?!@#$%^&*+/|]+/, '').replace(/[\s,.;:\-_~?!@#$%^&*+/|]+$/, '').trim();

  // 6. Normalize multiple spaces into a single space
  s = s.replace(/\s+/g, ' ').trim();

  // Re-check if empty after stripping
  if (!s || s.length < 2) {
    if (buildingName && unitNumber) {
      const uClean = String(unitNumber).replace(/^unit\s*[:#-]?\s*/i, '').replace(/[\s\-_/]+$/, '').trim();
      return `Owner (${buildingName} Unit ${uClean})`;
    } else if (buildingName && buildingName !== 'Dubai' && buildingName !== '1') {
      return `Property Owner (${buildingName})`;
    }
    return 'Verified Property Owner';
  }

  // 7. Title casing: if ALL CAPS or all lower
  const isAllCaps = s === s.toUpperCase() && /[A-Z]/.test(s);
  const isAllLower = s === s.toLowerCase() && /[a-z]/.test(s);

  // Short legal acronyms to keep uppercase
  const preserveAcronyms = new Set([
    'LLC', 'L.L.C', 'L.L.C.', 'DMCC', 'PJSC', 'P.J.S.C', 'FZE', 'F.Z.E', 'FZCO', 
    'FZ-LLC', 'LTD', 'L.T.D', 'INC', 'CORP', 'PLC', 'UAE', 'USA', 'UK', 'DWC', 
    'REIT', 'LGT', 'DIFC', 'JLT', 'JVC'
  ]);

  s = s.split(' ').map(word => {
    const cleanWord = word.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (preserveAcronyms.has(cleanWord) || preserveAcronyms.has(word.toUpperCase())) {
      return word.toUpperCase();
    }
    if (word.includes('-')) {
      return word.split('-').map(part => {
        const cleanPart = part.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (preserveAcronyms.has(cleanPart)) return cleanPart;
        return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
      }).join('-');
    }

    if (isAllCaps || isAllLower) {
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
    return word;
  }).join(' ');

  return s;
}

export default function OwnerDirectory({ globalAgentId = '6', globalAgentName = 'Melanie Simsiman', agentsList = [] }) {
  // ─── 1. Main Big Bar Search (Omni Search Style) ──────────────────────────
  const [searchTerm, setSearchTerm] = useState('');

  // ─── 2. Filters Subtab Open/Close State ───────────────────────────────────
  const [showFiltersBox, setShowFiltersBox] = useState(false);

  // ─── Location & Property Filters (All default to 'Any') ──────────────────
  const [areaFilter, setAreaFilter] = useState('Any');
  const [buildingFilter, setBuildingFilter] = useState('Any');
  const [propertyTypeFilter, setPropertyTypeFilter] = useState('Any');
  const [bedroomsFilter, setBedroomsFilter] = useState('Any');
  const [sourceFileFilter, setSourceFileFilter] = useState('Any');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // ─── People & Assignment Filters (All default to 'Any') ──────────────────
  const [agentFilter, setAgentFilter] = useState('Any');           // 'Any' | 'Unassigned' | agent name
  const [phoneFilter, setPhoneFilter] = useState('Any');           // 'Any' | 'Yes' | 'No'
  const [classificationFilter, setClassificationFilter] = useState('Any'); // 'Any' | 'OWNER' | 'BUYER' | 'TENANT' | 'UNKNOWN'
  const [portfolioSizeFilter, setPortfolioSizeFilter] = useState('Any');   // 'Any' | 'Single Unit' | 'Multi-Unit (2+)' | 'Large Portfolio (5+)'

  // ─── Quick Toolbar & Unpopulated Toggles ─────────────────────────────────
  const [inCrmOnly, setInCrmOnly] = useState(false);
  const [showUnpopulated, setShowUnpopulated] = useState(false);

  // ─── Sort & View Mode ────────────────────────────────────────────────────
  const [sortBy, setSortBy] = useState('Most Properties');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grid'

  // ─── Data & Pagination State ─────────────────────────────────────────────
  const [owners, setOwners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;
  const [customPageInput, setCustomPageInput] = useState('');
  const customPageInputRef = useRef(null);
  const [totalCount, setTotalCount] = useState(1001832);
  const fetchIdRef = useRef(0);
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
  const isSearching = searchTerm.trim().length > 1;

  const handleCustomPageSubmit = () => {
    const pageNum = parseInt(customPageInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      setCustomPageInput('');
    }
  };

  // ─── Export Guardrails Enforcement (Anti-Theft) ──────────────────────────
  const activeUser = authService.getCurrentUser();
  const activeRole = activeUser?.role || 'admin';
  const canExportOwners = featureAccessService.canExport(activeRole, 'owners');
  const maxExportRows = featureAccessService.getMaxExportRows(activeRole, 'owners');

  const handleExportOwnersCsv = () => {
    if (!canExportOwners) return;
    if (!owners || owners.length === 0) {
      alert('No owner records available in the current view to export.');
      return;
    }

    const exportList = owners.slice(0, maxExportRows);
    const headers = ['Lead ID', 'Owner Name', 'Phone Number', 'Building', 'Area', 'Units Count', 'Valuation AED'];
    const rows = exportList.map(o => [
      `"${o.lead_id || o.id || ''}"`,
      `"${(o.name || 'Owner').replace(/"/g, '""')}"`,
      `"${o.phone || ''}"`,
      `"${(o.building || '').replace(/"/g, '""')}"`,
      `"${(o.area || '').replace(/"/g, '""')}"`,
      o.units || 1,
      o.total_valuation || o.price || ''
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ASQUARED_Owners_Export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ─── Modal / Action State ────────────────────────────────────────────────
  const [selectedOwner, setSelectedOwner] = useState(null);
  const [pushedIds, setPushedIds] = useState(new Set());
  const [syncingId, setSyncingId] = useState(null);

  // Available Areas
  const areasList = [
    'Downtown Dubai',
    'Dubai Marina',
    'Palm Jumeirah',
    'Business Bay',
    'Jumeirah Lakes Towers (JLT)',
    'Dubai Hills Estate',
    'Jumeirah Village Circle (JVC)',
    'Al Barsha',
    'Arabian Ranches',
    'Creek Harbour',
    'Meydan',
    'DIFC'
  ];

  // Available Agents
  const availableAgents = useMemo(() => {
    return agentsList && agentsList.length > 0 ? agentsList : [
      { id: '6', name: 'Melanie Simsiman', role: 'Admin' },
      { id: '7', name: 'Akarsh Arora', role: 'Agent' },
      { id: '186', name: 'NIDAF KHAN', role: 'Agent' },
      { id: '201', name: 'Humesh Gurung', role: 'Agent' }
    ];
  }, [agentsList]);

  // Preloaded buildings and sources list
  const allBuildings = useMemo(() => ownerFiltersMetadata?.buildings || [], []);
  const allSources = useMemo(() => ownerFiltersMetadata?.sources || [], []);

  // Active filters count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (areaFilter !== 'Any') count++;
    if (buildingFilter !== 'Any') count++;
    if (propertyTypeFilter !== 'Any') count++;
    if (bedroomsFilter !== 'Any') count++;
    if (sourceFileFilter !== 'Any') count++;
    if (dateFrom || dateTo) count++;
    if (agentFilter !== 'Any') count++;
    if (phoneFilter !== 'Any') count++;
    if (classificationFilter !== 'Any') count++;
    if (portfolioSizeFilter !== 'Any') count++;
    if (inCrmOnly) count++;
    if (showUnpopulated) count++;
    return count;
  }, [
    areaFilter, buildingFilter, propertyTypeFilter, bedroomsFilter, 
    sourceFileFilter, dateFrom, dateTo, 
    agentFilter, phoneFilter, classificationFilter, portfolioSizeFilter,
    inCrmOnly, showUnpopulated
  ]);

  const clearFilters = () => {
    setAreaFilter('Any');
    setBuildingFilter('Any');
    setPropertyTypeFilter('Any');
    setBedroomsFilter('Any');
    setSourceFileFilter('Any');
    setDateFrom('');
    setDateTo('');
    setAgentFilter('Any');
    setPhoneFilter('Any');
    setClassificationFilter('Any');
    setPortfolioSizeFilter('Any');
    setInCrmOnly(false);
    setShowUnpopulated(false);
    setCurrentPage(1);
  };

  // ─── Query Execution ─────────────────────────────────────────────────────
  const fetchOwners = async () => {
    const currentFetchId = ++fetchIdRef.current;
    setLoading(true);
    try {
      const offset = (currentPage - 1) * itemsPerPage;
      const isSearching = searchTerm.trim().length > 1;

      let url = `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_canonical_owners_v1?select=verified_canonical_id,full_name_clean,entity_type,primary_building_clean,primary_area_clean,phone_normalized,phone_raw,contact_timezone,nationality_clean,emirates_id_clean,total_verified_units,total_portfolio_valuation,ownership_type,merge_anchor,merge_proof,bitrix_id,assigned_agent,assigned_agent_id,bitrix_status,sample_owner_id,primary_property_type,bedrooms,source_file,registration_date&limit=${itemsPerPage}&offset=${offset}`;

      // 1. Search Query
      if (isSearching) {
        const queryTerm = searchTerm.trim();
        const parsed = parseIdQuery(queryTerm);

        if (/^vco-/i.test(queryTerm)) {
          const cleanQ = queryTerm.replace(/[,():]/g, ' ').replace(/\s+/g, ' ').trim();
          url += `&verified_canonical_id=ilike.*${encodeURIComponent(cleanQ)}*`;
        } else if (parsed) {
          if (parsed.intent === 'phone') {
            const pExact = queryTerm.startsWith('+')
              ? queryTerm
              : (parsed.digits.startsWith('05') && parsed.digits.length === 10
                ? `+971${parsed.digits.slice(1)}`
                : (parsed.digits.startsWith('5') && parsed.digits.length === 9
                  ? `+971${parsed.digits}`
                  : `+${parsed.digits}`));
            url += `&phone_normalized=eq.${encodeURIComponent(pExact)}`;
          } else if (parsed.intent === 'bitrix') {
            url += `&bitrix_id=eq.${encodeURIComponent(parsed.bitrixVariants?.[0] || queryTerm)}`;
          } else if (parsed.intent === 'eid' || (parsed.digits && parsed.digits.startsWith('784'))) {
            // EID Search: query indexed emirates_id_clean column
            const eidClauses = [
              `emirates_id_clean.ilike.*${encodeURIComponent(parsed.digits)}*`
            ];
            if (parsed.eidVariants && parsed.eidVariants.length > 0) {
              parsed.eidVariants.forEach(v => {
                const cleanV = String(v).replace(/[,():]/g, ' ').trim();
                if (cleanV) eidClauses.push(`emirates_id_clean.ilike.*${encodeURIComponent(cleanV)}*`);
              });
            }
            url += `&or=(${Array.from(new Set(eidClauses)).join(',')})`;
          } else {
            const cleanQ = queryTerm.replace(/[,():]/g, ' ').replace(/\s+/g, ' ').trim();
            const orClauses = [
              `verified_canonical_id.ilike.*${encodeURIComponent(cleanQ)}*`,
              `sample_owner_id.ilike.*${encodeURIComponent(cleanQ)}*`,
              `bitrix_id.eq.${encodeURIComponent(parsed.bitrixVariants?.[0] || cleanQ)}`
            ];
            if (parsed.digits && parsed.digits.length >= 7) {
              const pExact = queryTerm.startsWith('+')
                ? queryTerm
                : (parsed.digits.startsWith('05') && parsed.digits.length === 10
                  ? `+971${parsed.digits.slice(1)}`
                  : (parsed.digits.startsWith('5') && parsed.digits.length === 9
                    ? `+971${parsed.digits}`
                    : `+${parsed.digits}`));
              orClauses.push(`phone_normalized.eq.${encodeURIComponent(pExact)}`);
            }
            url += `&or=(${orClauses.join(',')})`;
          }
        } else {
          // General search: clean commas, colons, and parentheses that crash PostgREST or=(...)
          const cleanQ = queryTerm.replace(/[,():]/g, ' ').replace(/\s+/g, ' ').trim();
          const enc = encodeURIComponent(cleanQ);
          url += `&or=(full_name_clean.ilike.*${enc}*,primary_building_clean.ilike.*${enc}*,assigned_agent.ilike.*${enc}*,verified_canonical_id.ilike.*${enc}*)`;
        }
      }

      // 2. Area
      if (areaFilter !== 'Any') {
        const areaLower = areaFilter.toLowerCase();
        if (areaLower.includes('downtown')) {
          url += `&or=(primary_area_clean.ilike.*Downtown*,primary_area_clean.ilike.*Burj Khalifa*)`;
        } else if (areaLower.includes('marina')) {
          url += `&or=(primary_area_clean.ilike.*Dubai Marina*,primary_area_clean.ilike.*Marsa Dubai*)`;
        } else if (areaLower.includes('jlt') || areaLower.includes('jumeirah lake')) {
          url += `&primary_area_clean=ilike.*Jumeirah Lake*`;
        } else if (areaLower.includes('jvc') || areaLower.includes('jumeirah village')) {
          url += `&primary_area_clean=ilike.*Jumeirah Village Circle*`;
        } else if (areaLower.includes('creek')) {
          url += `&primary_area_clean=ilike.*Creek*`;
        } else {
          const areaParam = areaFilter.replace(/\s*\(JLT\)|\s*\(JVC\)/g, '').trim();
          url += `&primary_area_clean=ilike.*${encodeURIComponent(areaParam)}*`;
        }
      }

      // 3. Building
      if (buildingFilter !== 'Any') {
        url += `&primary_building_clean=ilike.*${encodeURIComponent(buildingFilter)}*`;
      }

      // 4. Property Subtype
      if (propertyTypeFilter !== 'Any') {
        url += `&primary_property_type=ilike.*${encodeURIComponent(propertyTypeFilter)}*`;
      }

      // 5. Bedrooms
      if (bedroomsFilter !== 'Any') {
        if (bedroomsFilter === '5') {
          url += '&bedrooms=gte.5';
        } else {
          url += `&bedrooms=eq.${encodeURIComponent(bedroomsFilter)}`;
        }
      }

      // 6. Source File (Data from)
      if (sourceFileFilter !== 'Any') {
        url += `&source_file=eq.${encodeURIComponent(sourceFileFilter)}`;
      }

      // 7. Date Range
      if (dateFrom) {
        url += `&registration_date=gte.${encodeURIComponent(dateFrom)}`;
      }
      if (dateTo) {
        url += `&registration_date=lte.${encodeURIComponent(dateTo)}`;
      }

      // 8. Ownership Classification
      if (classificationFilter !== 'Any') {
        url += `&ownership_type=eq.${encodeURIComponent(classificationFilter)}`;
      }

      // 9. Portfolio Size
      if (portfolioSizeFilter === 'Single Unit') {
        url += '&total_verified_units=eq.1';
      } else if (portfolioSizeFilter === 'Multi-Unit (2+)') {
        url += '&total_verified_units=gte.2';
      } else if (portfolioSizeFilter === 'Large Portfolio (5+)') {
        url += '&total_verified_units=gte.5';
      }

      // 10. Agent
      if (agentFilter !== 'Any') {
        if (agentFilter === 'Unassigned') {
          url += '&assigned_agent=is.null';
        } else {
          url += `&assigned_agent=eq.${encodeURIComponent(agentFilter)}`;
        }
      }

      // 10b. Bitrix CRM Filter (In CRM)
      if (inCrmOnly) {
        url += '&bitrix_id=not.is.null';
      }

      // 11. Populated Entries Enforcement & Phone Filter
      if (!showUnpopulated) {
        if (phoneFilter === 'No') {
          url += '&phone_normalized=is.null';
        } else {
          url += '&phone_normalized=not.is.null';
        }
      } else if (phoneFilter === 'Yes') {
        url += '&phone_normalized=not.is.null';
      } else if (phoneFilter === 'No') {
        url += '&phone_normalized=is.null';
      }

      // 12. Sort Order (Always active)
      if (sortBy === 'Name A–Z') {
        url += `&order=full_name_clean.asc`;
      } else if (sortBy === 'Name Z–A') {
        url += `&order=full_name_clean.desc`;
      } else if (sortBy === 'Price: High to Low') {
        url += `&order=total_portfolio_valuation.desc.nullslast`;
      } else if (sortBy === 'Price: Low to High') {
        url += `&order=total_portfolio_valuation.asc.nullslast`;
      } else if (sortBy === 'Most Properties') {
        url += `&order=total_verified_units.desc.nullslast`;
      } else if (sortBy === 'Lead ID (Newest)') {
        url += `&order=verified_canonical_id.desc`;
      } else if (sortBy === 'Lead ID (Oldest)') {
        url += `&order=verified_canonical_id.asc`;
      } else {
        url += `&order=total_verified_units.desc.nullslast`;
      }
      
      const response = await axios.get(url, { 
        headers: { 
          apikey: SUPABASE_API_KEY, 
          Authorization: `Bearer ${SUPABASE_API_KEY}`,
          Prefer: 'count=planned'
        } 
      });

      // Discard stale out-of-order response if another request has been initiated
      if (currentFetchId !== fetchIdRef.current) {
        return;
      }

      // Parse live count from Content-Range, preferring exact count on short final pages
      const contentRange = response.headers['content-range'] || response.headers['Content-Range'];
      if (Array.isArray(response.data) && response.data.length === 0 && currentPage === 1) {
        setTotalCount(0);
      } else if (Array.isArray(response.data) && response.data.length < itemsPerPage) {
        setTotalCount(offset + response.data.length);
      } else if (contentRange) {
        const parts = String(contentRange).split('/');
        if (parts.length > 1) {
          const parsedCount = parseInt(parts[1], 10);
          if (!isNaN(parsedCount)) {
            setTotalCount(parsedCount);
          } else if (Array.isArray(response.data)) {
            setTotalCount(response.data.length);
          }
        }
      } else if (Array.isArray(response.data)) {
        setTotalCount(response.data.length);
      }
      
      if (Array.isArray(response.data)) {
        const mapped = response.data.map(row => {
          const rawBldg = row.primary_building_clean || row.primary_building || row.building_name;
          const rawArea = row.primary_area_clean || row.primary_area;
          const rawName = row.full_name_clean || row.full_name;
          const rawUnits = row.total_verified_units ?? row.total_units ?? 1;
          const canonicalId = row.verified_canonical_id || row.canonical_owner_id;
          const anchor = row.merge_anchor || row.match_criteria || 'SINGLE_RECORD';

          let cleanUnit = row.unit_number ? String(row.unit_number).replace(/^unit\s*[:#-]?\s*/i, '').replace(/[\s\-_/]+$/, '').trim() : null;
          if (!cleanUnit && rawBldg) {
            const match = String(rawBldg).match(/\b(?:Unit|Flat|Apt|Villa|Suite|#)\s*([A-Za-z0-9_-]+)/i);
            if (match) cleanUnit = match[1];
          }
          let cleanBuilding = rawBldg ? String(rawBldg).trim() : 'Dubai';
          if (cleanBuilding === '1' || cleanBuilding.toLowerCase() === 'null') {
            cleanBuilding = rawArea || 'Dubai';
          }
          if (/^[A-Z]{2,}\d+[A-Z0-9_-]+$/i.test(cleanBuilding)) {
            cleanBuilding = `Plot Demarcation: ${cleanBuilding}`;
          } else if (/^\d{1,4}$/.test(cleanBuilding)) {
            cleanBuilding = `${rawArea ? `${rawArea} · ` : ''}Villa / Plot ${cleanBuilding}`;
          } else if (['dubai', 'uae'].includes(cleanBuilding.toLowerCase()) && rawArea && rawArea.toLowerCase() !== 'dubai') {
            cleanBuilding = rawArea;
          }

          let cleanName = formatOwnerName(rawName, cleanBuilding, null);

          let cleanPhoneDisplay = 'N/A';
          if (row.phone_normalized) {
            let p = String(row.phone_normalized).trim();
            if (p.startsWith('+00')) p = '+' + p.slice(3);
            cleanPhoneDisplay = p;
          } else if (row.phone_raw) {
            cleanPhoneDisplay = String(row.phone_raw).trim();
          }

          return {
            id: canonicalId,
            canonical_owner_id: canonicalId,
            sample_owner_id: row.sample_owner_id,
            owner_id: row.sample_owner_id || canonicalId,
            lead_id: canonicalId,
            name: cleanName,
            raw_full_name: rawName,
            building: cleanBuilding,
            area: rawArea ? String(rawArea).trim() : 'Dubai',
            phone: cleanPhoneDisplay,
            phone_normalized: cleanPhoneDisplay !== 'N/A' ? cleanPhoneDisplay : null,
            email: 'N/A',
            units: rawUnits,
            total_units: rawUnits,
            unit_number: cleanUnit || null,
            property_type: rawUnits > 1 ? `${rawUnits} Properties Portfolio` : (row.primary_property_type || 'Individual Asset'),
            primary_property_type: row.primary_property_type || null,
            bedrooms: row.bedrooms !== null && row.bedrooms !== undefined ? row.bedrooms : null,
            source_file: row.source_file || null,
            vendor_source_file: row.source_file || null,
            registration_date: row.registration_date || null,
            property_category: 'Residential',
            nationality: row.nationality_clean || row.nationality || null,
            emirates_id: row.emirates_id_clean || row.emirates_id || null,
            passport_expiry: null,
            verified_purchase_price: row.total_portfolio_valuation || null,
            total_portfolio_valuation: row.total_portfolio_valuation || 0,
            ownership_type: row.ownership_type || 'OWNER',
            entity_type: row.entity_type || 'INDIVIDUAL',
            contact_timezone: row.contact_timezone || 'Asia/Dubai',
            match_criteria: anchor,
            match_confidence: anchor === 'EMIRATES_ID' ? 'HIGH' : (anchor === 'UNIQUE_MOBILE' ? 'MEDIUM' : 'STANDARD'),
            source: row.source_file ? row.source_file.replace('.xlsx', '') : 'Verified',
            bitrix_id: row.bitrix_id ? String(row.bitrix_id) : null,
            bitrix_status: row.bitrix_status || null,
            assigned_agent: row.assigned_agent || null,
            assigned_agent_id: row.assigned_agent_id || null,
            portfolioValue: formatValuationShort(row.total_portfolio_valuation) || (rawUnits > 1 ? `${rawUnits} Units Portfolio` : 'Standard'),
            lastContact: row.bitrix_id ? 'In CRM' : 'Never'
          };
        });
        setOwners(mapped);
      } else {
        setOwners([]);
      }
    } catch (error) {
      console.error("Supabase fetch failed", error);
      setOwners([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      fetchOwners();
    }, 280);
    return () => clearTimeout(timeoutId);
  }, [
    currentPage, searchTerm, areaFilter, buildingFilter, propertyTypeFilter,
    bedroomsFilter, sourceFileFilter, dateFrom, dateTo,
    agentFilter, phoneFilter, classificationFilter, portfolioSizeFilter, sortBy,
    inCrmOnly, showUnpopulated
  ]);

  // ─── Bitrix24 Integration Actions ────────────────────────────────────────
  const pushToBitrix = async (lead, agentIdOverride, agentNameOverride) => {
    setSyncingId(lead.id);
    try {
      const targetAgentId = agentIdOverride || lead.assigned_agent_id || globalAgentId || '6';
      const targetAgent = availableAgents.find(a => String(a.id) === String(targetAgentId));
      const targetAgentName = agentNameOverride || lead.assigned_agent || (targetAgent ? targetAgent.name : globalAgentName);

      const w_url = 'https://crm.asquared.ae/rest/6/se51vx22azw2dq1s/crm.lead.add.json';
      const bRes = await axios.post(w_url, {
        fields: { 
          TITLE: `[${lead.lead_id}] ${lead.name} - ${lead.building} (${lead.units || 1} Units)`, 
          NAME: lead.name, 
          PHONE: lead.phone && lead.phone !== 'N/A' ? [{ VALUE: lead.phone, VALUE_TYPE: "WORK" }] : [], 
          ASSIGNED_BY_ID: targetAgentId,
          COMMENTS: `Owner ID: ${lead.lead_id}\nBuilding: ${lead.building}\nTotal Units: ${lead.units || 1}\nPortfolio Value: ${lead.portfolioValue || 'Standard'}\nAssigned Agent: ${targetAgentName}\nPushed via A-Squared Data Portal` 
        }
      });
      const newBitrixId = bRes.data?.result;

      if (newBitrixId) {
        const canonicalId = lead.canonical_owner_id || lead.id;
        const crmPatch = {
          bitrix_id: String(newBitrixId),
          assigned_agent: targetAgentName,
          assigned_agent_id: String(targetAgentId)
        };
        const sbHeaders = {
          apikey: SUPABASE_API_KEY,
          Authorization: `Bearer ${SUPABASE_API_KEY}`,
          'Content-Type': 'application/json'
        };

        await Promise.all([
          axios.patch(
            `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_canonical_owners_v1?verified_canonical_id=eq.${encodeURIComponent(canonicalId)}`,
            crmPatch,
            { headers: sbHeaders }
          ),
          axios.patch(
            `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_owners_data_v1?canonical_owner_id=eq.${encodeURIComponent(canonicalId)}`,
            crmPatch,
            { headers: sbHeaders }
          )
        ]);

        setOwners(prev => prev.map(o => o.id === lead.id ? {
          ...o,
          bitrix_id: String(newBitrixId),
          assigned_agent: targetAgentName,
          assigned_agent_id: String(targetAgentId)
        } : o));
        setSelectedOwner(prev => prev && prev.id === lead.id ? {
          ...prev,
          bitrix_id: String(newBitrixId),
          assigned_agent: targetAgentName,
          assigned_agent_id: String(targetAgentId)
        } : prev);

        setPushedIds(prev => new Set([...prev, lead.id]));
        return newBitrixId;
      }
    } catch(err) {
      console.error("Push failed", err);
      alert("Failed to sync to CRM: " + (err.message || 'Network error'));
    } finally {
      setSyncingId(null);
    }
  };

  const handleAssignAgent = async (e, lead, selectedAgent) => {
    if (e) e.stopPropagation();
    try {
      const canonicalId = lead.canonical_owner_id || lead.id;
      const agentPatch = {
        assigned_agent: selectedAgent.name,
        assigned_agent_id: String(selectedAgent.id)
      };
      const sbHeaders = {
        apikey: SUPABASE_API_KEY,
        Authorization: `Bearer ${SUPABASE_API_KEY}`,
        'Content-Type': 'application/json'
      };

      await Promise.all([
        axios.patch(
          `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_canonical_owners_v1?verified_canonical_id=eq.${encodeURIComponent(canonicalId)}`,
          agentPatch,
          { headers: sbHeaders }
        ),
        axios.patch(
          `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_owners_data_v1?canonical_owner_id=eq.${encodeURIComponent(canonicalId)}`,
          agentPatch,
          { headers: sbHeaders }
        )
      ]);

      if (lead.bitrix_id) {
        await axios.post('https://crm.asquared.ae/rest/6/se51vx22azw2dq1s/crm.lead.update.json', {
          id: lead.bitrix_id,
          fields: { ASSIGNED_BY_ID: selectedAgent.id }
        });
      }

      setOwners(prev => prev.map(o => o.id === lead.id ? {
        ...o,
        assigned_agent: selectedAgent.name,
        assigned_agent_id: String(selectedAgent.id)
      } : o));
    } catch (err) {
      console.error("Agent assignment sync failed", err);
    }
  };

  // If an owner is selected, open the Owner 360 Profile as a dedicated full page
  if (selectedOwner) {
    return (
      <Owner360Detail 
        owner={selectedOwner} 
        onBack={() => setSelectedOwner(null)}
        onPushToBitrix={() => pushToBitrix(selectedOwner)}
        isPushed={!!selectedOwner.bitrix_id || pushedIds.has(selectedOwner.id)}
        globalAgentName={globalAgentName}
      />
    );
  }

  return (
    <div className="w-full flex flex-col h-full animate-fade-in relative text-white/80 overflow-y-auto custom-scrollbar pr-1">
      {/* Page Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="ds-page-title">
            Owners Data
          </h1>
        </div>
      </div>

      {/* ─── Main Search & Filtration Toolbar ──────────────────────────────── */}
      <div className="ds-card p-3 sm:p-4 mb-4 select-none">
        
        {/* Top Controls Structure */}
        <div className="flex flex-col gap-3">
          
          {/* Row 1: Search Bar + View Mode Toggle + Export CSV Button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* 1. Main Search Bar (Omni Search Style) */}
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-blue-400" />
              <input
                type="text"
                placeholder="Search by owner name, phone number, building, unit, or Lead ID..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-[#06111e]/55 hover:bg-[#06111e]/75 focus:bg-[#06111e]/85 backdrop-blur-md border border-white/15 focus:border-[#b7a990] rounded-2xl pl-12 pr-10 py-3 text-xs sm:text-sm font-medium text-white placeholder-slate-400 focus:outline-none transition-all shadow-inner focus:ring-2 focus:ring-[#b7a990]/25"
              />
              {searchTerm && (
                <button 
                  onClick={() => setSearchTerm('')} 
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                  title="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* View Mode Toggle & Export CSV Cluster */}
            <div className="flex items-center gap-2.5 self-end sm:self-auto shrink-0">
              {/* View Mode Toggle: [ List | Grid ] */}
              <div className="flex items-center bg-white/[0.05] border border-white/10 rounded-xl p-0.5 shadow-inner backdrop-blur-md">
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 rounded-lg transition-all ${
                    viewMode === 'list' 
                      ? 'bg-blue-600 text-white shadow-sm' 
                      : 'text-white/40 hover:text-white'
                  }`}
                  title="List (Table) View"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2 rounded-lg transition-all ${
                    viewMode === 'grid' 
                      ? 'bg-blue-600 text-white shadow-sm' 
                      : 'text-white/40 hover:text-white'
                  }`}
                  title="Grid (Cards) View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>

              {/* Export CSV Button (Guarded by SuperAdmin Export Permissions) */}
              {canExportOwners && (
                <button
                  type="button"
                  onClick={handleExportOwnersCsv}
                  disabled={loading || owners.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-semibold border transition-all cursor-pointer shadow-sm bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border-white/10 disabled:opacity-40"
                  title={`Export current owners to CSV (Max ${maxExportRows} rows)`}
                >
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Filtration & Sorting Cluster */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-white/10">
            {/* Left: Quick Filters & Deep Filters */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* In CRM Filter Toggle */}
              <button
                type="button"
                onClick={() => {
                  setInCrmOnly(prev => !prev);
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer shadow-sm ${
                  inCrmOnly
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45 shadow-emerald-950/40 ring-1 ring-emerald-500/35'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border-white/10'
                }`}
                title="Show only owners already synced in Bitrix24 CRM"
              >
                <UserCheck className={`w-3.5 h-3.5 ${inCrmOnly ? 'text-emerald-300' : 'text-emerald-400'}`} />
                <span>In CRM</span>
              </button>

              {/* Multi-Property Toggle */}
              <button
                type="button"
                onClick={() => {
                  setPortfolioSizeFilter(prev => prev === 'Multi-Unit (2+)' ? 'Any' : 'Multi-Unit (2+)');
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer shadow-sm ${
                  portfolioSizeFilter === 'Multi-Unit (2+)'
                    ? 'bg-blue-500/25 text-blue-300 border-blue-500/50 shadow-blue-950/40 ring-1 ring-blue-500/40'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border-white/10'
                }`}
                title="Filter owners with 2 or more properties"
              >
                <Building2 className="w-3.5 h-3.5 text-blue-400" />
                <span>Multi-Property</span>
              </button>

              {/* Filters Button */}
              <button
                onClick={() => setShowFiltersBox(prev => !prev)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer shadow-md ${
                  showFiltersBox || activeFiltersCount > 0
                    ? 'bg-blue-600/30 text-blue-300 border-blue-500/60 shadow-blue-900/30 ring-1 ring-blue-500/40'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] text-white/90 border-white/10'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 text-blue-400" />
                <span className="font-bold tracking-wide">Filters</span>
                {activeFiltersCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500 text-white shadow-sm">
                    {activeFiltersCount}
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showFiltersBox ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Right: Sort Dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 hidden sm:inline">Sort</span>
              <div className="relative">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-[#06111e]/60 hover:bg-[#06111e]/80 border border-white/15 focus:border-[#b7a990] rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-white outline-none cursor-pointer transition-all appearance-none backdrop-blur-md"
                >
                  <option value="Most Properties" className="bg-[#0c1829] text-white">Most Properties (Portfolio)</option>
                  <option value="Name A–Z" className="bg-[#0c1829] text-white">Name A–Z</option>
                  <option value="Name Z–A" className="bg-[#0c1829] text-white">Name Z–A</option>
                  <option value="Price: High to Low" className="bg-[#0c1829] text-white">Price: High to Low</option>
                  <option value="Price: Low to High" className="bg-[#0c1829] text-white">Price: Low to High</option>
                  <option value="Lead ID (Newest)" className="bg-[#0c1829] text-white">Lead ID (Newest)</option>
                  <option value="Lead ID (Oldest)" className="bg-[#0c1829] text-white">Lead ID (Oldest)</option>
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* ─── Active Filter Pills (Clickable dismissal) ────────────────────── */}
        {activeFiltersCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-3 mt-3 border-t border-white/10 text-xs animate-fade-in">
            <span className="text-white/40 font-bold text-[11px] uppercase tracking-wider">Active:</span>
            
            {areaFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Area: {areaFilter}
                <button onClick={() => { setAreaFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {buildingFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Building: {buildingFilter}
                <button onClick={() => { setBuildingFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {propertyTypeFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Type: {propertyTypeFilter}
                <button onClick={() => { setPropertyTypeFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {bedroomsFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Bedrooms: {bedroomsFilter === '0' ? 'Studio' : bedroomsFilter === '5' ? '5+ Beds' : `${bedroomsFilter} Beds`}
                <button onClick={() => { setBedroomsFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {sourceFileFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Source: {sourceFileFilter}
                <button onClick={() => { setSourceFileFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {(dateFrom || dateTo) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Date: {dateFrom || 'Start'} → {dateTo || 'End'}
                <button onClick={() => { setDateFrom(''); setDateTo(''); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {agentFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Agent: {agentFilter}
                <button onClick={() => { setAgentFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}


            {phoneFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Phone: {phoneFilter}
                <button onClick={() => { setPhoneFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {classificationFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Classification: {classificationFilter}
                <button onClick={() => { setClassificationFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {portfolioSizeFilter !== 'Any' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#122238] border border-[#b7a990]/30 text-[#e2e0cc] font-medium text-xs shadow-sm">
                Portfolio: {portfolioSizeFilter}
                <button onClick={() => { setPortfolioSizeFilter('Any'); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {inCrmOnly && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-medium text-xs shadow-sm">
                CRM: In CRM
                <button onClick={() => { setInCrmOnly(false); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            {showUnpopulated && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 font-medium text-xs shadow-sm">
                Show Unpopulated: On
                <button onClick={() => { setShowUnpopulated(false); setCurrentPage(1); }} className="hover:text-white cursor-pointer"><X className="w-3 h-3" /></button>
              </span>
            )}

            <button
              onClick={clearFilters}
              className="text-white/40 hover:text-red-300 underline font-semibold ml-1 cursor-pointer transition-colors"
            >
              Reset all
            </button>
          </div>
        )}

        {/* ─── Simple & Minimalist Filters Subtab (Matches User's Mockup) ───── */}
        {showFiltersBox && (
          <div className="mt-4 ds-card shadow-2xl animate-fade-in flex flex-col max-h-[75vh] overflow-hidden">
            
            {/* Scrollable Form Body */}
            <div className="overflow-y-auto custom-scrollbar p-5 sm:p-6 space-y-5 flex-1">
              {/* Section 1: Location & property */}
              <div>
                <h3 className="text-base font-bold text-white tracking-tight mb-3">
                  Location &amp; property
                </h3>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
                
                {/* Area */}
                <SearchableCombobox
                  label="Area"
                  value={areaFilter}
                  onChange={(val) => { setAreaFilter(val); setCurrentPage(1); }}
                  options={areasList}
                  placeholder="Search area (e.g. Downtown, Marina)..."
                  allLabel="Any"
                />

                {/* Building */}
                <SearchableCombobox
                  label="Building"
                  value={buildingFilter}
                  onChange={(val) => { setBuildingFilter(val); setCurrentPage(1); }}
                  options={allBuildings}
                  placeholder="Search building (e.g. Burj Khalifa, Marina Gate)..."
                  allLabel="Any"
                />

                {/* Type */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Type
                  </label>
                  <div className="relative">
                    <select
                      value={propertyTypeFilter}
                      onChange={(e) => { setPropertyTypeFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      {PROPERTY_SUBTYPES.map(t => (
                        <option key={t} value={t} className="bg-slate-900 text-white">{t}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Bedrooms */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Bedrooms
                  </label>
                  <div className="relative">
                    <select
                      value={bedroomsFilter}
                      onChange={(e) => { setBedroomsFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full h-10 bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any</option>
                      <option value="0" className="bg-slate-900 text-white">0 (Studio)</option>
                      <option value="1" className="bg-slate-900 text-white">1 Bedroom</option>
                      <option value="2" className="bg-slate-900 text-white">2 Bedrooms</option>
                      <option value="3" className="bg-slate-900 text-white">3 Bedrooms</option>
                      <option value="4" className="bg-slate-900 text-white">4 Bedrooms</option>
                      <option value="5" className="bg-slate-900 text-white">5+ Bedrooms</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Source File */}
                <SearchableCombobox
                  label="Source File"
                  value={sourceFileFilter}
                  onChange={(val) => { setSourceFileFilter(val); setCurrentPage(1); }}
                  options={allSources}
                  placeholder="Search source (e.g. jvc.xlsx)..."
                  allLabel="Any"
                />

                {/* Date Range */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Date Range
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }}
                      className="w-full h-10 bg-[#0b162c] border border-white/15 focus:border-blue-500 rounded-xl px-3 text-xs font-medium text-white outline-none"
                    />
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }}
                      className="w-full h-10 bg-[#0b162c] border border-white/15 focus:border-blue-500 rounded-xl px-3 text-xs font-medium text-white outline-none"
                    />
                  </div>
                </div>

              </div>
            </div>

            {/* Section 2: People & assignment */}
            <div className="pt-4 border-t border-white/10">
              <h3 className="text-base font-bold text-white tracking-tight mb-3">
                People &amp; assignment
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
                
                {/* Agent */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Agent
                  </label>
                  <div className="relative">
                    <select
                      value={agentFilter}
                      onChange={(e) => { setAgentFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any</option>
                      <option value="Unassigned" className="bg-slate-900 text-white">Unassigned</option>
                      {availableAgents.map(ag => (
                        <option key={ag.id} value={ag.name} className="bg-slate-900 text-white">{ag.name}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Phone */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Phone
                  </label>
                  <div className="relative">
                    <select
                      value={phoneFilter}
                      onChange={(e) => { setPhoneFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any</option>
                      <option value="Yes" className="bg-slate-900 text-white">Yes</option>
                      <option value="No" className="bg-slate-900 text-white">No</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Deed Party Role */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Deed Party Role
                  </label>
                  <div className="relative">
                    <select
                      value={classificationFilter}
                      onChange={(e) => { setClassificationFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any</option>
                      <option value="OWNER" className="bg-slate-900 text-white">Confirmed Owner</option>
                      <option value="BUYER" className="bg-slate-900 text-white">Buyer</option>
                      <option value="TENANT" className="bg-slate-900 text-white">Tenant</option>
                      <option value="UNKNOWN" className="bg-slate-900 text-white">Unknown Classification</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Portfolio Size */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Portfolio Size
                  </label>
                  <div className="relative">
                    <select
                      value={portfolioSizeFilter}
                      onChange={(e) => { setPortfolioSizeFilter(e.target.value); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any Size</option>
                      <option value="Single Unit" className="bg-slate-900 text-white">Single Unit (1 Property)</option>
                      <option value="Multi-Unit (2+)" className="bg-slate-900 text-white">Multi-Unit (2+ Properties)</option>
                      <option value="Large Portfolio (5+)" className="bg-slate-900 text-white">VIP Portfolio (5+ Properties)</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* CRM Status */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    CRM Status
                  </label>
                  <div className="relative">
                    <select
                      value={inCrmOnly ? 'In CRM' : 'Any'}
                      onChange={(e) => { setInCrmOnly(e.target.value === 'In CRM'); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Any" className="bg-slate-900 text-white">Any</option>
                      <option value="In CRM" className="bg-slate-900 text-white">In CRM Only (Bitrix24 Synced)</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

                {/* Show Unpopulated */}
                <div>
                  <label className="text-xs font-semibold text-white/70 block mb-1.5">
                    Show Unpopulated
                  </label>
                  <div className="relative">
                    <select
                      value={showUnpopulated ? 'Show' : 'Hide'}
                      onChange={(e) => { setShowUnpopulated(e.target.value === 'Show'); setCurrentPage(1); }}
                      className="w-full bg-[#0b162c] hover:bg-[#0f1d3a] border border-white/15 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white outline-none cursor-pointer transition-all appearance-none"
                    >
                      <option value="Hide" className="bg-slate-900 text-white">Hide Unpopulated (Populated Only)</option>
                      <option value="Show" className="bg-slate-900 text-white">Show Unpopulated (All Records)</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
                  </div>
                </div>

              </div>
            </div>
          </div>

          {/* Sticky Footer Buttons (Exact match to Image 1) */}
          <div className="p-4 sm:px-7 border-t border-white/10 bg-[#071322]/85 backdrop-blur-md flex items-center justify-between z-10 shrink-0 shadow-2xl">
            <button
              onClick={clearFilters}
              className="px-4 py-2.5 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold transition-all cursor-pointer shadow-sm"
            >
              Clear filters
            </button>

            <button
              onClick={() => setShowFiltersBox(false)}
              className="px-6 py-2.5 rounded-xl bg-[#0b2447] hover:bg-[#0e3061] text-white border border-blue-500/40 text-xs font-bold transition-all shadow-lg shadow-black/40 cursor-pointer"
            >
              Show results
            </button>
          </div>

          </div>
        )}

      </div>

      {/* ─── Main Content Area: List Table View or Grid View ───────────────── */}
      {viewMode === 'list' ? (
        <div className="flex-1 min-h-0 bg-[#0c1829]/50 backdrop-blur-xl border border-white/15 rounded-2xl shadow-xl shadow-black/40 relative flex flex-col overflow-hidden">
          <div className="overflow-auto flex-1 min-h-0 custom-scrollbar">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead className="bg-[#071322]/80 border-b border-white/10 text-xs uppercase tracking-wider text-[#b7a990] sticky top-0 z-20 shadow-md shadow-black/40 backdrop-blur-xl">
                <tr>
                  <th className="w-[28%] px-6 py-3 font-semibold text-left bg-[#071322]/80 backdrop-blur-xl align-middle">Owner &amp; Portfolio</th>
                  <th className="w-[18%] px-6 py-3 font-semibold text-left bg-[#071322]/80 backdrop-blur-xl align-middle">Phone</th>
                  <th className="w-[22%] px-6 py-3 font-semibold text-left bg-[#071322]/80 backdrop-blur-xl align-middle">Primary Asset &amp; Valuation</th>
                  <th className="w-[13%] px-6 py-3 font-semibold text-left bg-[#071322]/80 backdrop-blur-xl align-middle">Assigned Agent</th>
                  <th className="w-[11%] px-6 py-3 font-semibold text-left bg-[#071322]/80 backdrop-blur-xl align-middle">CRM Lead &amp; Status</th>
                  <th className="w-[8%] px-6 py-3 font-semibold text-right bg-[#071322]/80 backdrop-blur-xl align-middle">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b2b3d]">
                {loading ? (
                  <tr><td colSpan="6" className="text-center py-16 text-slate-400">Loading owner records...</td></tr>
                ) : owners.length === 0 ? (
                  <tr><td colSpan="6" className="text-center py-16 text-slate-400">No owners found matching filters.</td></tr>
                ) : owners.map((owner) => {
                  const isSynced = !!owner.bitrix_id || pushedIds.has(owner.id);
                  const isSyncing = syncingId === owner.id;

                  return (
                    <tr 
                      key={owner.id} 
                      className="hover:bg-[#102035] transition-colors group cursor-pointer border-b border-[#1b2b3d]/60 last:border-b-0" 
                      onClick={() => setSelectedOwner(owner)}
                    >
                      {/* 1. Owner & Portfolio */}
                      <td className="px-6 py-3.5 font-medium text-white align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-300 font-bold text-xs shrink-0 shadow-sm">
                            {owner.name ? (String(owner.name).match(/[a-zA-Z0-9]/) || ['O'])[0].toUpperCase() : 'O'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-white/95 group-hover:text-blue-400 transition-colors truncate text-[13.5px] leading-snug">
                              {owner.name}
                            </div>
                            <div className="text-[11px] font-sans tabular-nums text-slate-400 mt-0.5">
                              {owner.units > 1 ? (
                                <span className="text-slate-300 font-medium">{owner.units.toLocaleString()} Assets Portfolio</span>
                              ) : (
                                <span className="text-slate-500">Individual Unit Owner</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. Phone */}
                      <td className="px-6 py-3.5 align-middle">
                        <div className="flex items-center gap-1.5 text-white/90 text-xs">
                          <Phone className="w-3.5 h-3.5 text-white/40 shrink-0" />
                          <span className="font-sans tabular-nums tracking-tight text-[12.5px]">{owner.phone}</span>
                          {owner.phone && owner.phone !== 'N/A' && !owner.phone.startsWith('+9714') && !owner.phone.startsWith('04') && (
                            <a
                              href={`https://wa.me/${String(owner.phone).replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="Chat on WhatsApp"
                              className="text-emerald-400 hover:text-emerald-300 ml-1 p-0.5 rounded hover:bg-emerald-500/15 inline-flex items-center"
                            >
                              <MessageSquare className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* 3. Primary Asset & Valuation */}
                      <td className="px-6 py-3.5 align-middle">
                        <div className="flex flex-col justify-center space-y-0.5 text-xs">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const targetB = owner.building && owner.building !== 'Dubai' ? owner.building : (owner.area || 'Dubai');
                              window.location.hash = `#buildings?tower=${encodeURIComponent(targetB)}`;
                            }}
                            className="font-medium text-white/95 hover:text-blue-400 flex items-center gap-1.5 transition-colors group/bldg cursor-pointer text-left text-[13px]"
                            title={`View ${owner.building} in Building 360`}
                          >
                            <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            <span className="truncate max-w-[190px] font-medium">{owner.building}</span>
                            <ExternalLink className="w-2.5 h-2.5 text-white/30 group-hover/bldg:text-blue-400 transition-colors shrink-0" />
                          </button>
                          <div className="flex items-center gap-1.5 text-slate-400 text-[11px] truncate">
                            <MapPin className="w-3 h-3 text-white/30 shrink-0" />
                            <span className="truncate">{owner.area || 'Dubai'}</span>
                            {owner.total_portfolio_valuation > 0 && (
                              <>
                                <span className="text-white/20">•</span>
                                <span className="font-sans tabular-nums text-slate-200 font-semibold">
                                  {formatValuationShort(owner.total_portfolio_valuation)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 4. Assigned Agent */}
                      <td className="px-6 py-3.5 align-middle">
                        {owner.assigned_agent ? (
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-300 font-bold text-[10px] shrink-0">
                              {owner.assigned_agent.charAt(0)}
                            </div>
                            <span className="text-xs font-semibold text-white/90 truncate max-w-[140px]">
                              {owner.assigned_agent}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-white/40">
                            Unassigned
                          </span>
                        )}
                      </td>

                      {/* 5. Bitrix ID / Status */}
                      <td className="px-6 py-3.5 align-middle">
                        {owner.bitrix_status ? (
                          <div className="flex flex-col justify-center gap-0.5">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold w-fit">
                              {BITRIX_STATUSES.find(s => s.id === owner.bitrix_status)?.name || owner.bitrix_status}
                            </span>
                            {owner.bitrix_id && (
                              <a
                                href={`https://crm.asquared.ae/crm/lead/details/${owner.bitrix_id}/`}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-[10px] text-white/40 hover:text-white/70 font-sans tabular-nums inline-flex items-center gap-1"
                              >
                                <span>Lead #{owner.bitrix_id}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        ) : owner.bitrix_id ? (
                          <a
                            href={`https://crm.asquared.ae/crm/lead/details/${owner.bitrix_id}/`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/25 transition-all w-fit"
                          >
                            <span>Lead #{owner.bitrix_id}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-white/30 text-sm font-semibold">—</span>
                        )}
                      </td>

                      {/* 6. Classification */}
                      <td className="px-6 py-3.5 text-right align-middle">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          owner.ownership_type === 'OWNER'
                            ? 'bg-blue-500/15 border border-blue-500/30 text-blue-300'
                            : owner.ownership_type === 'BUYER'
                            ? 'bg-purple-500/15 border border-purple-500/30 text-purple-300'
                            : owner.ownership_type === 'TENANT'
                            ? 'bg-amber-500/15 border border-amber-500/30 text-amber-300'
                            : 'bg-slate-500/15 border border-slate-500/30 text-slate-300'
                        }`}>
                          {owner.ownership_type || 'OWNER'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          
          {/* Pagination Footer */}
          <div className="p-4 border-t border-white/10 bg-[#071322]/80 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-slate-400">
            <span>
              {isSearching ? (
                `Found ${owners.length} matching owner record${owners.length === 1 ? '' : 's'}`
              ) : owners.length === 0 ? (
                'Showing 0 owner records'
              ) : (
                `Showing ${((currentPage - 1) * itemsPerPage) + 1} to ${((currentPage - 1) * itemsPerPage) + owners.length} of ${totalCount.toLocaleString()} ${showUnpopulated ? 'owner records (all)' : 'owner records'} (Page ${currentPage.toLocaleString()} of ${totalPages.toLocaleString()})`
              )}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))} 
                disabled={currentPage === 1} 
                className="h-8 px-3 bg-white/5 border border-white/10 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center justify-center cursor-pointer"
              >
                Previous
              </button>
              
              {/* Dynamic Numbered Pages: 1, 2, 3 ... 5000 */}
              {(() => {
                const getPages = (cur, tot) => {
                  if (tot <= 7) return Array.from({ length: tot }, (_, i) => i + 1);
                  if (cur <= 4) return [1, 2, 3, 4, 5, '...', tot];
                  if (cur >= tot - 3) return [1, '...', tot - 4, tot - 3, tot - 2, tot - 1, tot];
                  return [1, '...', cur - 1, cur, cur + 1, '...', tot];
                };

                return getPages(currentPage, totalPages).map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`dots-${idx}`} className="h-8 min-w-[24px] text-slate-500 font-sans tabular-nums text-xs select-none inline-flex items-center justify-center">
                        ...
                      </span>
                    );
                  }
                  const isCurrent = currentPage === p;
                  return (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p)}
                      className={`min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-sans tabular-nums font-medium transition-all inline-flex items-center justify-center cursor-pointer ${
                        isCurrent
                          ? 'bg-blue-600 text-white shadow-sm font-bold ring-1 ring-blue-400/50'
                          : 'bg-[#06111e] border border-[#1a2c42] text-slate-300 hover:text-white hover:border-blue-500/40 hover:bg-[#102035]'
                      }`}
                    >
                      {p.toLocaleString()}
                    </button>
                  );
                });
              })()}

              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} 
                disabled={currentPage >= totalPages} 
                className="h-8 px-3 bg-[#06111e] border border-[#1a2c42] rounded-lg text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center justify-center cursor-pointer"
              >
                Next
              </button>

              {/* Custom Page Input Box */}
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
                  className="h-8 w-16 px-2 bg-[#06111e] border border-[#1a2c42] focus:border-blue-500 rounded-lg text-white text-xs text-center font-sans tabular-nums outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  onClick={handleCustomPageSubmit}
                  disabled={!customPageInput || isNaN(parseInt(customPageInput, 10))}
                  className="h-8 px-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm inline-flex items-center justify-center cursor-pointer"
                >
                  Go
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ─── Grid (Cards) View ────────────────────────────────────────────── */
        <div className="flex-1 min-h-0 ds-card relative flex flex-col overflow-hidden p-4">
          <div className="overflow-auto flex-1 min-h-0 custom-scrollbar">
            {loading ? (
              <div className="text-center py-16 text-slate-400">Loading owner cards...</div>
            ) : owners.length === 0 ? (
              <div className="text-center py-16 text-slate-400">No owners found matching filters.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {owners.map(owner => {
                  const isSynced = !!owner.bitrix_id || pushedIds.has(owner.id);
                  const isSyncing = syncingId === owner.id;

                  return (
                    <div
                      key={owner.id}
                      onClick={() => setSelectedOwner(owner)}
                      className="ds-subcard ds-subcard-interactive p-4 cursor-pointer flex flex-col justify-between group h-full"
                    >
                      <div>
                        {/* Top Row: Avatar + Lead ID + CRM badge */}
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-300 font-bold text-xs">
                              {owner.name ? (String(owner.name).match(/[a-zA-Z0-9]/) || ['O'])[0].toUpperCase() : 'O'}
                            </div>
                            <div>
                              <h3 className="font-bold text-white text-sm group-hover:text-blue-400 transition-colors line-clamp-1">
                                {owner.name}
                              </h3>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-sans tabular-nums text-blue-400 font-bold">
                                  {owner.lead_id}
                                </span>
                              </div>
                            </div>
                          </div>

                        </div>

                        {/* Property & Building */}
                        <div className="bg-white/[0.03] border border-white/[0.06] rounded-lg p-2.5 mb-3 text-xs">
                          <div className="flex items-center justify-between text-white/90 font-medium h-5">
                            <span className="flex items-center gap-1.5 truncate">
                              <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                              <span className="truncate">{owner.building}</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-white/40 text-[11px] mt-1.5 h-4">
                            <span className="truncate">{owner.area}</span>
                            <span className="uppercase text-[9px] tracking-wider font-semibold text-white/50 shrink-0">
                              {owner.property_type}
                            </span>
                          </div>
                        </div>

                        {/* Contact info */}
                        <div className="space-y-1 mb-4 text-xs text-white/70">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Phone className="w-3 h-3 text-white/40" />
                              <span className="font-sans tabular-nums">{owner.phone}</span>
                            </div>
                            {owner.phone && owner.phone !== 'N/A' && !owner.phone.startsWith('+9714') && !owner.phone.startsWith('04') && (
                              <a
                                href={`https://wa.me/${String(owner.phone).replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Chat on WhatsApp"
                                className="text-emerald-400 hover:text-emerald-300 p-0.5 rounded hover:bg-emerald-500/15 flex items-center gap-1 text-[11px]"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Bottom Row: Agent Assignment & Status (Pinned to bottom) */}
                      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 mt-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5 text-xs">
                          <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                          <span className={owner.assigned_agent ? "text-blue-300 font-semibold" : "text-white/40 font-medium"}>
                            {owner.assigned_agent || 'Unassigned'}
                          </span>
                        </div>

                        <div>
                          {owner.bitrix_status ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                              {BITRIX_STATUSES.find(s => s.id === owner.bitrix_status)?.name || owner.bitrix_status}
                            </span>
                          ) : owner.bitrix_id ? (
                            <a
                              href={`https://crm.asquared.ae/crm/lead/details/${owner.bitrix_id}/`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                            >
                              <span>Lead #{owner.bitrix_id}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-white/30 text-sm font-semibold">—</span>
                          )}
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Grid View Pagination Footer */}
          <div className="p-3 border-t border-[#233549] bg-[#071322] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              {isSearching ? (
                `Found ${owners.length} matching owner record${owners.length === 1 ? '' : 's'}`
              ) : owners.length === 0 ? (
                'Showing 0 owner records'
              ) : (
                `Showing ${((currentPage - 1) * itemsPerPage) + 1} to ${((currentPage - 1) * itemsPerPage) + owners.length} of ${totalCount.toLocaleString()} owners (Page ${currentPage.toLocaleString()} of ${totalPages.toLocaleString()})`
              )}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))} 
                disabled={currentPage === 1}
                className="px-2.5 py-1 bg-[#06111e] border border-[#1a2c42] rounded-md text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium"
              >
                Previous
              </button>

              {/* Dynamic Numbered Pages: 1, 2, 3 ... 5000 */}
              {(() => {
                const getPages = (cur, tot) => {
                  if (tot <= 7) return Array.from({ length: tot }, (_, i) => i + 1);
                  if (cur <= 4) return [1, 2, 3, 4, 5, '...', tot];
                  if (cur >= tot - 3) return [1, '...', tot - 4, tot - 3, tot - 2, tot - 1, tot];
                  return [1, '...', cur - 1, cur, cur + 1, '...', tot];
                };

                return getPages(currentPage, totalPages).map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`grid-dots-${idx}`} className="px-1.5 py-1 text-slate-500 font-sans tabular-nums text-xs select-none">
                        ...
                      </span>
                    );
                  }
                  const isCurrent = currentPage === p;
                  return (
                    <button
                      key={`grid-${p}`}
                      onClick={() => setCurrentPage(p)}
                      className={`min-w-[32px] px-2.5 py-1 rounded-md text-xs font-sans tabular-nums font-medium transition-all ${
                        isCurrent
                          ? 'bg-blue-600 text-white shadow-sm font-bold ring-1 ring-blue-400/50'
                          : 'bg-[#06111e] border border-[#1a2c42] text-slate-300 hover:text-white hover:border-blue-500/40 hover:bg-[#102035]'
                      }`}
                    >
                      {p.toLocaleString()}
                    </button>
                  );
                });
              })()}

              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="px-2.5 py-1 bg-[#06111e] border border-[#1a2c42] rounded-md text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium"
              >
                Next
              </button>
              <div className="flex items-center gap-1.5 ml-1.5 pl-2 border-l border-[#233549]">
                <span className="text-slate-400 text-xs">Go to:</span>
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={customPageInput}
                  onChange={(e) => setCustomPageInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCustomPageSubmit();
                  }}
                  placeholder="Page #"
                  className="w-16 px-2 py-1 bg-[#06111e] border border-[#1a2c42] focus:border-blue-500 rounded-md text-white text-xs text-center font-sans tabular-nums outline-none transition-colors"
                />
                <button
                  onClick={handleCustomPageSubmit}
                  disabled={!customPageInput || isNaN(parseInt(customPageInput, 10))}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-md transition-colors disabled:opacity-30"
                >
                  Go
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
