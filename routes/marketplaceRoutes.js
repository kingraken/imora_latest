import express from "express";
import { listingTypeLabels } from "../data/buildaiCatalog.js";
import { buildMaterialNormIndex, listMaterialNormOptions } from "../services/datasetIndex.js";
import { listMarketKeyOptions } from "../services/marketplacePricing.js";
import { allowedRegions, assertKnownRegion, convertListingPriceToCanonical, listMaterialPriceUnits } from "../services/unitConversion.js";
import { asPositiveNumber, cleanText } from "../utils/validation.js";
import { requireAdminPermission, requireAuth, requireRole } from "../middleware/auth.js";
import { getAdminDashboard } from "../repositories/adminDashboardRepository.js";
import { listAdminUsers, updateAdminUserStatus } from "../repositories/adminUserRepository.js";
import { getSellerDashboard } from "../repositories/sellerRepository.js";
import {
  createLead,
  createLeadOffer,
  createMessage,
  getConversationForUser,
  getOrCreateConversation,
  listConversationsForUser,
  listLeadsForUser,
  markConversationRead,
  updateConversationModeration
} from "../repositories/leadRepository.js";
import {
  createBooking,
  createListing,
  createOrder,
  deleteListing,
  getListing,
  listListings,
  listOrders,
  bulkUpdateListingStatus,
  updateOrderAgreement,
  updateOrderStatus,
  updateListingStock,
  updateListingStatus,
  updateListing,
  updateSellerVerification
} from "../repositories/marketplaceRepository.js";

export function createMarketplaceRouter() {
  const router = express.Router();

  router.get("/material-options", (req, res) => {
    res.json({ materials: listMaterialNormOptions() });
  });

  router.get("/market-key-options", (req, res) => {
    res.json(listMarketKeyOptions());
  });

  router.get("/region-options", (req, res) => {
    res.json({ regions: allowedRegions.filter(region => region !== "default") });
  });

  router.get("/seller/dashboard", requireRole("provider", "admin"), async (req, res) => {
    try {
      const dashboard = await getSellerDashboard(req.authUser);
      res.json(dashboard);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Seller dashboard yuklashda xatolik." });
    }
  });

  router.get("/admin/dashboard", requireRole("admin"), async (req, res) => {
    try {
      const dashboard = await getAdminDashboard(req.authUser);
      res.json(dashboard);
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Admin dashboard yuklashda xatolik." });
    }
  });

  router.get("/admin/users", requireRole("admin"), async (req, res) => {
    try {
      const users = await listAdminUsers({
        role: cleanText(req.query.role, "all"),
        status: cleanText(req.query.status, "all"),
        phone: cleanText(req.query.phone, "all"),
        query: cleanText(req.query.q, "")
      });
      res.json({ users });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "User monitoring yuklanmadi." });
    }
  });

  router.patch("/admin/users/:id/status", requireRole("admin"), async (req, res) => {
    try {
      const user = await updateAdminUserStatus(req.params.id, {
        accountStatus: req.body.accountStatus === undefined ? undefined : cleanText(req.body.accountStatus, ""),
        note: cleanText(req.body.note, ""),
        phoneVerified: req.body.phoneVerified === undefined ? undefined : Boolean(req.body.phoneVerified)
      }, { admin: req.authUser });
      res.json({ user });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "User status yangilanmadi." });
    }
  });

  router.get("/leads", requireAuth, async (req, res) => {
    try {
      const leads = await listLeadsForUser(req.authUser);
      res.json({ leads });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Leadlarni yuklashda xatolik." });
    }
  });

  router.post("/leads", requireAuth, async (req, res) => {
    try {
      const title = cleanText(req.body.title);
      if (!title) return res.status(400).json({ error: "Lead title kerak." });
      const lead = await createLead({
        buyerId: req.authUser.role === "customer" ? req.authUser.id : null,
        providerId: req.authUser.role === "provider" ? req.authUser.id : null,
        listingId: cleanText(req.body.listingId, ""),
        reportId: cleanText(req.body.reportId, ""),
        materialKey: cleanText(req.body.materialKey, ""),
        marketKey: cleanText(req.body.marketKey, ""),
        type: cleanText(req.body.type, "material"),
        title,
        description: cleanText(req.body.description, ""),
        quantity: Number(req.body.quantity) || null,
        unit: cleanText(req.body.unit, ""),
        region: assertKnownRegion(req.body.region || req.authUser.city || "Toshkent"),
        budgetAmount: Number(req.body.budgetAmount) || null,
        matchScore: Number(req.body.matchScore) || 0,
        source: cleanText(req.body.source, "manual"),
        metadata: req.body.metadata || null
      });
      res.status(201).json({ lead });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Lead yaratishda xatolik." });
    }
  });

  router.post("/leads/:id/offers", requireRole("provider", "admin"), async (req, res) => {
    try {
      const offer = await createLeadOffer({
        leadId: req.params.id,
        providerId: req.authUser.id,
        listingId: cleanText(req.body.listingId, ""),
        priceAmount: Number(req.body.priceAmount) || null,
        unit: cleanText(req.body.unit, ""),
        message: cleanText(req.body.message, "")
      });
      res.status(201).json({ offer });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Offer yuborishda xatolik." });
    }
  });

  router.get("/conversations", requireAuth, async (req, res) => {
    try {
      const conversations = await listConversationsForUser(req.authUser);
      res.json({ conversations });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Chatlarni yuklashda xatolik." });
    }
  });

  router.post("/conversations", requireAuth, async (req, res) => {
    try {
      const conversation = await getOrCreateConversation({
        buyerId: req.authUser.role === "customer" ? req.authUser.id : cleanText(req.body.buyerId, ""),
        providerId: req.authUser.role === "provider" ? req.authUser.id : cleanText(req.body.providerId, ""),
        listingId: cleanText(req.body.listingId, ""),
        orderId: cleanText(req.body.orderId, ""),
        leadId: cleanText(req.body.leadId, "")
      });
      res.status(201).json({ conversation });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Chat yaratishda xatolik." });
    }
  });

  router.get("/conversations/:id", requireAuth, async (req, res) => {
    try {
      const conversation = await getConversationForUser(req.params.id, req.authUser);
      if (!conversation) return res.status(404).json({ error: "Chat topilmadi." });
      res.json({ conversation });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Chat thread yuklashda xatolik." });
    }
  });

  router.patch("/conversations/:id/read", requireAuth, async (req, res) => {
    try {
      const conversation = await markConversationRead(req.params.id, req.authUser);
      if (!conversation) return res.status(404).json({ error: "Chat topilmadi." });
      res.json({ conversation });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Chat read status yangilashda xatolik." });
    }
  });

  router.post("/conversations/:id/messages", requireAuth, async (req, res) => {
    try {
      const conversation = await getConversationForUser(req.params.id, req.authUser);
      if (!conversation) return res.status(404).json({ error: "Chat topilmadi." });
      const body = cleanText(req.body.body);
      const attachments = Array.isArray(req.body.metadata?.attachments) ? req.body.metadata.attachments : [];
      if (!body && !attachments.length) return res.status(400).json({ error: "Xabar matni yoki attachment kerak." });
      const message = await createMessage({
        conversationId: req.params.id,
        senderId: req.authUser.id,
        body: body || (attachments.length ? "Attachment yuborildi" : ""),
        metadata: req.body.metadata || null
      });
      res.status(201).json({ message });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Xabar yuborishda xatolik." });
    }
  });

  router.patch("/admin/conversations/:id/moderation", requireRole("admin"), async (req, res) => {
    try {
      const conversation = await updateConversationModeration(req.params.id, {
        moderationStatus: req.body.moderationStatus === undefined ? undefined : cleanText(req.body.moderationStatus, ""),
        disputeStatus: req.body.disputeStatus === undefined ? undefined : cleanText(req.body.disputeStatus, ""),
        note: req.body.note === undefined ? undefined : cleanText(req.body.note, ""),
        flag: req.body.flag === undefined ? undefined : cleanText(req.body.flag, "")
      }, { admin: req.authUser });
      res.json({ conversation });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Chat moderation yangilanmadi." });
    }
  });

  router.post("/order", requireAuth, async (req, res) => {
    try {
      const item = cleanText(req.body.item);
      if (!item) {
        const error = new Error("Mahsulot nomi kerak");
        error.status = 400;
        throw error;
      }
      const listingId = cleanText(req.body.listingId, "");
      const listing = listingId ? await getListing(listingId) : null;
      const order = await createOrder({
        item,
        qty: cleanText(req.body.qty, ""),
        supplier: cleanText(req.body.supplier, listing?.business || ""),
        price: Number(req.body.price) || 0,
        phone: cleanText(req.body.phone, listing?.phone || ""),
        listingId,
        providerPhone: cleanText(req.body.providerPhone, listing?.ownerPhone || listing?.phone || ""),
        userId: req.authUser.id
      });
      res.status(201).json({ order, message: `Buyurtma qabul qilindi. Sotuvchi tez orada bog‘lanadi (${order.supplier || "sotuvchi"}).` });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Buyurtmada xatolik" });
    }
  });

  router.get("/orders", requireAuth, async (req, res) => {
    const orders = await listOrders({ user: req.authUser, scope: cleanText(req.query.scope, "all") });
    res.json({ orders });
  });

  router.patch("/orders/:id/status", requireAuth, async (req, res) => {
    try {
      const order = await updateOrderStatus(req.params.id, cleanText(req.body.status, ""), { user: req.authUser });
      res.json({ order });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Order status yangilashda xatolik" });
    }
  });

  router.patch("/orders/:id/agreement", requireAuth, async (req, res) => {
    try {
      const order = await updateOrderAgreement(req.params.id, {
        paymentStatus: req.body.paymentStatus === undefined ? undefined : cleanText(req.body.paymentStatus, ""),
        paymentMethod: req.body.paymentMethod === undefined ? undefined : cleanText(req.body.paymentMethod, ""),
        invoiceNumber: req.body.invoiceNumber === undefined ? undefined : cleanText(req.body.invoiceNumber, ""),
        invoiceNote: req.body.invoiceNote === undefined ? undefined : cleanText(req.body.invoiceNote, ""),
        paidAmount: req.body.paidAmount === undefined ? undefined : Number(req.body.paidAmount),
        deliveryStatus: req.body.deliveryStatus === undefined ? undefined : cleanText(req.body.deliveryStatus, ""),
        refundReason: req.body.refundReason === undefined ? undefined : cleanText(req.body.refundReason, "")
      }, { user: req.authUser });
      res.json({ order });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Order kelishuvi yangilanmadi" });
    }
  });

  router.post("/book", requireAuth, async (req, res) => {
    try {
      const target = cleanText(req.body.target);
      const kind = cleanText(req.body.kind, "master");
      if (!target) {
        const error = new Error("Nomi kerak");
        error.status = 400;
        throw error;
      }
      const booking = await createBooking({
        kind,
        target,
        role: cleanText(req.body.role, ""),
        days: Number(req.body.days) || 0,
        total: Number(req.body.total) || 0,
        phone: cleanText(req.body.phone, ""),
        userId: req.authUser.id
      });
      const label = kind === "equipment" ? "Texnika band qilindi" : "Usta band qilindi";
      res.status(201).json({ booking, message: `${label}: ${target}. Tasdiqlash uchun qo‘ng‘iroq qilinadi.` });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Band qilishda xatolik" });
    }
  });

  router.get("/listings", async (req, res) => {
    const listings = await listListings({
      viewer: req.authUser,
      status: cleanText(req.query.status, "")
    });
    res.json({ listings });
  });

  router.post("/listings", requireRole("provider", "admin"), async (req, res) => {
    try {
      const item = await createListing(normalizeListing(req.body, {}, req.authUser));
      res.status(201).json({ listing: item });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "E’lon yaratishda xatolik" });
    }
  });

  router.put("/listings/:id", requireAuth, async (req, res) => {
    try {
      const item = await getListing(req.params.id);
      if (!item) {
        const error = new Error("E’lon topilmadi");
        error.status = 404;
        throw error;
      }
      if (req.authUser.role !== "admin" && item.ownerId !== req.authUser.id) {
        const error = new Error("Faqat o‘zingiz qo‘ygan e’lonni tahrirlashingiz mumkin");
        error.status = 403;
        throw error;
      }
      const updated = await updateListing(req.params.id, {
        ...normalizeListing(req.body, item, req.authUser),
        ownerId: item.ownerId,
        ownerPhone: item.ownerPhone || req.authUser.phone
      });
      res.json({ listing: updated });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "E’lon tahrirlashda xatolik" });
    }
  });

  router.patch("/listings/:id/stock", requireAuth, async (req, res) => {
    try {
      const listing = await updateListingStock(req.params.id, req.body.stock, { user: req.authUser });
      res.json({ listing });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Ombor yangilashda xatolik" });
    }
  });

  router.patch("/listings/:id/status", requireAdminPermission("moderation:read"), async (req, res) => {
    try {
      const item = await getListing(req.params.id);
      if (!item) {
        const error = new Error("E’lon topilmadi");
        error.status = 404;
        throw error;
      }
      const status = cleanText(req.body.status, "");
      const permission = moderationPermissionForStatus(status);
      if (permission && !requestHasAdminPermission(req, permission)) {
        return res.status(403).json({ error: `Admin permission yetarli emas: ${permission}` });
      }
      const updated = await updateListingStatus(req.params.id, status, {
        viewerId: req.authUser?.id || "",
        adminId: req.authUser?.id || "",
        reason: cleanText(req.body.reason, ""),
        metadata: req.body.metadata || null
      });
      res.json({ listing: updated });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "E’lon statusini o‘zgartirishda xatolik" });
    }
  });

  router.post("/listings/bulk-status", requireAdminPermission("bulk:moderate"), async (req, res) => {
    try {
      const ids = Array.isArray(req.body.ids) ? req.body.ids.map(id => cleanText(id)).filter(Boolean) : [];
      if (!ids.length) return res.status(400).json({ error: "Bulk moderation uchun listinglar tanlang." });
      const status = cleanText(req.body.status, "");
      const permission = moderationPermissionForStatus(status);
      if (permission && !requestHasAdminPermission(req, permission)) {
        return res.status(403).json({ error: `Admin permission yetarli emas: ${permission}` });
      }
      const results = await bulkUpdateListingStatus(ids, status, {
        viewerId: req.authUser?.id || "",
        adminId: req.authUser?.id || "",
        reason: cleanText(req.body.reason, ""),
        metadata: req.body.metadata || null
      });
      res.json({ results });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Bulk moderation xatolik" });
    }
  });

  router.patch("/admin/sellers/:id/verification", requireAdminPermission("seller:verify"), async (req, res) => {
    try {
      const seller = await updateSellerVerification(req.params.id, cleanText(req.body.status, ""), {
        adminId: req.authUser?.id || "",
        note: cleanText(req.body.note, "")
      });
      res.json({ seller });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Seller verification yangilashda xatolik" });
    }
  });

  router.delete("/listings/:id", requireAuth, async (req, res) => {
    try {
      const item = await getListing(req.params.id);
      if (!item) {
        const error = new Error("E’lon topilmadi");
        error.status = 404;
        throw error;
      }
      if (req.authUser.role !== "admin" && item.ownerId !== req.authUser.id) {
        const error = new Error("Faqat o‘zingiz qo‘ygan e’lonni o‘chirishingiz mumkin");
        error.status = 403;
        throw error;
      }
      await deleteListing(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "E’lon o‘chirishda xatolik" });
    }
  });

  return router;
}

function moderationPermissionForStatus(status = "") {
  const key = cleanText(status, "").toUpperCase();
  if (key === "VERIFIED") return "listing:approve";
  if (key === "REJECTED") return "listing:reject";
  if (key === "ARCHIVED") return "listing:archive";
  return "moderation:read";
}

function requestHasAdminPermission(req, permission) {
  const adminSecret = process.env.ADMIN_SECRET;
  if (adminSecret && req.get("X-Admin-Secret") === adminSecret) return true;
  const permissions = req.authUser?.adminPermissions || [];
  return permissions.includes("*") || permissions.includes(permission);
}

function normalizeListing(body, current = {}, authUser = null) {
  const type = cleanText(body.type, current.type || "material");
  if (!listingTypeLabels[type]) {
    const error = new Error("E’lon turi noto‘g‘ri");
    error.status = 400;
    throw error;
  }

  const title = cleanText(body.title);
  const business = cleanText(body.business);
  const phone = cleanText(body.phone);
  if (!title || !business || !phone) {
    const error = new Error("Biznes nomi, mahsulot/xizmat va telefon kiriting");
    error.status = 400;
    throw error;
  }
  const materialKey = cleanText(body.materialKey, current.materialKey || "");
  const marketKey = cleanText(body.marketKey, current.marketKey || "");
  let resolvedUnit = cleanText(body.unit, current.unit || "");
  if (type === "material") {
    const materialNorms = buildMaterialNormIndex();
    if (!materialKey) {
      const error = new Error("Material e’loni uchun materialKey tanlash kerak");
      error.status = 400;
      throw error;
    }
    if (!materialNorms[materialKey]) {
      const error = new Error("materialKey dataset materialNorms ichida topilmadi");
      error.status = 400;
      throw error;
    }
    resolvedUnit ||= listMaterialPriceUnits(materialKey).canonicalUnit;
    convertListingPriceToCanonical({
      materialKey,
      amount: body.price,
      unit: resolvedUnit
    });
  } else {
    const options = listMarketKeyOptions()[type] || [];
    if (!marketKey) {
      const error = new Error(`${listingTypeLabels[type]} e’loni uchun marketKey tanlash kerak`);
      error.status = 400;
      throw error;
    }
    if (!options.some(option => option.key === marketKey)) {
      const error = new Error("marketKey ruxsat etilgan listing optionlari ichida topilmadi");
      error.status = 400;
      throw error;
    }
    const option = options.find(option => option.key === marketKey);
    resolvedUnit ||= option?.unit || "";
    if (option?.unit && resolvedUnit !== option.unit) {
      const error = new Error(`${listingTypeLabels[type]} uchun birlik ${option.unit} bo‘lishi kerak`);
      error.status = 400;
      throw error;
    }
  }

  const city = assertKnownRegion(body.city || current.city || authUser?.city || "Toshkent");

  return {
    business,
    type,
    typeLabel: listingTypeLabels[type],
    title,
    materialKey: type === "material" ? materialKey : "",
    marketKey: type === "material" ? "" : marketKey,
    price: asPositiveNumber(body.price, "Narx", 0, 100000000000),
    unit: resolvedUnit || "dona",
    stock: asPositiveNumber(body.stock, "Ombor", 0, 100000000),
    phone,
    city,
    note: cleanText(body.note),
    ownerId: authUser?.id || current.ownerId || null,
    ownerPhone: authUser?.phone || current.ownerPhone || ""
  };
}
