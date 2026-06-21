import { prisma } from "./prismaClient.js";

export async function createReportPdfRecord({ reportId, version, storageDriver, storageKey, fileName, generatedById }) {
  return prisma.reportPdf.create({
    data: {
      reportId,
      version,
      status: "GENERATING",
      storageDriver,
      storageKey,
      fileName,
      generatedById: generatedById || null
    }
  });
}

export async function markReportPdfReady(id, { sizeBytes, checksum }) {
  return prisma.reportPdf.update({
    where: { id },
    data: {
      status: "READY",
      sizeBytes,
      checksum,
      errorMessage: null
    }
  });
}

export async function markReportPdfFailed(id, errorMessage) {
  return prisma.reportPdf.update({
    where: { id },
    data: {
      status: "FAILED",
      errorMessage: String(errorMessage || "PDF generation failed").slice(0, 1000)
    }
  });
}

export async function nextReportPdfVersion(reportId) {
  const latest = await prisma.reportPdf.findFirst({
    where: { reportId },
    orderBy: { version: "desc" }
  });
  return Number(latest?.version || 0) + 1;
}

export async function listReportPdfs(reportId) {
  const rows = await prisma.reportPdf.findMany({
    where: { reportId },
    orderBy: { version: "desc" }
  });
  return rows.map(toReportPdfDto);
}

export async function getReportPdf(reportId, pdfId) {
  const row = await prisma.reportPdf.findFirst({
    where: { id: pdfId, reportId }
  });
  return row ? toReportPdfDto(row) : null;
}

export async function getLatestReadyReportPdf(reportId) {
  const row = await prisma.reportPdf.findFirst({
    where: { reportId, status: "READY" },
    orderBy: { version: "desc" }
  });
  return row ? toReportPdfDto(row) : null;
}

export function toReportPdfDto(row) {
  return {
    id: row.id,
    reportId: row.reportId,
    version: row.version,
    status: row.status,
    storageDriver: row.storageDriver,
    storageKey: row.storageKey,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    checksum: row.checksum,
    errorMessage: row.errorMessage || "",
    createdAt: row.createdAt.toISOString()
  };
}
