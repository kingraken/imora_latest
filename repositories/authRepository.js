import crypto from "crypto";
import { prisma } from "./prismaClient.js";
import { adminPermissions } from "../utils/adminPermissions.js";

const ACCESS_HOURS = Number(process.env.ACCESS_TOKEN_HOURS || 24);
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS || 30);
const SCRYPT_KEYLEN = 64;

const roleToDb = {
  customer: "CUSTOMER",
  provider: "PROVIDER",
  admin: "ADMIN",
  CUSTOMER: "CUSTOMER",
  PROVIDER: "PROVIDER",
  ADMIN: "ADMIN"
};

const roleFromDb = {
  CUSTOMER: "customer",
  PROVIDER: "provider",
  ADMIN: "admin"
};

export function hashSessionToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt);
  return `scrypt:${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  const [algo, salt, hashHex] = storedHash.split(":");
  if (algo !== "scrypt" || !salt || !hashHex) return false;
  const actual = Buffer.from(hashHex, "hex");
  const expected = await scrypt(password, salt);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function toUserDto(user) {
  if (!user) return null;
  const role = roleFromDb[user.role] || "customer";
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    city: user.city,
    role,
    accountStatus: user.accountStatus || "ACTIVE",
    accountStatusNote: user.accountStatusNote || "",
    phoneVerifiedAt: user.phoneVerifiedAt?.toISOString?.() || null,
    suspendedAt: user.suspendedAt?.toISOString?.() || null,
    lastLoginAt: user.lastLoginAt?.toISOString?.() || null,
    adminPermissions: role === "admin" ? adminPermissions({ role }) : [],
    sellerVerificationStatus: user.sellerVerificationStatus || "UNVERIFIED",
    sellerVerificationNote: user.sellerVerificationNote || "",
    sellerVerifiedAt: user.sellerVerifiedAt?.toISOString?.() || null,
    createdAt: user.createdAt?.toISOString?.() || user.createdAt
  };
}

export async function createSession({ name, phone, password, city, role, userAgent, adminCode }) {
  if (!isStrongEnoughPassword(password)) {
    const error = new Error("Parol kamida 8 ta belgi bo‘lishi kerak.");
    error.status = 400;
    throw error;
  }
  const requestedRole = roleToDb[role] || "CUSTOMER";
  const dbRole = requestedRole === "ADMIN" && adminCode !== process.env.ADMIN_SECRET
    ? "CUSTOMER"
    : requestedRole;

  const existing = await prisma.user.findUnique({ where: { phone } });
  if (existing?.accountStatus === "SUSPENDED") {
    const error = new Error("Account vaqtincha bloklangan. Admin bilan bog‘laning.");
    error.status = 403;
    throw error;
  }
  if (existing?.passwordHash) {
    const ok = await verifyPassword(password, existing.passwordHash);
    if (!ok) {
      const error = new Error("Telefon yoki parol noto‘g‘ri.");
      error.status = 401;
      throw error;
    }
  }

  const passwordHash = existing?.passwordHash || await hashPassword(password);
  const user = await prisma.user.upsert({
    where: { phone },
    create: { name, phone, passwordHash, city, role: dbRole, lastLoginAt: new Date() },
    update: { name, city, passwordHash, role: dbRole, lastLoginAt: new Date() }
  });

  const token = crypto.randomBytes(32).toString("hex");
  const refreshToken = crypto.randomBytes(40).toString("hex");
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + ACCESS_HOURS * 60 * 60 * 1000);
  const refreshExpiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);

  await prisma.userSession.create({
    data: {
      userId: user.id,
      tokenHash: hashSessionToken(token),
      refreshTokenHash: hashSessionToken(refreshToken),
      csrfTokenHash: hashSessionToken(csrfToken),
      userAgent: userAgent || null,
      expiresAt,
      refreshExpiresAt
    }
  });

  return {
    token,
    refreshToken,
    csrfToken,
    expiresAt: expiresAt.toISOString(),
    refreshExpiresAt: refreshExpiresAt.toISOString(),
    user: toUserDto(user)
  };
}

export async function getUserBySessionToken(token) {
  if (!token) return null;
  const session = await prisma.userSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: true }
  });

  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.accountStatus === "SUSPENDED") return null;
  return { user: toUserDto(session.user), session };
}

export async function deleteSession(token) {
  if (!token) return;
  await prisma.userSession.updateMany({
    where: { tokenHash: hashSessionToken(token), revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function refreshSession(refreshToken) {
  if (!refreshToken) {
    const error = new Error("Refresh token kerak.");
    error.status = 401;
    throw error;
  }
  const session = await prisma.userSession.findUnique({
    where: { refreshTokenHash: hashSessionToken(refreshToken) },
    include: { user: true }
  });
  if (!session || session.revokedAt || !session.refreshExpiresAt || session.refreshExpiresAt < new Date()) {
    const error = new Error("Refresh token muddati tugagan yoki bekor qilingan.");
    error.status = 401;
    throw error;
  }
  if (session.user.accountStatus === "SUSPENDED") {
    const error = new Error("Account vaqtincha bloklangan.");
    error.status = 403;
    throw error;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + ACCESS_HOURS * 60 * 60 * 1000);
  await prisma.userSession.update({
    where: { id: session.id },
    data: {
      tokenHash: hashSessionToken(token),
      csrfTokenHash: hashSessionToken(csrfToken),
      expiresAt
    }
  });
  await prisma.user.update({
    where: { id: session.userId },
    data: { lastLoginAt: new Date() }
  });

  return {
    token,
    refreshToken,
    csrfToken,
    expiresAt: expiresAt.toISOString(),
    refreshExpiresAt: session.refreshExpiresAt.toISOString(),
    user: toUserDto(session.user)
  };
}

export async function updateUserProfile(userId, data) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      name: data.name,
      city: data.city
    }
  });
  return toUserDto(user);
}

export async function validateSessionCsrf(session, csrfToken) {
  if (!session?.csrfTokenHash) return false;
  return hashSessionToken(csrfToken || "") === session.csrfTokenHash;
}

function isStrongEnoughPassword(password) {
  return typeof password === "string" && password.length >= 8;
}

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}
