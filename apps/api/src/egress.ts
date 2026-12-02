import { createServer, request as httpRequest, type IncomingHttpHeaders, type OutgoingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createConnection, type AddressInfo, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { createPinnedLookup, NetworkError, resolveTarget } from '@speclens/core/network';

export interface EgressOptions {
  /** Programmatic injection is reserved for controlled fixtures and the local CLI. */
  resolve?: typeof resolveTarget;
  signal?: AbortSignal;
  onBlocked?: (error: NetworkError) => void;
  maxBytes?: number;
}

export interface EgressProxy {
  url: string;
  close(): Promise<void>;
}

const timeoutMs = 12_000;
const maxConnections = 64;
const hopHeaders = new Set([
  'connection', 'proxy-connection', 'proxy-authorization', 'proxy-authenticate',
  'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade',
]);

function forwardHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const excluded = new Set(hopHeaders);
  for (const name of (headers.connection ?? '').split(',')) excluded.add(name.trim().toLowerCase());
  const result: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!excluded.has(name)) result[name] = value;
  }
  return result;
}

function connectUrl(authority: string): string {
  const match = /^(\[[\da-f:.]+\]|[a-z\d.-]+):([1-9]\d{0,4})$/iu.exec(authority);
  if (!match || Number(match[2]) > 65535) {
    throw new NetworkError('INVALID_URL', 'A autoridade do túnel é inválida.');
  }
  return `https://${authority}/`;
}

/**
 * A context-scoped HTTP/CONNECT proxy. Configure Chromium to use it for all traffic,
 * with proxy bypass disabled, QUIC disabled, service workers blocked and WebSockets
 * blocked by the worker. Reusing a tunnel keeps the connection on the approved IP.
 */
export async function startEgress(options: EgressOptions = {}): Promise<EgressProxy> {
  options.signal?.throwIfAborted();
  const resolve = options.resolve ?? resolveTarget;
  const byteLimit = options.maxBytes ?? 32 * 1024 * 1024;
  if (!Number.isSafeInteger(byteLimit) || byteLimit < 1) throw new RangeError('maxBytes must be a positive integer.');
  const sockets = new Set<Duplex>();
  const clients = new Set<Socket>();
  let transferred = 0;
  let exhausted = false;
  let closing = false;
  let closingPromise: Promise<void> | undefined;

  function track(socket: Duplex): void {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', () => { /* Errors are mapped to the request or tunnel boundary. */ });
  }

  function budget(chunk: Buffer | string): boolean {
    transferred += Buffer.byteLength(chunk);
    if (transferred <= byteLimit) return true;
    exhausted = true;
    for (const socket of sockets) socket.destroy();
    return false;
  }

  function notifyBlocked(error: unknown): number {
    if (error instanceof NetworkError) {
      try {
        options.onBlocked?.(error);
      } catch {
        // An observer failure must still return a closed network boundary.
      }
      if (error.code === 'SSRF_BLOCKED') return 403;
      return error.code === 'DNS_FAILED' ? 502 : 400;
    }
    return 502;
  }

  const server = createServer({ maxHeaderSize: 16 * 1024, requestTimeout: timeoutMs, headersTimeout: timeoutMs }, (incoming, response) => {
    if (closing || exhausted) {
      response.writeHead(exhausted ? 413 : 503, { connection: 'close' });
      response.end();
      return;
    }
    incoming.pause();
    let upstream: ReturnType<typeof httpRequest> | undefined;
    let ended = false;
    const timer = setTimeout(() => {
      upstream?.destroy();
      if (!response.headersSent) response.writeHead(504, { connection: 'close' });
      response.end();
      incoming.destroy();
    }, timeoutMs);
    response.once('close', () => {
      clearTimeout(timer);
      if (!ended) upstream?.destroy();
    });
    incoming.once('aborted', () => upstream?.destroy());

    void (async () => {
      const target = await resolve(incoming.url ?? '');
      if (closing || incoming.destroyed || response.destroyed) return;
      const headers = forwardHeaders(incoming.headers);
      headers.host = target.url.host;
      headers.connection = 'close';
      const request = target.url.protocol === 'https:' ? httpsRequest : httpRequest;
      upstream = request(target.url, {
        method: incoming.method,
        headers,
        lookup: createPinnedLookup(target),
        agent: false,
      }, (upstreamResponse) => {
        if (closing || response.destroyed) {
          upstreamResponse.destroy();
          return;
        }
        response.writeHead(upstreamResponse.statusCode ?? 502, forwardHeaders(upstreamResponse.headers));
        upstreamResponse.on('data', budget);
        upstreamResponse.once('error', () => response.destroy());
        upstreamResponse.once('end', () => { ended = true; });
        upstreamResponse.pipe(response);
      });
      upstream.once('socket', track);
      upstream.once('error', () => {
        if (!response.headersSent) response.writeHead(502, { connection: 'close' });
        response.end();
      });
      incoming.on('data', budget);
      incoming.pipe(upstream);
      incoming.resume();
    })().catch((error: unknown) => {
      if (response.destroyed) return;
      response.writeHead(notifyBlocked(error), { connection: 'close' });
      response.end();
      incoming.resume();
    });
  });

  server.on('connection', (socket) => {
    if (closing || clients.size >= maxConnections) {
      socket.destroy();
      return;
    }
    clients.add(socket);
    socket.once('close', () => clients.delete(socket));
    socket.setTimeout(timeoutMs, () => socket.destroy());
    track(socket);
  });
  server.on('upgrade', (_request, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'));
  server.on('clientError', (_error, socket) => socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'));
  server.on('connect', (request, client, head) => {
    if (closing || exhausted) {
      client.end(`HTTP/1.1 ${exhausted ? 413 : 503} Request Rejected\r\nConnection: close\r\n\r\n`);
      return;
    }
    client.pause();
    let upstream: Socket | undefined;
    let established = false;
    const timer = setTimeout(() => {
      upstream?.destroy();
      client.destroy();
    }, timeoutMs);
    client.once('close', () => {
      clearTimeout(timer);
      upstream?.destroy();
    });
    void (async () => {
      const target = await resolve(connectUrl(request.url ?? ''));
      if (closing || client.destroyed) return;
      const address = target.addresses[0];
      if (!address) throw new NetworkError('DNS_FAILED', 'Não foi possível resolver o destino.');
      // A literal address bypasses DNS entirely. CONNECT preserves TLS SNI end-to-end.
      upstream = createConnection({ host: address.address, family: address.family, port: Number(target.url.port || 443) });
      track(upstream);
      upstream.once('connect', () => {
        if (closing || client.destroyed) {
          upstream?.destroy();
          return;
        }
        established = true;
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length && !budget(head)) return;
        if (head.length) upstream?.write(head);
        client.on('data', budget);
        upstream?.on('data', budget);
        if (!upstream) return;
        client.pipe(upstream);
        upstream.pipe(client);
        client.resume();
      });
      upstream.once('error', () => {
        if (!established && !client.destroyed) client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
        else client.destroy();
      });
      upstream.once('close', () => client.destroy());
    })().catch((error: unknown) => {
      const status = notifyBlocked(error);
      if (!client.destroyed) client.end(`HTTP/1.1 ${status} Request Rejected\r\nConnection: close\r\n\r\n`);
    });
  });

  server.keepAliveTimeout = 1000;
  server.maxRequestsPerSocket = 64;
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolveListen();
    });
  });

  function close(): Promise<void> {
    if (closingPromise) return closingPromise;
    closing = true;
    options.signal?.removeEventListener('abort', abort);
    closingPromise = new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
      for (const socket of sockets) socket.destroy();
    });
    return closingPromise;
  }
  function abort(): void { void close(); }
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) {
    await close();
    options.signal.throwIfAborted();
  }
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close };
}
