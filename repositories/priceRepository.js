import { buildMaterialNormIndex } from "../services/datasetIndex.js";
import { aggregateMarketPrices, priceValidTo } from "../services/marketPriceEngine.js";
import { convertListingPriceToCanonical, getMaterialUnitRule, normalizeRegion } from "../services/unitConversion.js";
import { prisma } from "./prismaClient.js";

const materialToPriceUnit = {
  cement_m400: "qop",
  brick_standard: "dona",
  gazoblok: "blok/dona",
  rebar_a3: "tonna",
  concrete_m200: "m³",
  concrete_m300: "m³",
  sand: "m³",
  gravel: "m³",
  roof_metal_tiles: "m²",
  roof_flat_membrane: "m²",
  windows: "ta",
  electrical_cable: "m",
  electrical_socket: "ta",
  electrical_fittings: "m",
  plumbing_pipe: "m",
  plumbing_fittings: "ta"
};

const fallbackSeedSource = "Initial BuildAI fallback seed";
const providerPriceMaxAgeMs = 21 * 24 * 60 * 60 * 1000;

const listingMaterialMatchers = [
  { key: "cement_m400", pattern: /sement|cement|m400|m500/i },
  { key: "gazoblok", pattern: /gazoblok|gazobeton|aerobeton|blok/i },
  { key: "brick_standard", pattern: /g['‘’`]?isht|gisht|kirpich|brick/i },
  { key: "rebar_a3", pattern: /armatura|rebar|a500|a3|12|16/i },
  { key: "concrete_m300", pattern: /m300/i },
  { key: "concrete_m200", pattern: /beton|concrete|m200|m250/i },
  { key: "sand", pattern: /qum|sand/i },
  { key: "gravel", pattern: /shag['‘’`]?al|shagal|graviy|gravel/i },
  { key: "roof_metal_tiles", pattern: /metallocherepitsa|cherepitsa|metal.*tom|roof/i },
  { key: "roof_flat_membrane", pattern: /membrana|gidroizolyatsiya|yassi tom/i },
  { key: "windows", pattern: /deraza|eshik|window|door|pvc/i },
  { key: "electrical_cable", pattern: /elektr.*kabel|kabel|vvg|nym|3x2\.?5|3x1\.?5|5x6/i },
  { key: "electrical_socket", pattern: /rozetka|kalit|avtomat|montaj quti|podrozetnik|switch|socket/i },
  { key: "electrical_fittings", pattern: /gofra|kabel.?kanal|elektr.*fiting|elektr.*sarf/i },
  { key: "plumbing_pipe", pattern: /ppr|pvc|kanalizatsiya.*quvur|suv.*quvur|quvur|truba|pipe/i },
  { key: "plumbing_fittings", pattern: /fiting|fitting|kran|kollektor|mufta|ugolnik|santexnika.*sarf/i }
];

export async function getCurrentPriceBook(region = "Toshkent") {
  const normalizedRegion = normalizeRegion(region);
  const now = new Date();
  const rows = await prisma.priceHistory.findMany({
    where: {
      AND: [
        { validFrom: { lte: now } },
        { OR: [{ validTo: null }, { validTo: { gte: now } }] }
      ]
    },
    include: { material: true, listing: { include: { supplier: true } } },
    orderBy: [{ region: "desc" }, { validFrom: "desc" }]
  }).catch(() => []);

  const priceBook = {};
  const grouped = new Map();
  const groupedListingIds = new Set();
  const pushGroupedPrice = (key, normalized) => {
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(normalized);
  };

  for (const row of rows.filter(row => row.source !== fallbackSeedSource)) {
    if (row.listingId && row.listing?.status !== "VERIFIED") {
      continue;
    }
    if (row.listingId && !row.validTo && now.getTime() - new Date(row.validFrom).getTime() > providerPriceMaxAgeMs) {
      continue;
    }
    const key = row.material.key;
    let canonicalPrice;
    try {
      canonicalPrice = convertListingPriceToCanonical({
        materialKey: key,
        amount: row.amount,
        unit: row.unit
      });
    } catch (error) {
      continue;
    }
    const normalized = {
      ...row,
      canonicalAmount: canonicalPrice.amount,
      canonicalUnit: canonicalPrice.unit,
      conversionBasis: canonicalPrice.conversionBasis,
      densityKgPerM3: canonicalPrice.densityKgPerM3,
      densitySource: canonicalPrice.densitySource,
      densityNote: canonicalPrice.densityNote
    };
    if (row.listingId) groupedListingIds.add(row.listingId);
    pushGroupedPrice(key, normalized);
  }

  const directListings = await prisma.listing.findMany({
    where: {
      type: "MATERIAL",
      status: "VERIFIED",
      materialKey: { not: null }
    },
    include: { supplier: true },
    orderBy: [{ city: "desc" }, { updatedAt: "desc" }]
  }).catch(() => []);

  for (const listing of directListings) {
    if (!listing.materialKey || groupedListingIds.has(listing.id)) continue;
    if (now.getTime() - new Date(listing.updatedAt).getTime() > providerPriceMaxAgeMs) continue;
    let canonicalPrice;
    try {
      canonicalPrice = convertListingPriceToCanonical({
        materialKey: listing.materialKey,
        amount: listing.price,
        unit: listing.unit
      });
    } catch {
      continue;
    }
    pushGroupedPrice(listing.materialKey, {
      id: `listing:${listing.id}`,
      listingId: listing.id,
      listing,
      region: listing.city,
      source: `Listing:${listing.business} (${listing.title})`,
      validFrom: listing.updatedAt,
      canonicalAmount: canonicalPrice.amount,
      canonicalUnit: canonicalPrice.unit,
      currency: "UZS",
      conversionBasis: canonicalPrice.conversionBasis,
      densityKgPerM3: canonicalPrice.densityKgPerM3,
      densitySource: canonicalPrice.densitySource,
      densityNote: canonicalPrice.densityNote
    });
  }

  for (const [key, groupRows] of grouped.entries()) {
    const aggregate = aggregateMarketPrices(groupRows, {
      targetRegion: normalizedRegion,
      amountOf: row => row.canonicalAmount,
      unitOf: row => row.canonicalUnit,
      sourceOf: row => row.source || "PriceHistory",
      providerOf: row => row.listing?.supplier || null,
      listingOf: row => row.listing || null,
      validFromOf: row => row.validFrom,
      regionOf: row => row.region
    });

    if (aggregate) {
      const densityMeta = groupRows.find(row => row.densityKgPerM3);
      priceBook[key] = {
        ...aggregate,
        conversionBasis: densityMeta?.conversionBasis || null,
        densityKgPerM3: densityMeta?.densityKgPerM3 || null,
        densitySource: densityMeta?.densitySource || null,
        densityNote: densityMeta?.densityNote || null
      };
    }
  }

  return priceBook;
}

export function resolveUnitPrice(normKey, fallbackKey, priceBook) {
  const dbPrice = priceBook[normKey];
  if (dbPrice) return dbPrice;

  return {
    amount: null,
    currency: "UZS",
    unit: getMaterialUnitRule(normKey).canonicalUnit || materialToPriceUnit[normKey] || null,
    source: "Real provider/listing narxi topilmadi",
    sourceType: "missing",
    realProviderPrice: false,
    missingReason: "Bu material uchun listing yoki real PriceHistory yozuvi hali yo‘q"
  };
}

export function inferMaterialNormKeyFromListing(listing) {
  if (listing.type !== "material") return null;
  if (listing.materialKey) return listing.materialKey;
  const text = `${listing.title || ""} ${listing.note || ""} ${listing.unit || ""}`;
  return listingMaterialMatchers.find(item => item.pattern.test(text))?.key || null;
}

export async function recordListingPrice(listing) {
  if (listing.type !== "material") {
    return {
      ok: false,
      reason: "Service/equipment narxi PriceHistoryga emas, verified Listing jadvalidan olinadi"
    };
  }
  if (!["VERIFIED", "Verified"].includes(listing.status)) {
    return {
      ok: false,
      reason: "Listing hali admin tomonidan VERIFIED qilinmagan"
    };
  }
  const normKey = inferMaterialNormKeyFromListing(listing);
  if (!normKey) {
    return {
      ok: false,
      reason: "Listing materiali dataset materialNorms bilan mos kelmadi"
    };
  }

  const norm = buildMaterialNormIndex()[normKey] || {
    key: normKey,
    name: listing.title,
    unit: listing.unit,
    scope: "provider_listing"
  };

  const material = await prisma.material.upsert({
    where: { key: normKey },
    update: {
      name: norm.name || listing.title,
      type: norm.scope || "provider_listing",
      defaultUnit: norm.unit || listing.unit
    },
    create: {
      key: normKey,
      name: norm.name || listing.title,
      type: norm.scope || "provider_listing",
      defaultUnit: norm.unit || listing.unit
    }
  });

  const convertedPrice = convertListingPriceToCanonical({
    materialKey: normKey,
    amount: listing.price,
    unit: listing.unit || materialToPriceUnit[normKey] || norm.unit
  });
  const densityText = convertedPrice.conversionBasis
    ? `; conversion=${convertedPrice.conversionBasis}; density=${convertedPrice.densityKgPerM3}kg/m3`
    : "";
  const source = `Listing:${listing.business} (${listing.title}) ${convertedPrice.originalAmount}/${convertedPrice.originalUnit} -> ${convertedPrice.amount}/${convertedPrice.unit}${densityText}`;
  await prisma.priceHistory.updateMany({
    where: {
      materialId: material.id,
      listingId: listing.id,
      region: listing.city,
      validTo: null,
      source: { startsWith: "Listing:" }
    },
    data: { validTo: new Date() }
  });

  await prisma.priceHistory.create({
    data: {
      materialId: material.id,
      listingId: listing.id,
      region: listing.city,
      unit: convertedPrice.unit,
      amount: convertedPrice.amount,
      currency: "UZS",
      source,
      validTo: priceValidTo()
    }
  });

  return { ok: true, normKey, source };
}

export async function deactivateListingPrice(listingId) {
  await prisma.priceHistory.updateMany({
    where: {
      listingId,
      validTo: null,
      source: { startsWith: "Listing:" }
    },
    data: { validTo: new Date() }
  });
}

export async function seedDefaultMaterialPrices(materialNorms = []) {
  for (const norm of materialNorms) {
    await prisma.material.upsert({
      where: { key: norm.key },
      update: {
        name: norm.name,
        type: norm.scope || null,
        defaultUnit: norm.unit
      },
      create: {
        key: norm.key,
        name: norm.name,
        type: norm.scope || null,
        defaultUnit: norm.unit
      }
    });
  }
}
