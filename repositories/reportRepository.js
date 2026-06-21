import { prisma } from "./prismaClient.js";
import { buildReportDiagnostics } from "../services/reportDiagnosticsService.js";

export async function saveConstructionReport({ request, project, report, assessment, userId = null }) {
  const projectRow = await prisma.project.create({
    data: {
      userId,
      title: `${project.area} m² ${project.style || "uy"} loyihasi`,
      city: project.city,
      area: Number(project.area),
      floors: Number(project.floors),
      rooms: Number(project.rooms),
      style: project.style,
      wallType: project.wallType,
      roofType: project.roofType,
      inputJson: request
    }
  });

  const reportRow = await prisma.report.create({
    data: {
      projectId: projectRow.id,
      datasetVersion: "constructionKnowledge_FULL.materialNorms",
      priceVersion: report.priceCompleteness?.complete ? "verified-full" : "verified-partial",
      readinessScore: assessment?.readinessScore || report.houseSummary?.readinessScore || null,
      totalCostAmount: Number(report.totalEstimatedCost?.amount || 0),
      totalCostCurrency: report.totalEstimatedCost?.currency || "UZS",
      durationValue: Number(report.durationEstimate?.value || 0),
      durationUnit: report.durationEstimate?.unit || null,
      requestJson: request,
      responseJson: report,
      stagesJson: report.stages || []
    }
  });

  return {
    reportId: reportRow.id,
    projectId: projectRow.id
  };
}

export async function listReports({ limit = 20, user = null } = {}) {
  const where = user?.role === "admin"
    ? {}
    : { project: { userId: user?.id || "__none__" } };
  const rows = await prisma.report.findMany({
    where,
    take: limit,
    orderBy: { createdAt: "desc" },
    include: { project: true }
  });

  return rows.map(row => reportListDto(row));
}

export async function getReport(id, { user = null } = {}) {
  const row = await prisma.report.findUnique({
    where: { id },
    include: { project: true }
  });
  if (!row) return null;
  if (user?.role !== "admin" && row.project?.userId !== user?.id) return null;
  return {
    id: row.id,
    projectId: row.projectId,
    project: row.project,
    request: row.requestJson,
    response: row.responseJson,
    diagnostics: buildReportDiagnostics(row.responseJson || {}),
    readinessScore: row.readinessScore,
    totalCostAmount: row.totalCostAmount,
    totalCostCurrency: row.totalCostCurrency,
    createdAt: row.createdAt.toISOString()
  };
}

function reportListDto(row) {
  const diagnostics = buildReportDiagnostics(row.responseJson || {});
  return {
    id: row.id,
    projectId: row.projectId,
    projectUserId: row.project?.userId || "",
    title: row.project?.title || "Construction report",
    city: row.project?.city || "",
    area: row.project?.area || null,
    floors: row.project?.floors || null,
    rooms: row.project?.rooms || null,
    style: row.project?.style || null,
    wallType: row.project?.wallType || null,
    roofType: row.project?.roofType || null,
    readinessScore: row.readinessScore,
    totalCostAmount: row.totalCostAmount,
    totalCostCurrency: row.totalCostCurrency,
    durationValue: row.durationValue,
    durationUnit: row.durationUnit,
    isPartial: row.responseJson?.totalEstimatedCost?.isPartial || false,
    accuracyLevel: row.responseJson?.estimateAccuracy?.level || row.responseJson?.houseSummary?.estimateAccuracy?.level || null,
    accuracyScore: row.responseJson?.estimateAccuracy?.score || row.responseJson?.houseSummary?.estimateAccuracy?.score || null,
    diagnostics,
    createdAt: row.createdAt.toISOString()
  };
}
