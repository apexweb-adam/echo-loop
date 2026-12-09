import { defineConfig } from "vite";

// Static build with relative paths so the game runs from any folder (OpenGame hosts the static files).
export default defineConfig({
  base: "./",
  build: { outDir: "dist", chunkSizeWarningLimit: 900, sourcemap: false },
});
