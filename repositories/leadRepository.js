import { prisma } from "./prismaClient.js";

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

const moderationStatuses = new Set(["CLEAR", "FLAGGED", "BLOCKED", "ADMIN_INTERVENED"]);
const disputeStatuses = new Set(["NONE", "OPEN", "REVIEWING", "RESOLVED"]);

export async function createLead(data) {
  const row = await prisma.lead.create({
    data: {
      buyerId: data.buyerId || null,
      providerId: data.providerId || null,
      listingId: data.listingId || null,
      reportId: data.reportId || null,
      materialKey: data.materialKey || null,
      marketKey: data.marketKey || null,
      type: listingTypeToDb[data.type] || "MATERIAL",
      title: data.title,
      description: data.description || null,
      quantity: data.quantity ?? null,
      unit: data.unit || null,
      region: data.region,
      budgetAmount: data.budgetAmount ?? null,
      currency: data.currency || "UZS",
      matchScore: data.matchScore || 0,
      source: data.source || "manual",
      metadataJson: data.metadata || null,
      expiresAt: data.expiresAt || null
    },
    include: leadInclude()
  });
  return toLeadDto(row);
}

export async function listLeadsForUser(user) {
  const where = user.role === "admin"
    ? {}
    : user.role === "provider"
      ? {
          OR: [
            { providerId: user.id },
            { listing: { ownerId: user.id } },
            { status: "OPEN" }
          ]
        }
      : { buyerId: user.id };

  const rows = await prisma.lead.findMany({
    where,
    include: leadInclude(),
    orderBy: { createdAt: "desc" },
    take: 50
  });
  return rows.map(toLeadDto);
}

export async function createLeadOffer({ leadId, providerId, listingId, priceAmount, unit, message }) {
  const offer = await prisma.leadOffer.create({
    data: {
      leadId,
      providerId,
      listingId: listingId || null,
      priceAmount: priceAmount ?? null,
      unit: unit || null,
      message: message || null
    }
  });

  await prisma.lead.update({
    where: { id: leadId },
    data: { status: "OFFERED", providerId, listingId: listingId || undefined }
  });

  return {
    id: offer.id,
    leadId: offer.leadId,
    listingId: offer.listingId || "",
    priceAmount: offer.priceAmount,
    currency: offer.currency,
    unit: offer.unit || "",
    message: offer.message || "",
    status: offer.status,
    createdAt: offer.createdAt.toISOString()
  };
}

export async function listConversationsForUser(user) {
  const where = user.role === "admin"
    ? {}
    : {
        OR: [
          { buyerId: user.id },
          { providerId: user.id }
        ]
      };
  const rows = await prisma.conversation.findMany({
    where,
    include: conversationInclude(),
    orderBy: { updatedAt: "desc" },
    take: 50
  });
  return rows.map(toConversationDto);
}

export async function getConversationForUser(id, user) {
  const row = await prisma.conversation.findFirst({
    where: {
      id,
      ...(user.role === "admin" ? {} : {
        OR: [
          { buyerId: user.id },
          { providerId: user.id }
        ]
      })
    },
    include: conversationDetailInclude()
  });
  return row ? toConversationDetailDto(row) : null;
}

export async function markConversationRead(id, user) {
  const conversation = await prisma.conversation.findFirst({
    where: {
      id,
      ...(user.role === "admin" ? {} : {
        OR: [
          { buyerId: user.id },
          { providerId: user.id }
        ]
      })
    }
  });
  if (!conversation) return null;
  await prisma.message.updateMany({
    where: {
      conversationId: id,
      senderId: { not: user.id },
      readAt: null
    },
    data: { readAt: new Date() }
  });
  return getConversationForUser(id, user);
}

export async function getOrCreateConversation({ buyerId, providerId, listingId, orderId, leadId }) {
  let lead = null;
  if (leadId) {
    const existing = await prisma.conversation.findUnique({
      where: { leadId },
      include: conversationInclude()
    });
    if (existing) return toConversationDto(existing);
    lead = await prisma.lead.findUnique({ where: { id: leadId } });
  }
  if (orderId) {
    const existing = await prisma.conversation.findUnique({
      where: { orderId },
      include: conversationInclude()
    });
    if (existing) return toConversationDto(existing);
  }
  const listing = listingId ? await prisma.listing.findUnique({ where: { id: listingId } }) : null;
  const resolvedBuyerId = buyerId || lead?.buyerId || null;
  const resolvedProviderId = providerId || lead?.providerId || listing?.ownerId || null;
  const resolvedListingId = listingId || lead?.listingId || null;

  if (resolvedBuyerId && resolvedProviderId && resolvedListingId) {
    const existing = await prisma.conversation.findFirst({
      where: {
        buyerId: resolvedBuyerId,
        providerId: resolvedProviderId,
        listingId: resolvedListingId,
        leadId: null,
        orderId: null
      },
      include: conversationInclude()
    });
    if (existing) return toConversationDto(existing);
  }

  const row = await prisma.conversation.create({
    data: {
      buyerId: resolvedBuyerId,
      providerId: resolvedProviderId,
      listingId: resolvedListingId,
      orderId: orderId || null,
      leadId: leadId || null
    },
    include: conversationInclude()
  });
  return toConversationDto(row);
}

export async function createMessage({ conversationId, senderId, body, metadata }) {
  const conversation = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conversation) {
    const error = new Error("Chat topilmadi.");
    error.status = 404;
    throw error;
  }
  if (conversation.blockedAt) {
    const error = new Error("Chat admin tomonidan bloklangan.");
    error.status = 403;
    throw error;
  }
  const row = await prisma.message.create({
    data: {
      conversationId,
      senderId: senderId || null,
      body,
      metadataJson: metadata || null
    },
    include: { sender: true }
  });
  const risk = await analyzeConversationRisk(conversationId, { latestBody: body, latestMetadata: metadata });
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      updatedAt: new Date(),
      moderationFlagsJson: risk.flags,
      spamScore: risk.spamScore,
      attachmentRisk: risk.attachmentRisk,
      riskScore: risk.riskScore,
      moderationStatus: risk.riskScore >= 70 && conversation.moderationStatus === "CLEAR" ? "FLAGGED" : conversation.moderationStatus
    }
  });
  return toMessageDto(row);
}

export async function updateConversationModeration(id, data, { admin }) {
  if (admin?.role !== "admin") {
    const error = new Error("Admin huquqi kerak.");
    error.status = 403;
    throw error;
  }
  const current = await prisma.conversation.findUnique({ where: { id } });
  if (!current) {
    const error = new Error("Chat topilmadi.");
    error.status = 404;
    throw error;
  }
  const next = {};
  if (data.moderationStatus !== undefined) {
    if (!moderationStatuses.has(data.moderationStatus)) {
      const error = new Error("Chat moderation status noto‘g‘ri.");
      error.status = 400;
      throw error;
    }
    next.moderationStatus = data.moderationStatus;
    next.blockedAt = data.moderationStatus === "BLOCKED" ? new Date() : null;
    next.adminIntervenedAt = data.moderationStatus === "ADMIN_INTERVENED" ? new Date() : current.adminIntervenedAt;
  }
  if (data.disputeStatus !== undefined) {
    if (!disputeStatuses.has(data.disputeStatus)) {
      const error = new Error("Dispute status noto‘g‘ri.");
      error.status = 400;
      throw error;
    }
    next.disputeStatus = data.disputeStatus;
  }
  if (data.note !== undefined) next.moderationNote = data.note || null;
  if (data.flag !== undefined) {
    const flags = Array.isArray(current.moderationFlagsJson) ? current.moderationFlagsJson : [];
    next.moderationFlagsJson = data.flag
      ? [...new Set([...flags, data.flag])]
      : flags;
  }
  const row = await prisma.conversation.update({
    where: { id },
    data: next,
    include: conversationDetailInclude()
  });
  return toConversationDetailDto(row);
}

async function analyzeConversationRisk(conversationId, { latestBody = "", latestMetadata = null } = {}) {
  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: 20
  });
  const bodies = messages.map(message => String(message.body || ""));
  const allText = [latestBody, ...bodies].join(" ").toLowerCase();
  const flags = new Set();
  let spamScore = 0;
  let attachmentRisk = 0;

  if (/(telegram|t\.me|whatsapp|imo|instagram|@[\w_.-]{3,})/i.test(allText)) {
    flags.add("external_contact");
    spamScore += 18;
  }
  if (/(\+?998|\b9\d{8}\b|\b\d{2}\s?\d{3}\s?\d{2}\s?\d{2}\b)/.test(allText)) {
    flags.add("phone_shared");
    spamScore += 12;
  }
  if (/(aldadi|firib|scam|pulni qaytar|refund|shikoyat|dispute|sifatsiz|yetkazmadi)/i.test(allText)) {
    flags.add("dispute_keywords");
    spamScore += 24;
  }
  if (messages.length >= 6) {
    const normalized = bodies.slice(0, 6).map(text => text.trim().toLowerCase()).filter(Boolean);
    const unique = new Set(normalized);
    if (normalized.length >= 4 && unique.size <= 2) {
      flags.add("repeated_messages");
      spamScore += 26;
    }
  }

  const attachments = [
    ...messages.flatMap(message => Array.isArray(message.metadataJson?.attachments) ? message.metadataJson.attachments : []),
    ...(Array.isArray(latestMetadata?.attachments) ? latestMetadata.attachments : [])
  ];
  if (attachments.length >= 4) {
    flags.add("many_attachments");
    attachmentRisk += 18;
  }
  const riskyFiles = attachments.filter(file => /\.(exe|dmg|pkg|zip|rar|js|sh|bat|cmd)$/i.test(file.name || file.url || ""));
  if (riskyFiles.length) {
    flags.add("risky_attachment_type");
    attachmentRisk += 42;
  }
  const oversized = attachments.filter(file => Number(file.size || 0) > 8 * 1024 * 1024);
  if (oversized.length) {
    flags.add("large_attachment");
    attachmentRisk += 12;
  }

  const riskScore = Math.max(0, Math.min(100, spamScore + attachmentRisk));
  return {
    flags: [...flags],
    spamScore: Math.min(100, spamScore),
    attachmentRisk: Math.min(100, attachmentRisk),
    riskScore
  };
}

function leadInclude() {
  return {
    buyer: true,
    provider: true,
    listing: true,
    offers: { orderBy: { createdAt: "desc" }, take: 3 }
  };
}

function conversationInclude() {
  return {
    buyer: true,
    provider: true,
    listing: true,
    lead: true,
    messages: {
      include: { sender: true },
      orderBy: { createdAt: "desc" },
      take: 1
    }
  };
}

function conversationDetailInclude() {
  return {
    buyer: true,
    provider: true,
    listing: true,
    lead: true,
    messages: {
      include: { sender: true },
      orderBy: { createdAt: "asc" },
      take: 100
    }
  };
}

function toLeadDto(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    type: listingTypeFromDb[row.type] || row.type,
    materialKey: row.materialKey || "",
    marketKey: row.marketKey || "",
    quantity: row.quantity,
    unit: row.unit || "",
    region: row.region,
    budgetAmount: row.budgetAmount,
    currency: row.currency,
    matchScore: row.matchScore,
    status: row.status,
    source: row.source,
    buyer: row.buyer ? userMini(row.buyer) : null,
    provider: row.provider ? userMini(row.provider) : null,
    listing: row.listing ? {
      id: row.listing.id,
      title: row.listing.title,
      business: row.listing.business
    } : null,
    offers: (row.offers || []).map(offer => ({
      id: offer.id,
      priceAmount: offer.priceAmount,
      currency: offer.currency,
      unit: offer.unit || "",
      status: offer.status,
      createdAt: offer.createdAt.toISOString()
    })),
    createdAt: row.createdAt.toISOString()
  };
}

function toConversationDto(row) {
  const last = row.messages?.[0] || null;
  return {
    id: row.id,
    status: row.status,
    moderationStatus: row.moderationStatus || "CLEAR",
    disputeStatus: row.disputeStatus || "NONE",
    adminIntervenedAt: row.adminIntervenedAt?.toISOString?.() || null,
    blockedAt: row.blockedAt?.toISOString?.() || null,
    moderationNote: row.moderationNote || "",
    moderationFlags: Array.isArray(row.moderationFlagsJson) ? row.moderationFlagsJson : [],
    spamScore: row.spamScore || 0,
    attachmentRisk: row.attachmentRisk || 0,
    riskScore: row.riskScore || 0,
    buyer: row.buyer ? userMini(row.buyer) : null,
    provider: row.provider ? userMini(row.provider) : null,
    listing: row.listing ? { id: row.listing.id, title: row.listing.title, business: row.listing.business } : null,
    lead: row.lead ? { id: row.lead.id, title: row.lead.title, source: row.lead.source, matchScore: row.lead.matchScore, region: row.lead.region } : null,
    lastMessage: last ? toMessageDto(last) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

function toConversationDetailDto(row) {
  return {
    ...toConversationDto({ ...row, messages: row.messages?.length ? [row.messages[row.messages.length - 1]] : [] }),
    messages: (row.messages || []).map(toMessageDto)
  };
}

function toMessageDto(row) {
  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    senderId: row.senderId || "",
    sender: row.sender ? userMini(row.sender) : null,
    metadata: row.metadataJson || null,
    readAt: row.readAt?.toISOString?.() || null,
    createdAt: row.createdAt.toISOString()
  };
}

function userMini(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    city: user.city,
    role: user.role
  };
}
