import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Satu proses per inti fisik. Lebih dari itu saling berebut: total waktunya sama, tetapi tes berat melewati batasnya.
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node", testTimeout: 20_000, maxWorkers: "50%" },
});
