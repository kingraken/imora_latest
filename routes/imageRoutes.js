import express from "express";
import multer from "multer";

const upload = multer({ storage: multer.memoryStorage() });

export function createImageRouter({ client, enabled = false } = {}) {
  const router = express.Router();

  router.get("/generate-image/status", (req, res) => {
    res.json({
      enabled,
      provider: enabled ? "openai" : null,
      reason: enabled ? null : "IMAGE_GENERATION_DISABLED"
    });
  });

  router.post("/generate-image", upload.single("siteImage"), async (req, res) => {
    try {
      const { area, floors, rooms, city, style, prompt } = req.body;
      if (!enabled) {
        return res.status(503).json({
          error: "AI rasm generatsiya hozir o‘chirilgan.",
          code: "IMAGE_GENERATION_DISABLED"
        });
      }

      if (!client) {
        return res.status(503).json({
          error: "AI rasm generatsiya uchun OPENAI_API_KEY kerak.",
          code: "OPENAI_API_KEY_MISSING"
        });
      }

      const imagePrompt = `Premium realistic 3D architectural render, orange and white modern private house, ${area} sqm, ${floors} floors, ${rooms} rooms, ${style} style, in ${city}, Uzbekistan, clean yard, bright sunlight, luxury construction concept, no text. User: ${prompt}`;
      const result = await client.images.generate({
        model: "gpt-image-1",
        prompt: imagePrompt,
        size: "1024x1024"
      });

      res.json({ image: `data:image/png;base64,${result.data[0].b64_json}` });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "3D rasm generatsiyada xatolik" });
    }
  });

  return router;
}
