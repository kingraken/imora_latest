import { prisma } from "../repositories/prismaClient.js";

const maxHistory = 12;
const defaultModel = process.env.OLLAMA_MODEL || "llama3.1";
let lastProviderError = null;

export function getReportAiStatus() {
  const provider = process.env.AI_PROVIDER === "ollama" && process.env.OLLAMA_API_URL
    ? "ollama"
    : "rule_fallback";
  return {
    configuredProvider: process.env.AI_PROVIDER || "rule_fallback",
    activeProvider: provider,
    model: provider === "ollama" ? defaultModel : "grounded-rules",
    fallbackReady: true,
    modelAvailable: provider === "ollama" ? "unknown_until_request" : false,
    lastError: lastProviderError
  };
}

export async function listReportChatMessages(reportId, { user }) {
  const report = await getAuthorizedReport(reportId, user);
  const rows = await prisma.reportChatMessage.findMany({
    where: { reportId: report.id },
    orderBy: { createdAt: "asc" },
    take: 80
  });
  return rows.map(toChatDto);
}

export async function answerReportQuestion(reportId, question, { user, metadata = null } = {}) {
  const report = await getAuthorizedReport(reportId, user);
  const cleanQuestion = String(question || "").replace(/\s+/g, " ").trim();
  if (!cleanQuestion) {
    const error = new Error("Savol matnini kiriting");
    error.status = 400;
    throw error;
  }
  if (cleanQuestion.length > 1200) {
    const error = new Error("Savol juda uzun. 1200 belgigacha yozing");
    error.status = 400;
    throw error;
  }

  const userMessage = await prisma.reportChatMessage.create({
    data: {
      reportId: report.id,
      userId: user.id,
      role: "user",
      body: cleanQuestion,
      provider: "user",
      grounded: true,
      metadataJson: normalizeUserMetadata(metadata)
    }
  });

  const history = await prisma.reportChatMessage.findMany({
    where: { reportId: report.id },
    orderBy: { createdAt: "desc" },
    take: maxHistory
  });
  const context = buildReportChatContext(report, history.reverse());
  const startedAt = Date.now();
  const ai = await generateGroundedAnswer(cleanQuestion, context);
  const latencyMs = Date.now() - startedAt;

  const assistantMessage = await prisma.reportChatMessage.create({
    data: {
      reportId: report.id,
      userId: null,
      role: "assistant",
      body: ai.answer,
      provider: ai.provider,
      model: ai.model,
      grounded: true,
      metadataJson: {
        fallback: ai.fallback,
        intent: ai.intent,
        matchedIntent: ai.intent,
        confidence: ai.confidence,
        factsUsed: ai.factsUsed,
        reportFactsUsed: ai.factsUsed,
        limitations: ai.limitations,
        suggestedActions: ai.suggestedActions,
        providerHealth: {
          provider: ai.provider,
          model: ai.model,
          fallback: ai.fallback,
          latencyMs
        }
      }
    }
  });

  return {
    userMessage: toChatDto(userMessage),
    assistantMessage: toChatDto(assistantMessage),
    provider: ai.provider,
    model: ai.model,
    fallback: ai.fallback,
    providerHealth: {
      provider: ai.provider,
      model: ai.model,
      fallback: ai.fallback,
      latencyMs
    }
  };
}

async function getAuthorizedReport(id, user) {
  const report = await prisma.report.findUnique({
    where: { id },
    include: { project: true }
  });
  if (!report) {
    const error = new Error("Report topilmadi");
    error.status = 404;
    throw error;
  }
  if (user?.role !== "admin" && report.project?.userId !== user?.id) {
    const error = new Error("Bu report sizga tegishli emas");
    error.status = 403;
    throw error;
  }
  return report;
}

function buildReportChatContext(reportRow, history) {
  const report = reportRow.responseJson || {};
  const stages = Array.isArray(report.stages) ? report.stages : [];
  const materials = stages.flatMap(stage =>
    (stage.materials || []).map(material => ({
      stageId: stage.id,
      stageName: stage.name,
      name: material.name,
      quantity: material.quantity,
      unit: material.unit,
      estimatedCost: material.estimatedCost,
      currency: material.currency,
      formula: material.formula,
      basis: material.basis,
      priceMissing: material.priceMissing,
      missingReason: material.missingReason,
      priceSource: material.priceSource || null,
      priceSourceType: material.priceSourceType || null,
      marketStats: material.marketStats || null,
      providerSamples: material.providerSamples || []
    }))
  );
  const total = report.totalEstimatedCost || {};
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};

  return {
    instruction: "Faqat shu report JSON faktlariga asoslan. Yangi narx, material, norma yoki supplier to‘qima. Agar savolga javob reportda yo‘q bo‘lsa, buni aniq ayt.",
    reportId: reportRow.id,
    createdAt: reportRow.createdAt,
    request: reportRow.requestJson || {},
    project: report.project || {},
    totalEstimatedCost: total,
    priceCompleteness: report.priceCompleteness || null,
    estimateAccuracy: accuracy,
    readinessScore: report.houseSummary?.readinessScore || reportRow.readinessScore,
    assumptions: report.houseSummary?.assumptions || [],
    stages: stages.map(stage => ({
      id: stage.id,
      name: stage.name,
      description: stage.description,
      total: stage.stageTotalCost,
      materials: (stage.materials || []).map(material => ({
        name: material.name,
        quantity: material.quantity,
        unit: material.unit,
        estimatedCost: material.estimatedCost,
        formula: material.formula,
        basis: material.basis,
        priceSource: material.priceSource,
        priceMissing: material.priceMissing,
        missingReason: material.missingReason
      })),
      risks: stage.risks || [],
      recommendations: stage.recommendations || []
    })),
    materials,
    recentAttachments: history
      .flatMap(item => Array.isArray(item.metadataJson?.attachments) ? item.metadataJson.attachments : [])
      .slice(-8),
    history: history.map(item => ({
      role: item.role,
      body: item.body,
      clientAction: item.metadataJson?.clientAction || null
    })).slice(-maxHistory)
  };
}

async function generateGroundedAnswer(question, context) {
  const smart = smartRulesAnswer(question, context);
  if (process.env.AI_PROVIDER === "ollama" && process.env.OLLAMA_API_URL) {
    try {
      const ai = await askOllama(question, context);
      const validated = validateModelAnswer(ai, smart);
      lastProviderError = null;
      return {
        ...validated,
        provider: "ollama",
        model: defaultModel,
        fallback: false,
        intent: smart.intent,
        confidence: Math.min(0.88, Number(validated.confidence || smart.confidence || 0.74)),
        suggestedActions: mergeSuggestedActions(validated.suggestedActions, smart.suggestedActions)
      };
    } catch (error) {
      lastProviderError = { provider: "ollama", message: error.message, at: new Date().toISOString() };
      console.error("Ollama report chat smart fallback:", error.message);
    }
  }
  return smart;
}

async function askOllama(question, context) {
  const baseUrl = process.env.OLLAMA_API_URL.replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.OLLAMA_TIMEOUT_MS || 8000));
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: defaultModel,
        stream: false,
        messages: [
          {
            role: "system",
            content: [
              "Sen BuildAI report assistantisan.",
              "Faqat user report JSON kontekstidagi faktlar asosida javob ber.",
              "Hech qachon yangi hisob-kitob, yangi narx, yangi supplier yoki qonun/norma to‘qima.",
              "Agar alternativ variant so‘ralsa, reportdagi mavjud materiallar/risklar/partial narxlar asosida yo‘nalish ber, aniq yangi summa aytma.",
              "Javobni o‘zbek tilida, qisqa va amaliy yoz.",
              "Faqat JSON qaytar: {\"answer\":\"...\",\"factsUsed\":[\"...\"],\"limitations\":[\"...\"],\"suggestedActions\":[{\"id\":\"...\",\"label\":\"...\",\"type\":\"...\"}],\"confidence\":0.0}."
            ].join(" ")
          },
          {
            role: "user",
            content: JSON.stringify({ question, context })
          }
        ],
        options: {
          temperature: 0.2,
          num_predict: 450
        }
      })
    });
    if (!response.ok) {
      throw new Error(`Ollama ${response.status}`);
    }
    const data = await response.json();
    return data.message?.content || data.response || "";
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Ollama timeout");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function smartRulesAnswer(question, context) {
  const intent = detectIntent(question);
  const total = context.totalEstimatedCost || {};
  const partial = total.isPartial || context.priceCompleteness?.complete === false;
  const costlyStages = [...context.stages]
    .sort((a, b) => Number(b.total?.amount || 0) - Number(a.total?.amount || 0))
    .slice(0, 3);
  const missingMaterials = context.materials.filter(item => item.priceMissing);
  const missingInputs = context.estimateAccuracy?.missingInputs || [];
  const accuracy = context.estimateAccuracy || {};
  const topMaterials = [...context.materials]
    .sort((a, b) => Number(b.estimatedCost || 0) - Number(a.estimatedCost || 0))
    .slice(0, 5);
  const supplierSamples = context.materials
    .flatMap(item => (item.providerSamples || []).map(sample => ({ material: item.name, ...sample })))
    .slice(0, 5);
  const variantActions = buildRecalculationVariantActions(context);
  const attachments = context.recentAttachments || [];

  const lines = [];
  const factsUsed = ["report_json"];
  const limitations = [];
  let suggestedActions = baseSuggestedActions(context);
  let confidence = 0.78;

  if (intent === "why") {
    factsUsed.push("stage_costs", "material_formulas", "price_sources");
    lines.push(`Bu summa reportdagi bosqich xarajatlari, material formulalari va verified provider narxlari asosida yig‘ilgan. Jami: ${formatMoney(total.amount)}${partial ? " (partial)" : ""}.`);
    lines.push(`Eng katta bosqichlar: ${costlyStages.map(stage => `${stage.name} — ${formatMoney(stage.total?.amount)}`).join(", ") || "stage cost reportda yo‘q"}.`);
    if (topMaterials.length) lines.push(`Eng katta material qatorlari: ${topMaterials.map(item => `${item.name} (${formatMoney(item.estimatedCost)})`).join(", ")}.`);
    if (accuracy.level) lines.push(`Aniqlik darajasi: ${accuracy.level} (${accuracy.label || ""}), score ${accuracy.score || "-"}%.`);
    if (partial) limitations.push("Jami summa partial, chunki ayrim narxlar yoki inputlar to‘liq emas.");
  } else if (intent === "reduce") {
    factsUsed.push("stage_costs", "missing_prices", "provider_samples");
    lines.push("Xarajatni kamaytirish uchun avval reportdagi eng katta stage va narx manbalarini tekshirish kerak.");
    lines.push(`Birinchi fokus: ${costlyStages[0]?.name || "topilmadi"}. Shu bosqichdagi materiallar, provider samplelar va alternativ parametrlar bilan qayta analyze qilish kerak.`);
    if (missingMaterials.length) lines.push(`${missingMaterials.length} ta materialda verified narx yetishmayapti; provider listing qo‘shilsa total aniqroq va raqobatliroq chiqadi.`);
    if (supplierSamples.length) lines.push(`Provider samplelar bor: ${supplierSamples.map(sample => sample.provider?.name || sample.provider?.business || sample.material).join(", ")}.`);
    lines.push("Aniq yangi summa aytmayman, chunki buni backend qayta hisoblash qilishi kerak.");
    suggestedActions = [
      action("recalculate", "Yangi narxlar bilan qayta hisoblash", "recalculate"),
      ...variantActions.slice(0, 3),
      action("open_market", "Supplierlarni ochish", "navigate"),
      ...suggestedActions
    ];
  } else if (intent === "alternative") {
    factsUsed.push("project_parameters", "stage_risks", "recommendations");
    lines.push("Alternativ variantni xavfsiz berish uchun backendda yangi parametr bilan qayta analyze qilish kerak.");
    lines.push("O‘zgartirish mumkin bo‘lgan parametrlar: devor materiali, roof turi, finish level, budget range yoki supplier tanlovi. Men hozirgi reportdagi yo‘nalishni tushuntiraman, yangi summa esa recalculation orqali chiqadi.");
    if (variantActions.length) lines.push("Quyidagi actionlardan birini bossangiz, frontend eski report request’iga shu variantni qo‘shib backendga qayta analyze yuboradi.");
    suggestedActions = [...variantActions, action("recalculate", "Asl parametrlar bilan qayta hisoblash", "recalculate"), ...suggestedActions];
  } else if (intent === "missing") {
    factsUsed.push("priceCompleteness", "estimateAccuracy.missingInputs");
    lines.push(partial ? "Bu report partial, chunki ayrim narxlar yoki inputlar yetishmayapti." : "Bu reportda priceCompleteness to‘liq ko‘rinmoqda.");
    lines.push(missingMaterials.length ? `Narxi yetishmagan materiallar: ${missingMaterials.map(item => item.name).join(", ")}.` : "Materiallar bo‘yicha missing price ko‘rinmadi.");
    if (missingInputs.length) lines.push(`Engineering input yetishmayapti: ${missingInputs.slice(0, 8).join(", ")}.`);
    suggestedActions = [action("missing_inputs", "Missing inputlarni ko‘rish", "inspect"), ...suggestedActions];
  } else if (intent === "accuracy") {
    factsUsed.push("estimateAccuracy", "lockedAssumptions", "geometryMetrics");
    lines.push(`Smeta aniqligi: ${accuracy.level || "ko‘rsatilmagan"} (${accuracy.label || "daraja yo‘q"}), score ${accuracy.score || "-"}%.`);
    if (missingInputs.length) lines.push(`L3 engineering darajaga yaqinlashish uchun kerak: ${missingInputs.slice(0, 8).join(", ")}.`);
    if (accuracy.lockedAssumptions?.length) lines.push(`Hozirgi locked assumptions: ${accuracy.lockedAssumptions.slice(0, 4).join(" ")}`);
    suggestedActions = [action("missing_inputs", "Engineering inputlarni to‘ldirish", "inspect"), ...suggestedActions];
  } else if (intent === "supplier") {
    factsUsed.push("providerSamples", "priceSource", "marketStats");
    if (supplierSamples.length) {
      lines.push("Reportdagi narxlar quyidagi provider/samplelardan kelgan:");
      lines.push(supplierSamples.map(sample => `${sample.material}: ${sample.provider?.name || sample.provider?.business || "provider"} — ${formatMoney(sample.amount || sample.price || sample.unitPrice)}`).join("\n"));
    } else {
      lines.push("Bu reportda provider samplelar yetarli ko‘rinmadi. Narx manbalari material qatorlaridagi priceSource orqali tekshiriladi.");
    }
    suggestedActions = [action("open_market", "Supplierlarni ochish", "navigate"), ...suggestedActions];
  } else if (intent === "stage") {
    factsUsed.push("stages", "stage_materials", "stage_risks");
    const stage = findRelevantStage(question, context.stages) || costlyStages[0];
    if (stage) {
      lines.push(`${stage.name} bosqichi: ${formatMoney(stage.total?.amount)}.`);
      const materials = (stage.materials || []).slice(0, 5);
      if (materials.length) lines.push(`Materiallar: ${materials.map(item => `${item.name} ${item.quantity || ""} ${item.unit || ""}`).join(", ")}.`);
      if (stage.risks?.length) lines.push(`Risklar: ${stage.risks.slice(0, 3).join(" ")}`);
      if (stage.recommendations?.length) lines.push(`Tavsiyalar: ${stage.recommendations.slice(0, 3).join(" ")}`);
    } else {
      lines.push("Reportda bosqich ma’lumoti topilmadi.");
      confidence = 0.52;
    }
  } else if (intent === "next") {
    factsUsed.push("priceCompleteness", "estimateAccuracy", "recommendations");
    lines.push("Keyingi eng foydali qadam: partial narxlar va engineering inputlarni yopish, keyin reportni qayta hisoblash.");
    if (missingMaterials.length) lines.push(`1) ${missingMaterials.length} ta missing material narxini provider listing bilan to‘ldiring.`);
    if (missingInputs.length) lines.push(`2) Engineering inputlardan boshlang: ${missingInputs.slice(0, 5).join(", ")}.`);
    lines.push("3) So‘ng `Yangi narxlar bilan qayta hisoblash` actionini ishlating.");
    suggestedActions = [action("recalculate", "Yangi narxlar bilan qayta hisoblash", "recalculate"), ...suggestedActions];
  } else if (intent === "attachment") {
    factsUsed.push("user_attachments", "report_json");
    if (attachments.length) {
      lines.push(`Siz yuborgan fayllar: ${attachments.map(file => `${file.name || "file"} (${file.kind || file.type || "file"})`).join(", ")}.`);
      lines.push("Hozir bu assistant fayl metadata va matnli fragmentlardan foydalanadi. Rasm/PDF ichidagi chizma yoki matnni to‘liq OCR/CAD parsing qilish hali avtomatik emas.");
      const textAttachments = attachments.filter(file => file.textPreview);
      if (textAttachments.length) lines.push(`Matnli preview: ${textAttachments.map(file => `${file.name}: ${file.textPreview}`).join(" ")}`);
    } else {
      lines.push("Fayl biriktirilmagan. Rasm/doc yuborsangiz, men uni report bilan bog‘lab, nima yetishmayotganini ko‘rsataman.");
    }
    suggestedActions = [
      action("missing_inputs", "Missing inputlarni ko‘rish", "inspect"),
      action("recalculate", "Fayldagi inputlar bilan qayta hisoblash", "recalculate"),
      ...suggestedActions
    ];
  } else {
    factsUsed.push("totalEstimatedCost", "readinessScore", "estimateAccuracy");
    lines.push(`Report bo‘yicha qisqa xulosa: jami ${formatMoney(total.amount)}, readiness ${context.readinessScore || "-"}%, accuracy ${accuracy.level || "ko‘rsatilmagan"}.`);
    lines.push("Men shu report JSON asosida nega qimmat chiqqani, qaysi narx yetishmayotgani, qanday arzonlashtirish yoki keyingi qadamni tushuntira olaman.");
  }

  if (!context.stages.length) limitations.push("Reportda stages massivi bo‘sh yoki topilmadi.");
  if (!context.materials.length) limitations.push("Reportda material qatorlari topilmadi.");
  if (partial && !limitations.length) limitations.push("Ayrim narxlar verified provider manbasidan kelmagan bo‘lishi mumkin.");

  return {
    answer: lines.join("\n"),
    provider: "rule_fallback",
    model: "grounded-rules",
    fallback: true,
    intent,
    factsUsed: [...new Set(factsUsed)],
    confidence,
    limitations,
    suggestedActions: dedupeActions(suggestedActions)
  };
}

function detectIntent(question) {
  const q = String(question || "").toLowerCase();
  if (/rasm|image|fayl|file|doc|pdf|hujjat|voice|audio|ovoz/i.test(q)) return "attachment";
  if (/aniqlik|accuracy|l1|l2|l3|engineering|geolog|geometriya|input/i.test(q)) return "accuracy";
  if (/supplier|provider|manba|source|narx qayerdan|kimdan|bozor/i.test(q)) return "supplier";
  if (/bosqich|stage|fundament|devor|tom|elektr|santexnika|plumbing|roof/i.test(q)) return "stage";
  if (/keyingi|nima qil|next|qadam|boshlash/i.test(q)) return "next";
  if (/nega|nimaga|qayerdan|asos|qimmat|ko'p|ko‘p|kop/i.test(q)) return "why";
  if (/kamay|arzon|tejash|pasay|kamroq/i.test(q)) return "reduce";
  if (/alternativ|variant|almashtir|o.rniga|o‘rniga/i.test(q)) return "alternative";
  if (/yetish|missing|partial|kelmadi|yo.q|yo‘q/i.test(q)) return "missing";
  return "summary";
}

function validateModelAnswer(raw, smart) {
  const parsed = parseJsonAnswer(raw);
  if (!parsed?.answer || typeof parsed.answer !== "string") return smart;
  const answer = sanitizeAnswer(parsed.answer);
  if (!answer || /aniq\s+yangi\s+summa|taxminan\s+\d|men hisobladim/i.test(answer)) return smart;
  return {
    answer,
    factsUsed: Array.isArray(parsed.factsUsed) && parsed.factsUsed.length ? parsed.factsUsed.slice(0, 8) : smart.factsUsed,
    limitations: Array.isArray(parsed.limitations) ? parsed.limitations.slice(0, 6).map(String) : smart.limitations,
    suggestedActions: Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions.slice(0, 5).map(normalizeAction).filter(Boolean) : smart.suggestedActions,
    confidence: Number(parsed.confidence) || smart.confidence
  };
}

function parseJsonAnswer(raw) {
  const text = String(raw || "").trim();
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function baseSuggestedActions(context) {
  const actions = [
    action("recalculate", "Yangi narxlar bilan qayta hisoblash", "recalculate"),
    action("open_market", "Supplierlarni ochish", "navigate"),
    action("export_pdf", "Report PDF tayyorlash", "export_pdf")
  ];
  if (context.estimateAccuracy?.missingInputs?.length) {
    actions.unshift(action("missing_inputs", "Missing inputlarni ko‘rish", "inspect"));
  }
  return actions;
}

function action(id, label, type, payload = null) {
  return payload ? { id, label, type, payload } : { id, label, type };
}

function normalizeAction(item) {
  if (!item || typeof item !== "object") return null;
  const id = String(item.id || "").trim();
  const label = String(item.label || "").trim();
  const type = String(item.type || "inspect").trim();
  if (!id || !label) return null;
  const payload = item.payload && typeof item.payload === "object" ? item.payload : null;
  return payload ? { id, label, type, payload } : { id, label, type };
}

function mergeSuggestedActions(modelActions = [], smartActions = []) {
  return dedupeActions([...modelActions.map(normalizeAction).filter(Boolean), ...smartActions]);
}

function dedupeActions(actions = []) {
  const seen = new Set();
  return actions.filter(item => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, 5);
}

function buildRecalculationVariantActions(context) {
  const request = context.request || {};
  const currentWall = String(request.wallMaterial || context.project?.wallMaterial || "").toLowerCase();
  const currentRoof = String(request.roofMaterial || context.project?.roofMaterial || "").toLowerCase();
  const currentBudget = String(request.budgetRange || "").toLowerCase();
  const actions = [];
  if (currentWall !== "gazoblock") {
    actions.push(action("variant_wall_gazoblock", "Gazoblok devor bilan qayta hisoblash", "recalculate_with_overrides", {
      overrides: { wallMaterial: "gazoblock" },
      summary: "wallMaterial = gazoblock"
    }));
  }
  if (currentWall !== "brick") {
    actions.push(action("variant_wall_brick", "G‘isht devor bilan qayta hisoblash", "recalculate_with_overrides", {
      overrides: { wallMaterial: "brick" },
      summary: "wallMaterial = brick"
    }));
  }
  if (currentRoof !== "flat") {
    actions.push(action("variant_roof_flat", "Yassi tom variantini hisoblash", "recalculate_with_overrides", {
      overrides: { roofMaterial: "flat" },
      summary: "roofMaterial = flat"
    }));
  }
  if (currentBudget !== "economy") {
    actions.push(action("variant_budget_economy", "Economy budget variant", "recalculate_with_overrides", {
      overrides: { budgetRange: "economy", finishLevel: "basic" },
      summary: "budgetRange = economy, finishLevel = basic"
    }));
  }
  return actions.slice(0, 4);
}

function findRelevantStage(question, stages = []) {
  const q = String(question || "").toLowerCase();
  return stages.find(stage => {
    const text = `${stage.id || ""} ${stage.name || ""}`.toLowerCase();
    return text && q.includes(text);
  });
}

function sanitizeAnswer(text) {
  return String(text || "").replace(/\s+$/g, "").trim().slice(0, 2200);
}

function normalizeUserMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") return null;
  const attachments = Array.isArray(metadata.attachments)
    ? metadata.attachments.slice(0, 5).map(file => ({
      name: String(file.name || "file").slice(0, 120),
      type: String(file.type || "").slice(0, 80),
      kind: String(file.kind || inferAttachmentKind(file.type, file.name)).slice(0, 24),
      size: Number(file.size || 0) || 0,
      textPreview: String(file.textPreview || "").replace(/\s+/g, " ").trim().slice(0, 700)
    }))
    : [];
  return {
    clientAction: metadata.clientAction || null,
    attachments,
    voice: metadata.voice ? {
      transcript: String(metadata.voice.transcript || "").slice(0, 700),
      language: String(metadata.voice.language || "uz-UZ").slice(0, 12)
    } : null
  };
}

function inferAttachmentKind(type = "", name = "") {
  const value = `${type} ${name}`.toLowerCase();
  if (/image|png|jpg|jpeg|webp/.test(value)) return "image";
  if (/pdf/.test(value)) return "pdf";
  if (/doc|word/.test(value)) return "doc";
  if (/audio|wav|mp3|m4a/.test(value)) return "audio";
  if (/text|txt|json/.test(value)) return "text";
  return "file";
}

function formatMoney(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "hisoblanmagan";
  return `${Math.round(amount).toLocaleString("uz-UZ")} so‘m`;
}

function toChatDto(row) {
  return {
    id: row.id,
    role: row.role,
    body: row.body,
    provider: row.provider,
    model: row.model,
    grounded: row.grounded,
    metadata: row.metadataJson || null,
    createdAt: row.createdAt.toISOString()
  };
}
