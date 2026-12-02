import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { randomUUID } from "node:crypto"
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import type { Viewport } from "@speclens/core"

export interface ScreenshotStorage {
  put(key: string, bytes: Buffer): Promise<void>
  get(key: string): Promise<Buffer | null>
  delete(key: string): Promise<void>
}

const keyPattern = /^[a-zA-Z0-9-]{1,80}\/(?:desktop|mobile)\.webp$/
const maxScreenshot = 16 * 1024 * 1024

function checkKey(key: string): string {
  if (!keyPattern.test(key)) throw new TypeError("Chave de captura inválida.")
  return key
}

export function screenshotKey(slug: string, viewport: Viewport): string {
  return checkKey(`${slug}/${viewport}.webp`)
}

export function fileStorage(directory: string): ScreenshotStorage {
  const root = resolve(directory)
  const path = (key: string) => join(root, ...checkKey(key).split("/"))
  const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT"
  return {
    async put(key, bytes) {
      if (bytes.length > maxScreenshot) throw new RangeError("Captura excede o limite.")
      const final = path(key)
      const tmp = `${final}.${randomUUID()}.tmp`
      await mkdir(join(root, key.split("/")[0]!), { recursive: true })
      try {
        await writeFile(tmp, bytes, { flag: "wx" })
        await rename(tmp, final)
      } finally {
        await rm(tmp, { force: true })
      }
    },
    async get(key) {
      try { return await readFile(path(key)) }
      catch (error) { if (missing(error)) return null; throw error }
    },
    async delete(key) { await rm(path(key), { force: true }) },
  }
}

export interface BucketOptions {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

export function s3Storage(options: BucketOptions): ScreenshotStorage {
  const client = new S3Client({
    endpoint: options.endpoint, region: options.region, forcePathStyle: true,
    credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
  })
  return {
    async put(key, bytes) {
      if (bytes.length > maxScreenshot) throw new RangeError("Captura excede o limite.")
      await client.send(new PutObjectCommand({ Bucket: options.bucket, Key: checkKey(key), Body: bytes, ContentType: "image/webp" }))
    },
    async get(key) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: options.bucket, Key: checkKey(key) }))
        if (!result.Body) return null
        if ((result.ContentLength ?? Infinity) > maxScreenshot) {
          await result.Body.transformToWebStream().cancel()
          throw new RangeError("Captura excede o limite.")
        }
        return Buffer.from(await result.Body.transformToByteArray())
      } catch (error) {
        if ((error as Error).name === "NoSuchKey") return null
        throw error
      }
    },
    async delete(key) { await client.send(new DeleteObjectCommand({ Bucket: options.bucket, Key: checkKey(key) })) },
  }
}
