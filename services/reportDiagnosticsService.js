export function buildReportDiagnostics(report = {}) {
  const stages = Array.isArray(report.stages) ? report.stages : [];
  const materials = stages.flatMap(stage => (stage.materials || []).map(item => ({ ...item, stage: stage.name, stageId: stage.id })));
  const tools = stages.flatMap(stage => (stage.tools || []).map(item => ({ ...item, stage: stage.name, stageId: stage.id })));
  const labor = stages.flatMap(stage => (stage.labor || []).map(item => ({ ...item, stage: stage.name, stageId: stage.id })));
  const allItems = [
    ...materials.map(item => ({ ...item, kind: "material" })),
    ...tools.map(item => ({ ...item, kind: "equipment" })),
    ...labor.map(item => ({ ...item, kind: "labor" }))
  ];
  const total = report.totalEstimatedCost || {};
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};
  const priceCompleteness = report.priceCompleteness || {};
  const rawMissingPrices = [
    ...missingRows(priceCompleteness.missingMaterialPrices, "material"),
    ...missingRows(priceCompleteness.missingEquipmentPrices, "equipment"),
    ...missingRows(priceCompleteness.missingLaborPrices, "labor"),
    ...allItems.filter(item => item.priceMissing).map(item => itemDiagnostic(item, "missing_flag"))
  ];
  const missingPrices = dedupeDiagnostics(rawMissingPrices);
  const fallbackUsed = dedupeDiagnostics(allItems
    .filter(item => item.fallbackUsed || /fallback/i.test(String(item.priceSource || item.rateSource || item.source || "")) || item.priceSourceType === "catalog_fallback" || item.rateSourceType === "catalog_fallback")
    .map(item => itemDiagnostic(item, "fallback")));
  const providerPrices = allItems
    .filter(item => hasProviderTrace(item))
    .map(item => itemDiagnostic(item, "provider"));
  const missingInputs = accuracy.missingInputs || [];
  const coefficientTrace = coefficientRows(report);
  const blockers = buildBlockers({ total, missingPrices, fallbackUsed, providerPrices, missingInputs, accuracy, coefficientTrace });
  const score = qualityScore({ total, missingPrices, fallbackUsed, providerPrices, missingInputs, accuracy, blockers });

  return {
    generatedAt: new Date().toISOString(),
    status: total.isPartial || priceCompleteness.complete === false ? "PARTIAL" : "COMPLETE",
    score,
    level: score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D",
    partialReasons: partialReasons({ total, missingPrices, fallbackUsed, missingInputs, priceCompleteness }),
    blockers,
    missingPrices,
    fallbackUsed,
    providerPrices,
    coefficientTrace,
    accuracy: {
      level: accuracy.level || null,
      score: accuracy.score || null,
      label: accuracy.label || null,
      geometrySource: accuracy.geometrySource || report.geometryMetrics?.source || null,
      missingInputs
    },
    counts: {
      materials: materials.length,
      equipment: tools.length,
      labor: labor.length,
      missingPrices: missingPrices.length,
      fallbackUsed: fallbackUsed.length,
      providerPrices: providerPrices.length,
      missingInputs: missingInputs.length
    },
    adminActions: adminActions({ missingPrices, fallbackUsed, providerPrices, missingInputs, blockers })
  };
}

export function buildReportQualitySummary(reports = []) {
  const diagnostics = reports.map(report => report.diagnostics || buildReportDiagnostics(report.response || report));
  const missingMap = new Map();
  const fallbackMap = new Map();
  const blockerMap = new Map();
  diagnostics.forEach(item => {
    item.missingPrices.forEach(row => addCount(missingMap, row.key || row.name || "unknown", row.name || row.key || "unknown"));
    item.fallbackUsed.forEach(row => addCount(fallbackMap, row.key || row.name || "unknown", row.name || row.key || "unknown"));
    item.blockers.forEach(row => addCount(blockerMap, row.code, row.label));
  });
  return {
    averageScore: diagnostics.length ? Math.round(diagnostics.reduce((sum, item) => sum + item.score, 0) / diagnostics.length) : 0,
    complete: diagnostics.filter(item => item.status === "COMPLETE").length,
    partial: diagnostics.filter(item => item.status === "PARTIAL").length,
    totalMissingPrices: diagnostics.reduce((sum, item) => sum + item.counts.missingPrices, 0),
    totalFallbackUsed: diagnostics.reduce((sum, item) => sum + item.counts.fallbackUsed, 0),
    totalProviderPrices: diagnostics.reduce((sum, item) => sum + item.counts.providerPrices, 0),
    topMissingPrices: topCounts(missingMap),
    topFallbacks: topCounts(fallbackMap),
    topBlockers: topCounts(blockerMap),
    needsReview: reports
      .map((report, index) => compactNeedsReview(report, diagnostics[index]))
      .filter(report => report.diagnostics.status === "PARTIAL" || report.diagnostics.score < 75 || report.diagnostics.blockers.length)
      .slice(0, 12)
  };
}

function compactNeedsReview(report, diagnostics) {
  return {
    id: report.id,
    title: report.title,
    city: report.city,
    area: report.area,
    createdAt: report.createdAt,
    totalCostAmount: report.totalCostAmount,
    totalCostCurrency: report.totalCostCurrency,
    diagnostics: {
      status: diagnostics.status,
      score: diagnostics.score,
      level: diagnostics.level,
      partialReasons: diagnostics.partialReasons.slice(0, 3),
      counts: diagnostics.counts,
      blockers: diagnostics.blockers.slice(0, 5),
      adminActions: diagnostics.adminActions.slice(0, 5)
    }
  };
}

function missingRows(rows = [], kind) {
  return (Array.isArray(rows) ? rows : []).map(item => ({
    kind,
    key: item.key || item.normKey || item.name || "",
    name: item.name || item.role || item.key || "Noma’lum",
    quantity: item.quantity ?? null,
    unit: item.unit || "",
    stage: item.stage || "",
    reason: item.reason || item.missingReason || "Verified provider narxi topilmadi",
    sourceType: "missing"
  }));
}

function itemDiagnostic(item, sourceType) {
  const providerSamples = item.providerSamples || [];
  return {
    kind: item.kind,
    key: item.key || item.normKey || item.name || "",
    name: item.name || item.role || item.key || "Noma’lum",
    stage: item.stage || "",
    quantity: item.quantity ?? item.baseQuantity ?? null,
    unit: item.unit || "",
    estimatedCost: item.estimatedCost ?? null,
    unitPrice: item.unitPrice ?? item.pricePerDay ?? item.rate ?? null,
    priceUnit: item.priceUnit || "",
    source: item.priceSource || item.rateSource || item.source || "",
    sourceType: item.priceSourceType || item.rateSourceType || sourceType,
    reason: item.missingReason || "",
    fallbackUsed: Boolean(item.fallbackUsed),
    provider: item.rateProvider || item.provider || providerSamples[0]?.provider || null,
    providerSamples,
    marketStats: item.marketStats || null,
    conversion: item.priceConversionBasis || null
  };
}

function hasProviderTrace(item) {
  const sourceType = item.priceSourceType || item.rateSourceType || "";
  return sourceType === "market_aggregate" || sourceType === "verified_listing" || Boolean(item.rateProvider) || Boolean((item.providerSamples || []).length);
}

function coefficientRows(report) {
  const factors = report.engineeringFactors || {};
  const breakdown = report.costBreakdown || {};
  return [
    ["Region labor", factors.regionLaborCoef, "Hudud bo‘yicha ish haqi koeffitsienti"],
    ["Region transport", factors.regionTransportCoef, "Hudud bo‘yicha transport koeffitsienti"],
    ["Floor complexity", factors.floorComplexityCoef, "Qavat/murakkablik koeffitsienti"],
    ["Seismic", factors.seismicCoef, `Seysmik zona: ${factors.seismicZone || "-"}`],
    ["Soil risk", factors.soilRiskCoef, `Grunt riski: ${factors.soilType || "-"}`],
    ["Contingency", factors.contingencyRate, "Risk/zaxira stavkasi"],
    ["Transport cost", breakdown.transportCost?.amount, "Transport summa"],
    ["Contingency cost", breakdown.contingencyCost?.amount, "Risk/zaxira summa"]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "").map(([label, value, note]) => ({ label, value, note }));
}

function partialReasons({ total, missingPrices, fallbackUsed, missingInputs, priceCompleteness }) {
  const reasons = [];
  if (total.isPartial || priceCompleteness.complete === false) reasons.push("Ayrim narxlar verified provider manbasidan kelmagan.");
  if (missingPrices.length) reasons.push(`${missingPrices.length} ta material/texnika/ish narxi topilmadi.`);
  if (fallbackUsed.length) reasons.push(`${fallbackUsed.length} ta qatorda BuildAI fallback narxi ishlatilgan.`);
  if (missingInputs.length) reasons.push(`${missingInputs.length} ta engineering input yetishmayapti.`);
  return reasons.length ? reasons : ["Report to‘liq narx manbalari bilan hisoblangan."];
}

function buildBlockers({ missingPrices, fallbackUsed, providerPrices, missingInputs, accuracy, coefficientTrace }) {
  const blockers = [];
  if (missingPrices.length) blockers.push(blocker("missing_prices", "Missing provider prices", missingPrices.length, "Seller listing yoki price history qo‘shish kerak."));
  if (fallbackUsed.length) blockers.push(blocker("fallback_prices", "Fallback prices used", fallbackUsed.length, "Fallback narxlarni verified provider narxlari bilan almashtiring."));
  if (!providerPrices.length) blockers.push(blocker("provider_trace_absent", "Provider trace yo‘q", 1, "Reportda verified provider sample ko‘rinmadi."));
  if (missingInputs.length) blockers.push(blocker("missing_inputs", "Engineering inputs missing", missingInputs.length, missingInputs.slice(0, 5).join(", ")));
  if (Number(accuracy.score || 0) && Number(accuracy.score || 0) < 70) blockers.push(blocker("low_accuracy", "Accuracy past", accuracy.score, "Planner/geometry va engineering inputlarni to‘ldirish kerak."));
  if (!coefficientTrace.length) blockers.push(blocker("coefficient_trace_missing", "Coefficient trace yo‘q", 1, "Engineering factors reportga yozilmagan."));
  return blockers;
}

function blocker(code, label, count, note) {
  return { code, label, count, note };
}

function qualityScore({ total, missingPrices, fallbackUsed, providerPrices, missingInputs, accuracy, blockers }) {
  let score = 100;
  score -= Math.min(45, missingPrices.length * 4);
  score -= Math.min(18, fallbackUsed.length * 2);
  score -= Math.min(20, missingInputs.length * 4);
  if (total.isPartial) score -= 12;
  if (!providerPrices.length) score -= 10;
  if (accuracy.score) score = Math.round((score + Number(accuracy.score)) / 2);
  score -= blockers.filter(item => item.code === "provider_trace_absent").length * 4;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function adminActions({ missingPrices, fallbackUsed, providerPrices, missingInputs, blockers }) {
  const actions = [];
  if (missingPrices.length) actions.push({ type: "marketplace_gap", label: "Missing narxlar bo‘yicha seller listing qo‘shish", count: missingPrices.length });
  if (fallbackUsed.length) actions.push({ type: "replace_fallback", label: "Fallback qatorlarni verified provider narxiga almashtirish", count: fallbackUsed.length });
  if (!providerPrices.length) actions.push({ type: "provider_sourcing", label: "Provider price sample yig‘ish", count: 1 });
  if (missingInputs.length) actions.push({ type: "input_quality", label: "User/project inputlarini to‘ldirish", count: missingInputs.length });
  if (blockers.some(item => item.code === "low_accuracy")) actions.push({ type: "recalculate", label: "Yangi inputlar bilan qayta hisoblash", count: 1 });
  return actions;
}

function dedupeDiagnostics(rows) {
  const map = new Map();
  rows.forEach(row => {
    const key = `${row.kind}:${row.key || row.name}:${row.stage || ""}:${row.sourceType || ""}`;
    if (!map.has(key)) map.set(key, row);
  });
  return [...map.values()];
}

function addCount(map, key, label) {
  const row = map.get(key) || { key, label, count: 0 };
  row.count += 1;
  map.set(key, row);
}

function topCounts(map) {
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 8);
}
