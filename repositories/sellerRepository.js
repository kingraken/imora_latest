import { prisma } from "./prismaClient.js";
import { convertListingPriceToCanonical, getMaterialUnitRule } from "../services/unitConversion.js";
import { listConversationsForUser, listLeadsForUser } from "./leadRepository.js";

const orderStatusLabels = {
  CREATED: "Yangi so‘rov",
  ACCEPTED: "Tasdiqlandi",
  CANCELLED: "Bekor qilindi",
  COMPLETED: "Yakunlandi"
};

const listingTypeLabels = {
  MATERIAL: "Material",
  EQUIPMENT: "Texnika",
  SERVICE: "Xizmat"
};

export async function getSellerDashboard(user) {
  const listings = await prisma.listing.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "desc" }
  });
  const listingIds = listings.map(item => item.id);

  const orders = listingIds.length
    ? await prisma.order.findMany({
        where: { listingId: { in: listingIds } },
        include: { user: true, listing: true },
        orderBy: { createdAt: "desc" }
      })
    : [];

  const completedOrders = orders.filter(order => order.status === "COMPLETED");
  const acceptedOrders = orders.filter(order => order.status === "ACCEPTED");
  const cancelledOrders = orders.filter(order => order.status === "CANCELLED");
  const revenue = completedOrders.reduce((sum, order) => sum + Number(order.price || 0), 0);
  const lowStock = listings.filter(item => Number(item.stock || 0) > 0 && Number(item.stock || 0) <= 10);
  const newOrders = orders.filter(order => order.status === "CREATED");
  const leads = await listLeadsForUser(user);
  const conversations = await listConversationsForUser(user);

  return {
    user,
    stats: {
      todayOrders: orders.filter(order => isToday(order.createdAt)).length,
      newRequests: newOrders.length,
      totalRevenue: revenue,
      lowStock: lowStock.length,
      activeListings: listings.filter(item => item.status === "VERIFIED").length,
      moderationListings: listings.filter(item => item.status === "MODERATION").length,
      acceptedOrders: acceptedOrders.length,
      completedOrders: completedOrders.length,
      cancelledOrders: cancelledOrders.length,
      conversionRate: orders.length ? Math.round((completedOrders.length / orders.length) * 100) : 0,
      acceptanceRate: orders.length ? Math.round(((acceptedOrders.length + completedOrders.length) / orders.length) * 100) : 0,
      inventoryValue: listings.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.stock || 0), 0)
    },
    listings: listings.map(toSellerListing),
    topProducts: buildTopProducts(orders, listings),
    ordersByStatus: buildOrdersByStatus(orders),
    priceMonitoring: await buildPriceMonitoring(listings),
    analytics: buildSellerAnalytics(orders, listings, leads, conversations, user),
    leads: leads.slice(0, 8),
    messages: conversations.slice(0, 8)
  };
}

function isToday(date) {
  const value = new Date(date);
  const now = new Date();
  return value.getFullYear() === now.getFullYear() &&
    value.getMonth() === now.getMonth() &&
    value.getDate() === now.getDate();
}

function buildTopProducts(orders, listings) {
  const map = new Map();
  for (const order of orders) {
    const listingId = order.listingId || "";
    const key = listingId || order.item;
    const current = map.get(key) || {
      listingId,
      title: order.listing?.title || order.item,
      unit: order.listing?.unit || "",
      soldText: order.qty || "loyiha bo‘yicha",
      revenue: 0
    };
    current.revenue += Number(order.price || 0);
    map.set(key, current);
  }

  if (!map.size) {
    return listings.slice(0, 6).map(item => ({
      listingId: item.id,
      title: item.title,
      unit: item.unit,
      soldText: "Hali sotuv yo‘q",
      revenue: 0
    }));
  }

  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6);
}

function buildOrdersByStatus(orders) {
  const statuses = ["CREATED", "ACCEPTED", "COMPLETED", "CANCELLED"];
  return statuses.map(status => ({
    status,
    label: orderStatusLabels[status],
    orders: orders.filter(order => order.status === status).map(toSellerOrder)
  }));
}

function buildSellerAnalytics(orders, listings, leads = [], conversations = [], user = null) {
  const last7 = [...Array(7)].map((_, index) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - index));
    const dayOrders = orders.filter(order => sameDay(order.createdAt, day));
    const revenue = dayOrders
      .filter(order => order.status === "COMPLETED")
      .reduce((sum, order) => sum + Number(order.price || 0), 0);
    return {
      date: day.toISOString().slice(0, 10),
      orders: dayOrders.length,
      revenue
    };
  });
  const verified = listings.filter(item => item.status === "VERIFIED").length;
  const completedOrders = orders.filter(order => order.status === "COMPLETED");
  const acceptedOrders = orders.filter(order => order.status === "ACCEPTED");
  const cancelledOrders = orders.filter(order => order.status === "CANCELLED");
  const openLeads = leads.filter(lead => lead.status === "OPEN");
  const wonLeads = leads.filter(lead => lead.status === "WON");
  const customers = new Map();
  for (const order of orders) {
    const key = order.userId || order.user?.phone || order.user?.name || "unknown";
    const row = customers.get(key) || { orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += Number(order.price || 0);
    customers.set(key, row);
  }
  const repeatCustomers = [...customers.values()].filter(customer => customer.orders > 1);

  return {
    last7Days: last7,
    listingMix: {
      material: listings.filter(item => item.type === "MATERIAL").length,
      equipment: listings.filter(item => item.type === "EQUIPMENT").length,
      service: listings.filter(item => item.type === "SERVICE").length,
      verified,
      moderation: listings.filter(item => item.status === "MODERATION").length
    },
    stockHealth: {
      empty: listings.filter(item => Number(item.stock || 0) === 0).length,
      low: listings.filter(item => Number(item.stock || 0) > 0 && Number(item.stock || 0) <= 10).length,
      healthy: listings.filter(item => Number(item.stock || 0) > 10).length
    },
    productProfit: buildProductProfit(orders, listings),
    conversionFunnel: [
      { key: "leads", label: "Leadlar", count: leads.length },
      { key: "offers", label: "Takliflar", count: leads.reduce((sum, lead) => sum + Number(lead.offers?.length || 0), 0) },
      { key: "orders", label: "Buyurtmalar", count: orders.length },
      { key: "accepted", label: "Qabul qilingan", count: acceptedOrders.length + completedOrders.length },
      { key: "completed", label: "Yakunlangan", count: completedOrders.length },
      { key: "cancelled", label: "Bekor", count: cancelledOrders.length }
    ],
    leadSources: groupCount(leads, lead => lead.source || "unknown"),
    repeatCustomers: {
      totalCustomers: customers.size,
      repeatCustomers: repeatCustomers.length,
      repeatRate: customers.size ? Math.round((repeatCustomers.length / customers.size) * 100) : 0,
      averageOrderValue: completedOrders.length
        ? Math.round(completedOrders.reduce((sum, order) => sum + Number(order.price || 0), 0) / completedOrders.length)
        : 0
    },
    regionHeatmap: groupRevenueByRegion(orders),
    leadStatus: {
      open: openLeads.length,
      won: wonLeads.length,
      lost: leads.filter(lead => lead.status === "LOST").length,
      expired: leads.filter(lead => lead.status === "EXPIRED").length
    },
    chatHealth: {
      conversations: conversations.length,
      unread: conversations.filter(item => item.lastMessage && !item.lastMessage.readAt && item.lastMessage.senderId !== user?.id).length
    }
  };
}

function buildProductProfit(orders, listings) {
  const listingMap = new Map(listings.map(item => [item.id, item]));
  const map = new Map();
  for (const order of orders) {
    const listing = listingMap.get(order.listingId) || order.listing || null;
    const key = order.listingId || order.item;
    const current = map.get(key) || {
      listingId: order.listingId || null,
      title: listing?.title || order.item,
      orders: 0,
      revenue: 0,
      estimatedCost: 0,
      estimatedProfit: 0,
      marginPercent: 0,
      profitSource: "estimated_without_purchase_cost"
    };
    const revenue = Number(order.price || 0);
    const costRatio = listing?.type === "SERVICE" ? 0.42 : listing?.type === "EQUIPMENT" ? 0.58 : 0.72;
    current.orders += 1;
    current.revenue += revenue;
    current.estimatedCost += revenue * costRatio;
    current.estimatedProfit = current.revenue - current.estimatedCost;
    current.marginPercent = current.revenue ? Math.round((current.estimatedProfit / current.revenue) * 100) : 0;
    map.set(key, current);
  }
  return [...map.values()]
    .sort((a, b) => b.estimatedProfit - a.estimatedProfit)
    .slice(0, 8)
    .map(item => ({
      ...item,
      revenue: Math.round(item.revenue),
      estimatedCost: Math.round(item.estimatedCost),
      estimatedProfit: Math.round(item.estimatedProfit)
    }));
}

function groupCount(rows, keyOf) {
  const counts = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => b.count - a.count);
}

function groupRevenueByRegion(orders) {
  const map = new Map();
  for (const order of orders) {
    const region = order.user?.city || order.listing?.city || "Noma’lum";
    const current = map.get(region) || { region, orders: 0, revenue: 0 };
    current.orders += 1;
    current.revenue += Number(order.price || 0);
    map.set(region, current);
  }
  return [...map.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8)
    .map(item => ({ ...item, revenue: Math.round(item.revenue) }));
}

function sameDay(a, b) {
  const value = new Date(a);
  return value.getFullYear() === b.getFullYear() &&
    value.getMonth() === b.getMonth() &&
    value.getDate() === b.getDate();
}

async function buildPriceMonitoring(listings) {
  const materialListings = listings.filter(item => item.type === "MATERIAL" && item.materialKey);
  const rows = [];

  for (const listing of materialListings.slice(0, 8)) {
    const activePrices = await prisma.priceHistory.findMany({
      where: {
        material: { key: listing.materialKey },
        region: listing.city,
        validTo: null
      }
    });
    const amounts = activePrices.map(item => Number(item.amount)).filter(Number.isFinite);
    const unitRule = getMaterialUnitRule(listing.materialKey);
    let sellerCanonical;
    try {
      sellerCanonical = convertListingPriceToCanonical({
        materialKey: listing.materialKey,
        amount: listing.price,
        unit: listing.unit
      });
    } catch (error) {
      sellerCanonical = {
        amount: null,
        unit: unitRule.canonicalUnit
      };
    }
    const average = amounts.length
      ? amounts.reduce((sum, value) => sum + value, 0) / amounts.length
      : null;

    rows.push({
      listingId: listing.id,
      materialKey: listing.materialKey,
      title: listing.title,
      sellerPrice: listing.price,
      unit: listing.unit,
      canonicalSellerPrice: sellerCanonical.amount,
      canonicalUnit: unitRule.canonicalUnit,
      marketAverage: average,
      competitorRange: amounts.length ? {
        min: Math.min(...amounts),
        max: Math.max(...amounts)
      } : null,
      advice: average === null
        ? "Verified bozor narxlari hali yetarli emas."
        : listing.price <= average
          ? "Narx bozordagi o‘rtacha narxdan yuqori emas."
          : "Narx o‘rtachadan balandroq, admin tasdiqlangan listinglar bilan qayta tekshiring."
    });
  }

  return rows;
}

function toSellerListing(row) {
  return {
    id: row.id,
    title: row.title,
    type: row.type.toLowerCase(),
    typeLabel: listingTypeLabels[row.type],
    status: row.status,
    price: row.price,
    currency: row.currency,
    unit: row.unit,
    stock: row.stock,
    city: row.city,
    materialKey: row.materialKey || "",
    marketKey: row.marketKey || "",
    createdAt: row.createdAt.toISOString()
  };
}

function toSellerOrder(order) {
  return {
    id: order.id,
    item: order.item,
    qty: order.qty || "",
    price: order.price,
    currency: order.currency,
    status: order.status,
    paymentStatus: order.paymentStatus || "NOT_AGREED",
    paymentMethod: order.paymentMethod || "",
    invoiceNumber: order.invoiceNumber || "",
    invoiceNote: order.invoiceNote || "",
    paidAmount: order.paidAmount || 0,
    paidAt: order.paidAt?.toISOString?.() || null,
    deliveryStatus: order.deliveryStatus || "NOT_STARTED",
    deliveredAt: order.deliveredAt?.toISOString?.() || null,
    refundReason: order.refundReason || "",
    createdAt: order.createdAt.toISOString(),
    customer: order.user ? {
      name: order.user.name,
      phone: order.user.phone,
      city: order.user.city
    } : null
  };
}
