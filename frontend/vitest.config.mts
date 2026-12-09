import { defineConfig } from "vitest/config"
import path from "node:path"

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, ".") },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next"],
    // Con toda la suite en paralelo, los tests de páginas grandes (el admin,
    // el editor del blog) a veces pasaban los 5 s del default y fallaban al
    // azar; solos tardan menos de 1 s.
    testTimeout: 15_000,
  },
})
