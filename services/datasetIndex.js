import { constructionKnowledge } from "../data/constructionKnowledge.js";
import { listMaterialPriceUnits } from "./unitConversion.js";

export function buildMaterialNormIndex() {
  return Object.fromEntries(
    (constructionKnowledge.materialNorms || []).map(norm => [norm.key, norm])
  );
}

export function materialNormTrace(norm) {
  if (!norm) return null;
  return {
    normKey: norm.key,
    calibratedBy: norm.calibratedBy || null,
    normScope: norm.scope || null,
    note: norm.note || null
  };
}

export function listMaterialNormOptions() {
  return (constructionKnowledge.materialNorms || []).map(norm => ({
    ...(() => {
      const unitInfo = listMaterialPriceUnits(norm.key);
      return {
        priceUnit: unitInfo.canonicalUnit,
        allowedPriceUnits: unitInfo.allowedUnits,
        densityKgPerM3: unitInfo.densityKgPerM3,
        densitySource: unitInfo.densitySource,
        densityNote: unitInfo.densityNote
      };
    })(),
    key: norm.key,
    name: norm.name,
    unit: norm.unit,
    scope: norm.scope || null,
    calibratedBy: norm.calibratedBy || null
  }));
}

export function findFloorAreaNorms(types = []) {
  const wanted = new Set(types);
  return (constructionKnowledge.floorAreaNorms || [])
    .filter(norm => !wanted.size || wanted.has(norm.type));
}

export function findEngineeringSystem(id) {
  return (constructionKnowledge.engineeringSystems || [])
    .find(system => system.id === id) || null;
}
