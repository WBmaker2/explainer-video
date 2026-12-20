import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("stylesCatalog.json")) return "styles-catalog";
          if (id.includes("node_modules/@google/genai")) return "vendor-genai";
          if (id.includes("node_modules/mp4-muxer") || id.includes("node_modules/fflate")) {
            return "vendor-media";
          }
          if (id.includes("node_modules/lucide-react")) return "vendor-icons";
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom") || id.includes("node_modules/zod")) {
            return "vendor-core";
          }
        },
      },
    },
  },
});
