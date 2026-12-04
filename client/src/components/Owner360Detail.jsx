import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowLeft, Building2, User, Users, UserCheck, FileText, Sparkles, 
  Phone, Mail, MapPin, CheckCircle2, AlertCircle, AlertTriangle,
  Copy, ExternalLink, ShieldCheck, ChevronDown, ChevronLeft, ChevronRight, Loader2, Send, MessageSquare, 
  HelpCircle, Bot, Share2, Layers, Tag, Check, Filter, TrendingUp, Clock, ShieldAlert
} from 'lucide-react';
import axios from 'axios';
import {
  fetchOwnerTransactionalIntelligence,
  computePortfolioSummary,
  formatInvestorLocalTime,
  formatPhoneValidityLabel
} from '../utils/transactionalIntelligence';

// ─── HELPER: PHONE SANITIZER & E.164 FORMATTER ─────────────────────────────
function formatCleanPhone(raw) {
  if (!raw || raw === 'N/A' || raw === 'null') return null;
  let digits = String(raw).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString()).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('9710') && digits.length === 13) digits = '971' + digits.slice(4);
  if (digits.startsWith('05') && digits.length === 10) digits = '971' + digits.slice(1);
  else if (digits.startsWith('5') && digits.length === 9) digits = '971' + digits;
  if (/^971[2-9]\d{7,8}$/.test(digits)) {
    return `+${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return digits.length >= 7 ? `+${digits}` : null;
}

// ─── HELPER: CADASTRAL CODE IDENTIFIER ─────────────────────────────────────
function isCadastralCode(val) {
  if (!val) return false;
  const s = String(val).trim();
  if (/^[A-Z]{2,}\d+[A-Z0-9_-]+$/i.test(s) && s.length >= 7) return true;
  if (/^(?:PJA|JVC|JPO|DH|DMR|MBR)[-_A-Z0-9]+$/i.test(s)) return true;
  return false;
}

// ─── HELPER: DISAMBIGUATE PROPERTY IDENTITY ────────────────────────────────
function disambiguatePropertyIdentity(rawBuilding, rawUnit, rawArea) {
  const b = String(rawBuilding || '').trim();
  const u = String(rawUnit || '').trim();
  const a = String(rawArea || '').trim();

  const isGeneric = !b || ['dubai', 'uae', 'u.a.e', 'null', 'n/a', 'none', '-', '--', '1'].includes(b.toLowerCase());
  
  if (isGeneric) {
    if (u.startsWith('PJA-')) {
      const frondMatch = u.match(/PJA-FR([A-Z])-V-?0*(\d+)/i);
      const frondLetter = frondMatch ? frondMatch[1] : (u.includes('FRM') ? 'M' : u.includes('FRO') ? 'V' : '');
      const villaNum = frondMatch ? frondMatch[2] : '';
      return { 
        building: `Palm Jebel Ali (Frond ${frondLetter || 'Plot'}${villaNum ? ` Villa ${villaNum}` : ''})`, 
        isCadastral: true, 
        badgeText: 'Waterfront Plot Demarcation',
        category: 'Land Plot Demarcation',
        original: b 
      };
    }
    if (a && a.toLowerCase() !== 'dubai') {
      return { building: a, isCadastral: false, badgeText: null, category: 'Residential', original: b };
    }
    return { building: 'Primary Asset', isCadastral: false, badgeText: null, category: 'Residential', original: b };
  }

  if (isCadastralCode(b)) {
    let prefix = 'Cadastral Plot';
    if (b.startsWith('JVC')) prefix = 'JVC Plot Demarcation';
    else if (b.startsWith('PJA')) prefix = 'Palm Jebel Ali Plot';
    else if (b.startsWith('JPO')) prefix = 'Jumeirah Park Plot';
    return { 
      building: `${prefix}: ${b}`, 
      isCadastral: true, 
      plotCode: b,
      badgeText: 'Land Plot Demarcation',
      category: 'Land Plot Demarcation',
      original: b 
    };
  }

  if (/^\d{1,4}$/.test(b)) {
    return { 
      building: `${a && a !== 'Dubai' ? `${a} · ` : ''}Villa / Plot ${b}`, 
      isCadastral: true, 
      plotCode: b,
      badgeText: 'Subdivision Plot',
      category: 'Villa / Plot',
      original: b 
    };
  }

  return { building: b, isCadastral: false, badgeText: null, category: 'Tower / Complex', original: b };
}

// ─── HELPER: SANITIZE UNIT & RESCUE SHIFTED CELLS ──────────────────────────
function sanitizeUnit(rawUnit) {
  if (!rawUnit || rawUnit === 'N/A' || rawUnit === 'null' || rawUnit === '-') {
    return { unit: null, rescuedPhone: null, rescuedDate: null };
  }
  let str = String(rawUnit).trim();

  // Fast check 1: Phone number dumped into unit column (cell shift)
  const digitsOnly = str.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString()).replace(/\D/g, '');
  if (/^(?:\+?00971|\+?971|05)\d{7,10}$/.test(digitsOnly) || (digitsOnly.length >= 9 && digitsOnly.length <= 13 && /^(?:971|05)/.test(digitsOnly))) {
    return { unit: null, rescuedPhone: formatCleanPhone(digitsOnly), rescuedDate: null };
  }

  // Fast check 2: Date dumped into unit column (cell shift)
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(str) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(str)) {
    return { unit: null, rescuedPhone: null, rescuedDate: str };
  }

  // Fast check 3: Dummy / nullish values
  if (/^(?:null|none|n\/a|undefined|-|--|0|nan|\.|1nos|nos)$/i.test(str)) {
    return { unit: null, rescuedPhone: null, rescuedDate: null };
  }

  // Strip trailing -0 or -00 export artifacts (e.g. 102-0 -> 102, 1406-0 -> 1406)
  str = str.replace(/^(\d+)-0+$/, '$1');
  str = str.replace(/^(?:APT|UNIT|FLAT|VILLA|SUITE)?\s*([A-Za-z0-9_-]+)-0+$/i, '$1');

  const cleaned = str.replace(/^(?:Unit|Flat|Villa|Apartment|Apt|Suite|Door)\s*[:#-]?\s*/i, '').replace(/[-_,\s/]+$/, '');
  return { unit: cleaned || null, rescuedPhone: null, rescuedDate: null };
}

// ─── HELPER: SEMANTIC PROPERTY TYPE RESOLVER ──────────────────────────────
function resolveCleanPropertyType(prop = {}) {
  if (prop.verified_property_type && !/^(?:null|nan|unknown|owner|buyer|tenant)$/i.test(prop.verified_property_type)) {
    return prop.verified_property_type;
  }
  const rep = (prop.reported_property_type || prop.property_type || '').trim();
  if (rep && !/^(?:owner|buyer|tenant|unit owner|unknown|nan|null|n\/a|-)$/i.test(rep)) {
    return rep;
  }
  if (prop.isCadastralPlot) {
    return 'Land / Cadastral Plot';
  }
  const bldg = (prop.building_name || prop.building || prop.cleanBuilding || '').toLowerCase();
  if (bldg.includes('villa') || bldg.includes('townhouse') || bldg.includes('mira') || bldg.includes('damac hills') || bldg.includes('arabian ranches')) {
    return 'Villa / Townhouse';
  }
  if (bldg.includes('plot') || bldg.includes('land') || bldg.includes('industrial') || bldg.includes('zone')) {
    return 'Land Plot / Commercial';
  }
  if (bldg.includes('office') || (bldg.includes('tower') && bldg.includes('commercial'))) {
    return 'Commercial Office';
  }
  if (prop.property_category && !/^(?:null|nan|unknown)$/i.test(prop.property_category)) {
    return prop.property_category === 'Residential' ? 'Apartment / Residential' : prop.property_category;
  }
  return 'Apartment / Flat';
}

// ─── AUTONOMOUS AI DATA REVIEW & DEEP DEDUPLICATION ENGINE ─────────────────
function processOwnerProperties(rawList, owner) {
  let rescuedContactPhone = null;
  const auditLogs = [];
  const propertyMap = new Map();
  let shiftedPhonesCount = 0;
  let shiftedDatesCount = 0;
  let cadastralPlotsCount = 0;

  const rawArray = Array.isArray(rawList) && rawList.length > 0 ? rawList : (owner ? [owner] : []);

  rawArray.forEach((prop, idx) => {
    const rawUnit = prop.unit_number;
    const unitRes = sanitizeUnit(rawUnit);

    if (unitRes.rescuedPhone) {
      shiftedPhonesCount++;
      if (!rescuedContactPhone) rescuedContactPhone = unitRes.rescuedPhone;
      auditLogs.push({
        type: 'phone_shift',
        row: idx + 1,
        source: prop.vendor_source_file || 'Spreadsheet',
        detail: `Rescued phone ${unitRes.rescuedPhone} incorrectly mapped to Unit column in raw file`
      });
    }

    if (unitRes.rescuedDate) {
      shiftedDatesCount++;
      auditLogs.push({
        type: 'date_shift',
        row: idx + 1,
        source: prop.vendor_source_file || 'Spreadsheet',
        detail: `Rescued transaction date ${unitRes.rescuedDate} incorrectly mapped to Unit column`
      });
    }

    const buildingInfo = disambiguatePropertyIdentity(
      prop.building_name || prop.building,
      unitRes.unit || prop.unit_number,
      prop.master_area || prop.area
    );

    if (buildingInfo.isCadastral) {
      cadastralPlotsCount++;
      auditLogs.push({
        type: 'cadastral_demarcation',
        row: idx + 1,
        source: prop.vendor_source_file || 'Spreadsheet',
        detail: `Demarcated cadastral plot code '${buildingInfo.original || prop.building_name}' as ${buildingInfo.building}`
      });
    }

    const cleanUnit = unitRes.unit;
    const cleanBuilding = buildingInfo.building;
    const cleanArea = prop.master_area || prop.area || 'Dubai';
    const price = parseFloat(prop.verified_purchase_price) || 0;
    const size = parseFloat(prop.verified_size_sqft) || 0;
    const sourceFile = prop.vendor_source_file || prop.source_file || 'Direct Deed';

    // Normalizing grouping key to collapse multi-file overlapping imports
    const normBldg = cleanBuilding.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const normUnit = cleanUnit ? cleanUnit.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const dedupeKey = `${normBldg}_${normUnit}_${Math.round(size)}_${Math.round(price)}`;

    if (propertyMap.has(dedupeKey)) {
      const existing = propertyMap.get(dedupeKey);
      existing.duplicateCount = (existing.duplicateCount || 1) + 1;
      if (!existing.sourceFiles.includes(sourceFile)) {
        existing.sourceFiles.push(sourceFile);
      }
      auditLogs.push({
        type: 'duplicate_collapsed',
        row: idx + 1,
        source: sourceFile,
        detail: `Collapsed duplicate import for ${cleanBuilding} (${existing.duplicateCount} overlapping vendor file imports)`
      });
    } else {
      propertyMap.set(dedupeKey, {
        ...prop,
        cleanBuilding,
        cleanUnit,
        cleanArea,
        buildingInfo,
        verified_purchase_price: price || prop.verified_purchase_price,
        verified_size_sqft: size || prop.verified_size_sqft,
        verified_purchase_date: unitRes.rescuedDate || prop.verified_purchase_date,
        sourceFiles: [sourceFile],
        duplicateCount: 1,
        isCadastralPlot: buildingInfo.isCadastral,
      });
    }
  });

  const uniqueProperties = Array.from(propertyMap.values());

  // Detect drag-down ghost valuations (e.g. 4+ distinct properties sharing exact same non-zero price and size)
  const valFingerprints = new Map();
  uniqueProperties.forEach(p => {
    if (p.verified_purchase_price > 500000 && p.verified_size_sqft > 100) {
      const fp = `${Math.round(p.verified_size_sqft)}_${Math.round(p.verified_purchase_price)}`;
      valFingerprints.set(fp, (valFingerprints.get(fp) || 0) + 1);
    }
  });

  let ghostDragDownsDetected = 0;
  uniqueProperties.forEach(p => {
    const fp = `${Math.round(p.verified_size_sqft)}_${Math.round(p.verified_purchase_price)}`;
    if (valFingerprints.get(fp) >= 4) {
      p.isGhostValuation = true;
      ghostDragDownsDetected++;
    }
  });

  // Calculate True Verified Portfolio Valuation without false multi-billion inflation
  let truePortfolioSum = 0;
  const countedGhostFp = new Set();
  uniqueProperties.forEach(p => {
    const price = parseFloat(p.verified_purchase_price) || 0;
    if (p.isGhostValuation) {
      const fp = `${Math.round(p.verified_size_sqft)}_${Math.round(price)}`;
      if (!countedGhostFp.has(fp)) {
        truePortfolioSum += price;
        countedGhostFp.add(fp);
      }
    } else {
      truePortfolioSum += price;
    }
  });

  return {
    cleanedProperties: uniqueProperties,
    rawCount: rawArray.length,
    cleanedCount: uniqueProperties.length,
    duplicatesCollapsedCount: rawArray.length - uniqueProperties.length,
    shiftedPhonesCount,
    shiftedDatesCount,
    cadastralPlotsCount,
    ghostDragDownsDetected,
    rescuedContactPhone,
    truePortfolioSum,
    auditLogs
  };
}

export default function Owner360Detail({ owner, onBack, onSelectBuilding, onPushToBitrix, isPushed, globalAgentName }) {
  const [activeTab, setActiveTab] = useState('portfolio');
  const [relatedProperties, setRelatedProperties] = useState([]);
  const [loadingProps, setLoadingProps] = useState(false);
  const [currentFilter, setCurrentFilter] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [customPageInput, setCustomPageInput] = useState('');
  const [showAskModal, setShowAskModal] = useState(false);
  const [showFollowupModal, setShowFollowupModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [copiedField, setCopiedField] = useState(null);
  const [marketIntel, setMarketIntel] = useState({ buildingBenchmarks: {}, areaBenchmarks: {}, deedDetails: {} });
  const [loadingIntel, setLoadingIntel] = useState(false);
  const [selectedCompBuilding, setSelectedCompBuilding] = useState(null);
  const itemsPerPage = 50;

  // Resolve total units and total pages
  const totalUnits = Number(owner?.total_units || owner?.units || 0);
  const totalPages = Math.max(1, Math.ceil(totalUnits / itemsPerPage));

  const fetchPropertiesForPage = async (page, activeFilter) => {
    const f = activeFilter || currentFilter;
    if (!f) return;
    setLoadingProps(true);
    try {
      const apikey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';
      const offset = (page - 1) * itemsPerPage;
      const fields = 'verified_record_id,source_owner_id,canonical_owner_id,full_name_clean,entity_type,phone_normalized,phone_country_code,contact_timezone,phone_validity,is_dnc_suppressed,nationality_clean,emirates_id_clean,master_area_clean,building_name_clean,unit_number_clean,property_category,dld_matched,dld_deed_number,verified_purchase_price,verified_purchase_date,holding_duration_years,is_current_owner,verified_size_sqft,verified_bedrooms,merge_anchor,original_snapshot';
      const url = `https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1/verified_owners_data_v1?${f}&select=${fields}&order=verified_purchase_price.desc.nullslast&limit=${itemsPerPage}&offset=${offset}`;
      const res = await axios.get(url, { headers: { apikey, Authorization: `Bearer ${apikey}` } });
      if (Array.isArray(res.data)) {
        const normalized = res.data.map(r => {
          const snap = r.original_snapshot || {};
          return {
            ...r,
            owner_id: r.source_owner_id,
            lead_id: snap.lead_id || r.source_owner_id,
            full_name: r.full_name_clean,
            building_name: r.building_name_clean,
            master_area: r.master_area_clean,
            unit_number: r.unit_number_clean,
            verified_property_type: r.property_category,
            reported_property_type: snap.reported_property_type || r.property_category,
            vendor_source_file: snap.vendor_source_file || null,
            phone_raw: snap.phone_raw || null,
            emirates_id: r.emirates_id_clean,
            nationality: r.nationality_clean,
            email: snap.email || null
          };
        });
        setRelatedProperties(normalized);
      }
    } catch (e) {
      console.error('Failed to load properties for page:', e);
    } finally {
      setLoadingProps(false);
    }
  };

  // Determine query filter and load page 1 on mount or when owner changes
  useEffect(() => {
    if (!owner) return;
    let filter = null;
    if (owner.canonical_owner_id && !owner.canonical_owner_id.startsWith('DEED-')) {
      filter = `canonical_owner_id=eq.${encodeURIComponent(owner.canonical_owner_id)}`;
    } else if (owner.match_criteria === 'EMIRATES_ID' && owner.emirates_id) {
      filter = `emirates_id_clean=eq.${encodeURIComponent(owner.emirates_id)}`;
    } else if ((owner.phone_normalized || owner.phone) && owner.phone !== 'N/A' && owner.phone_normalized !== 'N/A' && String(owner.phone_normalized || owner.phone).replace(/\D/g, '').length >= 5) {
      const rawP = String(owner.phone_normalized || owner.phone).trim();
      const cleanP = rawP.startsWith('+') ? rawP : (rawP.startsWith('00') ? '+' + rawP.slice(2) : '+' + rawP.replace(/\D/g, ''));
      const matchName = (owner.raw_full_name || owner.name || '').replace(/\s*\([^)]*\)/g, '').trim();
      if (matchName) {
        filter = `phone_normalized=eq.${encodeURIComponent(cleanP)}&full_name_clean=ilike.${encodeURIComponent(matchName)}*`;
      } else {
        filter = `phone_normalized=eq.${encodeURIComponent(cleanP)}`;
      }
    } else if (owner.sample_owner_id) {
      filter = `source_owner_id=eq.${encodeURIComponent(owner.sample_owner_id)}`;
    } else if (owner.id && owner.id !== 'UnknownID' && !owner.id.startsWith('MOB-') && !owner.id.startsWith('EID-') && !owner.id.startsWith('VCO-')) {
      filter = `source_owner_id=eq.${encodeURIComponent(owner.id)}`;
    }

    setCurrentFilter(filter);
    setCurrentPage(1);

    if (filter) {
      fetchPropertiesForPage(1, filter);
    }
  }, [owner]);

  const goToPage = (targetPage) => {
    const pageNum = Math.max(1, Math.min(totalPages, targetPage));
    if (pageNum === currentPage && relatedProperties.length > 0) return;
    setCurrentPage(pageNum);
    fetchPropertiesForPage(pageNum, currentFilter);
  };

  const copyToClipboard = (text, field) => {
    if (!text || text === 'N/A') return;
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const getInitials = (name) => {
    if (!name) return 'OW';
    const clean = String(name).replace(/^[^a-zA-Z0-9]+/, '').trim();
    if (!clean) return 'OW';
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // ─── RUN AUTONOMOUS AI DATA REVIEW & DEEP DEDUPLICATION ──────────────────
  const processedData = useMemo(() => {
    return processOwnerProperties(relatedProperties, owner);
  }, [relatedProperties, owner]);

  const cleanedProperties = processedData.cleanedProperties;

  // Fetch transactional benchmarks & 1:1 DLD deed details for loaded properties
  const intelFetchKey = useMemo(
    () => cleanedProperties.map((p) => `${p.cleanBuilding || ''}|${p.cleanArea || ''}|${p.dld_deed_number || ''}`).join(';'),
    [cleanedProperties]
  );

  useEffect(() => {
    let active = true;
    if (!cleanedProperties || cleanedProperties.length === 0) {
      setMarketIntel({ buildingBenchmarks: {}, areaBenchmarks: {}, deedDetails: {} });
      return undefined;
    }
    setLoadingIntel(true);
    fetchOwnerTransactionalIntelligence(cleanedProperties)
      .then((res) => {
        if (active) setMarketIntel(res);
      })
      .catch(() => {
        if (active) setMarketIntel({ buildingBenchmarks: {}, areaBenchmarks: {}, deedDetails: {} });
      })
      .finally(() => {
        if (active) setLoadingIntel(false);
      });
    return () => {
      active = false;
    };
  }, [intelFetchKey]);

  const portfolioIntel = useMemo(
    () => computePortfolioSummary(cleanedProperties, marketIntel),
    [cleanedProperties, marketIntel]
  );

  const enrichedProperties = portfolioIntel.enrichedProperties;

  // Unique buildings with available market benchmarks for the comparables panel
  const compBuildings = useMemo(() => {
    const map = new Map();
    enrichedProperties.forEach((prop) => {
      const bm = prop.marketMetrics?.primaryBenchmark;
      if (!bm) return;
      const bKey = prop.cleanBuilding || bm.display_name || 'Primary Asset';
      if (!map.has(bKey)) {
        map.set(bKey, {
          key: bKey,
          label: bKey,
          benchmark: bm,
          metrics: prop.marketMetrics
        });
      }
    });
    return Array.from(map.values());
  }, [enrichedProperties]);

  useEffect(() => {
    if (compBuildings.length === 0) {
      setSelectedCompBuilding(null);
    } else if (!selectedCompBuilding || !compBuildings.some((b) => b.key === selectedCompBuilding)) {
      setSelectedCompBuilding(compBuildings[0].key);
    }
  }, [compBuildings, selectedCompBuilding]);

  const activeCompEntry = useMemo(
    () => compBuildings.find((b) => b.key === selectedCompBuilding) || compBuildings[0] || null,
    [compBuildings, selectedCompBuilding]
  );

  // Telecom & DNC intelligence derived strictly from verified unit records
  const isDncSuppressed = useMemo(
    () => relatedProperties.some((r) => r.is_dnc_suppressed === true),
    [relatedProperties]
  );
  const phoneValidity = useMemo(
    () => relatedProperties.find((r) => r.phone_validity)?.phone_validity || null,
    [relatedProperties]
  );
  const ownerTimezone = useMemo(
    () => relatedProperties.find((r) => r.contact_timezone)?.contact_timezone || owner.contact_timezone || 'Asia/Dubai',
    [relatedProperties, owner.contact_timezone]
  );
  const investorLocalTime = formatInvestorLocalTime(ownerTimezone);
  const phoneValidityLabel = formatPhoneValidityLabel(phoneValidity, ownerTimezone);

  // Resolved clean phone (rescues phone if raw was unlisted)
  const rescuedPhone = processedData.rescuedContactPhone;
  const rawOwnerPhoneClean = formatCleanPhone(owner.phone);
  const isAvailablePhone = Boolean(rawOwnerPhoneClean || rescuedPhone);
  const phoneNumber = isAvailablePhone 
    ? (rescuedPhone || rawOwnerPhoneClean || owner.phone)
    : 'Unlisted Phone';

  // Resolved clean property metrics
  const totalKnownUnits = Number(owner.total_units || owner.units || 0);
  const propertiesCount = totalKnownUnits > processedData.cleanedCount 
    ? totalKnownUnits 
    : (processedData.cleanedCount > 0 ? processedData.cleanedCount : 1);

  const assignedAgent = owner.assigned_agent || globalAgentName || 'Mayank';

  const primaryPropertyName = (() => {
    if (cleanedProperties.length > 0) {
      const top = cleanedProperties[0];
      return top.cleanUnit ? `${top.cleanBuilding} · Unit ${top.cleanUnit}` : top.cleanBuilding;
    }
    const bldg = (owner.building && owner.building !== 'N/A' && owner.building !== 'null') 
      ? owner.building 
      : 'Primary Asset';
    const unit = sanitizeUnit(owner.unit_number).unit;
    return unit ? `${bldg} · Unit ${unit}` : bldg;
  })();

  const sourceFileName = owner.vendor_source_file 
    || cleanedProperties[0]?.vendor_source_file 
    || owner.source_file 
    || owner.rawRecord?.vendor_source_file 
    || 'MASTER DUBAI REGISTER.xlsx';

  const formatPrice = (val) => {
    if (!val) return null;
    const num = parseFloat(val);
    if (isNaN(num)) return val;
    return `AED ${num.toLocaleString()}`;
  };

  const formatShortAed = (val) => {
    if (!val || val <= 0) return null;
    const num = Number(val);
    if (isNaN(num)) return null;
    if (num >= 1000000000) return `AED ${(num / 1000000000).toFixed(1)}B`;
    if (num >= 1000000) return `AED ${(num / 1000000).toFixed(1)}M`;
    return `AED ${Math.round(num).toLocaleString()}`;
  };

  // True Verified Portfolio Valuation (Recorded Purchase Basis)
  const trueValuation = processedData.truePortfolioSum > 0 
    ? processedData.truePortfolioSum 
    : (owner.total_portfolio_valuation || owner.verified_purchase_price || 0);

  const formattedPortfolio = formatShortAed(trueValuation) || (owner.portfolioValue || 'Standard');
  const formattedEstMarket = formatShortAed(portfolioIntel.estMarketValueSum);
  const primaryComps = enrichedProperties[0]?.marketMetrics || null;
  const matchedDeedRows = useMemo(
    () => enrichedProperties.filter((p) => p.dld_deed_number),
    [enrichedProperties]
  );

  // Build tailored factual WhatsApp outreach copy using only verified database numbers
  const followUpDraftText = useMemo(() => {
    const firstBldg = enrichedProperties[0]?.cleanBuilding || primaryPropertyName;
    const holdPart = portfolioIntel.earliestPurchaseDate
      ? ` acquired in ${portfolioIntel.earliestPurchaseDate.slice(0, 4)}`
      : '';
    const compBm = primaryComps;
    const compPart =
      compBm?.compSalePsf && compBm.salesCount >= 3
        ? ` Recent DLD records in ${compBm.salesScope === 'Area' ? (owner.area || 'the area') : firstBldg} show a median of AED ${compBm.compSalePsf.toLocaleString()}/sq.ft across ${compBm.salesCount.toLocaleString()} transactions${compBm.yoyChangePct !== null ? ` (${compBm.yoyChangePct > 0 ? '+' : ''}${compBm.yoyChangePct}% YoY)` : ''}.`
        : " We've noticed active buyer demand in the development this quarter and have qualified buyers looking for units.";
    return `Hi ${owner.name}, this is ${assignedAgent} from A Squared Real Estate. I'm reaching out regarding your ${firstBldg} property${holdPart}.${compPart} Would you be open to a quick valuation review this week?`;
  }, [owner.name, owner.area, assignedAgent, primaryPropertyName, enrichedProperties, portfolioIntel.earliestPurchaseDate, primaryComps]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto custom-scrollbar pr-1 -mr-1 text-slate-100">
      
      {/* ─── Breadcrumb & Top Bar ────────────────────────────────────────── */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.08] mb-6 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-sm text-white hover:text-[#e2e0cc] font-semibold px-3 py-1.5 rounded-xl bg-[#070e1c] hover:bg-[#122238] border border-[#1b2b3d] transition-all shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to owners
          </button>
          <span className="text-white/20">/</span>
          <span className="text-xs text-white/50 uppercase tracking-wider font-sans tabular-nums">
            Directory / Owner Profile
          </span>
        </div>

        <div className="flex items-center gap-2"></div>
      </div>

      {/* --- Profile Header Widget (Clean Display Only) --- */}
      <div className="ds-card p-5 mb-6 relative overflow-hidden flex items-center gap-5 shrink-0">
        <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl -z-10 pointer-events-none"></div>

        {/* Avatar with Initials */}
        <div className="w-16 h-16 rounded-2xl bg-[#070e1c] border border-[#1b2b3d] flex items-center justify-center text-[#e2e0cc] text-xl font-bold shadow-inner shrink-0">
          {getInitials(owner.name)}
        </div>

        {/* Owner Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="text-[10px] font-sans tabular-nums tracking-widest uppercase text-[#b7a990] font-bold bg-[#06111e] border border-[#1b2b3d] px-2 py-0.5 rounded-md">
              {owner.lead_id || (owner.id ? `OWN-${owner.id}` : 'VERIFIED-OWNER')}
            </span>
            <span className="text-[10px] font-sans tabular-nums text-[#e2e0cc] bg-[#183153] border border-[#b7a990]/30 px-2 py-0.5 rounded-md">
              {propertiesCount} Unique {propertiesCount > 1 ? 'Assets' : 'Asset'}
            </span>
            {owner.entity_type && owner.entity_type !== 'INDIVIDUAL' && (
              <span className="text-[10px] font-sans uppercase tracking-wider text-slate-300 bg-white/[0.06] border border-white/10 px-2 py-0.5 rounded-md">
                {owner.entity_type}
              </span>
            )}
            {portfolioIntel.dldMatchedCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-md">
                <ShieldCheck className="w-3 h-3" />
                DLD Verified
              </span>
            )}
            {isDncSuppressed && (
              <span className="inline-flex items-center gap-1 text-[10px] font-sans font-bold uppercase tracking-wider text-rose-300 bg-rose-500/15 border border-rose-500/35 px-2 py-0.5 rounded-md">
                <ShieldAlert className="w-3 h-3" />
                DNC Suppressed
              </span>
            )}
            {!isDncSuppressed && phoneValidity === 'SHARED_BUSINESS_LINE' && (
              <span className="text-[10px] font-sans font-medium text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-md">
                Brokerage Switchboard
              </span>
            )}
            {investorLocalTime && ownerTimezone !== 'Asia/Dubai' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-sans tabular-nums text-blue-300 bg-blue-500/10 border border-blue-500/25 px-2 py-0.5 rounded-md">
                <Clock className="w-3 h-3" />
                Local: {investorLocalTime}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-editorial font-bold text-white tracking-tight leading-snug break-words">
            {owner.name}
          </h1>

          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
            <span>{owner.area || 'Dubai'}</span>
            {owner.nationality && (
              <>
                <span>&bull;</span>
                <span>{owner.nationality}</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* ─── 4 Metric Cards ─────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 shrink-0">
        
        {/* Card 1: Property Owned + Building Liquidity Benchmark */}
        <div className="ds-card ds-card-interactive p-5 flex flex-col justify-between h-full min-h-[105px]">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-2">
            <span>Primary Asset</span>
            <Building2 className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <div 
              onClick={() => {
                if (primaryPropertyName && primaryPropertyName !== 'Dubai') {
                  if (onSelectBuilding) onSelectBuilding(primaryPropertyName);
                  else window.location.hash = `#buildings?tower=${encodeURIComponent(primaryPropertyName)}`;
                }
              }}
              className="text-lg font-bold text-white tracking-tight truncate hover:text-blue-400 transition-colors cursor-pointer flex items-center justify-between group/primary"
              title={`View ${primaryPropertyName} details in Building 360`}
            >
              <span className="truncate">{primaryPropertyName}</span>
              <ExternalLink className="w-3.5 h-3.5 text-white/30 group-hover/primary:text-blue-400 transition-colors shrink-0 ml-1" />
            </div>
            <div className="h-[18px] text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
              <span className="text-emerald-400/90 font-medium shrink-0">{propertiesCount} verified {propertiesCount > 1 ? 'assets' : 'asset'}</span>
              <span className="text-blue-400/80 truncate font-sans tabular-nums">
                {primaryComps?.compSalePsf
                  ? `AED ${primaryComps.compSalePsf.toLocaleString()}/sqft (${primaryComps.salesScope})`
                  : (owner.area || 'Dubai')}
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Phone Number & Telecom Classification */}
        <div className="ds-card ds-card-interactive p-5 flex flex-col justify-between h-full min-h-[105px]">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-2">
            <span>Direct Phone</span>
            <Phone className={`w-4 h-4 ${isDncSuppressed ? 'text-rose-400' : 'text-emerald-400'}`} />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span 
                className={`text-lg font-bold font-sans tabular-nums tracking-tight truncate ${
                  isDncSuppressed ? 'text-rose-400' : isAvailablePhone ? 'text-emerald-400' : 'text-amber-400'
                }`}
                title={phoneNumber}
              >
                {phoneNumber}
              </span>
              {isAvailablePhone && !isDncSuppressed && (
                <button
                  onClick={() => copyToClipboard(phoneNumber, 'phone_card')}
                  className="p-1 rounded-md hover:bg-[#102035] text-slate-400 hover:text-white transition-all ml-1 shrink-0 cursor-pointer"
                  title="Copy Phone"
                >
                  {copiedField === 'phone_card' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
            <div className="h-[18px] text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
              <span className={`font-medium truncate ${isDncSuppressed ? 'text-rose-400' : 'text-slate-400'}`}>
                {isDncSuppressed ? 'DNC Suppressed' : (phoneValidityLabel || (isAvailablePhone ? 'Direct Mobile' : 'Unlisted'))}
              </span>
              {investorLocalTime && ownerTimezone !== 'Asia/Dubai' && (
                <span className="text-blue-400/80 font-sans tabular-nums shrink-0">{investorLocalTime}</span>
              )}
            </div>
          </div>
        </div>

        {/* Card 3: Portfolio Value & Comp Equity */}
        <div className="ds-card ds-card-interactive p-5 flex flex-col justify-between h-full min-h-[105px]">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-2">
            <span>{formattedEstMarket ? 'Est. Portfolio Value' : 'True Portfolio Valuation'}</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-bold text-white font-sans tabular-nums tracking-tight truncate">
                {formattedEstMarket || formattedPortfolio}
              </span>
              {portfolioIntel.portfolioGainPct !== null && (
                <span className={`text-xs font-bold font-sans tabular-nums shrink-0 ${
                  portfolioIntel.portfolioGainPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}>
                  {portfolioIntel.portfolioGainPct >= 0 ? '+' : ''}{portfolioIntel.portfolioGainPct}%
                </span>
              )}
            </div>
            <div className="h-[18px] text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
              <span className="text-slate-400 font-medium truncate">
                {formattedEstMarket
                  ? (trueValuation > 0 ? `Purchase Basis: ${formattedPortfolio}` : 'Comp-Based Market Est.')
                  : (owner.total_units > 1 ? `${owner.total_units} Properties Combined` : 'Single Asset Valuation')}
              </span>
            </div>
          </div>
        </div>

        {/* Card 4: Holding Tenure & DLD Registry */}
        <div className="ds-card ds-card-interactive p-5 flex flex-col justify-between h-full min-h-[105px]" title={sourceFileName}>
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-2">
            <span>{portfolioIntel.maxHoldingYears !== null ? 'Tenure & DLD Registry' : 'Source File'}</span>
            <FileText className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <div className="text-sm sm:text-base font-bold font-sans tabular-nums text-white tracking-tight truncate">
              {portfolioIntel.maxHoldingYears !== null
                ? `${portfolioIntel.maxHoldingYears} Yrs Held`
                : (portfolioIntel.earliestPurchaseDate || sourceFileName)}
            </div>
            <div className="h-[18px] text-[11px] text-slate-500 mt-1 flex items-center justify-between gap-2">
              <span className="text-slate-400 font-medium truncate">
                {portfolioIntel.dldMatchedCount > 0
                  ? `${portfolioIntel.dldMatchedCount}/${propertiesCount} DLD Deeds`
                  : (owner.registration_date ? `Registered ${owner.registration_date}` : 'Verified Registry')}
              </span>
              {portfolioIntel.earliestPurchaseDate && (
                <span className="text-amber-300/80 font-sans tabular-nums shrink-0">
                  Since {portfolioIntel.earliestPurchaseDate.slice(0, 7)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── Navigation Tabs ────────────────────────────── */}
      <div className="flex border-b border-[#1b2b3d] mb-6 gap-8 shrink-0">
        {[
          { id: 'portfolio', label: 'Portfolio' },
          { id: 'contacts', label: 'Contact Info' },
          { id: 'activity', label: 'Activity & Tasks' },
          { id: 'evidence', label: 'Source Documents' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 text-sm font-semibold transition-all relative cursor-pointer ${
              activeTab === tab.id 
                ? 'text-white' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#b7a990] rounded-full"></span>
            )}
          </button>
        ))}
      </div>

      {/* ─── Main 2-Column Section ──────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-12 shrink-0">
        
        {/* Left Column (2/3 Width) */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* TAB 1: PORTFOLIO */}
          {activeTab === 'portfolio' && (
            <>
            <div className="ds-card p-6">
              <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1c2e42]">
                <div>
                  <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Registered Properties</span>
                    {(loadingProps || loadingIntel) && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Showing <strong className="text-white">{((currentPage - 1) * itemsPerPage) + 1}</strong> to <strong className="text-white">{Math.min(currentPage * itemsPerPage, propertiesCount)}</strong> of <strong className="text-white">{propertiesCount.toLocaleString()}</strong> unique verified assets
                    {totalPages > 1 && (
                      <span className="text-blue-400 font-semibold ml-1.5 font-sans tabular-nums">
                        · Page {currentPage.toLocaleString()} of {totalPages.toLocaleString()}
                      </span>
                    )}
                  </p>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center gap-1.5 self-start sm:self-auto">
                    <button
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage === 1 || loadingProps}
                      className="h-7 px-2.5 bg-[#06111e] border border-[#1a2c42] rounded-lg text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="h-7 px-2.5 rounded-lg bg-[#06111e] border border-[#1a2c42] text-xs font-sans tabular-nums font-bold text-blue-400 inline-flex items-center justify-center">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => goToPage(currentPage + 1)}
                      disabled={currentPage >= totalPages || loadingProps}
                      className="h-7 px-2.5 bg-[#06111e] border border-[#1a2c42] rounded-lg text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#233549] text-slate-400 uppercase font-sans tabular-nums tracking-wider text-[10px]">
                    <tr>
                      <th className="pb-2.5 font-semibold min-w-[140px]">PROPERTY</th>
                      <th className="pb-2.5 font-semibold px-2">UNIT &amp; SPEC</th>
                      <th className="pb-2.5 font-semibold whitespace-nowrap px-2">SIZE</th>
                      <th className="pb-2.5 font-semibold px-2">PURCHASE BASIS</th>
                      <th className="pb-2.5 font-semibold px-2">COMP &amp; YIELD</th>
                      <th className="pb-2.5 font-semibold text-right whitespace-nowrap pl-2">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1b2b3d]/60">
                    {enrichedProperties.map((prop, idx) => {
                      const m = prop.marketMetrics || {};
                      const holdStr = prop.holding_duration_years !== null && prop.holding_duration_years !== undefined
                        ? `${Number(prop.holding_duration_years).toFixed(1)}y`
                        : null;
                      const basisMeta = [
                        m.paidPsf ? `AED ${m.paidPsf.toLocaleString()}/sqft` : null,
                        prop.verified_purchase_date ? prop.verified_purchase_date.slice(0, 10) : null,
                        holdStr ? `(${holdStr})` : null
                      ].filter(Boolean).join(' · ');

                      return (
                      <tr key={idx} className="hover:bg-[#102035] transition-colors">
                        
                        {/* Property & Location */}
                        <td className="py-2.5 pr-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const targetBldg = prop.cleanBuilding || 'Dubai';
                              if (onSelectBuilding) {
                                onSelectBuilding(targetBldg);
                              } else {
                                window.location.hash = `#buildings?tower=${encodeURIComponent(targetBldg)}`;
                              }
                            }}
                            className="text-left font-semibold text-white hover:text-blue-400 flex items-center gap-1 transition-colors group/bldg cursor-pointer"
                            title={`Explore ${prop.cleanBuilding} in Building 360`}
                          >
                            <span className="text-xs leading-snug">{prop.cleanBuilding || 'Primary Asset'}</span>
                            <ExternalLink className="w-3 h-3 text-white/30 group-hover/bldg:text-blue-400 transition-colors shrink-0" />
                          </button>
                          <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1 flex-wrap">
                            <span>{prop.cleanArea}</span>
                            {prop.dld_deed_number && (
                              <span className="text-emerald-400/90 font-sans tabular-nums">· Deed #{prop.dld_deed_number}</span>
                            )}
                          </div>
                        </td>

                        {/* Unit Number & Spec */}
                        <td className="py-2.5 px-2">
                          <div>
                            {prop.cleanUnit ? (
                              <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-300 font-sans tabular-nums text-[10px] border border-blue-500/20 inline-block max-w-[130px] truncate align-middle" title={prop.cleanUnit}>
                                Unit {prop.cleanUnit}
                              </span>
                            ) : (
                              <span className="text-slate-500 font-sans tabular-nums text-xs">—</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[130px]">
                            {resolveCleanPropertyType(prop)}
                            {prop.verified_bedrooms !== null && prop.verified_bedrooms !== undefined && (
                              <span> · {Number(prop.verified_bedrooms) === 0 ? 'Studio' : `${prop.verified_bedrooms} BR`}</span>
                            )}
                          </div>
                        </td>

                        {/* Size */}
                        <td className="py-2.5 px-2 whitespace-nowrap text-slate-300 font-sans tabular-nums text-xs">
                          {prop.verified_size_sqft && !m.isAnomalousBasis
                            ? `${Math.round(prop.verified_size_sqft).toLocaleString()} sq.ft`
                            : '—'}
                        </td>

                        {/* Purchase Price & History */}
                        <td className="py-2.5 px-2 font-sans tabular-nums">
                          <div className="font-medium text-emerald-400 text-xs whitespace-nowrap">
                            {formatPrice(prop.verified_purchase_price) || '—'}
                          </div>
                          {basisMeta && (
                            <div className="text-[10px] text-slate-400 mt-0.5">{basisMeta}</div>
                          )}
                        </td>

                        {/* Comp-Based Est. Current Value, Equity Gain & Yield */}
                        <td className="py-2.5 px-2 whitespace-nowrap font-sans tabular-nums">
                          <div className="font-semibold text-white text-xs">
                            {formatShortAed(m.estMarketValue) || (m.compSalePsf ? `AED ${m.compSalePsf.toLocaleString()}/sqft` : '—')}
                          </div>
                          {(m.equityGainPct !== null || m.impliedYieldPct) && (
                            <div className="text-[10px] mt-0.5 flex items-center gap-1">
                              {m.equityGainPct !== null && (
                                <span className={m.equityGainPct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                                  {m.equityGainPct >= 0 ? '+' : ''}{m.equityGainPct}%
                                </span>
                              )}
                              {m.impliedYieldPct && (
                                <span className="text-slate-400">
                                  {m.equityGainPct !== null ? '· ' : ''}{m.impliedYieldPct}% Yield
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Action Link to Building 360 */}
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const targetBldg = prop.cleanBuilding || 'Dubai';
                              if (onSelectBuilding) onSelectBuilding(targetBldg);
                              else window.location.hash = `#buildings?tower=${encodeURIComponent(targetBldg)}`;
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium text-blue-400 hover:text-white bg-blue-500/10 hover:bg-blue-600/30 border border-blue-500/20 hover:border-blue-500/40 transition-all cursor-pointer"
                            title={`Open ${prop.cleanBuilding} in Building 360`}
                          >
                            <span>Building 360</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[#1c2e42] mt-4">
                  <div className="text-xs text-slate-400 font-sans tabular-nums">
                    Page <strong className="text-white">{currentPage.toLocaleString()}</strong> of <strong className="text-white">{totalPages.toLocaleString()}</strong> ({itemsPerPage} properties per page)
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-center sm:justify-end">
                    {/* Previous Button */}
                    <button
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage === 1 || loadingProps}
                      className="h-8 px-2.5 bg-[#06111e] border border-[#1a2c42] rounded-lg text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Previous</span>
                    </button>

                    {/* Numbered Page Buttons: 1, 2, 3 ... totalPages */}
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
                            onClick={() => goToPage(p)}
                            disabled={loadingProps}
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

                    {/* Next Button */}
                    <button
                      onClick={() => goToPage(currentPage + 1)}
                      disabled={currentPage >= totalPages || loadingProps}
                      className="h-8 px-2.5 bg-[#06111e] border border-[#1a2c42] rounded-lg text-slate-300 hover:text-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {/* Custom Page Input Box */}
                    <div className="flex items-center gap-1.5 ml-2 pl-2.5 border-l border-[#233549]">
                      <span className="text-xs text-slate-400 whitespace-nowrap font-medium">Go to:</span>
                      <input
                        type="number"
                        min={1}
                        max={totalPages}
                        value={customPageInput}
                        onChange={(e) => setCustomPageInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = parseInt(customPageInput, 10);
                            if (!isNaN(val) && val >= 1 && val <= totalPages) {
                              goToPage(val);
                              setCustomPageInput('');
                            }
                          }
                        }}
                        placeholder="Page #"
                        className="h-8 w-16 px-2 bg-[#06111e] border border-[#1a2c42] focus:border-blue-500 rounded-lg text-white text-xs text-center font-sans tabular-nums outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Market Comparables Sub-Card (Precomputed DLD Sales + Ejari Leases) */}
            {activeCompEntry && (
              <div className="ds-card p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-4 border-b border-[#1c2e42]">
                  <div>
                    <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      <span>Building Market Comparables</span>
                    </h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {activeCompEntry.benchmark.match_source === 'AREA'
                        ? `Area Benchmark (${activeCompEntry.benchmark.area_name})`
                        : `${activeCompEntry.benchmark.match_source === 'BUILDING' ? 'Tower' : 'Project'} Benchmark · ${activeCompEntry.benchmark.display_name}`}
                    </p>
                  </div>

                  {compBuildings.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {compBuildings.slice(0, 5).map((cb) => (
                        <button
                          key={cb.key}
                          type="button"
                          onClick={() => setSelectedCompBuilding(cb.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer truncate max-w-[160px] ${
                            activeCompEntry.key === cb.key
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#06111e] border border-[#1b2b3d] text-slate-400 hover:text-white'
                          }`}
                        >
                          {cb.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4 Quiet Comparable Summary Tiles */}
                {(() => {
                  const bm = activeCompEntry.benchmark;
                  const mm = activeCompEntry.metrics;
                  const recentSales = Array.isArray(bm.recent_sales_json) ? bm.recent_sales_json : [];
                  const recentRentals = Array.isArray(bm.recent_rentals_json) ? bm.recent_rentals_json : [];

                  return (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Median Sale PSF</div>
                          <div className="text-sm font-bold text-white font-sans tabular-nums">
                            {mm.compSalePsf ? `AED ${mm.compSalePsf.toLocaleString()}/sqft` : '—'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-sans tabular-nums">
                            {mm.yoyChangePct !== null ? (
                              <span className={mm.yoyChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {mm.yoyChangePct >= 0 ? '+' : ''}{mm.yoyChangePct}% YoY
                              </span>
                            ) : (
                              <span>{mm.salesCount ? `${mm.salesCount} ${mm.salesScope} sales` : 'No sales comps'}</span>
                            )}
                          </div>
                        </div>

                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Median Annual Rent</div>
                          <div className="text-sm font-bold text-white font-sans tabular-nums">
                            {bm.median_annual_rent
                              ? `AED ${Math.round(bm.median_annual_rent).toLocaleString()}`
                              : (mm.estAnnualRent ? `AED ${mm.estAnnualRent.toLocaleString()}` : '—')}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-sans tabular-nums">
                            {mm.rentalsCount ? `${mm.rentalsCount.toLocaleString()} Ejari leases (${mm.rentalScope})` : 'No Ejari leases'}
                          </div>
                        </div>

                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Est. Gross Yield</div>
                          <div className="text-sm font-bold text-emerald-400 font-sans tabular-nums">
                            {mm.impliedYieldPct ? `${mm.impliedYieldPct}%` : '—'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-sans tabular-nums">
                            {mm.compRentPsf ? `AED ${mm.compRentPsf}/sqft rent` : 'Rental / Sale Ratio'}
                          </div>
                        </div>

                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Recent Activity</div>
                          <div className="text-sm font-bold text-white font-sans tabular-nums">
                            {(bm.sales_count_recent || 0).toLocaleString()} Sales
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-sans tabular-nums">
                            {bm.ready_sales_count || 0} Ready · {bm.offplan_sales_count || 0} Off-Plan
                          </div>
                        </div>
                      </div>

                      {/* Latest DLD Sales & Ejari Rentals Tables */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2.5 flex items-center justify-between">
                            <span>Latest DLD Sales Comps</span>
                            <span className="text-[10px] text-slate-500 font-normal">Latest {recentSales.length}</span>
                          </div>
                          {recentSales.length > 0 ? (
                            <div className="divide-y divide-[#1b2b3d]/60 text-[11px] font-sans tabular-nums">
                              {recentSales.map((s, sIdx) => (
                                <div key={sIdx} className="py-2 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-white font-medium truncate">
                                      AED {Number(s.price || 0).toLocaleString()}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {s.date || '—'}{s.size_sqft ? ` · ${s.size_sqft} sq.ft` : ''}{s.reg_type ? ` · ${s.reg_type}` : ''}
                                    </div>
                                  </div>
                                  <span className="text-emerald-400 font-semibold shrink-0">
                                    {s.price_psf ? `${s.price_psf.toLocaleString()}/sqft` : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 py-4 text-center">No recent DLD sales recorded.</div>
                          )}
                        </div>

                        <div className="bg-[#06111e] border border-[#1b2b3d] rounded-xl p-3.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2.5 flex items-center justify-between">
                            <span>Latest Ejari Rental Leases</span>
                            <span className="text-[10px] text-slate-500 font-normal">Latest {recentRentals.length}</span>
                          </div>
                          {recentRentals.length > 0 ? (
                            <div className="divide-y divide-[#1b2b3d]/60 text-[11px] font-sans tabular-nums">
                              {recentRentals.map((r, rIdx) => (
                                <div key={rIdx} className="py-2 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-white font-medium truncate">
                                      AED {Number(r.annual_rent || 0).toLocaleString()} / yr
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {r.date || '—'}{r.size_sqft ? ` · ${r.size_sqft} sq.ft` : ''}
                                    </div>
                                  </div>
                                  <span className="text-blue-300 font-semibold shrink-0">
                                    {r.rent_psf ? `${r.rent_psf}/sqft` : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 py-4 text-center">No recent Ejari leases recorded for this tower.</div>
                          )}
                        </div>
                      </div>

                      {(bm.nearest_metro || bm.nearest_mall) && (
                        <div className="text-[11px] text-slate-400 mt-3 pt-2.5 border-t border-[#1c2e42] flex items-center gap-2 flex-wrap">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>
                            {[bm.nearest_metro, bm.nearest_mall].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
            </>
          )}

          {/* TAB 2: CONTACTS & PROFILE */}
          {activeTab === 'contacts' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Phone Information */}
              <div className="ds-card p-5">
                <div className="flex items-center justify-between mb-3 text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">Primary Phone</span>
                  <Phone className={`w-4 h-4 ${isDncSuppressed ? 'text-rose-400' : 'text-emerald-400'}`} />
                </div>
                {isDncSuppressed && (
                  <div className="mb-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Flagged on DNC suppression list — outreach locked.</span>
                  </div>
                )}
                <div className="flex items-center justify-between bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                  <div>
                    <span className="text-base font-bold font-sans tabular-nums text-white">{phoneNumber}</span>
                    {phoneValidityLabel && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {phoneValidityLabel}{investorLocalTime ? ` · Local time: ${investorLocalTime}` : ''}
                      </div>
                    )}
                    {rescuedPhone && (
                      <div className="text-[10px] text-blue-400 font-semibold mt-0.5">
                        Rescued &amp; Verified from shifted spreadsheet cell
                      </div>
                    )}
                  </div>
                  {isAvailablePhone && !isDncSuppressed && (
                    <button 
                      onClick={() => copyToClipboard(phoneNumber, 'phone')}
                      className="p-1.5 hover:bg-[#102035] rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedField === 'phone' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                <div className="mt-3 flex gap-2">
                  {isDncSuppressed || !isAvailablePhone ? (
                    <button
                      disabled
                      className="flex-1 py-2 text-center rounded-lg bg-white/5 text-white/30 font-semibold text-xs border border-white/10 cursor-not-allowed"
                    >
                      {isDncSuppressed ? 'Call Blocked (DNC)' : 'Call Unavailable'}
                    </button>
                  ) : (
                    <a 
                      href={`tel:${phoneNumber.replace(/\s+/g, '')}`} 
                      className="flex-1 py-2 text-center rounded-lg bg-emerald-500/15 text-emerald-300 font-semibold text-xs hover:bg-emerald-500/25 transition-colors border border-emerald-500/30"
                    >
                      Direct Call
                    </a>
                  )}
                  {(() => {
                    const cleanDigits = String(phoneNumber || '').replace(/\D/g, '');
                    const canWa = !isDncSuppressed && cleanDigits.length >= 8 && !String(phoneNumber || '').startsWith('+9714') && !String(phoneNumber || '').startsWith('04');
                    return canWa ? (
                      <a 
                        href={`https://wa.me/${cleanDigits}`} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="flex-1 py-2 text-center rounded-lg bg-green-600/20 text-green-300 font-semibold text-xs hover:bg-green-600/30 transition-colors border border-green-500/30"
                      >
                        WhatsApp Chat
                      </a>
                    ) : (
                      <button 
                        disabled
                        className="flex-1 py-2 text-center rounded-lg bg-white/5 text-white/30 font-semibold text-xs border border-white/10 cursor-not-allowed"
                        title={isDncSuppressed ? 'Disabled due to DNC suppression' : 'WhatsApp unavailable for landline or unlisted numbers'}
                      >
                        {isDncSuppressed ? 'WhatsApp Blocked (DNC)' : 'WhatsApp Unavailable'}
                      </button>
                    );
                  })()}
                </div>
              </div>

              {/* Email Information */}
              <div className="ds-card p-5">
                <div className="flex items-center justify-between mb-3 text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">Email Address</span>
                  <Mail className="w-4 h-4 text-blue-400" />
                </div>
                <div className="flex items-center justify-between bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                  <span className="text-sm font-medium text-white truncate max-w-[200px]">{owner.email || 'N/A'}</span>
                  {owner.email && owner.email !== 'N/A' && (
                    <button 
                      onClick={() => copyToClipboard(owner.email, 'email')}
                      className="p-1.5 hover:bg-[#102035] rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedField === 'email' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                <div className="mt-3">
                  <a 
                    href={owner.email && owner.email !== 'N/A' ? `mailto:${owner.email}` : '#'} 
                    onClick={e => (!owner.email || owner.email === 'N/A') && e.preventDefault()}
                    className={`block py-2 text-center rounded-lg font-semibold text-xs transition-colors border ${
                      owner.email && owner.email !== 'N/A' 
                        ? 'bg-blue-500/15 text-blue-300 hover:bg-blue-500/25 border-blue-500/30' 
                        : 'bg-white/5 text-white/30 border-white/10 cursor-not-allowed'
                    }`}
                  >
                    Send Email
                  </a>
                </div>
              </div>

              {/* Personal Identification Details */}
              <div className="md:col-span-2 ds-card p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-4">Identity &amp; Passport Details</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div className="bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                    <div className="text-slate-400 mb-1">Nationality</div>
                    <div className="font-semibold text-white">{owner.nationality || 'Unspecified'}</div>
                  </div>
                  <div className="bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                    <div className="text-slate-400 mb-1">Emirates ID</div>
                    <div className="font-sans tabular-nums font-medium text-white">{owner.emirates_id || 'Not on file'}</div>
                  </div>
                  <div className="bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                    <div className="text-slate-400 mb-1">Timezone</div>
                    <div className="font-sans tabular-nums font-medium text-white">
                      {ownerTimezone}{investorLocalTime ? ` · ${investorLocalTime}` : ''}
                    </div>
                  </div>
                  <div className="bg-[#06111e] p-3 rounded-xl border border-[#1b2b3d]">
                    <div className="text-slate-400 mb-1">Golden Visa Status</div>
                    {(() => {
                      const visaBasis = trueValuation > 0 ? trueValuation : portfolioIntel.estMarketValueSum;
                      return (
                        <div className={`font-semibold ${
                          visaBasis >= 2000000
                            ? 'text-emerald-400' 
                            : visaBasis > 0
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}>
                          {visaBasis >= 2000000
                            ? (trueValuation >= 2000000 ? 'Eligible (AED 2M+ Purchase)' : 'Est. Eligible (AED 2M+ Market)') 
                            : visaBasis > 0
                            ? `AED ${(visaBasis / 1000000).toFixed(1)}M / AED 2.0M Threshold`
                            : 'Pending Valuation'}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ACTIVITY & TASKS */}
          {activeTab === 'activity' && (
            <div className="space-y-4">
              <div className="ds-card p-5">
                <h3 className="text-sm font-bold text-white mb-4">Follow-ups &amp; CRM Status</h3>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#06111e] border border-[#1b2b3d]">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold">CRM</div>
                      <div>
                        <div className="font-semibold text-white">Advisory CRM Record</div>
                        <div className="text-[11px] text-slate-400">{owner.bitrix_id ? `Assigned to Lead ID #${owner.bitrix_id}` : 'Pending sync to advisor pipeline'}</div>
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${owner.bitrix_id ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-white/10 text-slate-400'}`}>
                      {owner.bitrix_id ? 'CONNECTED' : 'PENDING'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SOURCE DOCUMENTS & DEED PROVENANCE */}
          {activeTab === 'evidence' && (
            <div className="ds-card p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-bold text-white mb-3">Data Source &amp; DLD Deed Provenance</h3>
              </div>

              <div className="space-y-3 font-sans tabular-nums">
                <div className="p-3 bg-[#06111e] rounded-xl border border-[#1b2b3d]">
                  <div className="text-slate-400 mb-1">Source Data File</div>
                  <div className="text-white font-bold">{sourceFileName}</div>
                </div>

                <div className="p-3 bg-[#06111e] rounded-xl border border-[#1b2b3d]">
                  <div className="text-slate-400 mb-1">Lead ID</div>
                  <div className="text-blue-400">{owner.lead_id || owner.id}</div>
                </div>

                <div className="p-3 bg-[#06111e] rounded-xl border border-[#1b2b3d]">
                  <div className="text-slate-400 mb-1">Identity Resolution Match</div>
                  <div className="text-emerald-400 font-bold">
                    {owner.match_criteria === 'EMIRATES_ID' 
                      ? 'Government ID Verified (100% Match)' 
                      : (owner.match_criteria === 'MOBILE_AND_NAME' || owner.match_criteria === 'UNIQUE_MOBILE')
                      ? 'Phone & Name Verified (High Confidence)' 
                      : 'Property Deed Record'}
                  </div>
                  {owner.merge_proof?.unit_count && (
                    <div className="text-[11px] text-slate-400 mt-1">
                      Anchor: {owner.merge_proof.merge_anchor || owner.match_criteria} · {owner.merge_proof.unit_count} linked unit records
                    </div>
                  )}
                </div>

                {matchedDeedRows.length > 0 && (
                  <div className="p-3 bg-[#06111e] rounded-xl border border-[#1b2b3d]">
                    <div className="text-slate-400 mb-2">Verified DLD Deed Transactions ({matchedDeedRows.length})</div>
                    <div className="divide-y divide-[#1b2b3d]/60">
                      {matchedDeedRows.slice(0, 10).map((dp, dIdx) => (
                        <div key={dIdx} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-white font-medium truncate">
                              Deed #{dp.dld_deed_number}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {dp.cleanBuilding}{dp.cleanUnit ? ` · Unit ${dp.cleanUnit}` : ''}
                              {dp.deedInfo?.procedure_name ? ` · ${dp.deedInfo.procedure_name}` : ''}
                            </div>
                          </div>
                          <span className="text-emerald-400 shrink-0 font-semibold">
                            {dp.verified_purchase_price ? formatShortAed(dp.verified_purchase_price) : 'Verified'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column (1/3 Width) - Overview */}
        <div className="space-y-6">
          <div className="ds-card p-6 relative">
            
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white tracking-tight">Overview</h2>
            </div>

            {/* Smart Summary Box */}
            <div className="p-4 rounded-xl bg-[#06111e] border border-[#1b2b3d] text-xs text-slate-300 leading-relaxed mb-6 space-y-2">
              <p>
                <strong className="text-white">{owner.name}</strong> holds{' '}
                <strong className="text-emerald-400 font-semibold">{propertiesCount} verified {propertiesCount > 1 ? 'assets' : 'asset'}</strong> across{' '}
                <strong className="text-white">{owner.area || 'Dubai'}</strong>
                {portfolioIntel.earliestPurchaseDate ? <> (earliest purchase <strong className="text-white">{portfolioIntel.earliestPurchaseDate.slice(0, 4)}</strong>)</> : null}.
              </p>
              <p>
                {formattedEstMarket ? (
                  <>
                    Estimated portfolio value is <strong className="text-emerald-400">{formattedEstMarket}</strong>
                    {portfolioIntel.portfolioGainPct !== null && (
                      <> (<strong className={portfolioIntel.portfolioGainPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {portfolioIntel.portfolioGainPct >= 0 ? '+' : ''}{portfolioIntel.portfolioGainPct}%
                      </strong> vs {formattedPortfolio} cost)</>
                    )}.
                  </>
                ) : (
                  <>Recorded portfolio value is <strong className="text-emerald-400">{formattedPortfolio}</strong>.</>
                )}{' '}
                {isDncSuppressed ? (
                  <>Line is <strong className="text-rose-400">DNC suppressed</strong> — outreach disabled.</>
                ) : isAvailablePhone ? (
                  <>Reachable at <strong className="text-white">{phoneNumber}</strong>.</>
                ) : (
                  <>Contact phone is unlisted on deed records.</>
                )}
              </p>
              <p className="text-slate-400 text-[11px] pt-1 border-t border-[#1b2b3d]">
                CRM status: {owner.bitrix_id ? `Active lead in Bitrix24 (${owner.bitrix_id})` : 'Unassigned to live Bitrix CRM pipeline'}.
              </p>
            </div>

            {/* Quick Specs List */}
            <div className="space-y-3 text-xs mb-6 border-b border-white/[0.08] pb-6">
              {formattedEstMarket && (
                <div className="flex justify-between items-center">
                  <span className="text-white/40">Est. Market Value</span>
                  <span className="font-bold text-emerald-400 font-sans tabular-nums">{formattedEstMarket}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-white/40">{formattedEstMarket ? 'Purchase Basis' : 'Portfolio Valuation'}</span>
                <span className="font-semibold text-white font-sans tabular-nums">{formattedPortfolio}</span>
              </div>
              {portfolioIntel.portfolioGainPct !== null && (
                <div className="flex justify-between items-center">
                  <span className="text-white/40">Est. Equity Gain</span>
                  <span className={`font-bold font-sans tabular-nums ${portfolioIntel.portfolioGainPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {portfolioIntel.portfolioGainPct >= 0 ? '+' : ''}{portfolioIntel.portfolioGainPct}%
                  </span>
                </div>
              )}
              {primaryComps?.impliedYieldPct && (
                <div className="flex justify-between items-center">
                  <span className="text-white/40">Est. Gross Yield</span>
                  <span className="font-semibold text-blue-300 font-sans tabular-nums">{primaryComps.impliedYieldPct}% ({primaryComps.rentalScope})</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-white/40">Master Community</span>
                <span className="font-semibold text-white">{owner.area || 'Dubai'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/40">Core Property</span>
                <span className="font-semibold text-white truncate max-w-[170px]" title={primaryPropertyName}>
                  {primaryPropertyName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/40">Direct Phone</span>
                <span className={`font-sans tabular-nums truncate max-w-[170px] ${isDncSuppressed ? 'text-rose-400' : 'text-white/90'}`}>
                  {phoneNumber}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/40">Bitrix Sync</span>
                <span className="font-medium text-white/90">{owner.bitrix_id ? `ID #${owner.bitrix_id}` : 'Not Synced'}</span>
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="space-y-2.5">
              <button
                onClick={() => onPushToBitrix(owner)}
                disabled={isPushed}
                className={`w-full py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer ${
                  isPushed 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 cursor-default' 
                    : 'bg-[#3b82f6] hover:bg-[#2563eb] text-white shadow-blue-500/30 hover:scale-[1.01]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPushed ? 'Synced to Bitrix24 CRM' : 'Push to Bitrix24 CRM'}
              </button>

              <button
                onClick={() => setShowFollowupModal(true)}
                className="w-full py-3 rounded-xl font-bold text-xs bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/10 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-purple-400" />
                Create Follow-Up Message
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── MODAL 1: AI Data Review Audit Log ──────────────────────────── */}
      {showAuditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-[#0b132b] border border-blue-500/30 rounded-2xl w-full max-w-2xl p-6 shadow-2xl relative text-left max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center mb-4 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-blue-500/20 border border-blue-400/30 text-blue-300">
                  <ShieldCheck className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">AI Data Quality &amp; Cleaning Audit Log</h3>
                  <p className="text-xs text-slate-400">Owner: {owner.name} ({owner.lead_id || owner.id})</p>
                </div>
              </div>
              <button 
                onClick={() => setShowAuditModal(false)} 
                className="text-white/40 hover:text-white p-1 text-lg rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Audit Summary Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-xs font-sans tabular-nums">
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-center">
                <div className="text-slate-400 text-[10px] uppercase">Raw Deeds</div>
                <div className="text-base font-bold text-white">{processedData.rawCount}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-center">
                <div className="text-purple-300 text-[10px] uppercase">Duplicates Collapsed</div>
                <div className="text-base font-bold text-purple-300">{processedData.duplicatesCollapsedCount}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                <div className="text-emerald-300 text-[10px] uppercase">Phones Rescued</div>
                <div className="text-base font-bold text-emerald-300">{processedData.shiftedPhonesCount}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <div className="text-amber-300 text-[10px] uppercase">Plot Demarcations</div>
                <div className="text-base font-bold text-amber-300">{processedData.cadastralPlotsCount}</div>
              </div>
            </div>

            {/* Detailed Log Entries */}
            <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-1 text-xs">
              {processedData.auditLogs.length > 0 ? (
                processedData.auditLogs.map((log, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-[#06111e] border border-[#1b2b3d] flex items-start gap-3">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      log.type === 'phone_shift' ? 'bg-emerald-400' :
                      log.type === 'date_shift' ? 'bg-blue-400' :
                      log.type === 'duplicate_collapsed' ? 'bg-purple-400' : 'bg-amber-400'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-white font-medium">{log.detail}</div>
                      <div className="text-[10px] text-slate-400 font-sans tabular-nums mt-0.5">
                        Source: {log.source} &bull; Row #{log.row}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-slate-400">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                  <p>All source records are cleanly formatted with zero cell shifts detected.</p>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex justify-end">
              <button 
                onClick={() => setShowAuditModal(false)} 
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Close Audit Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: Follow-Up Drafts ──────────────────────────────────── */}
      {showFollowupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-[#0b132b] border border-white/20 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative text-left">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5 text-blue-400" />
                <h3 className="font-bold text-lg text-white">Follow-Up Message Draft</h3>
              </div>
              <button onClick={() => setShowFollowupModal(false)} className="text-white/40 hover:text-white p-1 text-lg cursor-pointer">✕</button>
            </div>

            {isDncSuppressed && (
              <div className="mb-4 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Warning: Owner is on the DNC suppression list. Direct WhatsApp sending is locked.</span>
              </div>
            )}

            <div className="space-y-4 text-xs mb-6">
              <div>
                <label className="text-white/50 block mb-1.5 font-medium">WhatsApp Message Draft</label>
                <textarea
                  readOnly
                  rows={5}
                  value={followUpDraftText}
                  className="w-full bg-black/40 border border-white/15 rounded-xl p-3 text-white font-sans text-xs focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setShowFollowupModal(false)} 
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
              {(() => {
                const rawDigits = String(phoneNumber || '').replace(/\D/g, '');
                const isValidMobile = !isDncSuppressed && rawDigits.length >= 8 && !String(phoneNumber || '').startsWith('+9714') && !String(phoneNumber || '').startsWith('04');
                return isValidMobile ? (
                  <a
                    href={`https://wa.me/${rawDigits}?text=${encodeURIComponent(followUpDraftText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-lg shadow-green-600/30 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Open WhatsApp with Draft
                  </a>
                ) : (
                  <button
                    disabled
                    className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/40 font-bold text-xs flex items-center gap-2 cursor-not-allowed"
                    title={isDncSuppressed ? 'Disabled due to DNC suppression' : 'A valid mobile phone number is required for WhatsApp'}
                  >
                    <MessageSquare className="w-4 h-4" />
                    {isDncSuppressed ? 'WhatsApp Blocked (DNC)' : 'WhatsApp Unavailable (No Mobile)'}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
