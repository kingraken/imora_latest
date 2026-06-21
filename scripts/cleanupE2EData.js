import dotenv from "dotenv";
import fs from "node:fs/promises";
import path from "node:path";

dotenv.config();

const { prisma } = await import("../repositories/prismaClient.js");
const apply = process.argv.includes("--apply");

function ids(rows) {
  return rows.map(row => row.id);
}

async function main() {
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { phone: { startsWith: "+998-e2e-" } },
        { name: { startsWith: "E2E " } }
      ]
    },
    select: { id: true, phone: true, name: true }
  });
  const userIds = ids(users);

  const projects = await prisma.project.findMany({
    where: userIds.length ? { userId: { in: userIds } } : { id: "__none__" },
    select: { id: true }
  });
  const projectIds = ids(projects);

  const reports = await prisma.report.findMany({
    where: projectIds.length ? { projectId: { in: projectIds } } : { id: "__none__" },
    select: { id: true }
  });
  const reportIds = ids(reports);

  const listings = await prisma.listing.findMany({
    where: {
      OR: [
        userIds.length ? { ownerId: { in: userIds } } : { id: "__none__" },
        { business: { startsWith: "E2E " } },
        { title: { startsWith: "E2E " } },
        { note: { contains: "E2E test" } }
      ]
    },
    select: { id: true, title: true }
  });
  const listingIds = ids(listings);

  const orders = await prisma.order.findMany({
    where: {
      OR: [
        userIds.length ? { userId: { in: userIds } } : { id: "__none__" },
        listingIds.length ? { listingId: { in: listingIds } } : { id: "__none__" },
        { item: { startsWith: "E2E " } }
      ]
    },
    select: { id: true }
  });
  const orderIds = ids(orders);

  const leads = await prisma.lead.findMany({
    where: {
      OR: [
        userIds.length ? { buyerId: { in: userIds } } : { id: "__none__" },
        userIds.length ? { providerId: { in: userIds } } : { id: "__none__" },
        listingIds.length ? { listingId: { in: listingIds } } : { id: "__none__" },
        reportIds.length ? { reportId: { in: reportIds } } : { id: "__none__" },
        { title: { startsWith: "E2E " } }
      ]
    },
    select: { id: true }
  });
  const leadIds = ids(leads);

  const conversations = await prisma.conversation.findMany({
    where: {
      OR: [
        userIds.length ? { buyerId: { in: userIds } } : { id: "__none__" },
        userIds.length ? { providerId: { in: userIds } } : { id: "__none__" },
        listingIds.length ? { listingId: { in: listingIds } } : { id: "__none__" },
        orderIds.length ? { orderId: { in: orderIds } } : { id: "__none__" },
        leadIds.length ? { leadId: { in: leadIds } } : { id: "__none__" }
      ]
    },
    select: { id: true }
  });
  const conversationIds = ids(conversations);

  const pdfs = await prisma.reportPdf.findMany({
    where: reportIds.length ? { reportId: { in: reportIds } } : { id: "__none__" },
    select: { id: true, storageDriver: true, storageKey: true }
  });

  const summary = {
    users: users.length,
    projects: projects.length,
    reports: reports.length,
    reportPdfs: pdfs.length,
    listings: listings.length,
    orders: orders.length,
    leads: leads.length,
    conversations: conversations.length
  };

  console.log(`${apply ? "Applying" : "Dry run"} E2E cleanup`);
  console.log(JSON.stringify(summary, null, 2));

  if (!apply) {
    console.log("\nNo rows deleted. Run `npm run db:cleanup:e2e -- --apply` to delete these rows.");
    return;
  }

  await prisma.$transaction(async tx => {
    if (conversationIds.length) await tx.message.deleteMany({ where: { conversationId: { in: conversationIds } } });
    if (conversationIds.length) await tx.conversation.deleteMany({ where: { id: { in: conversationIds } } });
    if (leadIds.length) await tx.leadOffer.deleteMany({ where: { leadId: { in: leadIds } } });
    if (leadIds.length) await tx.lead.deleteMany({ where: { id: { in: leadIds } } });
    if (orderIds.length) await tx.order.deleteMany({ where: { id: { in: orderIds } } });
    if (userIds.length) await tx.booking.deleteMany({ where: { userId: { in: userIds } } });
    if (listingIds.length) await tx.priceHistory.deleteMany({ where: { listingId: { in: listingIds } } });
    if (listingIds.length) await tx.moderationAudit.deleteMany({ where: { listingId: { in: listingIds } } });
    if (listingIds.length) await tx.listing.deleteMany({ where: { id: { in: listingIds } } });
    if (reportIds.length) await tx.reportChatMessage.deleteMany({ where: { reportId: { in: reportIds } } });
    if (reportIds.length) await tx.reportPdf.deleteMany({ where: { reportId: { in: reportIds } } });
    if (reportIds.length) await tx.report.deleteMany({ where: { id: { in: reportIds } } });
    if (projectIds.length) await tx.project.deleteMany({ where: { id: { in: projectIds } } });
    if (userIds.length) await tx.userSession.deleteMany({ where: { userId: { in: userIds } } });
    if (userIds.length) await tx.user.deleteMany({ where: { id: { in: userIds } } });
  });

  await removeLocalPdfs(pdfs);
  console.log("E2E cleanup complete.");
}

async function removeLocalPdfs(pdfs) {
  const localPdfs = pdfs.filter(pdf => String(pdf.storageDriver || "local").toLowerCase() === "local");
  const root = process.env.PDF_STORAGE_DIR || "storage/reports";
  for (const pdf of localPdfs) {
    const filePath = path.resolve(process.cwd(), root, pdf.storageKey);
    await fs.rm(filePath, { force: true }).catch(() => null);
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect().catch(() => null);
}
