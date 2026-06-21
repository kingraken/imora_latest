import { listConversationsForUser } from "./leadRepository.js";
import { listListings, listOrders } from "./marketplaceRepository.js";
import { listReports } from "./reportRepository.js";
import { getUserMonitoringSummary } from "./adminUserRepository.js";
import { buildReportQualitySummary } from "../services/reportDiagnosticsService.js";

const orderStatuses = ["CREATED", "ACCEPTED", "COMPLETED", "CANCELLED"];
const paymentStatuses = ["NOT_AGREED", "INVOICED", "PARTIAL", "PAID", "REFUND_REQUESTED", "REFUNDED"];
const deliveryStatuses = ["NOT_STARTED", "PREPARING", "IN_TRANSIT", "DELIVERED"];

export async function getAdminDashboard(user) {
  if (user?.role !== "admin") {
    const error = new Error("Admin huquqi kerak.");
    error.status = 403;
    throw error;
  }

  const [listings, orders, conversations, reports, userMonitoring] = await Promise.all([
    listListings({ viewer: user, status: "all" }),
    listOrders({ user, scope: "all" }),
    listConversationsForUser(user),
    listReports({ user, limit: 50 }),
    getUserMonitoringSummary()
  ]);

  const sellers = sellerSummaries(listings);
  const riskQueue = listings
    .filter(item => item.riskLevel === "high" || (item.suspiciousFlags || []).length || item.status === "Moderation")
    .sort((a, b) => Number(b.riskScore || 0) - Number(a.riskScore || 0))
    .slice(0, 12)
    .map(item => ({
      id: item.id,
      title: item.title,
      business: item.business,
      status: item.status,
      riskLevel: item.riskLevel,
      riskScore: item.riskScore,
      flags: item.suspiciousFlags || [],
      criticalFlags: item.criticalFlags || [],
      recommendation: item.recommendedModerationAction || ""
    }));

  const orderLifecycle = orderStatuses.map(status => {
    const statusOrders = orders.filter(order => order.status === status);
    return {
      status,
      label: orderStatusLabel(status),
      count: statusOrders.length,
      revenueAmount: sum(statusOrders.map(order => Number(order.price || 0))),
      latest: statusOrders.slice(0, 5)
    };
  });
  const paymentLifecycle = paymentStatuses.map(status => {
    const statusOrders = orders.filter(order => order.paymentStatus === status);
    return {
      status,
      label: paymentStatusLabel(status),
      count: statusOrders.length,
      amount: sum(statusOrders.map(order => Number(order.paidAmount || 0))),
      latest: statusOrders.slice(0, 5)
    };
  });
  const deliveryLifecycle = deliveryStatuses.map(status => {
    const statusOrders = orders.filter(order => order.deliveryStatus === status);
    return {
      status,
      label: deliveryStatusLabel(status),
      count: statusOrders.length,
      latest: statusOrders.slice(0, 5)
    };
  });

  const unreadConversations = conversations.filter(item =>
    item.lastMessage && !item.lastMessage.readAt && item.lastMessage.senderId !== user.id
  );
  const flaggedConversations = conversations.filter(item => ["FLAGGED", "BLOCKED"].includes(item.moderationStatus) || Number(item.riskScore || 0) >= 70);
  const disputeConversations = conversations.filter(item => item.disputeStatus && item.disputeStatus !== "NONE");
  const staleConversations = conversations.filter(item => {
    const updated = new Date(item.updatedAt).getTime();
    return Number.isFinite(updated) && Date.now() - updated > 1000 * 60 * 60 * 24 * 2;
  });

  const partialReports = reports.filter(report => report.isPartial);
  const lowAccuracyReports = reports.filter(report => Number(report.accuracyScore || 0) > 0 && Number(report.accuracyScore || 0) < 70);
  const reportTotalAmount = sum(reports.map(report => Number(report.totalCostAmount || 0)));
  const reportDiagnosticsSummary = buildReportQualitySummary(reports);

  const summary = {
    generatedAt: new Date().toISOString(),
    kpis: {
      users: userMonitoring.total || uniqueUserCount(listings, orders, conversations, reports),
      sellers: sellers.length,
      verifiedSellers: sellers.filter(seller => seller.verification === "VERIFIED").length,
      suspendedSellers: sellers.filter(seller => seller.verification === "SUSPENDED").length,
      listings: listings.length,
      pendingListings: listings.filter(item => item.status === "Moderation").length,
      verifiedListings: listings.filter(item => item.status === "Verified").length,
      flaggedListings: listings.filter(item => (item.suspiciousFlags || []).length).length,
      highRiskListings: listings.filter(item => item.riskLevel === "high").length,
      orders: orders.length,
      openOrders: orders.filter(order => ["CREATED", "ACCEPTED"].includes(order.status)).length,
      completedRevenueAmount: sum(orders.filter(order => order.status === "COMPLETED").map(order => Number(order.price || 0))),
      invoicedOrders: orders.filter(order => order.paymentStatus === "INVOICED").length,
      paidOrders: orders.filter(order => order.paymentStatus === "PAID").length,
      partialPaidOrders: orders.filter(order => order.paymentStatus === "PARTIAL").length,
      refundOrders: orders.filter(order => ["REFUND_REQUESTED", "REFUNDED"].includes(order.paymentStatus)).length,
      deliveredOrders: orders.filter(order => order.deliveryStatus === "DELIVERED").length,
      inTransitOrders: orders.filter(order => order.deliveryStatus === "IN_TRANSIT").length,
      conversations: conversations.length,
      unreadConversations: unreadConversations.length,
      flaggedConversations: flaggedConversations.length,
      blockedConversations: conversations.filter(item => item.moderationStatus === "BLOCKED" || item.blockedAt).length,
      disputeConversations: disputeConversations.length,
      adminInterventions: conversations.filter(item => item.moderationStatus === "ADMIN_INTERVENED" || item.adminIntervenedAt).length,
      staleConversations: staleConversations.length,
      reports: reports.length,
      partialReports: partialReports.length,
      lowAccuracyReports: lowAccuracyReports.length,
      reportTotalAmount
    },
    userMonitoring,
    listingHealth: {
      byStatus: countBy(listings, item => item.status || "Unknown"),
      byRisk: countBy(listings, item => item.riskLevel || "low"),
      byType: countBy(listings, item => item.type || "unknown"),
      topFlags: topFlagCounts(listings)
    },
    sellerHealth: {
      byVerification: countBy(sellers, seller => seller.verification || "UNVERIFIED"),
      highRiskSellers: sellers.filter(seller => seller.highRisk > 0).slice(0, 8),
      sellers
    },
    orderLifecycle,
    paymentLifecycle,
    deliveryLifecycle,
    agreementHealth: {
      needsInvoice: orders.filter(order => order.status === "ACCEPTED" && order.paymentStatus === "NOT_AGREED").slice(0, 10),
      paidNotDelivered: orders.filter(order => ["PAID", "PARTIAL"].includes(order.paymentStatus) && order.deliveryStatus !== "DELIVERED").slice(0, 10),
      refundQueue: orders.filter(order => ["REFUND_REQUESTED", "REFUNDED"].includes(order.paymentStatus)).slice(0, 10)
    },
    chatHealth: {
      total: conversations.length,
      unread: unreadConversations.length,
      flagged: flaggedConversations.length,
      blocked: conversations.filter(item => item.moderationStatus === "BLOCKED" || item.blockedAt).length,
      disputes: disputeConversations.length,
      adminInterventions: conversations.filter(item => item.moderationStatus === "ADMIN_INTERVENED" || item.adminIntervenedAt).length,
      stale: staleConversations.length,
      highRisk: conversations
        .filter(item => Number(item.riskScore || 0) >= 50 || (item.moderationFlags || []).length)
        .sort((a, b) => Number(b.riskScore || 0) - Number(a.riskScore || 0))
        .slice(0, 10),
      recent: conversations.slice(0, 10)
    },
    reportQuality: {
      total: reports.length,
      partial: partialReports.length,
      lowAccuracy: lowAccuracyReports.length,
      totalAmount: reportTotalAmount,
      byAccuracyLevel: countBy(reports, report => report.accuracyLevel || "unknown"),
      diagnostics: reportDiagnosticsSummary,
      needsReview: reportDiagnosticsSummary.needsReview
    },
    riskQueue
  };

  return {
    summary,
    listings,
    orders,
    conversations,
    reports
  };
}

function sellerSummaries(listings) {
  const map = new Map();
  listings.forEach(item => {
    const ownerId = item.owner?.id || item.ownerId || "";
    if (!ownerId) return;
    if (!map.has(ownerId)) {
      map.set(ownerId, {
        id: ownerId,
        name: item.owner?.name || item.business || "Seller",
        phone: item.owner?.phone || item.phone || "",
        city: item.owner?.city || item.city || "",
        verification: item.owner?.sellerVerificationStatus || "UNVERIFIED",
        total: 0,
        verified: 0,
        moderation: 0,
        flagged: 0,
        highRisk: 0
      });
    }
    const seller = map.get(ownerId);
    seller.total += 1;
    if (item.status === "Verified") seller.verified += 1;
    if (item.status === "Moderation") seller.moderation += 1;
    if ((item.suspiciousFlags || []).length) seller.flagged += 1;
    if (item.riskLevel === "high") seller.highRisk += 1;
    if (item.owner?.sellerVerificationStatus) seller.verification = item.owner.sellerVerificationStatus;
  });
  return [...map.values()].sort((a, b) => b.highRisk - a.highRisk || b.flagged - a.flagged || b.total - a.total);
}

function uniqueUserCount(listings, orders, conversations, reports) {
  const ids = new Set();
  listings.forEach(item => {
    if (item.ownerId) ids.add(item.ownerId);
    if (item.owner?.id) ids.add(item.owner.id);
  });
  orders.forEach(order => {
    if (order.user?.id) ids.add(order.user.id);
    if (order.listingOwnerId) ids.add(order.listingOwnerId);
  });
  conversations.forEach(conversation => {
    if (conversation.buyer?.id) ids.add(conversation.buyer.id);
    if (conversation.provider?.id) ids.add(conversation.provider.id);
  });
  reports.forEach(report => {
    if (report.projectUserId) ids.add(report.projectUserId);
  });
  return ids.size;
}

function topFlagCounts(listings) {
  const counts = {};
  listings.forEach(item => {
    (item.suspiciousFlags || []).forEach(flag => {
      counts[flag] = (counts[flag] || 0) + 1;
    });
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([flag, count]) => ({ flag, count }));
}

function countBy(items, getKey) {
  return items.reduce((acc, item) => {
    const key = getKey(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function sum(values) {
  return values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);
}

function orderStatusLabel(status) {
  return {
    CREATED: "Yangi so‘rov",
    ACCEPTED: "Qabul qilingan",
    COMPLETED: "Yakunlangan",
    CANCELLED: "Bekor qilingan"
  }[status] || status;
}

function paymentStatusLabel(status) {
  return {
    NOT_AGREED: "Kelishilmagan",
    INVOICED: "Invoice",
    PARTIAL: "Qisman to‘langan",
    PAID: "To‘langan",
    REFUND_REQUESTED: "Refund so‘ralgan",
    REFUNDED: "Refund qilingan"
  }[status] || status;
}

function deliveryStatusLabel(status) {
  return {
    NOT_STARTED: "Boshlanmagan",
    PREPARING: "Tayyorlanmoqda",
    IN_TRANSIT: "Yo‘lda",
    DELIVERED: "Yetkazildi"
  }[status] || status;
}
