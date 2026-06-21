const fallbackAiNotes = {
  summaryTone: "Loyiha dastlabki hisob-kitob uchun tayyor, lekin yakuniy loyiha emas.",
  costComment: "Jami summa faqat backend hisoblagan verified narxlar va mavjud formulalar asosida ko‘rsatildi.",
  riskComment: "Risklar loyiha parametrlaridagi konstruktiv va hujjat talablariga qarab belgilandi.",
  nextStepComment: "Keyingi bosqichda hujjatlar, geologiya va provider narxlarini to‘liq tekshirish kerak."
};

export function buildGroundedAdvicePayload({ project, user, prompt, materials, tools, pred, suppliersMatched, costs, assessment }) {
  const pricedMaterials = materials.filter(item => item.unitPrice !== null && item.unitPrice !== undefined);
  const missingMaterials = materials.filter(item => item.priceMissing || item.total === null || item.total === undefined);
  const missingTools = (tools || []).filter(item => item.priceMissing || item.total === null || item.total === undefined);

  return {
    instruction: "LLM must only explain this payload. It must not create new quantities, prices, suppliers, standards, or laws.",
    userContext: {
      name: user?.name || null,
      city: user?.city || project.city || null,
      requestText: prompt || null
    },
    project: {
      area: project.area,
      floors: project.floors,
      rooms: project.rooms,
      city: project.city,
      style: project.style,
      wallType: project.wallType,
      foundationType: project.foundationType,
      roofType: project.roofType,
      seismicZone: project.seismicZone,
      totalArea: assessment.totalArea
    },
    totals: {
      materialTotal: costs.materialTotal,
      equipmentTotal: costs.equipmentTotal ?? null,
      laborTotal: costs.laborTotal ?? null,
      transportTotal: costs.transport ?? null,
      totalCost: costs.totalCost,
      currency: "UZS",
      perSqm: assessment.perSqm,
      budgetSom: assessment.budgetSom,
      budgetGap: assessment.budgetGap,
      isPartial: costs.priceCompleteness ? !costs.priceCompleteness.complete : false,
      priceCompleteness: costs.priceCompleteness || null
    },
    prediction: {
      months: pred.months,
      workers: pred.workers,
      stages: pred.stages
    },
    materials: materials.map(item => ({
      key: item.key,
      normKey: item.normKey,
      name: item.name,
      type: item.type,
      quantity: item.qty,
      unit: item.unit,
      unitPrice: item.unitPrice,
      priceUnit: item.priceUnit,
      total: item.total,
      formula: item.formula,
      calculationSource: item.calculationSource,
      calibratedBy: item.calibratedBy,
      priceSourceType: item.priceSourceType,
      priceSource: item.priceSource,
      pricingMethod: item.pricingMethod,
      marketStats: item.marketStats,
      missingReason: item.missingReason,
      priceConversionBasis: item.priceConversionBasis,
      densityKgPerM3: item.densityKgPerM3,
      densitySource: item.densitySource
    })),
    materialSummary: {
      pricedCount: pricedMaterials.length,
      missingCount: missingMaterials.length,
      missingNames: missingMaterials.map(item => item.name)
    },
    tools: (tools || []).map(item => ({
      name: item.name,
      category: item.category,
      qty: item.qty,
      days: item.days,
      unit: item.unit,
      pricePerDay: item.pricePerDay,
      total: item.total,
      rateSource: item.rateSource,
      missingReason: item.missingReason
    })),
    toolSummary: {
      missingCount: missingTools.length,
      missingNames: missingTools.map(item => item.name)
    },
    suppliers: suppliersMatched.slice(0, 3).map(item => ({
      name: item.name,
      city: item.city,
      score: item.score,
      inventoryFit: item.inventoryFit
    })),
    assessment: {
      readinessScore: assessment.readinessScore,
      readinessFormula: assessment.readinessFormula,
      readinessBreakdown: assessment.readinessBreakdown,
      selectedProfiles: assessment.selectedProfiles,
      assumptions: assessment.assumptions,
      missingInputs: assessment.missingInputs,
      riskFlags: assessment.riskFlags,
      nextSteps: assessment.nextSteps,
      requiredDocuments: assessment.requiredDocuments.map(doc => ({
        id: doc.id,
        name: doc.name,
        reason: doc.reason
      })),
      engineeringSystems: assessment.engineeringSystems,
      knowledgeRules: assessment.knowledgeRules.map(rule => ({
        domain: rule.domain,
        rule: rule.rule,
        sourceCode: rule.sourceCode || rule.source || null,
        severity: rule.severity || null
      })),
      topSupplier: assessment.topSupplier
    },
    estimateAccuracy: assessment.estimateAccuracy || null,
    geometryMetrics: assessment.geometryMetrics || null
  };
}

export function localAiAdvice(context) {
  return composeAdviceText(context, fallbackAiNotes);
}

export async function buildAiAdvice({ client, project, user, prompt, materials, tools, pred, suppliersMatched, costs, assessment }) {
  const context = buildGroundedAdvicePayload({
    project,
    user,
    prompt,
    materials,
    tools,
    pred,
    suppliersMatched,
    costs,
    assessment
  });

  let aiNotes = fallbackAiNotes;
  if (client) {
    try {
      const response = await client.responses.create({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: [
          {
            role: "system",
            content: [
              "Sen BuildAI uchun grounded construction explainer bo‘lasan.",
              "Faqat user yuborgan JSON payloaddagi faktlarga asoslan.",
              "Yangi material, narx, supplier, norma, hujjat yoki qonuniy talab qo‘shma.",
              "Raqamlarni qayta hisoblama va taxminiy raqam yozma.",
              "Agar ma’lumot payloadda yo‘q bo‘lsa, 'payloadda yo‘q' mazmunida javob ber.",
              "Faqat JSON qaytar. Markdown, izoh, prose wrapper kerak emas.",
              "Schema: {\"summaryTone\":\"string\",\"costComment\":\"string\",\"riskComment\":\"string\",\"nextStepComment\":\"string\"}."
            ].join(" ")
          },
          {
            role: "user",
            content: JSON.stringify(context)
          }
        ]
      });
      aiNotes = sanitizeAiNotes(parseAiJson(response.output_text));
    } catch (error) {
      console.error("OpenAI grounded fallback:", error.message);
      aiNotes = fallbackAiNotes;
    }
  }

  return composeAdviceText(context, aiNotes);
}

function parseAiJson(text) {
  const raw = String(text || "").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (error) {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return {};
    try {
      return JSON.parse(match[0]);
    } catch {
      return {};
    }
  }
}

function sanitizeAiNotes(value) {
  return {
    summaryTone: cleanAiString(value.summaryTone, fallbackAiNotes.summaryTone),
    costComment: cleanAiString(value.costComment, fallbackAiNotes.costComment),
    riskComment: cleanAiString(value.riskComment, fallbackAiNotes.riskComment),
    nextStepComment: cleanAiString(value.nextStepComment, fallbackAiNotes.nextStepComment)
  };
}

function cleanAiString(value, fallback) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return fallback;
  return text.slice(0, 260);
}

function composeAdviceText(context, notes) {
  const ai = context.assessment;
  const totals = context.totals;
  const budgetLine = totals.budgetGap >= 0
    ? `Kiritilgan budjet bilan backend hisoblagan dastlabki smeta orasida ${formatMoney(totals.budgetGap)} zaxira bor.`
    : `Kiritilgan budjet backend hisoblagan dastlabki smetadan ${formatMoney(Math.abs(totals.budgetGap))} kam.`;
  const partialLine = totals.isPartial
    ? `Jami summa qisman: ${missingSummary(totals.priceCompleteness)}. Narxi kelmagan elementlar totalga majburan qo‘shilmagan.`
    : "Jami summa to‘liq: material, texnika va usta narxlari verified provider/database manbalaridan kelgan.";
  const materialLines = context.materials
    .map(item => {
      const conversion = item.priceConversionBasis
        ? `; conversion: ${item.priceConversionBasis}, density ${item.densityKgPerM3} kg/m3`
        : "";
      return `- ${item.name}: ${formatNumber(item.quantity)} ${item.unit}; unit price: ${item.unitPrice === null || item.unitPrice === undefined ? "verified narx yo‘q" : `${formatMoney(item.unitPrice)} / ${item.priceUnit || item.unit}`}${conversion}; jami: ${item.total === null || item.total === undefined ? "hisoblanmadi" : formatMoney(item.total)}; formula: ${item.formula}`;
    })
    .join("\n");
  const readinessDetails = ai.readinessBreakdown
    .map(item => `${item.label}: ${item.points > 0 ? "+" : ""}${item.points}`)
    .join(", ");
  const standards = ai.knowledgeRules.length
    ? ai.knowledgeRules.map(rule => `- ${rule.rule}${rule.sourceCode ? ` (${rule.sourceCode})` : ""}`).join("\n")
    : "- Payloadda knowledge rule topilmadi.";
  const risks = ai.riskFlags.length
    ? ai.riskFlags.map(item => `- ${item}`).join("\n")
    : "- Hozircha katta risk flag belgilanmadi, lekin loyiha mutaxassis bilan tekshirilishi kerak.";
  const nextSteps = ai.nextSteps.map(item => `- ${item}`).join("\n");
  const missingInputs = ai.missingInputs.map(item => `- ${item}`).join("\n");
  const accuracy = context.estimateAccuracy;
  const accuracyLine = accuracy
    ? `Smeta aniqligi: ${accuracy.level} (${accuracy.label}), score ${accuracy.score}%. Geometry source: ${accuracy.geometrySource}.`
    : "Smeta aniqligi: payloadda estimateAccuracy kelmadi.";
  const lockedAssumptions = accuracy?.lockedAssumptions?.length
    ? accuracy.lockedAssumptions.map(item => `- ${item}`).join("\n")
    : "- Locked assumption payloadda yo‘q.";

  return [
    `AI xulosa: loyiha tayyorgarlik darajasi ${ai.readinessScore}%. ${notes.summaryTone}`,
    `Nega aynan ${ai.readinessScore}%: ${ai.readinessFormula.explanation} Hisob: ${readinessDetails}.`,
    accuracyLine,
    `Loyiha: ${context.project.area} m² maydon, ${context.project.floors} qavat, ${context.project.rooms} xona. Umumiy qurilish maydoni ${context.project.totalArea} m² deb olindi.`,
    `Tanlangan konstruktiv parametrlar: devor - ${ai.selectedProfiles.wall}, poydevor - ${ai.selectedProfiles.foundation}, tom - ${ai.selectedProfiles.roof}, seysmik zona - ${ai.selectedProfiles.seismicZone}.`,
    `Smeta: material ${formatMoney(totals.materialTotal)}, jami ${formatMoney(totals.totalCost)}, 1 m² uchun ${formatMoney(totals.perSqm)}. ${partialLine} ${budgetLine} ${notes.costComment}`,
    `Material hisob-kitobi backend dataset/formulalaridan:\n${materialLines}`,
    `Eng mos ta’minotchi: ${ai.topSupplier?.name || "payloadda verified mos ta’minotchi yo‘q"}${ai.topSupplier ? ` (${ai.topSupplier.score}% moslik, ombor mosligi ${ai.topSupplier.inventoryFit}%)` : ""}.`,
    `Kerakli texnika: ${context.tools.length ? context.tools.map(tool => `${tool.name} ${tool.qty || 1} ta`).join(", ") : "payloadda texnika ro‘yxati yo‘q"}.`,
    `Yetishmayotgan boshlang‘ich ma’lumotlar:\n${missingInputs}`,
    `Hisobdagi mahkamlangan taxminlar:\n${lockedAssumptions}`,
    `Knowledge base bo‘yicha tekshiruvlar:\n${standards}`,
    `Risklar:\n${risks}\n${notes.riskComment}`,
    `Keyingi amaliy qadamlar:\n${nextSteps}\n${notes.nextStepComment}`,
    "Muhim ogohlantirish: bu real qurilishni boshlash uchun yakuniy loyiha emas; geologiya, konstruktor hisobi, yong‘in/sanitariya talablari va arxitektura ruxsati mutaxassislar tomonidan tasdiqlanishi kerak."
  ].join("\n\n");
}

function missingSummary(priceCompleteness) {
  if (!priceCompleteness) return "priceCompleteness payloadda yo‘q";
  const material = priceCompleteness.materials?.missing ?? priceCompleteness.missingMaterialCount ?? 0;
  const equipment = priceCompleteness.equipment?.missing ?? priceCompleteness.missingEquipmentCount ?? 0;
  const labor = priceCompleteness.labor?.missing ?? priceCompleteness.missingLaborCount ?? 0;
  return `${material} ta material, ${equipment} ta texnika va ${labor} ta usta/xizmat narxi yetishmayapti`;
}

function formatMoney(value) {
  return `${Math.round(Number(value) || 0).toLocaleString("uz-UZ")} so‘m`;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("uz-UZ");
}
