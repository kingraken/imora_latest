import { prisma } from "./prismaClient.js";

const roleFromDb = {
  CUSTOMER: "customer",
  PROVIDER: "provider",
  ADMIN: "admin"
};

const roleToDb = {
  customer: "CUSTOMER",
  provider: "PROVIDER",
  admin: "ADMIN"
};

const accountStatuses = new Set(["ACTIVE", "WATCHLIST", "SUSPENDED"]);

export async function listAdminUsers({ role = "all", status = "all", phone = "all", query = "" } = {}) {
  const where = {};
  if (role !== "all" && roleToDb[role]) where.role = roleToDb[role];
  if (status !== "all") where.accountStatus = status;
  if (phone === "verified") where.phoneVerifiedAt = { not: null };
  if (phone === "unverified") where.phoneVerifiedAt = null;
  if (query) {
    where.OR = [
      { name: { contains: query, mode: "insensitive" } },
      { phone: { contains: query, mode: "insensitive" } },
      { city: { contains: query, mode: "insensitive" } }
    ];
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ accountStatus: "desc" }, { lastLoginAt: "desc" }, { createdAt: "desc" }],
    include: {
      sessions: {
        orderBy: { createdAt: "desc" },
        take: 5
      },
      _count: {
        select: {
          listings: true,
          orders: true,
          projects: true,
          conversationsAsBuyer: true,
          conversationsAsProvider: true
        }
      }
    },
    take: 200
  });
  return users.map(toAdminUserDto);
}

export async function updateAdminUserStatus(userId, { accountStatus, note = "", phoneVerified = undefined } = {}, { admin }) {
  if (admin?.role !== "admin") {
    const error = new Error("Admin huquqi kerak.");
    error.status = 403;
    throw error;
  }
  if (accountStatus !== undefined && !accountStatuses.has(accountStatus)) {
    const error = new Error("Account status noto‘g‘ri.");
    error.status = 400;
    throw error;
  }
  if (userId === admin?.id && accountStatus === "SUSPENDED") {
    const error = new Error("Admin o‘z accountini suspend qila olmaydi.");
    error.status = 409;
    throw error;
  }
  const data = {};
  if (accountStatus !== undefined) {
    data.accountStatus = accountStatus;
    data.accountStatusNote = note || null;
    data.suspendedAt = accountStatus === "SUSPENDED" ? new Date() : null;
  }
  if (phoneVerified !== undefined) {
    data.phoneVerifiedAt = phoneVerified ? new Date() : null;
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data,
    include: {
      sessions: {
        orderBy: { createdAt: "desc" },
        take: 5
      },
      _count: {
        select: {
          listings: true,
          orders: true,
          projects: true,
          conversationsAsBuyer: true,
          conversationsAsProvider: true
        }
      }
    }
  });
  if (accountStatus === "SUSPENDED") {
    await prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
  return toAdminUserDto(user);
}

export async function getUserMonitoringSummary() {
  const users = await listAdminUsers();
  return {
    total: users.length,
    byRole: countBy(users, user => user.role),
    byStatus: countBy(users, user => user.accountStatus),
    phoneVerified: users.filter(user => user.phoneVerified).length,
    phoneUnverified: users.filter(user => !user.phoneVerified).length,
    activeSessions: users.reduce((sum, user) => sum + user.activeSessions, 0),
    recentLogins: users
      .filter(user => user.lastLoginAt)
      .sort((a, b) => new Date(b.lastLoginAt) - new Date(a.lastLoginAt))
      .slice(0, 8),
    watchlist: users.filter(user => user.accountStatus === "WATCHLIST" || user.accountStatus === "SUSPENDED").slice(0, 8)
  };
}

function toAdminUserDto(user) {
  const sessions = user.sessions || [];
  const activeSessions = sessions.filter(session =>
    !session.revokedAt && session.expiresAt > new Date()
  );
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    city: user.city,
    role: roleFromDb[user.role] || "customer",
    accountStatus: user.accountStatus || "ACTIVE",
    accountStatusNote: user.accountStatusNote || "",
    phoneVerified: Boolean(user.phoneVerifiedAt),
    phoneVerifiedAt: user.phoneVerifiedAt?.toISOString?.() || null,
    sellerVerificationStatus: user.sellerVerificationStatus || "UNVERIFIED",
    sellerVerifiedAt: user.sellerVerifiedAt?.toISOString?.() || null,
    suspendedAt: user.suspendedAt?.toISOString?.() || null,
    lastLoginAt: user.lastLoginAt?.toISOString?.() || null,
    createdAt: user.createdAt.toISOString(),
    activeSessions: activeSessions.length,
    sessions: sessions.map(session => ({
      id: session.id,
      userAgent: session.userAgent || "",
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      revokedAt: session.revokedAt?.toISOString?.() || null
    })),
    activity: {
      listings: user._count?.listings || 0,
      orders: user._count?.orders || 0,
      projects: user._count?.projects || 0,
      conversations: (user._count?.conversationsAsBuyer || 0) + (user._count?.conversationsAsProvider || 0)
    }
  };
}

function countBy(items, getKey) {
  return items.reduce((acc, item) => {
    const key = getKey(item) || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}
