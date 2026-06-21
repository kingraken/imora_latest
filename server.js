import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import { attachAuth, requireCsrf } from "./middleware/auth.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createConstructionRouter } from "./routes/constructionRoutes.js";
import { createImageRouter } from "./routes/imageRoutes.js";
import { createMarketplaceRouter } from "./routes/marketplaceRoutes.js";
import { prisma } from "./repositories/prismaClient.js";

dotenv.config();

const app = express();
const imageGenerationEnabled = process.env.IMAGE_GENERATION_ENABLED === "true";
const client = imageGenerationEnabled && process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

app.use(cors());
app.use(express.json({ limit: "20mb" }));
app.use(express.static("public"));

app.get("/healthz", (req, res) => {
  res.json({ ok: true, service: "buildai", uptime: process.uptime() });
});

app.get("/readyz", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, database: "ready" });
  } catch (error) {
    res.status(503).json({ ok: false, database: "unreachable" });
  }
});

app.use(attachAuth);
app.use(requireCsrf);

app.use("/api", createAuthRouter());
app.use("/api", createConstructionRouter({ client }));
app.use("/api", createMarketplaceRouter());
app.use("/api", createImageRouter({ client, enabled: imageGenerationEnabled }));

const port = Number(process.env.PORT || 5001);
const host = process.env.HOST || "0.0.0.0";

app
  .listen(port, host, () => {
    console.log("BuildAI Premium: http://" + (host === "0.0.0.0" ? "localhost" : host) + ":" + port);
  })
  .on("error", error => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${port} band. Boshqa terminal/server shu portni ishlatyapti.`);
      console.error("Yechim: PORT=5002 npm run dev yoki band processni to'xtating.");
      return;
    }
    console.error("Server start bo'lmadi:", error.message);
  });
