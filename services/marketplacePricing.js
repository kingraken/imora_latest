import { prisma } from "../repositories/prismaClient.js";
import { aggregateMarketPrices } from "./marketPriceEngine.js";

export const equipmentRateOptions = [
  { key: "excavator", label: "Ekskavator", unit: "kun" },
  { key: "mixer", label: "Beton mixer", unit: "kun" },
  { key: "truck", label: "Yuk mashina", unit: "kun" },
  { key: "crane", label: "Kran", unit: "kun" },
  { key: "tools", label: "Qurilish asboblari", unit: "kun" }
];

export const serviceRateOptions = [
  { key: "foundation", label: "Poydevorchi brigada", unit: "loyiha" },
  { key: "mason", label: "G‘isht teruvchi / devor ustasi", unit: "m²" },
  { key: "concrete", label: "Beton ustasi", unit: "loyiha" },
  { key: "roofer", label: "Tomchi usta", unit: "m²" },
  { key: "electric", label: "Elektrik", unit: "m²" },
  { key: "plumber", label: "Santexnik", unit: "m²" },
  { key: "plaster", label: "Suvoqchi / pardozchi", unit: "m²" },
  { key: "tiler", label: "Kafel ustasi", unit: "m²" }
];

const listingRateMaxAgeMs = 21 * 24 * 60 * 60 * 1000;

export function listMarketKeyOptions() {
  return {
    equipment: equipmentRateOptions,
    service: serviceRateOptions
  };
}

function toRateBook(rows, region) {
  const book = {};
  const groups = new Map();
  const now = Date.now();
  for (const row of rows) {
    if (!row.marketKey) continue;
    if (now - new Date(row.updatedAt).getTime() > listingRateMaxAgeMs) continue;
    if (!groups.has(row.marketKey)) groups.set(row.marketKey, []);
    groups.get(row.marketKey).push(row);
  }

  for (const [marketKey, groupRows] of groups.entries()) {
    const aggregate = aggregateMarketPrices(groupRows, {
      targetRegion: region,
      amountOf: row => row.price,
      unitOf: row => row.unit,
      sourceOf: row => `Listing:${row.business} (${row.title})`,
      providerOf: row => row.supplier || null,
      listingOf: row => row,
      validFromOf: row => row.updatedAt,
      regionOf: row => row.city
    });
    if (!aggregate) continue;
    const best = aggregate.providerSamples?.[0] || {};
    book[marketKey] = {
      amount: aggregate.amount,
      min: aggregate.min,
      max: aggregate.max,
      average: aggregate.average,
      median: aggregate.median,
      weightedAverage: aggregate.weightedAverage,
      sampleCount: aggregate.sampleCount,
      currency: aggregate.currency || "UZS",
      unit: aggregate.unit,
      source: aggregate.source,
      sourceType: aggregate.sourceType,
      pricingMethod: aggregate.pricingMethod,
      providerSamples: aggregate.providerSamples,
      listingId: best.listingId || null,
      provider: {
        business: best.provider?.name || groupRows[0]?.business,
        phone: groupRows[0]?.phone,
        city: best.region || groupRows[0]?.city,
        stock: groupRows[0]?.stock
      }
    };
  }
  return book;
}

export async function getVerifiedMarketRateBooks(region = "Toshkent") {
  const rows = await prisma.listing.findMany({
    where: {
      status: "VERIFIED",
      marketKey: { not: null }
    },
    include: { supplier: true },
    orderBy: [{ city: "desc" }, { updatedAt: "desc" }]
  }).catch(() => []);

  return {
    equipment: toRateBook(rows.filter(row => row.type === "EQUIPMENT"), region),
    service: toRateBook(rows.filter(row => row.type === "SERVICE"), region)
  };
}

export function missingRate(key, label, kind) {
  return {
    amount: null,
    currency: "UZS",
    unit: null,
    source: `Verified ${kind} listing narxi topilmadi`,
    sourceType: "missing",
    missingReason: `${label} uchun admin tasdiqlagan provider listing narxi yo‘q`
  };
}
