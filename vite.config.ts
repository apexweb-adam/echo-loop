import { defineConfig } from "vite";

// Static build with relative paths so the game runs from any folder (OpenGame hosts the static files).
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        // three.js split into core + WebGL renderer chunks (parallel, long-cached, each < 500 kB); bloom post-processing is lazy-loaded (see src/game/bloom.ts).
        manualChunks(id: string) {
          if (id.includes("node_modules/three/build/three.core")) return "three-core";
          if (id.includes("node_modules/three/") && !id.includes("/examples/")) return "three-webgl";
          return undefined;
        },
      },
    },
  },
});
