import { masterCatalog, suppliers } from "../data/buildaiCatalog.js";
import { buildMaterialNormIndex, materialNormTrace } from "./datasetIndex.js";
import { getVerifiedMarketRateBooks, missingRate } from "./marketplacePricing.js";
import { getCurrentPriceBook, resolveUnitPrice } from "../repositories/priceRepository.js";
import { buildEstimateAccuracy, buildGeometryMetrics, normalizeGeometryInput } from "./estimateAccuracy.js";
import { asPositiveNumber, cleanText } from "../utils/validation.js";

export const wallProfiles = {
  brick: { label: "Pishiq g‘isht", brickPerSqm: 145, cement: 1, sand: 1, concrete: 1, rebar: 1 },
  gazoblock: { label: "Gazoblok", brickPerSqm: 42, cement: 0.86, sand: 0.82, concrete: 1, rebar: 0.96 },
  monolith: { label: "Monolit karkas + to‘ldiruvchi devor", brickPerSqm: 38, cement: 1.16, sand: 1.05, concrete: 1.22, rebar: 1.28 }
};

export const foundationProfiles = {
  strip: { label: "Lentasimon poydevor", cement: 1, concrete: 1, rebar: 1, sand: 1, gravel: 1 },
  slab: { label: "Plita poydevor", cement: 1.12, concrete: 1.28, rebar: 1.32, sand: 1.1, gravel: 1.12 },
  pile: { label: "Qoziqli poydevor", cement: 1.08, concrete: 1.18, rebar: 1.38, sand: 0.92, gravel: 0.9 }
};

export const roofProfiles = {
  metal: { label: "Metallocherepitsa", areaCoef: 1.25, priceCoef: 1, extraConcrete: 0, extraRebar: 0 },
  soft: { label: "Yumshoq tom", areaCoef: 1.18, priceCoef: 1.12, extraConcrete: 0, extraRebar: 0 },
  flat: { label: "Yassi tom + gidroizolyatsiya", areaCoef: 1.08, priceCoef: 1.24, extraConcrete: 0.035, extraRebar: 0.002 }
};

function seismicCoef(zone) {
  if (Number(zone) >= 9) return { label: "9 ball", structural: 1.18, general: 1.06 };
  if (Number(zone) >= 8) return { label: "8 ball", structural: 1.1, general: 1.03 };
  return { label: "7 ball", structural: 1, general: 1 };
}

const materialWastePercent = {
  cement: 0.04,
  brick: 0.07,
  gazoblok: 0.05,
  rebar: 0.05,
  concrete: 0.03,
  sand: 0.06,
  gravel: 0.04,
  roof: 0.08,
  windows: 0.02,
  electrical: 0.10,
  plumbing: 0.08
};

const brickStandard90mmWallRate = {
  lengthMm: 250,
  widthMm: 120,
  heightMm: 90,
  referenceThicknessM: 0.4,
  calibratedPerSqm: 82,
  note: "250x120x90 mm g'isht, 40 sm devor uchun amaliy kalibrovka"
};

function wallUnitRate({ wallType, wall, wallNorm, wallThickness, nominalWallThickness, wallThicknessCoef }) {
  const normRate = Number(wallNorm.basePerSqm_wall || wall.brickPerSqm);

  if (wallType !== "brick") {
    return {
      rate: normRate * wallThicknessCoef,
      formulaRate: `${normRate} blok/m2 * thicknessCoef ${wallThicknessCoef.toFixed(2)}`,
      note: wallNorm.note || null
    };
  }

  const thickness = Number(wallThickness) || nominalWallThickness;
  const normAdjustedRate = normRate * wallThicknessCoef;
  const calibratedThicknessCoef = Math.max(
    0.55,
    Math.min(1.65, thickness / brickStandard90mmWallRate.referenceThicknessM)
  );
  const calibratedRate = brickStandard90mmWallRate.calibratedPerSqm * calibratedThicknessCoef;
  const rate = Math.max(normAdjustedRate, calibratedRate);

  return {
    rate,
    formulaRate: `max(${normRate} dona/m2 * thicknessCoef ${wallThicknessCoef.toFixed(2)}, ${brickStandard90mmWallRate.calibratedPerSqm} dona/m2 @ ${brickStandard90mmWallRate.referenceThicknessM}m * ${calibratedThicknessCoef.toFixed(2)})`,
    note: brickStandard90mmWallRate.note
  };
}

const regionLaborCoef = {
  toshkent: 1.15,
  samarqand: 1.02,
  "samarqand viloyati": 1.02,
  fargona: 0.96,
  "farg‘ona": 0.96,
  andijon: 0.95,
  namangan: 0.95,
  buxoro: 0.98,
  navoiy: 1.04,
  qashqadaryo: 0.96,
  surxondaryo: 0.94,
  xorazm: 0.95,
  qoraqalpogiston: 1.02,
  "qoraqalpog‘iston": 1.02,
  default: 1
};

const regionTransportCoef = {
  toshkent: 0.085,
  samarqand: 0.105,
  "samarqand viloyati": 0.105,
  fargona: 0.115,
  "farg‘ona": 0.115,
  andijon: 0.12,
  namangan: 0.12,
  buxoro: 0.13,
  navoiy: 0.145,
  qashqadaryo: 0.14,
  surxondaryo: 0.15,
  xorazm: 0.155,
  qoraqalpogiston: 0.17,
  "qoraqalpog‘iston": 0.17,
  default: 0.12
};

function cityKey(city = "") {
  return String(city || "").trim().toLowerCase().replace(/ʼ/g, "‘").replace(/'/g, "");
}

function floorComplexityCoef(floors) {
  const count = Number(floors) || 1;
  if (count >= 4) return 1.25;
  if (count >= 3) return 1.16;
  if (count >= 2) return 1.08;
  return 1;
}

function soilRiskCoef(project = {}) {
  const soil = String(project.geometry?.soil?.soilType || "").toLowerCase();
  const groundwater = String(project.geometry?.soil?.groundwaterLevel || "").toLowerCase();
  let coef = 1;
  const notes = [];
  if (/weak|loess|soft|qum|bo'sh|bo‘sh|unknown/.test(soil) || !soil) {
    coef += 0.04;
    notes.push(soil ? "grunt xavfi bor" : "grunt turi kiritilmagan");
  }
  if (/high|yuqori|1m|1\.5m/.test(groundwater)) {
    coef += 0.035;
    notes.push("yer osti suvi yuqori");
  }
  return { coef: +coef.toFixed(3), notes };
}

function buildEngineeringFactors(project, geometryMetrics, estimateAccuracy) {
  const key = cityKey(project.city);
  const floors = Number(project.floors) || 1;
  const seismic = seismicCoef(project.seismicZone);
  const floorCoef = floorComplexityCoef(floors);
  const soil = soilRiskCoef(project);
  const regionLabor = regionLaborCoef[key] || regionLaborCoef.default;
  const transportRate = regionTransportCoef[key] || regionTransportCoef.default;
  const accuracyRisk = estimateAccuracy?.level === "L3" ? 0.04 : estimateAccuracy?.level === "L2" ? 0.07 : 0.11;
  const contingencyRate = Math.min(0.18, +(accuracyRisk + (soil.coef - 1) * 0.6 + (floorCoef - 1) * 0.12).toFixed(3));
  return {
    version: "engineering-factors-v1",
    region: project.city || "Toshkent",
    regionLaborCoef: regionLabor,
    transportRate,
    floorComplexityCoef: floorCoef,
    seismic: {
      zone: project.seismicZone,
      label: seismic.label,
      structuralCoef: seismic.structural,
      generalCoef: seismic.general
    },
    soilRiskCoef: soil.coef,
    contingencyRate,
    geometrySource: geometryMetrics?.source || "concept_formula",
    materialWastePercent,
    notes: [
      `Ish haqi hudud koeffitsienti: ${regionLabor}`,
      `Transport ulushi: ${Math.round(transportRate * 100)}%`,
      `Qavat murakkabligi: ${floorCoef}`,
      `Seysmik zona: ${seismic.label}, structural ${seismic.structural}`,
      ...soil.notes
    ]
  };
}

export function normalizeProject(body) {
  const wallType = cleanText(body.wallType, "brick");
  const foundationType = cleanText(body.foundationType, "strip");
  const roofType = cleanText(body.roofType, "metal");
  const seismicZone = asPositiveNumber(body.seismicZone || 8, "Seysmik zona", 6, 10);

  return {
    prompt: cleanText(body.prompt),
    user: body.user || null,
    area: asPositiveNumber(body.area, "Maydon", 20, 1000),
    floors: asPositiveNumber(body.floors, "Qavat", 1, 5),
    rooms: asPositiveNumber(body.rooms, "Xona", 1, 30),
    budget: asPositiveNumber(body.budget || 1, "Budjet", 1, 100000),
    city: cleanText(body.city, "Toshkent"),
    style: cleanText(body.style, "Modern"),
    wallType: ["brick", "gazoblock", "monolith"].includes(wallType) ? wallType : "brick",
    foundationType: ["strip", "slab", "pile"].includes(foundationType) ? foundationType : "strip",
    roofType: ["metal", "soft", "flat"].includes(roofType) ? roofType : "metal",
    seismicZone,
    geometry: normalizeGeometryInput(body.geometry || {})
  };
}

export function normalizeConstructionAnalyzeInput(body) {
  const wallMap = { gazoblock: "gazoblock", brick: "brick", monolith: "monolith" };
  const roofMap = { metal_tile: "metal", metal: "metal", soft: "soft", flat: "flat" };
  const budgetMap = { economy: 450, standard: 900, premium: 1600, luxury: 2500 };
  const budgetRange = cleanText(body.budgetRange, "standard");

  return normalizeProject({
    prompt: cleanText(body.prompt, ""),
    area: body.area,
    floors: body.floors,
    rooms: body.rooms || Math.max(2, Math.ceil(Number(body.area || 100) / 35)),
    budget: budgetMap[budgetRange] || budgetMap.standard,
    city: cleanText(body.region || body.city, "Toshkent"),
    style: cleanText(body.style, "Modern"),
    wallType: wallMap[cleanText(body.wallMaterial, "brick")] || "brick",
    foundationType: cleanText(body.foundationType, "strip"),
    roofType: roofMap[cleanText(body.roofMaterial, "metal")] || "metal",
    seismicZone: body.seismicZone || 8,
    geometry: body.geometry || {}
  });
}

function pricedMaterial({
  key,
  normKey,
  fallbackPriceKey,
  name,
  type,
  qty,
  unit,
  basis,
  formula,
  normIndex,
  priceBook,
  priceMultiplier = 1
}) {
  const norm = normIndex[normKey] || null;
  const trace = materialNormTrace(norm) || {
    normKey: null,
    calibratedBy: null,
    normScope: null,
    note: null
  };
  const price = resolveUnitPrice(normKey, fallbackPriceKey, priceBook);
  const hasPrice = price.amount !== null && price.amount !== undefined && Number.isFinite(Number(price.amount));
  const effectiveAmount = hasPrice ? Number(price.amount) : null;
  const unitPrice = effectiveAmount === null ? null : Math.round(effectiveAmount * priceMultiplier);
  const quantity = Number(qty) || 0;

  return {
    key,
    normKey,
    fallbackPriceKey,
    name,
    type,
    qty: quantity,
    unit,
    unitPrice,
    total: unitPrice === null ? null : Math.round(quantity * unitPrice),
    basis,
    formula,
    calculationSource: norm ? "constructionKnowledge.materialNorms" : "project_input_estimate",
    calibratedBy: trace.calibratedBy,
    normScope: trace.normScope,
    normNote: trace.note,
    priceSource: price.source,
    priceSourceType: price.sourceType,
    pricingMethod: price.pricingMethod || null,
    marketStats: price.sampleCount ? {
      sampleCount: price.sampleCount,
      min: price.min,
      max: price.max,
      average: price.average,
      median: price.median,
      weightedAverage: price.weightedAverage,
      ignoredOutlierCount: price.ignoredOutlierCount || 0
    } : null,
    providerSamples: price.providerSamples || [],
    priceMissing: !hasPrice || price.sourceType === "missing",
    missingReason: price.missingReason || "Marketplace’da verified provider narxi hozircha yo‘q",
    priceUnit: price.unit || unit,
    priceConversionBasis: price.conversionBasis || null,
    densityKgPerM3: price.densityKgPerM3 || null,
    densitySource: price.densitySource || null,
    densityNote: price.densityNote || null,
    currency: price.currency || "UZS",
    fallbackUsed: false
  };
}

function applyMaterialWaste(material) {
  const wasteKey = material.fallbackPriceKey || material.key;
  const wastePercent = materialWastePercent[wasteKey] ?? materialWastePercent[material.key] ?? 0.05;
  const baseQty = Number(material.qty) || 0;
  const qty = material.unit === "tonna"
    ? +(baseQty * (1 + wastePercent)).toFixed(2)
    : Math.ceil(baseQty * (1 + wastePercent));
  return {
    ...material,
    baseQty,
    qty,
    wastePercent,
    wasteQty: +(qty - baseQty).toFixed(3),
    total: material.unitPrice === null ? null : Math.round(qty * material.unitPrice),
    formula: `${material.formula}; waste ${Math.round(wastePercent * 100)}% qo‘shildi`
  };
}

export function materialsCalc(
  project,
  { normIndex = buildMaterialNormIndex(), priceBook = {} } = {}
) {
  const { area, floors, rooms, style, wallType, foundationType, roofType, seismicZone } = project;
  const metrics = buildGeometryMetrics(project);
  const totalArea = metrics.totalArea;
  const coef = { Modern: 1.08, Minimal: 0.96, Classic: 1.12, Milliy: 1.15 }[style] || 1;
  const wall = wallProfiles[wallType] || wallProfiles.brick;
  const foundation = foundationProfiles[foundationType] || foundationProfiles.strip;
  const roof = roofProfiles[roofType] || roofProfiles.metal;
  const seismic = seismicCoef(seismicZone);
  const structuralCoef = seismic.structural;
  const generalCoef = seismic.general;
  const structureCoef = metrics.structure?.schemeCoef || { concrete: 1, rebar: 1, wall: 1 };
  const footprintArea = metrics.footprintArea;
  const wallArea = metrics.wallArea;
  const wallVolume = metrics.wallVolume || null;
  const nominalWallThickness = wallType === "gazoblock" ? 0.3 : wallType === "monolith" ? 0.25 : 0.38;
  const wallThicknessCoef = metrics.wallThickness
    ? Math.max(0.55, Math.min(1.65, Number(metrics.wallThickness) / nominalWallThickness))
    : 1;
  const metricSource = metrics.source === "planner_geometry" ? "planner geometriyasi" : "concept formula";
  const concreteNormKey = foundationType === "slab" ? "concrete_m300" : "concrete_m200";
  const wallNormKey = wallType === "gazoblock" ? "gazoblok" : "brick_standard";
  const roofNormKey = roofType === "flat" ? "roof_flat_membrane" : "roof_metal_tiles";

  const concreteNorm = normIndex[concreteNormKey] || {};
  const rebarNorm = normIndex.rebar_a3 || {};
  const wallNorm = normIndex[wallNormKey] || {};
  const cementNorm = normIndex.cement_m400 || {};
  const sandNorm = normIndex.sand || {};
  const gravelNorm = normIndex.gravel || {};
  const roofNorm = normIndex[roofNormKey] || {};

  const foundationConcrete = metrics.foundation?.concreteVolume || footprintArea * (concreteNorm.basePerSqm || 0.3);
  const concreteQty = Math.ceil(
    (foundationConcrete * foundation.concrete * structuralCoef * structureCoef.concrete) +
    (footprintArea * roof.extraConcrete)
  );
  const rebarKg = (footprintArea * (rebarNorm.basePerSqm || 15) * wall.rebar * foundation.rebar * structuralCoef) +
    (footprintArea * roof.extraRebar * 1000);
  const structuralRebarKg = rebarKg * structureCoef.rebar;
  const rebarQty = +(structuralRebarKg / 1000).toFixed(1);
  const wallRate = wallUnitRate({ wallType, wall, wallNorm, wallThickness: metrics.wallThickness, nominalWallThickness, wallThicknessCoef });
  const wallQty = Math.ceil(wallArea * wallRate.rate * structureCoef.wall);
  const cementKg = (concreteQty * (cementNorm.basePerM3_concrete || 350)) +
    (wallArea * (cementNorm.basePerSqm_wall || 18) * wall.cement * generalCoef);
  const cementBags = Math.ceil(cementKg / 50);
  const sandQty = Math.ceil(
    (concreteQty * (sandNorm.basePerM3_concrete || 0.75)) +
    (wallArea * (sandNorm.basePerSqm_wall || 0.05) * wall.sand * foundation.sand * generalCoef)
  );
  const gravelQty = Math.ceil(concreteQty * (gravelNorm.basePerM3_concrete || 0.85) * foundation.gravel * generalCoef);
  const roofQty = Math.ceil(metrics.roofArea || footprintArea * (roofNorm.wasteFactor || roof.areaCoef));
  const windowQty = metrics.windowCount + metrics.doorCount;
  const cableRoute = Math.ceil(metrics.mep?.cableRouteLength || totalArea * 1.65);
  const electricalPoints = Math.ceil(metrics.mep?.electricalPoints || totalArea / 7);
  const pipeRoute = Math.ceil(metrics.mep?.plumbingRouteLength || totalArea * 0.38);
  const plumbingFixtures = Math.ceil(metrics.mep?.plumbingFixtures || 4);

  const list = [
    pricedMaterial({
      key: "cement",
      normKey: "cement_m400",
      fallbackPriceKey: "cement",
      name: "Sement",
      type: "M400/M500",
      qty: cementBags,
      unit: "qop",
      basis: `${wall.label}, ${foundation.label}, ${metrics.structure?.scheme || "masonry"}, ${seismic.label}, live load ${metrics.structure?.liveLoadKpa || 2} kPa`,
      formula: `ceil((beton ${concreteQty} m3 * ${cementNorm.basePerM3_concrete || 350} kg + devor ${wallArea} m2 * ${cementNorm.basePerSqm_wall || 18} kg) / 50 kg qop)`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "brick",
      normKey: wallNormKey,
      fallbackPriceKey: wallType === "gazoblock" ? "gazoblok" : "brick",
      name: wall.label,
      type: wall.label,
      qty: wallQty,
      unit: wallType === "brick" ? "dona" : "blok/dona",
      basis: `Devor yuzasi ~${wallArea} m², hajm ${wallVolume || "n/a"} m³, tashqi qalinlik ${metrics.wallThickness || nominalWallThickness} m (${metricSource})`,
      formula: `ceil(${wallArea} m2 * ${wallRate.formulaRate} * wallCoef ${structureCoef.wall}); ${wallRate.note}`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "rebar",
      normKey: "rebar_a3",
      fallbackPriceKey: "rebar",
      name: "Armatura",
      type: "A500C 12-16 mm",
      qty: rebarQty,
      unit: "tonna",
      basis: `Poydevor/karkas, ${metrics.structure?.scheme || "masonry"} sxema, loadFactor ${metrics.structure?.loadFactor || 1}, seysmik ${seismic.label} (${metricSource})`,
      formula: `(${footprintArea} m2 footprint * ${rebarNorm.basePerSqm || 15} kg/m2 * structure/load/seismic coefficients) / 1000`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "concrete",
      normKey: concreteNormKey,
      fallbackPriceKey: "concrete",
      name: "Beton",
      type: foundationType === "slab" ? "M300" : "M200/M250",
      qty: concreteQty,
      unit: "m³",
      basis: `${foundation.label}, depth ${metrics.foundation?.depth || "-"}m, width ${metrics.foundation?.width || "-"}m, soil ${metrics.geometry.soil.soilType || "unknown"}, bearing ${metrics.geometry.soil.bearingCapacityKpa || "n/a"} kPa (${metricSource})`,
      formula: `ceil(foundation concrete ${foundationConcrete} m3 * poydevor/structure/load/seismic coefficients)`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "sand",
      normKey: "sand",
      fallbackPriceKey: "sand",
      name: "Qum",
      type: "Yuvilgan qurilish qumi",
      qty: sandQty,
      unit: "m³",
      basis: "Beton va devor qorishmasi",
      formula: `ceil(beton ${concreteQty} m3 * ${sandNorm.basePerM3_concrete || 0.75} + devor ${wallArea} m2 * ${sandNorm.basePerSqm_wall || 0.05})`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "gravel",
      normKey: "gravel",
      fallbackPriceKey: "gravel",
      name: "Shag‘al",
      type: "5-20 fraksiya",
      qty: gravelQty,
      unit: "m³",
      basis: "Beton va asos tayyorlash",
      formula: `ceil(beton ${concreteQty} m3 * ${gravelNorm.basePerM3_concrete || 0.85})`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "roof",
      normKey: roofNormKey,
      fallbackPriceKey: "roof",
      name: "Tom materiali",
      type: roof.label,
      qty: roofQty,
      unit: "m²",
      basis: `SHNQ 2.03.10-24 bo‘yicha tom turi alohida tekshiriladi (${metricSource})`,
      formula: `ceil(${metrics.roofArea || footprintArea} m2 tom yuzasi${metrics.geometry.roof.area ? "" : " / nishab koeffitsienti bilan"})`,
      normIndex,
      priceBook,
      priceMultiplier: coef * roof.priceCoef
    }),
    pricedMaterial({
      key: "windows",
      normKey: "windows",
      fallbackPriceKey: "windows",
      name: "Deraza/eshik",
      type: "PVC + metall eshik",
      qty: windowQty,
      unit: "ta",
      basis: metrics.geometry.openings.windowCount ? "Planner/opening payload bo‘yicha" : "Xona va qavat soni bo‘yicha starter hisob",
      formula: metrics.geometry.openings.windowCount ? `openings.windowCount = ${metrics.geometry.openings.windowCount}` : `max(8, rooms ${rooms} + floors ${floors} * 3)`,
      normIndex,
      priceBook,
      priceMultiplier: coef
    }),
    pricedMaterial({
      key: "electrical_cable",
      normKey: "electrical_cable",
      fallbackPriceKey: "electrical",
      name: "Elektr kabeli",
      type: "VVGng / NYM, kesim provider listingda",
      qty: cableRoute,
      unit: "m",
      basis: `${electricalPoints} elektr nuqta, route ${cableRoute} m (${metrics.mep?.source || "engineering_default"})`,
      formula: `ceil(cableRouteLength ${cableRoute} m; points ${electricalPoints})`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "electrical_socket",
      normKey: "electrical_socket",
      fallbackPriceKey: "electrical",
      name: "Rozetka/kalit/avtomat",
      type: "Elektr nuqtalari uchun komplekt",
      qty: electricalPoints,
      unit: "ta",
      basis: `${electricalPoints} elektr nuqta (${metrics.mep?.source || "engineering_default"})`,
      formula: `ceil(electricalPoints ${electricalPoints})`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "electrical_fittings",
      normKey: "electrical_fittings",
      fallbackPriceKey: "electrical",
      name: "Elektr sarf materiallari",
      type: "Gofra, kabel-kanal, klemmalar",
      qty: Math.ceil(cableRoute * 0.85),
      unit: "m",
      basis: `Kabel route ${cableRoute} m bo‘yicha sarf materiallari`,
      formula: `ceil(cableRouteLength ${cableRoute} m * 0.85)`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "plumbing_pipe",
      normKey: "plumbing_pipe",
      fallbackPriceKey: "plumbing",
      name: "Suv/kanalizatsiya quvuri",
      type: "PPR/PVC, diametr provider listingda",
      qty: pipeRoute,
      unit: "m",
      basis: `${plumbingFixtures} santexnika nuqta, route ${pipeRoute} m (${metrics.mep?.source || "engineering_default"})`,
      formula: `ceil(plumbingRouteLength ${pipeRoute} m; fixtures ${plumbingFixtures})`,
      normIndex,
      priceBook
    }),
    pricedMaterial({
      key: "plumbing_fittings",
      normKey: "plumbing_fittings",
      fallbackPriceKey: "plumbing",
      name: "Santexnika fittinglari",
      type: "Kran, mufta, ugolnik, kollektor",
      qty: plumbingFixtures,
      unit: "ta",
      basis: `${plumbingFixtures} santexnika nuqta (${metrics.mep?.source || "engineering_default"})`,
      formula: `ceil(plumbingFixtures ${plumbingFixtures})`,
      normIndex,
      priceBook
    })
  ];

  return list.map(applyMaterialWaste);
}

export function toolsCalc(project, { equipmentRateBook = {}, geometryMetrics = null } = {}) {
  const metrics = geometryMetrics || buildGeometryMetrics(project);
  const area = Number(metrics.footprintArea || project.area);
  const floors = Number(project.floors);
  const totalArea = metrics.totalArea;
  const digDays = Math.max(5, Math.ceil(Number(area) / 55) + 4);
  const concreteDays = Math.max(6, Math.ceil(totalArea / 40));
  const haulDays = Math.max(8, Math.ceil(totalArea / 30));
  const craneDays = Math.max(5, Number(floors) * 6);
  const tools = [
    { key: "excavator", name: "Ekskavator", category: "Texnika", qty: area > 120 ? 2 : 1, days: digDays, purpose: "Poydevor va yer qazish" },
    { key: "mixer", name: "Beton mixer", category: "Texnika", qty: floors >= 2 ? 2 : 1, days: concreteDays, purpose: "Beton quyish" },
    { key: "truck", name: "Yuk mashina", category: "Texnika", qty: area > 160 ? 3 : 2, days: haulDays, purpose: "Material tashish" },
    { key: "tools", name: "Perforator", category: "Asbob", qty: 2, days: Math.ceil(totalArea / 12), purpose: "Montaj ishlari" },
    { key: "tools", name: "Bolgarka", category: "Asbob", qty: 2, days: Math.ceil(totalArea / 14), purpose: "Metall kesish" },
    { key: "tools", name: "Lazer nivelir", category: "Asbob", qty: 1, days: Math.ceil(totalArea / 20), purpose: "Aniq o‘lchov" }
  ];

  if (Number(floors) >= 2) {
    tools.push({ key: "crane", name: "Kran", category: "Texnika", qty: 1, days: craneDays, purpose: "Yuk ko‘tarish" });
  }

  return tools.map(tool => {
    const rate = equipmentRateBook[tool.key] || missingRate(tool.key, tool.name, "equipment");
    const hasRate = rate.amount !== null && rate.amount !== undefined && Number.isFinite(Number(rate.amount));
    const pricePerDay = hasRate ? Number(rate.amount) : null;
    return {
      ...tool,
      pricePerDay,
      total: pricePerDay === null ? null : pricePerDay * tool.qty * tool.days,
      rateSource: rate.source,
      rateSourceType: rate.sourceType,
      rateListingId: rate.listingId || null,
      rateProvider: rate.provider || null,
      priceMissing: !hasRate,
      missingReason: rate.missingReason || "Marketplace’da verified texnika narxi hozircha yo‘q",
      fallbackUsed: false
    };
  });
}

export function mastersCalc(project, { serviceRateBook = {}, geometryMetrics = null } = {}) {
  const { roofType } = project;
  const metrics = geometryMetrics || buildGeometryMetrics(project);
  const totalArea = metrics.totalArea;
  const wallArea = metrics.wallArea;
  const roofArea = Math.round(metrics.roofArea || Number(project.area) * (roofProfiles[roofType]?.areaCoef || 1.2));
  const finishArea = Math.round(totalArea * 1.8);
  const need = {
    foundation: { qty: 1, basis: "Butun loyiha" },
    mason: { qty: wallArea, basis: `Devor yuzasi ~${wallArea} m²` },
    concrete: { qty: 1, basis: "Poydevor va karkas" },
    roofer: { qty: roofArea, basis: `Tom yuzasi ~${roofArea} m²` },
    electric: { qty: totalArea, basis: `Umumiy maydon ~${totalArea} m²` },
    plumber: { qty: totalArea, basis: `Umumiy maydon ~${totalArea} m²` },
    plaster: { qty: finishArea, basis: `Suvoq/pardoz ~${finishArea} m²` },
    tiler: { qty: Math.round(totalArea * 0.4), basis: "Hammom/oshxona kafeli" }
  };

  return masterCatalog.map(master => {
    const n = need[master.key] || { qty: 1, basis: "" };
    const rateInfo = serviceRateBook[master.key] || missingRate(master.key, master.role, "service");
    const hasRate = rateInfo.amount !== null && rateInfo.amount !== undefined && Number.isFinite(Number(rateInfo.amount));
    const rate = hasRate ? Number(rateInfo.amount) : null;
    return {
      key: master.key,
      role: master.role,
      rating: rateInfo.provider ? null : master.rating,
      city: rateInfo.provider?.city || null,
      phone: rateInfo.provider?.phone || null,
      available: hasRate,
      rate,
      unit: rateInfo.unit || master.unit,
      qty: n.qty,
      basis: n.basis,
      total: rate === null ? null : Math.round(rate * n.qty),
      rateSource: rateInfo.source,
      rateSourceType: rateInfo.sourceType,
      rateListingId: rateInfo.listingId || null,
      rateProvider: rateInfo.provider || null,
      priceMissing: !hasRate,
      missingReason: rateInfo.missingReason || "Marketplace’da verified usta narxi hozircha yo‘q",
      fallbackUsed: false
    };
  });
}

function applyToolFactors(tool, factors) {
  if (tool.total === null) return tool;
  const equipmentCoef = tool.category === "Texnika"
    ? Math.max(1, factors.floorComplexityCoef)
    : 1;
  const baseTotal = Number(tool.total) || 0;
  return {
    ...tool,
    baseTotal,
    equipmentComplexityCoef: equipmentCoef,
    total: Math.round(baseTotal * equipmentCoef),
    factorTrace: [
      ...(tool.factorTrace || []),
      equipmentCoef !== 1 ? `qavat murakkabligi ${equipmentCoef}` : null
    ].filter(Boolean)
  };
}

function applyMasterFactors(master, factors) {
  if (master.total === null || master.rate === null) return master;
  const laborCoef = +(factors.regionLaborCoef * factors.floorComplexityCoef * factors.seismic.generalCoef).toFixed(3);
  const baseRate = Number(master.rate) || 0;
  const baseTotal = Number(master.total) || 0;
  return {
    ...master,
    baseRate,
    baseTotal,
    laborCoef,
    regionLaborCoef: factors.regionLaborCoef,
    floorComplexityCoef: factors.floorComplexityCoef,
    seismicGeneralCoef: factors.seismic.generalCoef,
    rate: Math.round(baseRate * laborCoef),
    total: Math.round(baseTotal * laborCoef),
    factorTrace: [
      `hudud ${factors.regionLaborCoef}`,
      `qavat ${factors.floorComplexityCoef}`,
      `seysmik umumiy ${factors.seismic.generalCoef}`
    ]
  };
}

export function metricsCalc(project) {
  const geometryMetrics = buildGeometryMetrics(project);
  return {
    geometryMetrics,
    estimateAccuracy: buildEstimateAccuracy(project, geometryMetrics)
  };
}

export function matchSuppliers(materials, tools, city) {
  return suppliers.map(supplier => {
    let ok = 0;
    let total = 0;
    for (const material of materials) {
      total++;
      if ((supplier.stock[material.key] || 0) >= material.qty) ok++;
    }
    for (const tool of tools) {
      total++;
      if ((supplier.stock[tool.key] || 0) >= tool.qty) ok++;
    }
    const inventoryFit = Math.round((ok / total) * 100);
    const score = Math.min(100, Math.round(inventoryFit * 0.55 + supplier.trust * 0.35 + (supplier.city === city ? 10 : 0)));
    return { ...supplier, inventoryFit, score };
  }).sort((a, b) => b.score - a.score);
}

export function prediction({ area, floors }) {
  const totalArea = Number(area) * Number(floors);
  return {
    workers: Math.max(5, Math.ceil(totalArea / 45)),
    months: Math.max(2, Math.ceil(totalArea / 65)),
    stages: ["Arxitektura loyiha", "Poydevor qazish", "Beton va armatura", "Devor ko‘tarish", "Tom yopish", "Elektr/santexnika", "Ichki pardoz"]
  };
}

export async function calculateConstructionPlan(project) {
  const normIndex = buildMaterialNormIndex();
  const priceBook = await getCurrentPriceBook(project.city);
  const marketRateBooks = await getVerifiedMarketRateBooks(project.city);
  const { geometryMetrics, estimateAccuracy } = metricsCalc(project);
  const engineeringFactors = buildEngineeringFactors(project, geometryMetrics, estimateAccuracy);
  const materials = materialsCalc(project, { normIndex, priceBook });
  const tools = toolsCalc(
    project,
    { equipmentRateBook: marketRateBooks.equipment, geometryMetrics }
  ).map(tool => applyToolFactors(tool, engineeringFactors));
  const masters = mastersCalc(
    project,
    { serviceRateBook: marketRateBooks.service, geometryMetrics }
  ).map(master => applyMasterFactors(master, engineeringFactors));
  const suppliersMatched = matchSuppliers(materials, tools, project.city);
  const pred = prediction(project);
  const materialTotal = materials.reduce((sum, item) => sum + item.total, 0);
  const missingMaterialPrices = materials
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      normKey: item.normKey,
      name: item.name,
      quantity: item.qty,
      unit: item.unit,
      reason: item.missingReason
    }));
  const rentCost = tools.reduce((sum, item) => sum + item.total, 0);
  const workCost = masters.reduce((sum, item) => sum + item.total, 0);
  const missingEquipmentPrices = tools
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      name: item.name,
      quantity: item.qty,
      unit: "kun",
      days: item.days,
      reason: item.missingReason
    }));
  const missingLaborPrices = masters
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      name: item.role,
      quantity: item.qty,
      unit: item.unit,
      reason: item.missingReason
    }));
  const transportCost = Math.round(materialTotal * engineeringFactors.transportRate * engineeringFactors.floorComplexityCoef);
  const subtotalCost = materialTotal + workCost + rentCost + transportCost;
  const contingencyCost = Math.round(subtotalCost * engineeringFactors.contingencyRate);
  const totalCost = subtotalCost + contingencyCost;
  const missingAny = missingMaterialPrices.length + missingEquipmentPrices.length + missingLaborPrices.length;

  return {
    materials,
    tools,
    masters,
    geometryMetrics,
    estimateAccuracy,
    engineeringFactors,
    suppliersMatched,
    prediction: pred,
    costs: {
      materialTotal,
      workCost,
      rentCost,
      transportCost,
      contingencyCost,
      subtotalCost,
      totalCost,
      engineeringFactors,
      priceCompleteness: {
        materialCount: materials.length,
        pricedMaterialCount: materials.length - missingMaterialPrices.length,
        missingMaterialCount: missingMaterialPrices.length,
        equipmentCount: tools.length,
        pricedEquipmentCount: tools.length - missingEquipmentPrices.length,
        missingEquipmentCount: missingEquipmentPrices.length,
        laborCount: masters.length,
        pricedLaborCount: masters.length - missingLaborPrices.length,
        missingLaborCount: missingLaborPrices.length,
        complete: missingAny === 0,
        missingMaterialPrices,
        missingEquipmentPrices,
        missingLaborPrices
      }
    }
  };
}
