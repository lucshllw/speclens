import { build } from "esbuild"

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/speclens.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  mainFields: ["module", "main"],
  external: ["playwright", "axe-core", "sharp"],
})
