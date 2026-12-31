import { defineConfig } from "vite";
import { buildVersion } from "./build-version.ts";

/**
 * The rules as one module for the members site's server (src/engine/server.ts): no React, no screen. The
 * site keeps a copy of dist-engine/gmacw.js in lib/games/gmacw/engine.js and runs every command through it.
 */
export default defineConfig({
  define: { __BUILD__: JSON.stringify(buildVersion()) },
  build: {
    outDir: "dist-engine",
    emptyOutDir: true,
    copyPublicDir: false,
    minify: false,
    sourcemap: false,
    target: "es2022",
    lib: {
      entry: "src/engine/server.ts",
      formats: ["es"],
      fileName: () => "gmacw.js",
    },
  },
});
