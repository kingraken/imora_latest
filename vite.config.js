import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  build: {
    rollupOptions: {
      input: {
        report: "report.html"
      }
    }
  },
  server: {
    proxy: {
      "/api": "http://localhost:5001"
    }
  }
});
