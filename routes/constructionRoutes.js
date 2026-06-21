import express from "express";
import { constructionKnowledge } from "../data/constructionKnowledge.js";
import {
  calculateConstructionPlan,
  normalizeConstructionAnalyzeInput,
  normalizeProject
} from "../services/constructionCalculator.js";
import { buildAiAdvice } from "../services/aiAdviceService.js";
import { buildAiAssessment } from "../services/knowledgeMatcher.js";
import { answerReportQuestion, getReportAiStatus, listReportChatMessages } from "../services/reportChatService.js";
import { buildConstructionReport } from "../services/stageBuilder.js";
import { getReport, listReports, saveConstructionReport } from "../repositories/reportRepository.js";
import { generateReportPdf, getReportExportArchive, getReportPdfDownload, listReportPdfArtifacts } from "../services/reportPdfService.js";
import { requireAuth } from "../middleware/auth.js";

export function createConstructionRouter({ client } = {}) {
  const router = express.Router();

  router.get("/knowledge", (req, res) => {
    res.json(constructionKnowledge);
  });

  router.get("/reports", requireAuth, async (req, res) => {
    const reports = await listReports({ limit: Number(req.query.limit) || 20, user: req.authUser });
    res.json({ reports });
  });

  router.get("/reports/:id", requireAuth, async (req, res) => {
    const report = await getReport(req.params.id, { user: req.authUser });
    if (!report) return res.status(404).json({ error: "Report topilmadi" });
    res.json({ report });
  });

  router.get("/ai/status", requireAuth, (req, res) => {
    res.json(getReportAiStatus());
  });

  router.get("/reports/:id/chat", requireAuth, async (req, res) => {
    try {
      const messages = await listReportChatMessages(req.params.id, { user: req.authUser });
      res.json({ messages });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Report chat history ochilmadi" });
    }
  });

  router.get("/reports/:id/pdf", requireAuth, async (req, res) => {
    try {
      const result = await listReportPdfArtifacts(req.params.id, {
        user: req.authUser,
        latest: req.query.latest === "1"
      });
      res.json(result);
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "PDF ro‘yxati ochilmadi" });
    }
  });

  router.post("/reports/:id/pdf", requireAuth, async (req, res) => {
    try {
      const result = await generateReportPdf(req.params.id, { user: req.authUser });
      res.status(201).json(result);
    } catch (error) {
      console.error(error);
      const installHint = /Executable doesn't exist|browserType.launch/i.test(error.message)
        ? " Playwright browser install kerak: npx playwright install chromium"
        : "";
      res.status(error.status || 500).json({ error: (error.status ? error.message : "PDF generatsiya xatoligi") + installHint });
    }
  });

  router.get("/reports/:id/pdf/:pdfId/download", requireAuth, async (req, res) => {
    try {
      const { pdf, stream, contentLength } = await getReportPdfDownload(req.params.id, req.params.pdfId, { user: req.authUser });
      res.setHeader("Content-Type", pdf.mimeType || "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${pdf.fileName}"`);
      if (contentLength || pdf.sizeBytes) res.setHeader("Content-Length", String(contentLength || pdf.sizeBytes));
      stream.pipe(res);
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "PDF download xatoligi" });
    }
  });

  router.get("/reports/:id/archive", requireAuth, async (req, res) => {
    try {
      const archive = await getReportExportArchive(req.params.id, { user: req.authUser });
      res.setHeader("Content-Type", archive.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${archive.fileName}"`);
      res.setHeader("Content-Length", String(archive.buffer.length));
      res.end(archive.buffer);
    } catch (error) {
      console.error(error);
      const installHint = /Executable doesn't exist|browserType.launch/i.test(error.message)
        ? " Playwright browser install kerak: npx playwright install chromium"
        : "";
      res.status(error.status || 500).json({ error: (error.status ? error.message : "Export archive xatoligi") + installHint });
    }
  });

  router.post("/reports/:id/chat", requireAuth, async (req, res) => {
    try {
      const result = await answerReportQuestion(req.params.id, req.body.question, {
        user: req.authUser,
        metadata: req.body.metadata || null
      });
      res.json(result);
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Report chat javobida xatolik" });
    }
  });

  router.post("/construction/analyze", requireAuth, async (req, res) => {
    try {
      const project = normalizeConstructionAnalyzeInput(req.body);
      const calculated = await calculateConstructionPlan(project);
      const assessment = buildAiAssessment({
        project,
        materialTotal: calculated.costs.materialTotal,
        totalCost: calculated.costs.totalCost,
        suppliersMatched: calculated.suppliersMatched,
        estimateAccuracy: calculated.estimateAccuracy,
        geometryMetrics: calculated.geometryMetrics
      });

      const report = buildConstructionReport({
        input: req.body,
        project,
        materials: calculated.materials,
        tools: calculated.tools,
        masters: calculated.masters,
        pred: calculated.prediction,
        suppliersMatched: calculated.suppliersMatched,
        assessment,
        estimateAccuracy: calculated.estimateAccuracy,
        geometryMetrics: calculated.geometryMetrics,
        costs: calculated.costs
      });
      const saved = await saveConstructionReport({ request: req.body, project, report, assessment, userId: req.authUser.id });

      res.json({ ...report, ...saved });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Construction report yaratishda xatolik" });
    }
  });

  router.post("/plan", requireAuth, async (req, res) => {
    try {
      const project = normalizeProject(req.body);
      const calculated = await calculateConstructionPlan(project);
      const assessment = buildAiAssessment({
        project,
        materialTotal: calculated.costs.materialTotal,
        totalCost: calculated.costs.totalCost,
        suppliersMatched: calculated.suppliersMatched,
        estimateAccuracy: calculated.estimateAccuracy,
        geometryMetrics: calculated.geometryMetrics
      });
      const aiText = await buildAiAdvice({
        client,
        project,
        user: project.user,
        prompt: project.prompt,
        materials: calculated.materials,
        tools: calculated.tools,
        pred: calculated.prediction,
        suppliersMatched: calculated.suppliersMatched,
        costs: calculated.costs,
        assessment
      });

      res.json({
        project,
        materials: calculated.materials,
        tools: calculated.tools,
        masters: calculated.masters,
        prediction: calculated.prediction,
        suppliers: calculated.suppliersMatched,
        assessment,
        estimateAccuracy: calculated.estimateAccuracy,
        geometryMetrics: calculated.geometryMetrics,
        knowledgeRules: assessment.knowledgeRules,
        costs: calculated.costs,
        aiText
      });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Plan yaratishda xatolik" });
    }
  });

  return router;
}
