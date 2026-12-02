import { createServer } from "node:http"
import { once } from "node:events"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import type { AddressInfo } from "node:net"

const directory = new URL("../../../fixtures/", import.meta.url)
const assets = new Map([
  ["/ecommerce/", ["ecommerce/index.html", "text/html; charset=utf-8"]],
  ["/ecommerce/style.css", ["ecommerce/style.css", "text/css; charset=utf-8"]],
  ["/ecommerce/luminaria.webp", ["ecommerce/luminaria.webp", "image/webp"]],
  ["/dashboard/", ["dashboard/index.html", "text/html; charset=utf-8"]],
  ["/editorial/", ["editorial/index.html", "text/html; charset=utf-8"]],
  ["/editorial/horizonte.jpg", ["editorial/horizonte.jpg", "image/jpeg"]],
] as const)

export async function startFixtures(port = 0) {
  const files = new Map<string, { content: Buffer; mime: string }>()
  for (const [path, [file, mime]] of assets) {
    files.set(path, { content: await readFile(fileURLToPath(new URL(file, directory))), mime })
  }
  let restored = false
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://fixture.invalid").pathname
    if (path === "/fixture-state.js") {
      response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" })
      return response.end(restored ? 'document.documentElement.classList.add("fixture-restored")' : "")
    }
    const entry = files.get(path)
    if (!entry) return response.writeHead(404).end("Página de teste inexistente")
    response.writeHead(200, { "Content-Type": entry.mime, "Content-Length": entry.content.length, "Cache-Control": "no-store" })
    response.end(entry.content)
  })
  server.listen(port, "127.0.0.1")
  await once(server, "listening")
  const address = server.address() as AddressInfo
  return {
    origin: `http://127.0.0.1:${address.port}`,
    setRestored(value: boolean) { restored = value },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  }
}
