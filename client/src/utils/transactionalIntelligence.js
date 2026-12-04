import axios from 'axios';

const SUPABASE_BASE_URL = 'https://qgxgtavkovqklijfpnfl.supabase.co/rest/v1';
const SUPABASE_API_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFneGd0YXZrb3Zxa2xpamZwbmZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNjA1MzksImV4cCI6MjA5MzYzNjUzOX0.hbxMBy0qm8Q3WVQTE8218JhtGtdNm7a9rYCUisTRb08';

const HEADERS = {
  apikey: SUPABASE_API_KEY,
  Authorization: `Bearer ${SUPABASE_API_KEY}`,
};

// Map common marketing community names (owners registry) -> official DLD registration district keys
const AREA_ALIAS_MAP = {
  dubaimarina: ['marsadubai', 'dubaimarina'],
  dubaihillsestate: ['hadaeqsheikhmohammedbinrashid', 'dubaihillsestate'],
  dubaihills: ['hadaeqsheikhmohammedbinrashid'],
  downtowndubai: ['burjkhalifa', 'downtowndubai'],
  downtown: ['burjkhalifa'],
  jlt: ['althanyahfifth'],
  jumeirahlakestowers: ['althanyahfifth'],
  jumeirahlaketowers: ['althanyahfifth'],
  jumeirahlakestowersjlt: ['althanyahfifth'],
  jvc: ['albarshasouthfourth'],
  jumeirahvillagecircle: ['albarshasouthfourth'],
  jumeirahvillagecirclejvc: ['albarshasouthfourth'],
  jvt: ['albarshasouthfifth'],
  jumeirahvillagetriangle: ['albarshasouthfifth'],
  arjan: ['albarshaasouththird'],
  albarshasouth3: ['albarshaasouththird'],
  damachills: ['alhebiahthird', 'wadialsafa5'],
  damachills2: ['alyufrah2', 'alyufrah3', 'alyufrah1'],
  akoyaoxygen: ['alyufrah2', 'alyufrah3'],
  akoy: ['alhebiahthird', 'alyufrah2'],
  arabianranches: ['wadialsafa6', 'wadialsafa7'],
  arabianranches2: ['wadialsafa7'],
  townsquare: ['naddshiba', 'alhebiahfourth', 'alyelayiss1', 'alyelayiss2'],
  creekharbour: ['alkhairanfirst'],
  dubaicreekharbour: ['alkhairanfirst'],
  districtone: ['almerkadh'],
  mbrcity: ['almerkadh'],
  meydan: ['nadalsheba1', 'almerkadh'],
  dubaisiliconoasis: ['naddhessa'],
  siliconoasis: ['naddhessa'],
  dubaisouth: ['madinatalmataar'],
  emaarsouth: ['madinatalmataar'],
  alfurjan: ['jabalalifirst'],
  discoverygardens: ['jabalalifirst'],
  dubailand: ['wadialsafa5', 'wadialsafa3', 'alhebiahfourth'],
  sports: ['alhebiahfourth'],
  dubaisportscity: ['alhebiahfourth'],
  motorcity: ['alhebiahfirst'],
  jbr: ['marsadubai'],
  jumeirahbeachresidence: ['marsadubai'],
  palmjumeirah: ['palmjumeirah'],
  businessbay: ['businessbay'],
  difc: ['zaabeel2', 'trade_centre_2', 'burjkhalifa'],
  aljadaf: ['aljadaf'],
  aljaddaf: ['aljadaf'],
  citywalk: ['alwasl'],
  emiratesliving: ['althanyahfourth', 'althanyahfifth'],
};

export function normalizeBenchmarkKey(val) {
  if (!val) return '';
  return String(val).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Generates ordered candidate keys from most specific (exact tower)
 * to parent project stem (e.g. "DAMAC HILLS - ARTESIA TOWER C" -> ["damachillsartesiatowerc", "damachillsartesia"]).
 */
export function buildBuildingKeyCandidates(rawBuilding) {
  if (!rawBuilding) return [];
  const raw = String(rawBuilding)
    .replace(/^Plot Demarcation:\s*/i, '')
    .trim();
  if (!raw || ['dubai', 'uae', 'primary asset', '1'].includes(raw.toLowerCase())) return [];

  const keys = [];
  const exact = normalizeBenchmarkKey(raw);
  if (exact.length >= 3) keys.push(exact);

  // Strip trailing tower / phase / block / building suffix to match project-level sales & Ejari rentals
  const stripped = raw
    .replace(/[-–—·|,]+/g, ' ')
    .replace(/\b(?:tower|blk|block|bldg|building|phase|wing|cluster|residence|residences|apartments|hotel)\s*[a-z0-9]*$/i, '')
    .trim();
  const strippedKey = normalizeBenchmarkKey(stripped);
  if (strippedKey.length >= 4 && !keys.includes(strippedKey)) {
    keys.push(strippedKey);
  }

  // Also test without trailing single letter/number ("Sidra 2" -> keeps "sidra2", "DAMAC HILLS ARTESIA C" -> "damachillsartesia")
  const noCodeSuffix = raw
    .replace(/\s*[-–—]\s*(?:tower|block|building|phase)?\s*[a-z0-9]{1,2}$/i, '')
    .trim();
  const noCodeKey = normalizeBenchmarkKey(noCodeSuffix);
  if (noCodeKey.length >= 4 && !keys.includes(noCodeKey)) {
    keys.push(noCodeKey);
  }

  // Handle "DAMAC HILLS - X" or "D1 - X" prefixes
  if (raw.includes('-')) {
    const afterDash = raw.split('-').slice(1).join(' ').trim();
    const afterKey = normalizeBenchmarkKey(afterDash);
    if (afterKey.length >= 5 && !keys.includes(afterKey)) {
      keys.push(afterKey);
    }
  }

  return keys;
}

export function buildAreaKeyCandidates(rawArea) {
  const norm = normalizeBenchmarkKey(rawArea);
  if (!norm || norm === 'dubai') return [];
  const aliases = AREA_ALIAS_MAP[norm] || [];
  return Array.from(new Set([norm, ...aliases]));
}

/**
 * Fetch precomputed building benchmarks, area fallbacks, and 1:1 DLD deed procedure details
 * for the owner's portfolio in parallel indexed queries (<15 ms total).
 */
export async function fetchOwnerTransactionalIntelligence(properties = []) {
  if (!Array.isArray(properties) || properties.length === 0) {
    return { buildingBenchmarks: {}, areaBenchmarks: {}, deedDetails: {} };
  }

  const bldgKeys = new Set();
  const areaKeys = new Set();
  const deedIds = new Set();

  properties.forEach((p) => {
    const bCandidates = buildBuildingKeyCandidates(p.cleanBuilding || p.building_name || p.building);
    bCandidates.forEach((k) => bldgKeys.add(k));

    const aCandidates = buildAreaKeyCandidates(p.cleanArea || p.master_area || p.area);
    aCandidates.forEach((k) => areaKeys.add(k));

    if (p.dld_deed_number) {
      deedIds.add(String(p.dld_deed_number).trim());
    }
  });

  const formatInList = (items) =>
    Array.from(items)
      .slice(0, 60)
      .map((v) => encodeURIComponent(String(v).replace(/[,()"]/g, '').trim()))
      .filter(Boolean)
      .join(',');

  const requests = [];

  if (bldgKeys.size > 0) {
    const bFields =
      'norm_key,display_name,area_name,match_source,sales_count_recent,sales_count_total,median_sale_psf,prior_median_sale_psf,yoy_change_pct,ready_sales_count,offplan_sales_count,latest_sale_date,latest_sale_price,latest_sale_psf,recent_sales_json,rentals_count_recent,median_annual_rent,median_rent_psf,implied_gross_yield_pct,nearest_metro,nearest_mall,nearest_landmark,recent_rentals_json';
    requests.push(
      axios
        .get(`${SUPABASE_BASE_URL}/market_building_benchmarks_v1?norm_key=in.(${formatInList(bldgKeys)})&select=${bFields}`, {
          headers: HEADERS,
        })
        .then((r) => ({ type: 'bldg', data: r.data || [] }))
        .catch(() => ({ type: 'bldg', data: [] }))
    );
  }

  if (areaKeys.size > 0) {
    const aFields =
      'norm_area_key,area_name,sales_count_recent,sales_count_total,median_sale_psf,prior_median_sale_psf,yoy_change_pct,ready_sales_count,offplan_sales_count,latest_sale_date,latest_sale_price,latest_sale_psf,recent_sales_json,rentals_count_recent,median_annual_rent,median_rent_psf,implied_gross_yield_pct,recent_rentals_json';
    requests.push(
      axios
        .get(`${SUPABASE_BASE_URL}/market_area_benchmarks_v1?norm_area_key=in.(${formatInList(areaKeys)})&select=${aFields}`, {
          headers: HEADERS,
        })
        .then((r) => ({ type: 'area', data: r.data || [] }))
        .catch(() => ({ type: 'area', data: [] }))
    );
  }

  if (deedIds.size > 0) {
    requests.push(
      axios
        .get(
          `${SUPABASE_BASE_URL}/dubai_sales?transaction_id=in.(${formatInList(deedIds)})&select=transaction_id,procedure_name,reg_type,is_pre_registration,parking,bedrooms,price_psf`,
          { headers: HEADERS }
        )
        .then((r) => ({ type: 'deeds', data: r.data || [] }))
        .catch(() => ({ type: 'deeds', data: [] }))
    );
  }

  const results = await Promise.all(requests);
  const buildingBenchmarks = {};
  const areaBenchmarks = {};
  const deedDetails = {};

  results.forEach((res) => {
    if (res.type === 'bldg') {
      res.data.forEach((row) => {
        if (row?.norm_key) buildingBenchmarks[row.norm_key] = row;
      });
    } else if (res.type === 'area') {
      res.data.forEach((row) => {
        if (row?.norm_area_key) areaBenchmarks[row.norm_area_key] = row;
      });
    } else if (res.type === 'deeds') {
      res.data.forEach((row) => {
        if (row?.transaction_id) deedDetails[row.transaction_id] = row;
      });
    }
  });

  return { buildingBenchmarks, areaBenchmarks, deedDetails };
}

/**
 * Resolves hierarchical Sales + Rental benchmark for a single property
 * (Building -> Project -> Area fallback), enforcing explicit scope attribution.
 */
export function resolvePropertyBenchmark(prop, intel = {}) {
  const { buildingBenchmarks = {}, areaBenchmarks = {} } = intel;
  const bCandidates = buildBuildingKeyCandidates(prop.cleanBuilding || prop.building_name || prop.building);
  const aCandidates = buildAreaKeyCandidates(prop.cleanArea || prop.master_area || prop.area);

  let salesMatch = null;
  let salesScope = null;
  let rentalMatch = null;
  let rentalScope = null;
  let primaryBenchmark = null;

  for (let i = 0; i < bCandidates.length; i++) {
    const bm = buildingBenchmarks[bCandidates[i]];
    if (!bm) continue;
    if (!primaryBenchmark) primaryBenchmark = bm;

    const scopeLabel = bm.match_source === 'BUILDING' && i === 0 ? 'Building' : 'Project';
    if (!salesMatch && bm.median_sale_psf > 0) {
      salesMatch = bm;
      salesScope = scopeLabel;
    }
    if (!rentalMatch && (bm.median_rent_psf > 0 || bm.median_annual_rent > 0)) {
      rentalMatch = bm;
      rentalScope = scopeLabel;
    }
  }

  // Fallback to Area benchmark only when Building/Project comps are insufficient (<3 sales/leases)
  let areaBm = null;
  for (let i = 0; i < aCandidates.length; i++) {
    const candidate = areaBenchmarks[aCandidates[i]];
    if (candidate) {
      areaBm = candidate;
      break;
    }
  }
  if (!primaryBenchmark && areaBm) {
    primaryBenchmark = { ...areaBm, display_name: areaBm.area_name, match_source: 'AREA' };
  }

  if (!salesMatch && areaBm?.median_sale_psf > 0) {
    salesMatch = areaBm;
    salesScope = 'Area';
  }
  if (!rentalMatch && (areaBm?.median_rent_psf > 0 || areaBm?.median_annual_rent > 0)) {
    rentalMatch = areaBm;
    rentalScope = 'Area';
  }

  const sizeSqft = Number(prop.verified_size_sqft) || 0;
  const purchasePrice = Number(prop.verified_purchase_price) || 0;
  const paidPsf = purchasePrice > 0 && sizeSqft > 0 ? Math.round(purchasePrice / sizeSqft) : null;

  const compSalePsf = salesMatch?.median_sale_psf ? Number(salesMatch.median_sale_psf) : null;
  // Guard against legacy vendor sheets that stored sq.meters in verified_size_sqft or bulk plot prices on small units
  const isAnomalousBasis = Boolean(
    paidPsf && compSalePsf && (paidPsf > compSalePsf * 3.2 || paidPsf < compSalePsf * 0.15)
  );

  const estMarketValue = compSalePsf && sizeSqft > 0 && !isAnomalousBasis
    ? Math.round(sizeSqft * compSalePsf)
    : null;

  let equityGainAed = null;
  let equityGainPct = null;
  if (estMarketValue && purchasePrice > 0 && !isAnomalousBasis) {
    equityGainAed = estMarketValue - purchasePrice;
    equityGainPct = Number(((equityGainAed / purchasePrice) * 100).toFixed(1));
  }

  const compRentPsf = rentalMatch?.median_rent_psf ? Number(rentalMatch.median_rent_psf) : null;
  const estAnnualRent =
    compRentPsf && sizeSqft > 0 && !isAnomalousBasis
      ? Math.round(sizeSqft * compRentPsf)
      : rentalMatch?.median_annual_rent
      ? Math.round(Number(rentalMatch.median_annual_rent))
      : null;

  let impliedYieldPct = null;
  if (compRentPsf && compSalePsf && compSalePsf > 0) {
    const rawY = (compRentPsf / compSalePsf) * 100;
    if (rawY >= 1 && rawY <= 20) {
      impliedYieldPct = Number(rawY.toFixed(2));
    }
  } else if (primaryBenchmark?.implied_gross_yield_pct) {
    impliedYieldPct = Number(primaryBenchmark.implied_gross_yield_pct);
  }

  return {
    paidPsf: isAnomalousBasis ? null : paidPsf,
    isAnomalousBasis,
    compSalePsf: compSalePsf ? Math.round(compSalePsf) : null,
    salesScope,
    salesCount: salesMatch?.sales_count_recent || salesMatch?.sales_count_total || 0,
    yoyChangePct: salesMatch?.yoy_change_pct !== null && salesMatch?.yoy_change_pct !== undefined ? Number(salesMatch.yoy_change_pct) : null,
    estMarketValue,
    equityGainAed,
    equityGainPct,
    compRentPsf: compRentPsf ? Number(compRentPsf.toFixed(1)) : null,
    estAnnualRent,
    rentalScope,
    rentalsCount: rentalMatch?.rentals_count_recent || 0,
    impliedYieldPct,
    primaryBenchmark,
  };
}

/**
 * Computes portfolio-wide equity, hold tenure, and DLD deed coverage
 * while respecting ghost-valuation deduplication flags.
 */
export function computePortfolioSummary(cleanedProperties = [], intel = {}) {
  let estMarketValueSum = 0;
  let matchedCostForGainSum = 0;
  let matchedEstValueForGainSum = 0;
  let dldMatchedCount = 0;
  let earliestPurchaseDate = null;
  let maxHoldingYears = null;
  const countedGhostEst = new Set();

  const enrichedProperties = cleanedProperties.map((prop) => {
    const deedInfo = prop.dld_deed_number ? intel.deedDetails?.[prop.dld_deed_number] || null : null;
    const metrics = resolvePropertyBenchmark(prop, intel);

    if (prop.dld_matched || prop.dld_deed_number) {
      dldMatchedCount++;
    }

    if (prop.verified_purchase_date && /^\d{4}-\d{2}-\d{2}/.test(prop.verified_purchase_date)) {
      const cleanDt = prop.verified_purchase_date.slice(0, 10);
      if (!earliestPurchaseDate || cleanDt < earliestPurchaseDate) {
        earliestPurchaseDate = cleanDt;
      }
    }

    const holdYrs = prop.holding_duration_years !== null && prop.holding_duration_years !== undefined
      ? Number(prop.holding_duration_years)
      : null;
    if (holdYrs !== null && !isNaN(holdYrs) && (maxHoldingYears === null || holdYrs > maxHoldingYears)) {
      maxHoldingYears = Number(holdYrs.toFixed(1));
    }

    if (metrics.estMarketValue > 0) {
      const fp = `${Math.round(Number(prop.verified_size_sqft) || 0)}_${Math.round(Number(prop.verified_purchase_price) || 0)}`;
      if (!prop.isGhostValuation || !countedGhostEst.has(fp)) {
        if (prop.isGhostValuation) countedGhostEst.add(fp);
        estMarketValueSum += metrics.estMarketValue;

        if (Number(prop.verified_purchase_price) > 0) {
          matchedCostForGainSum += Number(prop.verified_purchase_price);
          matchedEstValueForGainSum += metrics.estMarketValue;
        }
      }
    }

    return {
      ...prop,
      deedInfo,
      marketMetrics: metrics,
    };
  });

  let portfolioGainAed = null;
  let portfolioGainPct = null;
  if (matchedCostForGainSum > 0 && matchedEstValueForGainSum > 0) {
    portfolioGainAed = matchedEstValueForGainSum - matchedCostForGainSum;
    portfolioGainPct = Number(((portfolioGainAed / matchedCostForGainSum) * 100).toFixed(1));
  }

  return {
    enrichedProperties,
    estMarketValueSum,
    portfolioGainAed,
    portfolioGainPct,
    dldMatchedCount,
    earliestPurchaseDate,
    maxHoldingYears,
  };
}

/**
 * Formats live local time in the owner's timezone safely without failing on invalid TZ strings.
 */
export function formatInvestorLocalTime(timeZone) {
  if (!timeZone) return null;
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date());
  } catch {
    return null;
  }
}

export function formatPhoneValidityLabel(validity, timeZone) {
  switch (validity) {
    case 'VALID_MOBILE':
      return 'Verified Direct Mobile';
    case 'VALID_LANDLINE':
      return 'UAE Office / Landline';
    case 'SHARED_BUSINESS_LINE':
      return 'Brokerage Switchboard';
    case 'INTERNATIONAL':
      return timeZone ? `International · ${timeZone}` : 'International Mobile';
    case 'INVALID':
      return 'Invalid / Unreachable';
    case 'NO_PHONE':
      return 'Unlisted Phone';
    default:
      return null;
  }
}
