import { mkdirSync } from "node:fs"
import { resolve } from "node:path"
import { createPgliteDatabase, createPostgresDatabase } from "./db/index.js"
import { fileStorage, s3Storage } from "./storage.js"

export function openDatabase() {
  if (process.env.DATABASE_URL) return createPostgresDatabase(process.env.DATABASE_URL)
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL é obrigatório em produção.")
  const directory = resolve(process.env.SPECLENS_DATA_DIR ?? ".speclens", "postgres")
  mkdirSync(directory, { recursive: true })
  return createPgliteDatabase(directory)
}

export function openStorage() {
  const env = process.env
  if (env.S3_ENDPOINT || env.S3_BUCKET || env.S3_ACCESS_KEY_ID || env.S3_SECRET_ACCESS_KEY) {
    if (!env.S3_ENDPOINT || !env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
      throw new Error("Configuração de armazenamento S3 incompleta.")
    }
    return s3Storage({ endpoint: env.S3_ENDPOINT, region: env.S3_REGION ?? "auto", bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY })
  }
  if (!env.SCREENSHOT_DIR && env.NODE_ENV === "production") throw new Error("Configure o armazenamento de capturas.")
  return fileStorage(env.SCREENSHOT_DIR ?? resolve(env.SPECLENS_DATA_DIR ?? ".speclens", "screenshots"))
}
