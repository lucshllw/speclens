import console from "node:console"
import process from "node:process"
import { spawnSync } from "node:child_process"
import { readdir, readFile, stat } from "node:fs/promises"
import { extname, join } from "node:path"

const excluded = new Set([".git", "node_modules", ".next", ".speclens", "dist", "coverage", "playwright-report", "test-results"])
const binaries = new Set([".png", ".webp", ".jpg", ".woff", ".woff2", ".ttf", ".mp4", ".tgz"])
const patterns = [
  ["GitHub token", /\b(?:gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{30,})\b/],
  ["API key", /\b(?:sk-(?:proj-|svcacct-)?[a-zA-Z0-9_-]{28,}|sk_live_[a-zA-Z0-9]{20,})\b/],
  ["AWS access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["Private key", /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
]

async function walk(dir = ".") {
  const files = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (excluded.has(entry.name) || (entry.name.startsWith(".env") && entry.name !== ".env.example")) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...await walk(path))
    if (entry.isFile()) files.push(path)
  }
  return files
}

const tracked = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
const paths = tracked.status === 0 ? tracked.stdout.split("\0").filter(Boolean) : await walk()
let findings = 0
for (const path of new Set(paths)) {
  if (binaries.has(extname(path).toLowerCase())) continue
  const info = await stat(path).catch(() => null)
  if (!info?.isFile() || info.size > 2_000_000) continue
  const lines = (await readFile(path, "utf-8")).split(/\r?\n/)
  lines.forEach((line, index) => {
    for (const [label, detector] of patterns) {
      if (!detector.test(line)) continue
      console.error(`${path}:${index + 1} ${label}`)
      findings++
    }
  })
}
if (findings) process.exitCode = 1
else console.log("Varredura local de padrões de credenciais sem ocorrências.")
