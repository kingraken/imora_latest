import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import {
  createReportPdfRecord,
  getLatestReadyReportPdf,
  getReportPdf,
  listReportPdfs,
  markReportPdfFailed,
  markReportPdfReady,
  nextReportPdfVersion
} from "../repositories/reportPdfRepository.js";
import { getReport } from "../repositories/reportRepository.js";
import { architecturalPrintCss, renderArchitecturalPage } from "./architecturalPlanService.js";
import { currentPdfStorageDriver, openReportPdfStream, pdfPublicUrl, uploadReportPdf } from "./pdfStorageService.js";
import { createZipBuffer } from "./zipService.js";

const logoDataUri = loadLogoDataUri();

export async function generateReportPdf(reportId, { user }) {
  const row = await getReport(reportId, { user });
  if (!row) {
    const error = new Error("Report topilmadi");
    error.status = 404;
    throw error;
  }
  const version = await nextReportPdfVersion(reportId);
  const fileName = buildReportPdfFileName(row, version);
  const storageKey = `${reportId}/v${version}.pdf`;
  const storageDriver = currentPdfStorageDriver();
  const record = await createReportPdfRecord({
    reportId,
    version,
    storageDriver,
    storageKey,
    fileName,
    generatedById: user?.id || null
  });

  try {
    const html = buildReportPdfHtml(row, { version, fileName });
    const pdfBuffer = await renderPdfBuffer(html, { fileName });
    const checksum = createHash("sha256").update(pdfBuffer).digest("hex");
    await uploadReportPdf(storageKey, pdfBuffer, { fileName, checksum });
    const ready = await markReportPdfReady(record.id, {
      sizeBytes: pdfBuffer.length,
      checksum
    });
    return {
      pdf: {
        id: ready.id,
        version: ready.version,
        status: ready.status,
        fileName: ready.fileName,
        downloadUrl: `/api/reports/${encodeURIComponent(reportId)}/pdf/${encodeURIComponent(ready.id)}/download`,
        publicUrl: pdfPublicUrl(ready.storageKey, ready.storageDriver),
        storageDriver: ready.storageDriver,
        sizeBytes: ready.sizeBytes,
        checksum: ready.checksum,
        createdAt: ready.createdAt.toISOString()
      }
    };
  } catch (error) {
    await markReportPdfFailed(record.id, error.message);
    throw error;
  }
}

export async function listReportPdfArtifacts(reportId, { user, latest = false }) {
  const row = await getReport(reportId, { user });
  if (!row) {
    const error = new Error("Report topilmadi");
    error.status = 404;
    throw error;
  }
  if (latest) {
    const pdf = await getLatestReadyReportPdf(reportId);
    return { pdf: pdf ? withDownloadUrl(pdf) : null };
  }
  const pdfs = await listReportPdfs(reportId);
  return { pdfs: pdfs.map(withDownloadUrl) };
}

export async function getReportPdfDownload(reportId, pdfId, { user }) {
  const row = await getReport(reportId, { user });
  if (!row) {
    const error = new Error("Report topilmadi");
    error.status = 404;
    throw error;
  }
  const pdf = await getReportPdf(reportId, pdfId);
  if (!pdf || pdf.status !== "READY") {
    const error = new Error("PDF topilmadi yoki tayyor emas");
    error.status = 404;
    throw error;
  }
  const stored = await openReportPdfStream(pdf);
  return {
    pdf,
    stream: stored.stream,
    contentLength: stored.contentLength || pdf.sizeBytes || null,
    publicUrl: stored.publicUrl || null
  };
}

export async function getReportExportArchive(reportId, { user }) {
  const row = await getReport(reportId, { user });
  if (!row) {
    const error = new Error("Report topilmadi");
    error.status = 404;
    throw error;
  }

  let pdf = await getLatestReadyReportPdf(reportId);
  if (!pdf) {
    await generateReportPdf(reportId, { user });
    pdf = await getLatestReadyReportPdf(reportId);
  }
  if (!pdf) {
    const error = new Error("PDF tayyorlanmadi");
    error.status = 500;
    throw error;
  }

  let stored;
  try {
    stored = await openReportPdfStream(pdf);
  } catch {
    await generateReportPdf(reportId, { user });
    pdf = await getLatestReadyReportPdf(reportId);
    stored = await openReportPdfStream(pdf);
  }
  const pdfBuffer = await streamToBuffer(stored.stream);
  const report = row.response || {};
  const baseName = buildExportBaseName(row);
  const createdAt = new Date();
  const a01Html = buildA01StandaloneHtml(row, report);
  const manifest = {
    app: "BuildAI",
    exportType: "construction-report",
    reportId,
    generatedAt: createdAt.toISOString(),
    files: [
      `${baseName}.pdf`,
      `${baseName}_A-01_preview.html`,
      `${baseName}_diagnostics.json`,
      `${baseName}_manifest.json`
    ],
    drawing: {
      number: "A-01",
      title: "Floor plan",
      scale: "1:50 @ A4 landscape",
      units: "meters"
    }
  };
  const diagnostics = {
    diagnostics: row.diagnostics || report.diagnostics || null,
    estimateAccuracy: report.estimateAccuracy || report.houseSummary?.estimateAccuracy || null,
    priceCompleteness: report.priceCompleteness || null,
    engineeringFactors: report.engineeringFactors || null
  };

  const buffer = createZipBuffer([
    { name: `${baseName}.pdf`, data: pdfBuffer, date: createdAt },
    { name: `${baseName}_A-01_preview.html`, data: a01Html, date: createdAt },
    { name: `${baseName}_diagnostics.json`, data: JSON.stringify(diagnostics, null, 2), date: createdAt },
    { name: `${baseName}_manifest.json`, data: JSON.stringify(manifest, null, 2), date: createdAt }
  ]);

  return {
    fileName: `${baseName}_export.zip`,
    mimeType: "application/zip",
    buffer
  };
}

function withDownloadUrl(pdf) {
  return {
    ...pdf,
    downloadUrl: `/api/reports/${encodeURIComponent(pdf.reportId)}/pdf/${encodeURIComponent(pdf.id)}/download`,
    publicUrl: pdfPublicUrl(pdf.storageKey, pdf.storageDriver)
  };
}

async function renderPdfBuffer(html, { fileName } = {}) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    return await page.pdf({
      format: "A4",
      landscape: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: pdfHeaderTemplate(fileName),
      footerTemplate: pdfFooterTemplate(),
      margin: { top: "17mm", right: "8mm", bottom: "13mm", left: "8mm" }
    });
  } finally {
    await browser.close();
  }
}

function buildReportPdfHtml(row, meta = {}) {
  const report = row.response || {};
  const project = report.project || {};
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};
  const architecturalPage = renderArchitecturalPage({ row, report });
  const docCode = buildDocumentCode(row, meta.version);
  return `<!doctype html><html><head><meta charset="utf-8"><title>BuildAI Report</title><style>
    @page{size:A4 landscape;margin:17mm 8mm 13mm}
    *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111827;margin:0;background:#fff}
    .sheet{min-height:177mm;padding:8mm 10mm 10mm;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}
    .coverHeader{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;border-bottom:2px solid #111827;padding-bottom:10px;margin-bottom:14px}
    .brandBlock{display:flex;align-items:center;gap:10px}.brandBlock img{width:38px;height:38px;object-fit:contain;border:1px solid #fed7aa;border-radius:8px}.brandBlock strong{font-size:24px}.brandBlock span{color:#ff6b00}.docMeta{text-align:right;font-size:11px;color:#374151;line-height:1.45}.docMeta b{display:block;color:#111827;font-size:13px}
    h1{margin:0 0 8px;font-size:27px}h2{font-size:17px;margin:15px 0 7px}.muted{color:#6b7280}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}.card{border:1px solid #d1d5db;border-radius:6px;padding:10px;background:#fff}small{color:#6b7280;display:block}table{width:100%;border-collapse:collapse;margin-top:10px;break-inside:auto}thead{display:table-header-group}tr{break-inside:avoid}td,th{border:1px solid #d1d5db;padding:6px;text-align:left;font-size:10.8px;vertical-align:top}th{background:#f3f4f6;color:#111827}.warn{border:1px solid #f59e0b;background:#fffbeb;border-radius:6px;padding:9px;margin:11px 0;color:#92400e}.printNote{font-size:10px;color:#4b5563;margin-top:9px;border-top:1px solid #e5e7eb;padding-top:7px}
    ${architecturalPrintCss()}
  </style></head><body>
  <section class="sheet">
    <div class="coverHeader">
      <div class="brandBlock">${logoDataUri ? `<img src="${logoDataUri}" alt="BuildAI">` : ""}<strong>Build<span>AI</span></strong></div>
      <div class="docMeta"><b>${esc(docCode)}</b>File: ${esc(meta.fileName || "")}<br>Generated: ${esc(new Date().toLocaleString("uz-UZ"))}<br>Units: UZS / meters</div>
    </div>
    <h1>Construction Estimate & Architectural Export</h1>
    <p class="muted">${esc(new Date(row.createdAt).toLocaleString("uz-UZ"))} · ${esc(project.region || row.project?.city || "")} · A-01 floor plan included</p>
    ${report.totalEstimatedCost?.isPartial ? `<div class="warn"><b>Partial estimate:</b> Ayrim narxlar yoki engineering inputlar to‘liq emas.</div>` : ""}
    <div class="grid">
      <div class="card"><small>Maydon</small><b>${esc(project.area || row.project?.area || "-")} m2</b></div>
      <div class="card"><small>Qavat</small><b>${esc(project.floors || row.project?.floors || "-")}</b></div>
      <div class="card"><small>Jami</small><b>${reportMoney(report.totalEstimatedCost)}</b></div>
      <div class="card"><small>Accuracy</small><b>${esc(accuracy.level || "-")} ${esc(accuracy.score || "")}%</b></div>
    </div>
    <p class="printNote">Print layout: A4 landscape, scale reference on A-01 title block. This export is generated from BuildAI report history and includes traceable estimate factors.</p>
    <h2>Bosqichlar</h2>
    <table><thead><tr><th>#</th><th>Bosqich</th><th>Xarajat</th><th>Manba</th><th>Status</th></tr></thead><tbody>
      ${(report.stages || []).map(stage => `<tr><td>${esc(stage.order || "")}</td><td>${esc(stage.name || "")}</td><td>${stageCost(stage)}</td><td>${esc((stage.materials || [])[0]?.calculationSource || "backend")}</td><td>${stage.stageTotalCost?.isPartial ? "Partial" : "Verified"}</td></tr>`).join("")}
    </tbody></table>
    <h2>Material smetasi</h2>
    <table><thead><tr><th>Material</th><th>Turi / manba</th><th>Miqdor</th><th>Narx manbasi</th><th>Jami</th></tr></thead><tbody>
      ${materialRows(report).map(item => `<tr><td>${esc(item.name || "")}</td><td>${esc(item.supplierType || item.normKey || "")}</td><td>${materialQuantityText(item)}</td><td>${esc(item.priceSource || item.missingReason || "-")}</td><td>${moneyAmount(item.estimatedCost, item.currency)}</td></tr>`).join("") || `<tr><td colspan="5">Material qatorlari topilmadi</td></tr>`}
    </tbody></table>
    <h2>Texnika va asboblar</h2>
    <table><thead><tr><th>Nomi</th><th>Tur</th><th>Soni</th><th>Kun</th><th>Manba</th><th>Jami</th></tr></thead><tbody>
      ${toolRows(report).map(item => `<tr><td>${esc(item.name || "")}</td><td>${esc(item.category || "Asbob/Texnika")}</td><td>${esc(item.quantity || "-")}</td><td>${esc(item.days || "-")}</td><td>${esc(item.rateSource || item.missingReason || "-")}</td><td>${moneyAmount(item.estimatedCost, item.currency)}</td></tr>`).join("") || `<tr><td colspan="6">Texnika/asbob qatorlari topilmadi</td></tr>`}
    </tbody></table>
    <h2>Engineering basis</h2>
    <table><tbody>
      <tr><th>Geometry source</th><td>${esc(accuracy.geometrySource || report.geometryMetrics?.source || "-")}</td></tr>
      ${engineeringFactorRows(report)}
      ${costBreakdownRows(report)}
      <tr><th>Missing inputs</th><td>${esc((accuracy.missingInputs || []).join(", ") || "Yo‘q")}</td></tr>
      <tr><th>Locked assumptions</th><td>${esc((accuracy.lockedAssumptions || report.houseSummary?.assumptions || []).join(" "))}</td></tr>
    </tbody></table>
  </section>${architecturalPage}</body></html>`;
}

function buildA01StandaloneHtml(row, report) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>BuildAI A-01 Preview</title><style>
    @page{size:A4 landscape;margin:8mm}
    *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;background:#fff}
    .sheet{min-height:190mm;page-break-after:always}.sheet:last-child{page-break-after:auto}
    ${architecturalPrintCss()}
    @media print{body{background:#fff}.sheet{min-height:auto}}
  </style></head><body>${renderArchitecturalPage({ row, report })}</body></html>`;
}

function pdfHeaderTemplate(fileName = "") {
  return `<div style="font-family:Arial,sans-serif;font-size:9px;color:#374151;width:100%;padding:0 8mm;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e5e7eb;">
    <span><b style="color:#111827">Build<span style="color:#ff6b00">AI</span></b> professional export</span>
    <span>${esc(fileName)}</span>
  </div>`;
}

function pdfFooterTemplate() {
  return `<div style="font-family:Arial,sans-serif;font-size:9px;color:#4b5563;width:100%;padding:0 8mm;display:flex;align-items:center;justify-content:space-between;border-top:1px solid #e5e7eb;">
    <span>Generated by BuildAI · verify dimensions before construction</span>
    <span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span>
  </div>`;
}

function buildReportPdfFileName(row, version) {
  return `${buildExportBaseName(row)}_v${version}.pdf`;
}

function buildExportBaseName(row) {
  const report = row.response || {};
  const project = report.project || row.project || {};
  const city = project.region || project.city || row.project?.city || "project";
  const area = project.area || row.project?.area || "";
  const style = project.style || row.request?.style || "report";
  const date = row.createdAt ? new Date(row.createdAt) : new Date();
  const stamp = Number.isNaN(date.getTime()) ? new Date().toISOString().slice(0, 10) : date.toISOString().slice(0, 10);
  return [
    "BuildAI",
    city,
    area ? `${area}m2` : "",
    style,
    stamp,
    String(row.id || "").slice(0, 8)
  ].filter(Boolean).map(safeFilePart).join("_");
}

function buildDocumentCode(row, version) {
  const id = String(row.id || "REPORT").slice(0, 8).toUpperCase();
  return `BAI-REP-${id}${version ? `-V${version}` : ""}`;
}

function safeFilePart(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "file";
}

function loadLogoDataUri() {
  try {
    const url = new URL("../public/logo/buildai-logo.jpg", import.meta.url);
    if (!existsSync(url)) return "";
    const buffer = readFileSync(url);
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function reportMoney(value = {}) {
  const amount = Number(value.amount);
  if (!Number.isFinite(amount) || (value.isPartial && amount === 0)) return "Hozircha yo‘q";
  return `${Math.round(amount).toLocaleString("uz-UZ")} ${esc(value.currency || "UZS")}`;
}

function moneyAmount(amount, currency = "UZS") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "Hozircha yo‘q";
  return `${Math.round(value).toLocaleString("uz-UZ")} ${esc(currency || "UZS")}`;
}

function engineeringFactorRows(report = {}) {
  const factors = report.engineeringFactors || {};
  if (!factors.version) return "";
  return [
    ["Factor version", factors.version],
    ["Region labor coef", factors.regionLaborCoef],
    ["Transport rate", `${Math.round(Number(factors.transportRate || 0) * 100)}%`],
    ["Floor complexity coef", factors.floorComplexityCoef],
    ["Seismic coef", `${factors.seismic?.label || "-"} / structural ${factors.seismic?.structuralCoef || "-"}`],
    ["Soil risk coef", factors.soilRiskCoef],
    ["Contingency rate", `${Math.round(Number(factors.contingencyRate || 0) * 100)}%`]
  ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value ?? "-")}</td></tr>`).join("");
}

function costBreakdownRows(report = {}) {
  const breakdown = report.costBreakdown || {};
  if (!breakdown.totalCost) return "";
  return [
    ["Material total", breakdown.materialTotal],
    ["Labor total", breakdown.workCost],
    ["Equipment/rent total", breakdown.rentCost],
    ["Transport", breakdown.transportCost],
    ["Risk reserve / contingency", breakdown.contingencyCost],
    ["Subtotal", breakdown.subtotalCost]
  ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${moneyAmount(value?.amount ?? value, value?.currency || "UZS")}</td></tr>`).join("");
}

function materialQuantityText(item = {}) {
  const quantity = `${esc(item.quantity ?? "-")} ${esc(item.unit || "")}`;
  if (!item.wastePercent) return quantity;
  return `${quantity}<br><small>base ${esc(item.baseQuantity ?? "-")} + ${Math.round(Number(item.wastePercent || 0) * 100)}% waste</small>`;
}

function stageCost(stage = {}) {
  return reportMoney(stage.stageTotalCost || {});
}

function materialRows(report = {}) {
  return (report.stages || []).flatMap(stage => stage.materials || []);
}

function toolRows(report = {}) {
  const bySignature = new Map();
  (report.stages || []).flatMap(stage => stage.tools || []).forEach(item => {
    const key = `${item.name}-${item.category}-${item.days}-${item.estimatedCost}`;
    if (!bySignature.has(key)) bySignature.set(key, item);
  });
  return [...bySignature.values()];
}
