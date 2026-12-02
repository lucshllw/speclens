import { apiOrigin } from "../../lib/api"

const allowed: Record<string, RegExp[]> = {
  GET: [/^demos$/, /^health$/, /^reports\/[a-z\d-]{1,80}(?:\/screenshot\/(?:desktop|mobile))?$/i, /^audits\/[a-f\d-]{36}\/stream$/i],
  POST: [/^audits$/],
  DELETE: [/^audits\/[a-f\d-]{36}$/i],
}

async function requestBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  const stream = request.body?.getReader()
  if (!stream) return new Uint8Array(0)
  const buffer = new Uint8Array(4096)
  let offset = 0
  while (true) {
    const { value, done } = await stream.read()
    if (done) return buffer.slice(0, offset)
    if (offset + value.length > buffer.length) {
      void stream.cancel()
      return null
    }
    buffer.set(value, offset)
    offset += value.length
  }
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join("/")
  if (!allowed[request.method]?.some((allowedPath) => allowedPath.test(path))) {
    return Response.json({ code: "REPORT_NOT_FOUND", message: "Caminho indisponível." }, { status: 404 })
  }
  const headers = new Headers()
  for (const key of ["content-type", "last-event-id"]) {
    const value = request.headers.get(key)
    if (value) headers.set(key, value)
  }
  const platformAddress = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null
  if (platformAddress) headers.set("X-Forwarded-For", platformAddress)
  const body = request.method === "POST" ? await requestBody(request) : undefined
  if (body === null) return Response.json({ code: "INVALID_URL", message: "Solicitação muito grande." }, { status: 413 })
  try {
    const upstream = await fetch(new URL(`/api/${path}`, apiOrigin()), {
      method: request.method, headers, body, signal: request.signal, cache: "no-store", redirect: "error",
    })
    const downstreamHeaders = new Headers()
    for (const key of ["content-type", "cache-control", "x-accel-buffering", "retry-after", "x-content-type-options"]) {
      const value = upstream.headers.get(key)
      if (value) downstreamHeaders.set(key, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers: downstreamHeaders })
  } catch {
    return Response.json({ code: "AUDIT_FAILED", message: "O serviço de auditoria está indisponível." }, { status: 503 })
  }
}

export const GET = proxy
export const POST = proxy
export const DELETE = proxy
