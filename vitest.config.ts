import { defineConfig } from "vitest/config"

export default defineConfig({
  test: { include: ["**/*.unit.test.ts", "**/*.integration.test.ts"], exclude: ["**/node_modules/**", "**/dist/**", "**/.next/**"] },
})
