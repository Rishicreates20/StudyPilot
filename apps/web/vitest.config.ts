import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  // Component tests opt into a browser-like page with `// @vitest-environment jsdom`.
  test: { include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
});
