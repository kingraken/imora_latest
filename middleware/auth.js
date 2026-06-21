import { getUserBySessionToken, validateSessionCsrf } from "../repositories/authRepository.js";
import { adminPermissions, hasAdminPermission } from "../utils/adminPermissions.js";

export function readBearerToken(req) {
  const authorization = req.get("Authorization") || "";
  if (authorization.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return req.get("X-BuildAI-Session") || "";
}

export async function attachAuth(req, res, next) {
  try {
    const token = readBearerToken(req);
    req.sessionToken = token || "";
    const auth = token ? await getUserBySessionToken(token) : null;
    req.authUser = auth?.user || null;
    req.authSession = auth?.session || null;
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireCsrf(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (!req.authSession) return next();
  const valid = await validateSessionCsrf(req.authSession, req.get("X-CSRF-Token") || "");
  if (!valid) {
    return res.status(403).json({ error: "CSRF token noto‘g‘ri yoki yo‘q." });
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({ error: "Avval tizimga kiring. Session token topilmadi yoki muddati tugagan." });
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.authUser) {
      return res.status(401).json({ error: "Avval tizimga kiring." });
    }
    if (!roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: "Bu amal uchun ruxsat yo‘q." });
    }
    next();
  };
}

export function requireAdmin(req, res, next) {
  const adminSecret = process.env.ADMIN_SECRET;
  const headerSecret = req.get("X-Admin-Secret") || "";
  if (req.authUser?.role === "admin" || (adminSecret && headerSecret === adminSecret)) {
    return next();
  }
  return res.status(403).json({ error: "Admin tasdiqlashi kerak." });
}

export function requireAdminPermission(permission) {
  return (req, res, next) => {
    const adminSecret = process.env.ADMIN_SECRET;
    const headerSecret = req.get("X-Admin-Secret") || "";
    if (adminSecret && headerSecret === adminSecret) return next();
    if (req.authUser?.role !== "admin") {
      return res.status(403).json({ error: "Admin huquqi kerak." });
    }
    if (!hasAdminPermission(req.authUser, permission)) {
      return res.status(403).json({ error: `Admin permission yetarli emas: ${permission}` });
    }
    next();
  };
}
