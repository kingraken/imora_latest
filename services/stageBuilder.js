import { cleanText } from "../utils/validation.js";
import { stageActionItems, stageKnowledgeItems } from "./knowledgeMatcher.js";

export function moneyAmount(amount, currency = "UZS", meta = {}) {
  return { amount: Math.round(Number(amount) || 0), currency, ...meta };
}

function materialItemsForStage(materials, keys) {
  return materials
    .filter(item => keys.includes(item.key))
    .map(item => ({
      name: item.name,
      quantity: item.qty ?? null,
      baseQuantity: item.baseQty ?? null,
      wastePercent: item.wastePercent ?? null,
      wasteQuantity: item.wasteQty ?? null,
      unit: item.unit ?? null,
      estimatedCost: item.total ?? null,
      currency: item.currency || "UZS",
      supplierType: item.type ?? null,
      supplierName: null,
      source: item.basis ?? null,
      normKey: item.normKey ?? null,
      formula: item.formula ?? null,
      calculationSource: item.calculationSource ?? null,
      calibratedBy: item.calibratedBy ?? null,
      normScope: item.normScope ?? null,
      normNote: item.normNote ?? null,
      unitPrice: item.unitPrice ?? null,
      priceUnit: item.priceUnit ?? null,
      priceSource: item.priceSource ?? null,
      priceSourceType: item.priceSourceType ?? null,
      pricingMethod: item.pricingMethod ?? null,
      marketStats: item.marketStats ?? null,
      providerSamples: item.providerSamples ?? [],
      priceMissing: item.priceMissing || false,
      missingReason: item.missingReason ?? null,
      fallbackUsed: item.fallbackUsed || false,
      priceConversionBasis: item.priceConversionBasis ?? null,
      densityKgPerM3: item.densityKgPerM3 ?? null,
      densitySource: item.densitySource ?? null,
      densityNote: item.densityNote ?? null
    }));
}

function toolItemsForStage(tools, keys) {
  return tools
    .filter(item => keys.includes(item.key))
    .map(item => ({
      key: item.key,
      name: item.name,
      category: item.category,
      quantity: item.qty ?? null,
      days: item.days ?? null,
      purpose: item.purpose ?? null,
      pricePerDay: item.pricePerDay ?? null,
      estimatedCost: item.total ?? null,
      rateSource: item.rateSource ?? null,
      rateSourceType: item.rateSourceType ?? null,
      rateProvider: item.rateProvider ?? null,
      providerSamples: item.providerSamples ?? [],
      priceMissing: item.priceMissing || false,
      missingReason: item.missingReason ?? null,
      fallbackUsed: item.fallbackUsed || false,
      currency: "UZS"
    }));
}

function laborItemsForStage(masters, keys) {
  return masters
    .filter(item => keys.includes(item.key))
    .map(item => ({
      key: item.key,
      name: item.role,
      quantity: item.qty ?? null,
      unit: item.unit ?? null,
      estimatedCost: item.total ?? null,
      rate: item.rate ?? null,
      rateSource: item.rateSource ?? null,
      rateSourceType: item.rateSourceType ?? null,
      rateProvider: item.rateProvider ?? null,
      priceMissing: item.priceMissing || false,
      missingReason: item.missingReason ?? null,
      fallbackUsed: item.fallbackUsed || false,
      currency: "UZS"
    }));
}

function stageCost(materials, tools, masters, materialKeys, toolKeys, masterKeys) {
  const stageMaterials = materials.filter(item => materialKeys.includes(item.key));
  const stageTools = tools.filter(item => toolKeys.includes(item.key));
  const stageMasters = masters.filter(item => masterKeys.includes(item.key));
  const materialCost = materials
    .filter(item => materialKeys.includes(item.key))
    .reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const equipmentCost = tools
    .filter(item => toolKeys.includes(item.key))
    .reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const laborCost = masters
    .filter(item => masterKeys.includes(item.key))
    .reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const missingMaterialPrices = stageMaterials
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      normKey: item.normKey,
      name: item.name,
      quantity: item.qty,
      unit: item.unit,
      reason: item.missingReason
    }));
  const missingEquipmentPrices = stageTools
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      name: item.name,
      quantity: item.qty,
      days: item.days,
      reason: item.missingReason
    }));
  const missingLaborPrices = stageMasters
    .filter(item => item.priceMissing)
    .map(item => ({
      key: item.key,
      name: item.role,
      quantity: item.qty,
      unit: item.unit,
      reason: item.missingReason
    }));
  return {
    materialCost,
    equipmentCost,
    laborCost,
    total: materialCost + equipmentCost + laborCost,
    isPartial: missingMaterialPrices.length + missingEquipmentPrices.length + missingLaborPrices.length > 0,
    missingMaterialPrices,
    missingEquipmentPrices,
    missingLaborPrices
  };
}

const stageConfigs = [
  {
    id: "foundation",
    name: "Fundament",
    modelPart: "foundation",
    order: 1,
    description: "Fundament va yer ishlari uchun backend hisob-kitobi.",
    materialKeys: ["cement", "concrete", "rebar", "sand", "gravel"],
    toolKeys: ["excavator", "mixer", "truck"],
    masterKeys: ["foundation", "concrete"]
  },
  {
    id: "walls",
    name: "Devorlar",
    modelPart: "walls",
    order: 2,
    description: "Devor materiallari va konstruktiv bosqich hisob-kitobi.",
    materialKeys: ["brick", "cement", "sand", "rebar"],
    toolKeys: ["truck", "tools"],
    masterKeys: ["mason"]
  },
  {
    id: "roof",
    name: "Tom",
    modelPart: "roof",
    order: 3,
    description: "Tom yopish materiali, ish kuchi va ijara xarajatlari.",
    materialKeys: ["roof"],
    toolKeys: ["crane", "tools"],
    masterKeys: ["roofer"]
  },
  {
    id: "electrical",
    name: "Elektr",
    modelPart: "electrical",
    order: 4,
    description: "Elektr tizimi uchun ish hajmi va tavsiyalar.",
    materialKeys: ["electrical_cable", "electrical_socket", "electrical_fittings"],
    toolKeys: ["tools"],
    masterKeys: ["electric"]
  },
  {
    id: "plumbing",
    name: "Santexnika",
    modelPart: "plumbing",
    order: 5,
    description: "Suv ta'minoti va kanalizatsiya ishlari uchun bosqich.",
    materialKeys: ["plumbing_pipe", "plumbing_fittings"],
    toolKeys: ["tools"],
    masterKeys: ["plumber"]
  },
  {
    id: "finishing",
    name: "Pardoz",
    modelPart: "finishing",
    order: 6,
    description: "Ichki pardoz, suvoq va kafel ishlari.",
    materialKeys: ["windows"],
    toolKeys: ["tools"],
    masterKeys: ["plaster", "tiler"]
  }
];

export function buildConstructionReport({
  input,
  project,
  materials,
  tools,
  masters,
  pred,
  suppliersMatched,
  assessment,
  costs,
  estimateAccuracy = assessment?.estimateAccuracy || null,
  geometryMetrics = assessment?.geometryMetrics || null
}) {
  const supplier = suppliersMatched[0] || null;
  const stages = stageConfigs
    .map(config => {
      const sums = stageCost(materials, tools, masters, config.materialKeys, config.toolKeys, config.masterKeys);
      const stageMaterials = materialItemsForStage(materials, config.materialKeys);
      const stageTools = toolItemsForStage(tools, config.toolKeys);
      const stageLabor = laborItemsForStage(masters, config.masterKeys);
      const risks = assessment.riskFlags.filter(risk => {
        if (config.id === "foundation") return /poydevor|geologiya|seysmik|budjet/i.test(risk);
        if (config.id === "roof") return /tom|budjet/i.test(risk);
        return /budjet|ta'minotchi|material|texnika/i.test(risk);
      });

      return {
        id: config.id,
        name: config.name,
        description: config.description,
        modelPart: config.modelPart,
        order: config.order,
        materials: stageMaterials,
        tools: stageTools,
        labor: stageLabor,
        laborCost: moneyAmount(sums.laborCost),
        equipmentCost: moneyAmount(sums.equipmentCost),
        stageTotalCost: moneyAmount(sums.total, "UZS", {
          isPartial: sums.isPartial,
          missingMaterialCount: sums.missingMaterialPrices.length,
          missingEquipmentCount: sums.missingEquipmentPrices.length,
          missingLaborCount: sums.missingLaborPrices.length,
          missingMaterialPrices: sums.missingMaterialPrices,
          missingEquipmentPrices: sums.missingEquipmentPrices,
          missingLaborPrices: sums.missingLaborPrices
        }),
        supplier: supplier ? {
          name: supplier.name,
          city: supplier.city,
          source: supplier.status,
          inventoryFit: supplier.inventoryFit
        } : null,
        actionItems: stageActionItems(config.id, assessment),
        standards: stageKnowledgeItems(config.id, assessment),
        risks,
        recommendations: assessment.nextSteps.slice(0, 3)
      };
    })
    .filter(stage => (
      stage.materials.length ||
      stage.laborCost.amount ||
      stage.equipmentCost.amount ||
      stage.stageTotalCost.amount ||
      stage.stageTotalCost.isPartial
    ));

  return {
    project: {
      area: project.area,
      floors: project.floors,
      region: project.city,
      buildingType: cleanText(input.buildingType, "residential"),
      style: project.style,
      wallMaterial: project.wallType,
      roofMaterial: project.roofType,
      finishLevel: cleanText(input.finishLevel, "medium"),
      budgetRange: cleanText(input.budgetRange, "standard"),
      geometry: project.geometry || null
    },
    houseSummary: {
      text: `Loyiha ${project.area} m², ${project.floors} qavat, ${project.city} hududi uchun backend hisob-kitobi asosida tuzildi.`,
      readinessScore: assessment.readinessScore,
      readinessBreakdown: assessment.readinessBreakdown,
      readinessFormula: assessment.readinessFormula,
      assumptions: assessment.assumptions,
      estimateAccuracy
    },
    estimateAccuracy,
    geometryMetrics,
    engineeringFactors: costs.engineeringFactors || null,
    totalEstimatedCost: moneyAmount(costs.totalCost, "UZS", {
      isPartial: !costs.priceCompleteness?.complete,
      pricedMaterialCount: costs.priceCompleteness?.pricedMaterialCount || 0,
      missingMaterialCount: costs.priceCompleteness?.missingMaterialCount || 0,
      missingEquipmentCount: costs.priceCompleteness?.missingEquipmentCount || 0,
      missingLaborCount: costs.priceCompleteness?.missingLaborCount || 0,
      missingMaterialPrices: costs.priceCompleteness?.missingMaterialPrices || [],
      missingEquipmentPrices: costs.priceCompleteness?.missingEquipmentPrices || [],
      missingLaborPrices: costs.priceCompleteness?.missingLaborPrices || [],
      note: costs.priceCompleteness?.complete
        ? "Barcha material, texnika va usta narxlari verified provider/database manbasidan olingan."
        : "Bu summa qisman: ayrim material, texnika yoki usta narxlarida verified provider listing yo‘q."
    }),
    costBreakdown: {
      materialTotal: moneyAmount(costs.materialTotal),
      workCost: moneyAmount(costs.workCost),
      rentCost: moneyAmount(costs.rentCost),
      transportCost: moneyAmount(costs.transportCost),
      contingencyCost: moneyAmount(costs.contingencyCost),
      subtotalCost: moneyAmount(costs.subtotalCost),
      totalCost: moneyAmount(costs.totalCost)
    },
    priceCompleteness: costs.priceCompleteness,
    durationEstimate: { value: pred.months, unit: "months" },
    stages
  };
}
