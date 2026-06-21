import express from "express";
import { createSession, deleteSession, refreshSession, updateUserProfile } from "../repositories/authRepository.js";
import { readBearerToken, requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { cleanText } from "../utils/validation.js";

export function createAuthRouter() {
  const router = express.Router();

  router.post("/auth/session", rateLimit({ keyPrefix: "auth-session", max: 8, windowMs: 60_000 }), async (req, res) => {
    try {
      const name = cleanText(req.body.name);
      const phone = cleanText(req.body.phone);
      const password = String(req.body.password || "");
      const city = cleanText(req.body.city, "Toshkent");
      const role = cleanText(req.body.role, "customer");
      if (!name || !phone || !password) {
        return res.status(400).json({ error: "Ism, telefon raqam va parol kerak." });
      }

      const session = await createSession({
        name,
        phone,
        password,
        city,
        role,
        adminCode: cleanText(req.body.adminCode, ""),
        userAgent: req.get("User-Agent") || ""
      });
      res.status(201).json(session);
    } catch (error) {
      console.error(error);
      res.status(error.status || 500).json({ error: error.status ? error.message : "Session yaratishda xatolik." });
    }
  });

  router.post("/auth/refresh", rateLimit({ keyPrefix: "auth-refresh", max: 20, windowMs: 60_000 }), async (req, res) => {
    try {
      const session = await refreshSession(cleanText(req.body.refreshToken, ""));
      res.json(session);
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : "Session yangilashda xatolik." });
    }
  });

  router.get("/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });

  router.put("/auth/profile", requireAuth, async (req, res) => {
    try {
      const name = cleanText(req.body.name);
      const city = cleanText(req.body.city, req.authUser.city || "Toshkent");
      if (!name) return res.status(400).json({ error: "Ism kerak." });
      const user = await updateUserProfile(req.authUser.id, { name, city });
      res.json({ user });
    } catch (error) {
      res.status(500).json({ error: "Profil saqlashda xatolik." });
    }
  });

  router.post("/auth/logout", requireAuth, async (req, res) => {
    await deleteSession(readBearerToken(req));
    res.json({ ok: true });
  });

  return router;
}
