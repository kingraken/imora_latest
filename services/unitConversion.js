import { constructionKnowledge } from "../data/constructionKnowledge.js";

const regionAliases = {
  toshkent: "Toshkent",
  tashkent: "Toshkent",
  "toshkent shahri": "Toshkent",
  "toshkent viloyati": "Toshkent viloyati",
  fargona: "Farg‘ona",
  "farg'ona": "Farg‘ona",
  "farg‘ona": "Farg‘ona",
  samarqand: "Samarqand",
  samarkand: "Samarqand",
  buxoro: "Buxoro",
  bukhara: "Buxoro",
  andijon: "Andijon",
  qoqon: "Qo‘qon",
  "qo'qon": "Qo‘qon",
  "qo‘qon": "Qo‘qon",
  default: "default"
};

export const allowedRegions = [
  "Toshkent",
  "Toshkent viloyati",
  "Farg‘ona",
  "Samarqand",
  "Buxoro",
  "Andijon",
  "Qo‘qon",
  "default"
];

export const materialPriceUnitRules = {
  cement_m400: {
    canonicalUnit: "qop",
    allowedUnits: [
      { unit: "qop", label: "qop (50 kg)", factorToCanonicalPrice: 1 },
      { unit: "kg", label: "kg", factorToCanonicalPrice: 50 },
      { unit: "tonna", label: "tonna", factorToCanonicalPrice: 0.05 }
    ]
  },
  rebar_a3: {
    canonicalUnit: "tonna",
    allowedUnits: [
      { unit: "tonna", label: "tonna", factorToCanonicalPrice: 1 },
      { unit: "kg", label: "kg", factorToCanonicalPrice: 1000 }
    ]
  },
  brick_standard: oneToOne("dona", ["dona"]),
  gazoblok: oneToOne("blok/dona", ["blok/dona", "dona", "blok"]),
  concrete_m200: oneToOne("m³", ["m³", "m3"]),
  concrete_m300: oneToOne("m³", ["m³", "m3"]),
  sand: densityVolumeRule("sand", "m³"),
  gravel: densityVolumeRule("gravel", "m³"),
  roof_metal_tiles: oneToOne("m²", ["m²", "m2"]),
  roof_flat_membrane: oneToOne("m²", ["m²", "m2"]),
  windows: oneToOne("ta", ["ta", "dona"]),
  electrical_cable: oneToOne("m", ["m", "metr"]),
  electrical_socket: oneToOne("ta", ["ta", "dona", "komplekt"]),
  electrical_fittings: oneToOne("m", ["m", "metr", "komplekt"]),
  plumbing_pipe: oneToOne("m", ["m", "metr"]),
  plumbing_fittings: oneToOne("ta", ["ta", "dona", "komplekt"])
};

function oneToOne(canonicalUnit, units) {
  return {
    canonicalUnit,
    allowedUnits: units.map(unit => ({
      unit,
      label: unit,
      factorToCanonicalPrice: 1
    }))
  };
}

function densityVolumeRule(materialKey, canonicalUnit) {
  const density = getMaterialDensity(materialKey);
  const volumeUnits = ["m³", "m3"].map(unit => ({
    unit,
    label: unit,
    factorToCanonicalPrice: 1
  }));

  if (!density) {
    return {
      canonicalUnit,
      allowedUnits: volumeUnits,
      densityRequiredFor: ["kg", "tonna"]
    };
  }

  return {
    canonicalUnit,
    densityKgPerM3: density.bulkDensityKgPerM3,
    densitySource: density.densitySource,
    densityNote: density.densityNote,
    allowedUnits: [
      ...volumeUnits,
      {
        unit: "tonna",
        label: `tonna (${density.bulkDensityKgPerM3 / 1000} t/m³ density bilan)`,
        factorToCanonicalPrice: density.bulkDensityKgPerM3 / 1000,
        conversionBasis: "bulkDensityKgPerM3"
      },
      {
        unit: "kg",
        label: `kg (${density.bulkDensityKgPerM3} kg/m³ density bilan)`,
        factorToCanonicalPrice: density.bulkDensityKgPerM3,
        conversionBasis: "bulkDensityKgPerM3"
      }
    ]
  };
}

function getMaterialDensity(materialKey) {
  const norm = (constructionKnowledge.materialNorms || []).find(item => item.key === materialKey);
  const density = Number(norm?.bulkDensityKgPerM3);
  if (!Number.isFinite(density) || density <= 0) return null;
  return {
    bulkDensityKgPerM3: density,
    densitySource: norm.densitySource || "constructionKnowledge.materialNorms",
    densityNote: norm.densityNote || null
  };
}

export function normalizeRegion(region = "Toshkent") {
  const text = String(region || "Toshkent").trim();
  if (!text) return "Toshkent";
  return regionAliases[text.toLowerCase()] || text;
}

export function assertKnownRegion(region) {
  const normalized = normalizeRegion(region);
  if (!allowedRegions.includes(normalized)) {
    const error = new Error("Hudud ruxsat etilgan regionlar ichida topilmadi");
    error.status = 400;
    throw error;
  }
  return normalized;
}

export function getMaterialUnitRule(materialKey) {
  return materialPriceUnitRules[materialKey] || oneToOne("dona", ["dona"]);
}

export function listMaterialPriceUnits(materialKey) {
  const rule = getMaterialUnitRule(materialKey);
  return {
    canonicalUnit: rule.canonicalUnit,
    allowedUnits: rule.allowedUnits.map(item => ({
      unit: item.unit,
      label: item.label,
      conversionBasis: item.conversionBasis || null
    })),
    densityKgPerM3: rule.densityKgPerM3 || null,
    densitySource: rule.densitySource || null,
    densityNote: rule.densityNote || null
  };
}

export function convertListingPriceToCanonical({ materialKey, amount, unit }) {
  const rule = getMaterialUnitRule(materialKey);
  const normalizedUnit = normalizeUnit(unit);
  const match = rule.allowedUnits.find(item => normalizeUnit(item.unit) === normalizedUnit);
  if (!match) {
    if (rule.densityRequiredFor?.map(normalizeUnit).includes(normalizedUnit)) {
      const error = new Error(`${materialKey} uchun ${unit} -> ${rule.canonicalUnit} konversiyasi uchun bulkDensityKgPerM3 datasetda yo‘q. Xavfsiz bo‘lishi uchun narxni ${rule.canonicalUnit}da kiriting yoki materialNormsga density qo‘shing.`);
      error.status = 400;
      throw error;
    }
    const allowed = rule.allowedUnits.map(item => item.unit).join(", ");
    const error = new Error(`${materialKey} uchun birlik noto‘g‘ri. Ruxsat etilgan birliklar: ${allowed}`);
    error.status = 400;
    throw error;
  }

  const price = Number(amount);
  if (!Number.isFinite(price) || price <= 0) {
    const error = new Error("Narx musbat son bo‘lishi kerak");
    error.status = 400;
    throw error;
  }

  return {
    amount: Math.round(price * match.factorToCanonicalPrice),
    unit: rule.canonicalUnit,
    originalAmount: price,
    originalUnit: unit,
    conversionBasis: match.conversionBasis || null,
    densityKgPerM3: rule.densityKgPerM3 || null,
    densitySource: rule.densitySource || null,
    densityNote: rule.densityNote || null
  };
}

function normalizeUnit(unit) {
  return String(unit || "").trim().toLowerCase()
    .replace("m3", "m³")
    .replace("m2", "m²");
}
