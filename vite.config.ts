import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { buildVersion } from "./build-version.ts";

export default defineConfig({
  plugins: [react()],
  base: "./",
  define: { __VERSION__: JSON.stringify(buildVersion()) },
  server: { port: 5199 },
  test: {
    environment: "node",
    include: process.env.PROBES ? ["tools/probes/**/*.probe.test.ts"] : ["src/**/*.test.ts"],
  },
});
