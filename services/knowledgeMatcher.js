import { constructionKnowledge } from "../data/constructionKnowledge.js";
import { foundationProfiles, roofProfiles, wallProfiles } from "./constructionCalculator.js";

export function projectTypeFrom(project) {
  if (Number(project.floors) >= 2) return "private_house_2f";
  return "private_house_1f";
}

export function applicableKnowledgeRules(project) {
  const projectType = projectTypeFrom(project);
  return constructionKnowledge.knowledgeRules
    .filter(rule => rule.appliesTo.includes(projectType))
    .slice(0, 8);
}

export function buildAiAssessment({ project, materialTotal, totalCost, suppliersMatched, estimateAccuracy = null, geometryMetrics = null }) {
  const totalArea = geometryMetrics?.totalArea || Number(project.area) * Number(project.floors);
  const perSqm = Math.round(totalCost / totalArea);
  const budgetSom = Number(project.budget) * 1000000;
  const budgetGap = budgetSom - totalCost;
  const topSupplier = suppliersMatched[0];
  const wall = wallProfiles[project.wallType]?.label || wallProfiles.brick.label;
  const foundation = foundationProfiles[project.foundationType]?.label || foundationProfiles.strip.label;
  const roof = roofProfiles[project.roofType]?.label || roofProfiles.metal.label;
  const rules = applicableKnowledgeRules(project);
  const projectType = projectTypeFrom(project);
  const requiredDocuments = constructionKnowledge.requiredDocuments
    .filter(doc => doc.requiredFor.includes(projectType) || doc.requiredFor.includes("private_house"));
  const engineeringSystems = constructionKnowledge.engineeringSystems.map(system => ({
    id: system.id,
    name: system.name,
    standardCode: system.standardCode,
    requiredInputs: system.requiredInputs.slice(0, 4)
  }));

  const riskFlags = [];
  if (estimateAccuracy?.level === "L1") riskFlags.push("Planner geometriyasi kiritilmagan; material sarfi concept formula darajasida.");
  if (estimateAccuracy?.level === "L2") riskFlags.push("Chizma geometriyasi bor, lekin geologiya/konstruktiv sxema yetishmasa yakuniy smeta o‘zgaradi.");
  if (Number(project.floors) >= 2) riskFlags.push("2 qavat va undan yuqori uy uchun konstruktor hisob-kitobi shart.");
  if (Number(project.seismicZone) >= 9) riskFlags.push("9 ball seysmik zona konstruktiv yechim va armatura zaxirasini mutaxassis bilan tekshirishni talab qiladi.");
  if (project.foundationType === "slab" || project.foundationType === "pile") riskFlags.push(`${foundation} uchun geologiya xulosasi va grunt ko‘rsatkichlari ayniqsa muhim.`);
  if (project.roofType === "flat") riskFlags.push("Yassi tomda gidroizolyatsiya, suv chiqarish va ekspluatatsiya qatlamlari alohida tekshiriladi.");
  if (budgetGap < 0) riskFlags.push("Kiritilgan budjet dastlabki hisobdan past; scope yoki material variantlarini qayta tanlash kerak.");
  if (topSupplier?.inventoryFit < 75) riskFlags.push("Eng mos ta’minotchida ham material/texnika to‘liq yetmasligi mumkin.");

  const readinessBreakdown = [
    { key: "base", label: "Boshlang'ich loyiha konteksti", points: 45, reason: "AI dastlabki smeta va checklist tuzishi uchun minimal kontekst." },
    { key: "area", label: "Maydon kiritilgan", points: project.area ? 8 : 0, reason: "Material va narx hisobining asosiy ko'rsatkichi." },
    { key: "floors", label: "Qavat soni kiritilgan", points: project.floors ? 8 : 0, reason: "Konstruktiv yuklama, muddat va ishchi soniga ta'sir qiladi." },
    { key: "rooms", label: "Xona soni kiritilgan", points: project.rooms ? 6 : 0, reason: "Deraza/eshik va muhandislik tarmoqlari taxminiga ta'sir qiladi." },
    { key: "wallType", label: "Devor materiali tanlangan", points: project.wallType ? 5 : 0, reason: "Devor sarfi va konstruktiv tavsiyaga ta'sir qiladi." },
    { key: "foundationType", label: "Poydevor turi tanlangan", points: project.foundationType ? 5 : 0, reason: "Beton, armatura va geologiya riskini aniqlaydi." },
    { key: "roofType", label: "Tom turi tanlangan", points: project.roofType ? 5 : 0, reason: "Tom materiali, gidroizolyatsiya va yuklama hisobiga ta'sir qiladi." },
    {
      key: "estimateAccuracy",
      label: `Smeta aniqligi: ${estimateAccuracy?.level || "L1"}`,
      points: estimateAccuracy?.level === "L3" ? 12 : estimateAccuracy?.level === "L2" ? 8 : 2,
      reason: estimateAccuracy?.label || "Concept Estimate"
    },
    { key: "risks", label: "Risklar uchun chegirma", points: -(riskFlags.length * 4), reason: `${riskFlags.length} ta risk belgisi topildi.` }
  ];
  const rawReadinessScore = readinessBreakdown.reduce((sum, item) => sum + item.points, 0);
  const readinessScore = Math.max(35, Math.min(86, rawReadinessScore));

  return {
    projectType,
    totalArea,
    perSqm,
    budgetSom,
    budgetGap,
    selectedProfiles: { wall, foundation, roof, seismicZone: `${project.seismicZone} ball` },
    readinessScore,
    readinessBreakdown,
    readinessFormula: {
      base: 45,
      capMin: 35,
      capMax: 86,
      rawScore: rawReadinessScore,
      finalScore: readinessScore,
      explanation: "45 bazaviy ball + kiritilgan loyiha parametrlari ballari - risklar chegirmasi. Natija 35-86 oralig'ida cheklanadi."
    },
    estimateAccuracy,
    geometryMetrics,
    assumptions: [
      "Hisob dastlabki smeta uchun, yakuniy loyiha yoki ekspertiza xulosasi emas.",
      "Narxlar verified provider listing yoki PriceHistory yozuvlari asosida olinadi; yetishmagan narxlar partial sifatida belgilanadi.",
      "Material sarfi loyiha chizmasi, grunt, seysmik zona va muhandislik tarmoqlari aniqlangandan keyin o‘zgaradi."
    ],
    missingInputs: [
      "yer uchastkasi o‘lchami va chegaralari",
      "geologiya xulosasi",
      "topos’yomka",
      "texnik shartlar: elektr, gaz, suv, kanalizatsiya",
      "xona joylashuvi va konstruktiv sxema",
      "tom qiyaligi va tom materiali spetsifikatsiyasi",
      ...(estimateAccuracy?.missingInputs || [])
    ].filter((item, index, list) => list.indexOf(item) === index),
    riskFlags,
    nextSteps: [
      "Kadastr, mulk huquqi, topos’yomka va geologiya fayllarini yig‘ish.",
      "Arxitektor bilan xonalar rejasini va konstruktiv sxemani aniqlash.",
      "Elektr, gaz, suv va kanalizatsiya texnik shartlarini olish.",
      "Provider e’lonlari orqali real narxlarni solishtirish.",
      "Konstruktor va smetachi bilan yakuniy material vedomostini tekshirish."
    ],
    requiredDocuments,
    engineeringSystems,
    knowledgeRules: rules,
    topSupplier: topSupplier ? { name: topSupplier.name, score: topSupplier.score, inventoryFit: topSupplier.inventoryFit, city: topSupplier.city } : null
  };
}

export function stageKnowledgeItems(stageId, assessment) {
  const domainMap = {
    foundation: ["foundation", "climate_geology", "seismic"],
    walls: ["structural_design", "residential_design", "loads"],
    roof: ["roofing"],
    electrical: ["electrical"],
    plumbing: ["water_sewer", "water_sewer_inside", "gas_supply"],
    finishing: ["thermal_protection", "thermal", "fire_safety"]
  };
  const domains = domainMap[stageId] || [];

  return constructionKnowledge.knowledgeRules
    .filter(rule => rule.appliesTo.includes(assessment.projectType))
    .filter(rule => domains.includes(rule.domain))
    .map(rule => ({
      label: rule.rule,
      sourceCode: rule.sourceCode || rule.source || null,
      severity: rule.severity || null
    }))
    .slice(0, 3);
}

export function stageActionItems(stageId, assessment) {
  const docsByStage = {
    foundation: ["geology", "toposurvey", "structural_calc"],
    walls: ["project", "structural_calc"],
    roof: ["project", "structural_calc"],
    electrical: ["tech_conditions"],
    plumbing: ["tech_conditions"],
    finishing: ["project", "fire_safety_act"]
  };
  const docIds = docsByStage[stageId] || [];
  const documentActions = assessment.requiredDocuments
    .filter(doc => docIds.includes(doc.id))
    .map(doc => `${doc.name}: ${doc.reason}`);

  const engineeringActions = assessment.engineeringSystems
    .filter(system => {
      if (stageId === "electrical") return system.id === "electric";
      if (stageId === "plumbing") return ["water", "gas"].includes(system.id);
      return false;
    })
    .map(system => `${system.name}: ${system.requiredInputs.join(", ")}`);

  return [...documentActions, ...engineeringActions].slice(0, 4);
}
