import { AuditBrowser } from "./audit/index.js"
import { AuditRepository, migrateDatabase } from "./db/index.js"
import { seedDemos } from "./demos.js"
import { openDatabase, openStorage } from "./environment.js"

const database = openDatabase()
const browser = new AuditBrowser()
try {
  await migrateDatabase(database)
  await seedDemos(new AuditRepository(database.db), openStorage(), browser)
  console.log("Três demonstrações disponíveis.")
} catch (error) {
  console.error(error instanceof Error ? error.message : "A coleta das demonstrações falhou.")
  process.exitCode = 1
} finally {
  await Promise.allSettled([browser.close(), database.close()])
}
