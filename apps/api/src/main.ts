import { AuditBrowser } from "./audit/index.js"
import { AuditRepository, migrateDatabase } from "./db/index.js"
import { openDatabase, openStorage } from "./environment.js"
import { createApi } from "./server.js"

const database = openDatabase()
try {
  await migrateDatabase(database)
  const server = createApi({
    repository: new AuditRepository(database.db), storage: openStorage(), browser: new AuditBrowser(),
    trustProxy: process.env.TRUSTED_PROXY_CIDRS?.split(",").map((cidr) => cidr.trim()).filter(Boolean),
  })
  server.addHook("onClose", () => database.close())
  const stop = () => void server.close().catch(() => { process.exitCode = 1 })
  process.once("SIGTERM", stop)
  process.once("SIGINT", stop)
  const address = await server.listen({ port: Number(process.env.API_PORT ?? 4310), host: process.env.API_HOST ?? "127.0.0.1" })
  console.log(`SpecLens API em ${address}`)
} catch (error) {
  await database.close()
  console.error(error instanceof Error ? error.name : "Falha na inicialização")
  process.exitCode = 1
}
