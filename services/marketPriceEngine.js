const PRICE_EXPIRY_DAYS = 21;

const nearbyRegionDeliveryPercent = {
  "Toshkent->Toshkent viloyati": 0.03,
  "Toshkent viloyati->Toshkent": 0.03
};

export function priceValidTo(from = new Date(), days = PRICE_EXPIRY_DAYS) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return date;
}

export function aggregateMarketPrices(rows, {
  targetRegion,
  amountOf,
  unitOf,
  currencyOf = row => row.currency || "UZS",
  sourceOf = row => row.source || "PriceHistory",
  providerOf = row => row.listing?.supplier || row.supplier || null,
  listingOf = row => row.listing || row,
  validFromOf = row => row.validFrom || row.updatedAt || row.createdAt || new Date(),
  regionOf = row => row.region || row.city || "default"
} = {}) {
  const now = Date.now();
  const normalizedRows = rows
    .map(row => {
      const baseAmount = Number(amountOf(row));
      if (!Number.isFinite(baseAmount) || baseAmount <= 0) return null;

      const region = regionOf(row);
      const provider = providerOf(row);
      const listing = listingOf(row);
      const delivery = deliveryAdjustment(region, targetRegion, provider);
      const adjustedAmount = Math.round(baseAmount * (1 + delivery.percent));
      const recency = recencyWeight(validFromOf(row), now);
      const trust = providerTrustWeight(provider, listing);
      const regionWeight = region === targetRegion ? 1.15 : region === "default" ? 0.82 : 0.72;
      const weight = +(recency * trust * regionWeight).toFixed(4);

      return {
        row,
        amount: adjustedAmount,
        baseAmount,
        unit: unitOf(row),
        currency: currencyOf(row),
        source: sourceOf(row),
        region,
        weight,
        trustWeight: trust,
        recencyWeight: recency,
        regionWeight,
        deliveryAdjustment: delivery,
        provider: provider ? {
          name: provider.name || listing?.business || null,
          trust: provider.trust ?? null,
          rating: provider.rating ?? null,
          delivery: provider.delivery || null
        } : listing ? {
          name: listing.business || null,
          trust: null,
          rating: null,
          delivery: null
        } : null
      };
    })
    .filter(Boolean);

  const filtered = trimOutliers(normalizedRows);
  if (!filtered.length) return null;

  const amounts = filtered.map(item => item.amount).sort((a, b) => a - b);
  const totalWeight = filtered.reduce((sum, item) => sum + item.weight, 0) || filtered.length;
  const weightedAverage = Math.round(
    filtered.reduce((sum, item) => sum + item.amount * item.weight, 0) / totalWeight
  );
  const average = Math.round(filtered.reduce((sum, item) => sum + item.amount, 0) / filtered.length);
  const median = medianOf(amounts);
  const chosen = weightedAverage || median || average;
  const freshest = [...filtered].sort((a, b) => b.weight - a.weight)[0];

  return {
    amount: chosen,
    min: amounts[0],
    max: amounts[amounts.length - 1],
    average,
    median,
    weightedAverage,
    currency: freshest.currency || "UZS",
    unit: freshest.unit,
    sampleCount: filtered.length,
    ignoredOutlierCount: normalizedRows.length - filtered.length,
    source: `MarketPrice:${filtered.length} verified sample${filtered.length > 1 ? "s" : ""}`,
    sourceType: "market_aggregate",
    realProviderPrice: true,
    pricingMethod: "trust_recency_region_weighted_average",
    providerSamples: filtered.map(item => ({
      listingId: item.row?.listingId || item.row?.id || item.row?.listing?.id || null,
      source: item.source,
      region: item.region,
      baseAmount: item.baseAmount,
      adjustedAmount: item.amount,
      weight: item.weight,
      provider: item.provider,
      deliveryAdjustment: item.deliveryAdjustment
    }))
  };
}

export function deliveryAdjustment(sourceRegion, targetRegion, provider = null) {
  if (!sourceRegion || !targetRegion || sourceRegion === targetRegion) {
    return { percent: 0, reason: "same_region" };
  }
  if (sourceRegion === "default") {
    return { percent: 0.05, reason: "default_region_distribution" };
  }
  const exact = nearbyRegionDeliveryPercent[`${sourceRegion}->${targetRegion}`];
  if (exact !== undefined) return { percent: exact, reason: "nearby_region_adjustment" };
  if (provider?.delivery && /bepul|free/i.test(provider.delivery)) {
    return { percent: 0, reason: "provider_delivery_marked_free" };
  }
  return { percent: 0.08, reason: "cross_region_delivery_estimate" };
}

function providerTrustWeight(provider, listing) {
  const trust = Number(provider?.trust);
  const rating = Number(provider?.rating);
  const stock = Number(listing?.stock);
  const trustScore = Number.isFinite(trust) ? Math.max(0.45, Math.min(1.25, trust / 80)) : 0.85;
  const ratingScore = Number.isFinite(rating) ? Math.max(0.7, Math.min(1.18, rating / 4.4)) : 0.92;
  const stockScore = Number.isFinite(stock) && stock > 0 ? 1.04 : 0.86;
  return +(trustScore * ratingScore * stockScore).toFixed(4);
}

function recencyWeight(date, now) {
  const then = new Date(date).getTime();
  if (!Number.isFinite(then)) return 0.75;
  const ageDays = Math.max(0, (now - then) / 86400000);
  if (ageDays <= 3) return 1.15;
  if (ageDays <= 10) return 1;
  if (ageDays <= PRICE_EXPIRY_DAYS) return 0.78;
  return 0.45;
}

function trimOutliers(items) {
  if (items.length < 4) return items;
  const amounts = items.map(item => item.amount).sort((a, b) => a - b);
  const q1 = percentile(amounts, 0.25);
  const q3 = percentile(amounts, 0.75);
  const iqr = q3 - q1;
  const low = q1 - iqr * 1.5;
  const high = q3 + iqr * 1.5;
  return items.filter(item => item.amount >= low && item.amount <= high);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function medianOf(sorted) {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}
