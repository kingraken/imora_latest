import { prisma } from "./prismaClient.js";
import { listingTypeLabels } from "../data/buildaiCatalog.js";
import { deactivateListingPrice, recordListingPrice } from "./priceRepository.js";

const listingTypeToDb = {
  material: "MATERIAL",
  equipment: "EQUIPMENT",
  service: "SERVICE"
};

const listingTypeFromDb = {
  MATERIAL: "material",
  EQUIPMENT: "equipment",
  SERVICE: "service"
};

const listingStatusFromDb = {
  MODERATION: "Moderation",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  ARCHIVED: "Archived"
};

const listingStatusToDb = {
  moderation: "MODERATION",
  verified: "VERIFIED",
  rejected: "REJECTED",
  archived: "ARCHIVED",
  MODERATION: "MODERATION",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
  ARCHIVED: "ARCHIVED"
};

const paymentStatuses = new Set(["NOT_AGREED", "INVOICED", "PARTIAL", "PAID", "REFUND_REQUESTED", "REFUNDED"]);
const deliveryStatuses = new Set(["NOT_STARTED", "PREPARING", "IN_TRANSIT", "DELIVERED"]);
const paymentMethods = new Set(["", "CASH", "CARD", "BANK_TRANSFER", "AGREED", "OTHER"]);

export async function listListings({ viewer = null, status = "" } = {}) {
  const where = {};
  if (status && status !== "all") {
    where.status = listingStatusToDb[status] || status;
  }
  if (viewer?.role === "admin") {
    // Admin moderation panel needs every listing.
  } else if (viewer?.role === "provider") {
    where.OR = [
      { status: "VERIFIED" },
      { ownerId: viewer.id }
    ];
  } else {
    where.status = "VERIFIED";
  }

  const rows = await prisma.listing.findMany({
    where,
    include: viewer?.role === "admin" ? {
      owner: true,
      moderationAudits: {
        include: { admin: true },
        orderBy: { createdAt: "desc" },
        take: 5
      }
    } : undefined,
    orderBy: { createdAt: "desc" }
  });
  return rows.map(row => toListingDto(row, { viewerId: viewer?.id || "" }));
}

export async function createListing(data) {
  const row = await prisma.listing.create({
    data: {
      business: data.business,
      type: listingTypeToDb[data.type],
      status: "MODERATION",
      title: data.title,
      materialKey: data.materialKey || null,
      marketKey: data.marketKey || null,
      price: data.price,
      unit: data.unit,
      stock: data.stock,
      phone: data.phone,
      ownerPhone: data.ownerPhone,
      city: data.city,
      note: data.note,
      ownerId: data.ownerId || null
    }
  });
  const listing = toListingDto(row, { viewerId: data.ownerId });
  listing.priceHistory = { ok: false, reason: "Listing MODERATION holatida. Narx admin tasdiqlagandan keyin active bo‘ladi." };
  return listing;
}

export async function updateListing(id, data) {
  const row = await prisma.listing.update({
    where: { id },
    data: {
      business: data.business,
      type: listingTypeToDb[data.type],
      status: "MODERATION",
      title: data.title,
      materialKey: data.materialKey || null,
      marketKey: data.marketKey || null,
      price: data.price,
      unit: data.unit,
      stock: data.stock,
      phone: data.phone,
      ownerPhone: data.ownerPhone,
      city: data.city,
      note: data.note,
      ownerId: data.ownerId || null
    }
  });
  await deactivateListingPrice(id);
  const listing = toListingDto(row, { viewerId: data.ownerId });
  listing.priceHistory = { ok: false, reason: "Listing tahrirlandi va MODERATION holatiga qaytdi. Oldingi active narx yopildi." };
  return listing;
}

export async function updateListingStatus(id, status, { viewerId = "", adminId = "", reason = "", metadata = null } = {}) {
  const dbStatus = listingStatusToDb[status];
  if (!dbStatus) {
    const error = new Error("Listing status noto‘g‘ri");
    error.status = 400;
    throw error;
  }

  const current = await prisma.listing.findUnique({ where: { id }, include: { owner: true } });
  if (!current) {
    const error = new Error("E’lon topilmadi");
    error.status = 404;
    throw error;
  }
  const flags = listingSuspiciousFlags(current);
  const criticalFlags = flags.filter(flag => criticalSuspiciousFlags.has(flag));
  if (dbStatus === "VERIFIED") {
    if (current.owner?.sellerVerificationStatus === "SUSPENDED") {
      const error = new Error("Seller SUSPENDED holatida. Listingni approve qilib bo‘lmaydi.");
      error.status = 409;
      throw error;
    }
    if (criticalFlags.length) {
      const error = new Error(`Critical flaglar bor: ${criticalFlags.join(", ")}. Avval listingni to‘g‘rilang yoki seller verificationni tekshiring.`);
      error.status = 409;
      throw error;
    }
  }

  const row = await prisma.listing.update({
    where: { id },
    data: { status: dbStatus },
    include: { owner: true, moderationAudits: { include: { admin: true }, orderBy: { createdAt: "desc" }, take: 5 } }
  });

  await prisma.moderationAudit.create({
    data: {
      listingId: id,
      adminId: adminId || null,
      action: dbStatus,
      reason: reason || null,
      metadataJson: {
        ...(metadata || {}),
        flags,
        criticalFlags,
        sellerVerificationStatus: current.owner?.sellerVerificationStatus || "UNVERIFIED",
        previousStatus: current.status,
        reviewChecklist: metadata?.reviewChecklist || null
      }
    }
  });

  const listing = toListingDto(row, { viewerId });
  if (dbStatus === "VERIFIED") {
    listing.priceHistory = await recordListingPrice(listing);
  } else {
    await deactivateListingPrice(id);
    listing.priceHistory = { ok: false, reason: "Listing active narxi yopildi yoki hali tasdiqlanmagan." };
  }

  return listing;
}

export async function bulkUpdateListingStatus(ids, status, { viewerId = "", adminId = "", reason = "", metadata = null } = {}) {
  const results = [];
  for (const id of ids) {
    try {
      const listing = await updateListingStatus(id, status, {
        viewerId,
        adminId,
        reason,
        metadata: { ...(metadata || {}), bulk: true, bulkCount: ids.length }
      });
      results.push({ id, ok: true, listing });
    } catch (error) {
      results.push({ id, ok: false, error: error.message });
    }
  }
  return results;
}

export async function updateSellerVerification(userId, status, { adminId = "", note = "" } = {}) {
  const allowed = new Set(["UNVERIFIED", "PENDING", "VERIFIED", "SUSPENDED"]);
  if (!allowed.has(status)) {
    const error = new Error("Seller verification status noto‘g‘ri");
    error.status = 400;
    throw error;
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      sellerVerificationStatus: status,
      sellerVerificationNote: note || null,
      sellerVerifiedAt: status === "VERIFIED" ? new Date() : null
    }
  });
  const listings = await prisma.listing.findMany({ where: { ownerId: userId }, select: { id: true } });
  if (status === "SUSPENDED") {
    await prisma.listing.updateMany({
      where: { ownerId: userId, status: { in: ["MODERATION", "VERIFIED"] } },
      data: { status: "ARCHIVED" }
    });
    await Promise.all(listings.map(row => deactivateListingPrice(row.id)));
  }
  if (listings.length) {
    await prisma.moderationAudit.createMany({
      data: listings.map(row => ({
        listingId: row.id,
        adminId: adminId || null,
        action: `SELLER_${status}`,
        reason: note || null,
        metadataJson: {
          sellerVerification: true,
          sellerStatus: status,
          suspendedListingsArchived: status === "SUSPENDED",
          checklist: {
            phoneVerified: status === "VERIFIED",
            businessNameChecked: Boolean(note),
            documentsChecked: /hujjat|document|license|sertifikat|inn|stir/i.test(note)
          }
        }
      }))
    });
  }
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    city: user.city,
    role: user.role,
    sellerVerificationStatus: user.sellerVerificationStatus,
    sellerVerificationNote: user.sellerVerificationNote,
    sellerVerifiedAt: user.sellerVerifiedAt?.toISOString?.() || null
  };
}

export async function getListing(id) {
  const row = await prisma.listing.findUnique({ where: { id } });
  return row ? toListingDto(row) : null;
}

export async function deleteListing(id) {
  await deactivateListingPrice(id);
  await prisma.listing.delete({ where: { id } });
}

export async function updateListingStock(id, stock, { user }) {
  const listing = await prisma.listing.findUnique({ where: { id } });
  if (!listing) {
    const error = new Error("E’lon topilmadi");
    error.status = 404;
    throw error;
  }
  if (user?.role !== "admin" && listing.ownerId !== user?.id) {
    const error = new Error("Faqat o‘zingiz qo‘ygan e’lon omborini o‘zgartira olasiz");
    error.status = 403;
    throw error;
  }
  const value = Number(stock);
  if (!Number.isFinite(value) || value < 0) {
    const error = new Error("Ombor miqdori 0 yoki undan katta son bo‘lishi kerak");
    error.status = 400;
    throw error;
  }
  const row = await prisma.listing.update({
    where: { id },
    data: { stock: value }
  });
  return toListingDto(row, { viewerId: user?.id || "" });
}

export async function createOrder(data) {
  const row = await prisma.order.create({
    data: {
      listingId: data.listingId || null,
      item: data.item,
      qty: data.qty,
      supplier: data.supplier,
      price: data.price,
      phone: data.phone,
      providerPhone: data.providerPhone,
      userId: data.userId || null,
      status: "CREATED",
      paymentStatus: "NOT_AGREED",
      deliveryStatus: "NOT_STARTED"
    }
  });
  return toOrderDto(row);
}

export async function listOrders({ user, scope = "all" } = {}) {
  const where = user?.role === "admin"
    ? {}
    : scope === "provider"
      ? { listing: { ownerId: user?.id || "__none__" } }
      : {
          OR: [
            { userId: user?.id || "__none__" },
            { listing: { ownerId: user?.id || "__none__" } }
          ]
        };
  const rows = await prisma.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { user: true, listing: true }
  });
  return rows.map(toOrderDto);
}

export async function updateOrderStatus(id, status, { user }) {
  const allowed = new Set(["CREATED", "ACCEPTED", "CANCELLED", "COMPLETED"]);
  if (!allowed.has(status)) {
    const error = new Error("Order status noto‘g‘ri");
    error.status = 400;
    throw error;
  }
  const order = await prisma.order.findUnique({
    where: { id },
    include: { listing: true }
  });
  if (!order) {
    const error = new Error("Buyurtma topilmadi");
    error.status = 404;
    throw error;
  }
  const isProviderOwner = order.listing?.ownerId && order.listing.ownerId === user?.id;
  const isBuyer = order.userId && order.userId === user?.id;
  if (user?.role !== "admin" && !isProviderOwner && !isBuyer) {
    const error = new Error("Bu buyurtmani o‘zgartirish huquqi yo‘q");
    error.status = 403;
    throw error;
  }
  if (isBuyer && !["CANCELLED"].includes(status) && user?.role !== "admin") {
    const error = new Error("Mijoz faqat buyurtmani bekor qilishi mumkin");
    error.status = 403;
    throw error;
  }
  const row = await prisma.order.update({
    where: { id },
    data: { status },
    include: { user: true, listing: true }
  });
  return toOrderDto(row);
}

export async function updateOrderAgreement(id, data, { user }) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { listing: true }
  });
  if (!order) {
    const error = new Error("Buyurtma topilmadi");
    error.status = 404;
    throw error;
  }
  const isProviderOwner = order.listing?.ownerId && order.listing.ownerId === user?.id;
  if (user?.role !== "admin" && !isProviderOwner) {
    const error = new Error("Kelishuvni faqat seller yoki admin yangilashi mumkin");
    error.status = 403;
    throw error;
  }

  const next = {};
  if (data.paymentStatus !== undefined) {
    if (!paymentStatuses.has(data.paymentStatus)) {
      const error = new Error("Payment status noto‘g‘ri");
      error.status = 400;
      throw error;
    }
    next.paymentStatus = data.paymentStatus;
    if (["PAID", "REFUNDED"].includes(data.paymentStatus) && !order.paidAt) next.paidAt = new Date();
    if (data.paymentStatus === "NOT_AGREED") {
      next.paidAt = null;
      next.paidAmount = 0;
    }
  }
  if (data.paymentMethod !== undefined) {
    if (!paymentMethods.has(data.paymentMethod)) {
      const error = new Error("To‘lov usuli noto‘g‘ri");
      error.status = 400;
      throw error;
    }
    next.paymentMethod = data.paymentMethod || null;
  }
  if (data.invoiceNumber !== undefined) next.invoiceNumber = data.invoiceNumber || null;
  if (data.invoiceNote !== undefined) next.invoiceNote = data.invoiceNote || null;
  if (data.paidAmount !== undefined) {
    const amount = Number(data.paidAmount || 0);
    if (!Number.isFinite(amount) || amount < 0) {
      const error = new Error("To‘langan summa noto‘g‘ri");
      error.status = 400;
      throw error;
    }
    next.paidAmount = amount;
  }
  if (data.deliveryStatus !== undefined) {
    if (!deliveryStatuses.has(data.deliveryStatus)) {
      const error = new Error("Delivery status noto‘g‘ri");
      error.status = 400;
      throw error;
    }
    next.deliveryStatus = data.deliveryStatus;
    next.deliveredAt = data.deliveryStatus === "DELIVERED" ? new Date() : null;
  }
  if (data.refundReason !== undefined) next.refundReason = data.refundReason || null;

  const row = await prisma.order.update({
    where: { id },
    data: next,
    include: { user: true, listing: true }
  });
  return toOrderDto(row);
}

export async function createBooking(data) {
  const row = await prisma.booking.create({
    data: {
      kind: data.kind,
      target: data.target,
      role: data.role,
      days: data.days,
      total: data.total,
      phone: data.phone,
      userId: data.userId || null,
      status: "CREATED"
    }
  });
  return toBookingDto(row);
}

function toListingDto(row, { viewerId = "" } = {}) {
  const suspiciousFlags = listingSuspiciousFlags(row);
  const riskScore = listingRiskScore(suspiciousFlags, row);
  return {
    id: row.id,
    ownerId: row.ownerId || "",
    business: row.business,
    type: listingTypeFromDb[row.type],
    typeLabel: listingTypeLabels[listingTypeFromDb[row.type]] || row.type,
    title: row.title,
    materialKey: row.materialKey || "",
    marketKey: row.marketKey || "",
    price: row.price,
    unit: row.unit,
    stock: row.stock,
    phone: row.phone,
    city: row.city,
    note: row.note || "",
    ownerPhone: row.ownerPhone || "",
    owner: row.owner ? {
      id: row.owner.id,
      name: row.owner.name,
      phone: row.owner.phone,
      city: row.owner.city,
      sellerVerificationStatus: row.owner.sellerVerificationStatus || "UNVERIFIED",
      sellerVerificationNote: row.owner.sellerVerificationNote || "",
      sellerVerifiedAt: row.owner.sellerVerifiedAt?.toISOString?.() || null
    } : null,
    suspiciousFlags,
    criticalFlags: suspiciousFlags.filter(flag => criticalSuspiciousFlags.has(flag)),
    riskScore,
    riskLevel: riskScore >= 70 ? "high" : riskScore >= 30 ? "medium" : "low",
    recommendedModerationAction: moderationRecommendation(suspiciousFlags, row),
    moderationAudits: (row.moderationAudits || []).map(audit => ({
      id: audit.id,
      action: audit.action,
      reason: audit.reason || "",
      metadata: audit.metadataJson || null,
      admin: audit.admin ? { id: audit.admin.id, name: audit.admin.name, phone: audit.admin.phone } : null,
      createdAt: audit.createdAt.toISOString()
    })),
    isOwn: Boolean(viewerId && row.ownerId === viewerId),
    status: listingStatusFromDb[row.status] || row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt?.toISOString()
  };
}

function listingSuspiciousFlags(row) {
  const flags = [];
  const price = Number(row.price || 0);
  const stock = Number(row.stock || 0);
  const phoneDigits = String(row.phone || "").replace(/\D/g, "");
  const ownerStatus = row.owner?.sellerVerificationStatus || "UNVERIFIED";
  if (!row.ownerId) flags.push("owner_missing");
  if (!phoneDigits || phoneDigits.length < 9) flags.push("phone_incomplete");
  if (row.ownerPhone && phoneDigits && String(row.ownerPhone).replace(/\D/g, "") !== phoneDigits) flags.push("phone_owner_mismatch");
  if (row.ownerId && ownerStatus === "UNVERIFIED") flags.push("seller_unverified");
  if (ownerStatus === "SUSPENDED") flags.push("seller_suspended");
  if (row.type === "MATERIAL" && !row.materialKey) flags.push("material_key_missing");
  if (["EQUIPMENT", "SERVICE"].includes(row.type) && !row.marketKey) flags.push("market_key_missing");
  if (!Number.isFinite(price) || price <= 0) flags.push("price_invalid");
  if (price > 1000000000) flags.push("price_extreme_high");
  if (price > 0 && price < 100) flags.push("price_extreme_low");
  if (row.type === "MATERIAL" && row.materialKey && row.unit && !isLikelyMaterialUnit(row.materialKey, row.unit)) flags.push("unit_material_mismatch");
  if (row.type === "EQUIPMENT" && !/kun|soat|day|hour/i.test(String(row.unit))) flags.push("equipment_unit_unusual");
  if (row.type === "SERVICE" && !/m²|m2|m3|m³|loyiha|kun|soat|dona/i.test(String(row.unit))) flags.push("service_unit_unusual");
  if (!row.city) flags.push("region_missing");
  if (!row.note || String(row.note).trim().length < 8) flags.push("note_too_short");
  if (!Number.isFinite(stock) || stock < 0) flags.push("stock_invalid");
  if (stock === 0) flags.push("stock_empty");
  if (row.status === "VERIFIED" && flags.some(flag => flag.includes("missing") || flag.includes("invalid"))) {
    flags.push("verified_with_missing_data");
  }
  return flags;
}

const criticalSuspiciousFlags = new Set([
  "owner_missing",
  "seller_suspended",
  "material_key_missing",
  "market_key_missing",
  "price_invalid",
  "stock_invalid",
  "unit_material_mismatch"
]);

function listingRiskScore(flags, row) {
  const weight = {
    owner_missing: 35,
    seller_suspended: 45,
    seller_unverified: 16,
    phone_incomplete: 16,
    phone_owner_mismatch: 18,
    material_key_missing: 30,
    market_key_missing: 28,
    price_invalid: 40,
    price_extreme_high: 18,
    price_extreme_low: 18,
    unit_material_mismatch: 32,
    equipment_unit_unusual: 16,
    service_unit_unusual: 14,
    stock_invalid: 30,
    stock_empty: 10,
    note_too_short: 8,
    region_missing: 16,
    verified_with_missing_data: 28
  };
  const base = flags.reduce((sum, flag) => sum + (weight[flag] || 10), 0);
  const sellerBonus = row.owner?.sellerVerificationStatus === "VERIFIED" ? -12 : 0;
  return Math.max(0, Math.min(100, base + sellerBonus));
}

function moderationRecommendation(flags, row) {
  if (flags.includes("seller_suspended")) return "archive";
  if (flags.some(flag => criticalSuspiciousFlags.has(flag))) return "reject_or_fix";
  if (row.owner?.sellerVerificationStatus !== "VERIFIED") return "verify_seller_first";
  if (flags.length) return "manual_review";
  return "approve";
}

function isLikelyMaterialUnit(materialKey = "", unit = "") {
  const key = String(materialKey).toLowerCase();
  const normalized = String(unit).toLowerCase();
  if (/cement/.test(key)) return /qop|kg|tonna|t/.test(normalized);
  if (/rebar|armatura/.test(key)) return /kg|tonna|t|m/.test(normalized);
  if (/sand|gravel|concrete|beton|qum|shag/.test(key)) return /m3|m³|kg|tonna|t/.test(normalized);
  if (/cable|pipe/.test(key)) return /m|metr/.test(normalized);
  if (/socket|fitting|window|door/.test(key)) return /dona|ta|komplekt/.test(normalized);
  return Boolean(normalized);
}

function toOrderDto(row) {
  return {
    id: row.id,
    item: row.item,
    qty: row.qty || "",
    supplier: row.supplier || "",
    price: row.price,
    phone: row.phone || "",
    listingId: row.listingId || "",
    providerPhone: row.providerPhone || "",
    user: row.user ? {
      id: row.user.id,
      name: row.user.name,
      phone: row.user.phone,
      city: row.user.city
    } : null,
    listingOwnerId: row.listing?.ownerId || "",
    status: row.status,
    statusLabel: {
      CREATED: "Yangi so‘rov",
      ACCEPTED: "Tasdiqlandi",
      CANCELLED: "Bekor qilindi",
      COMPLETED: "Yakunlandi"
    }[row.status] || row.status,
    paymentStatus: row.paymentStatus || "NOT_AGREED",
    paymentStatusLabel: paymentStatusLabel(row.paymentStatus),
    paymentMethod: row.paymentMethod || "",
    paymentMethodLabel: paymentMethodLabel(row.paymentMethod),
    invoiceNumber: row.invoiceNumber || "",
    invoiceNote: row.invoiceNote || "",
    paidAmount: row.paidAmount || 0,
    paidAt: row.paidAt?.toISOString?.() || null,
    deliveryStatus: row.deliveryStatus || "NOT_STARTED",
    deliveryStatusLabel: deliveryStatusLabel(row.deliveryStatus),
    deliveredAt: row.deliveredAt?.toISOString?.() || null,
    refundReason: row.refundReason || "",
    createdAt: row.createdAt.toISOString()
  };
}

function paymentStatusLabel(status = "NOT_AGREED") {
  return {
    NOT_AGREED: "Kelishilmagan",
    INVOICED: "Invoice berildi",
    PARTIAL: "Qisman to‘langan",
    PAID: "To‘langan",
    REFUND_REQUESTED: "Refund so‘ralgan",
    REFUNDED: "Refund qilingan"
  }[status] || status;
}

function paymentMethodLabel(method = "") {
  return {
    CASH: "Naqd",
    CARD: "Karta",
    BANK_TRANSFER: "Bank o‘tkazmasi",
    AGREED: "Kelishilgan",
    OTHER: "Boshqa"
  }[method] || "Tanlanmagan";
}

function deliveryStatusLabel(status = "NOT_STARTED") {
  return {
    NOT_STARTED: "Boshlanmagan",
    PREPARING: "Tayyorlanmoqda",
    IN_TRANSIT: "Yo‘lda",
    DELIVERED: "Yetkazildi"
  }[status] || status;
}

function toBookingDto(row) {
  return {
    id: row.id,
    kind: row.kind,
    target: row.target,
    role: row.role || "",
    days: row.days,
    total: row.total,
    phone: row.phone || "",
    status: "Band qilindi",
    createdAt: row.createdAt.toISOString()
  };
}
