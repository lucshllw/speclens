import { createServer as createHttpServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import { createServer as createTcpServer, type AddressInfo, type Socket, type Server as TcpServer } from 'node:net';
import { connect as tlsConnect, createServer as createTlsServer } from 'node:tls';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NetworkError, resolveTarget } from '@speclens/core/network';
import { startEgress, type EgressProxy } from './egress.js';

const cleanup: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const close of cleanup.reverse()) await close();
  cleanup.length = 0;
});

async function listen(server: Server | TcpServer): Promise<number> {
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanup.push(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    for (const socket of sockets) socket.destroy();
  }));
  return (server.address() as AddressInfo).port;
}

async function proxy(options: Parameters<typeof startEgress>[0] = {}): Promise<EgressProxy> {
  const egress = await startEgress(options);
  cleanup.push(egress.close);
  return egress;
}

const fixtureResolver: typeof resolveTarget = (url) => resolveTarget(url, {
  allowLocal: true,
  lookup: async () => [{ address: '127.0.0.1', family: 4 }],
});

function throughProxy(egress: EgressProxy, target: string, headers: IncomingHttpHeaders = {}) {
  return new Promise<{ status: number; body: string; headers: IncomingHttpHeaders }>((resolve, reject) => {
    const outgoing = request(egress.url, { path: target, agent: false, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { body += chunk; });
      response.once('aborted', () => reject(new Error('Response aborted')));
      response.once('error', reject);
      response.once('end', () => resolve({ status: response.statusCode ?? 0, body, headers: response.headers }));
    });
    outgoing.setTimeout(2000, () => outgoing.destroy(new Error('Test request timed out')));
    outgoing.once('error', reject);
    outgoing.end();
  });
}

function tunnel(egress: EgressProxy, authority: string): Promise<{ status: number; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const outgoing = request(egress.url, { method: 'CONNECT', path: authority, agent: false });
    outgoing.once('connect', (response, socket) => {
      socket.on('error', () => {});
      cleanup.push(async () => { socket.destroy(); });
      resolve({ status: response.statusCode ?? 0, socket });
    });
    outgoing.setTimeout(2000, () => outgoing.destroy(new Error('Test tunnel timed out')));
    outgoing.once('error', reject);
    outgoing.end();
  });
}

describe('context-scoped egress proxy', () => {
  it('forwards HTTP to the validated socket and preserves the URL Host', async () => {
    const received = vi.fn();
    const port = await listen(createHttpServer((incoming, response) => {
      received(incoming.headers);
      response.end(`${incoming.headers.host}${incoming.url}`);
    }));
    const resolve = vi.fn(fixtureResolver);
    const egress = await proxy({ resolve });
    const result = await throughProxy(egress, `http://fixture.example:${port}/some?b=1&a=2`, {
      host: 'attacker.invalid', connection: 'x-private-header',
      'x-private-header': 'drop', 'proxy-authorization': 'drop',
    });
    expect(result).toMatchObject({ status: 200, body: `fixture.example:${port}/some?b=1&a=2` });
    expect(received.mock.calls[0]?.[0]).not.toHaveProperty('proxy-authorization');
    expect(received.mock.calls[0]?.[0]).not.toHaveProperty('x-private-header');
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('blocks loopback HTTP in the default configuration before opening an origin socket', async () => {
    const reached = vi.fn();
    const port = await listen(createHttpServer((_incoming, response) => { reached(); response.end(); }));
    const blocked = vi.fn();
    const egress = await proxy({ onBlocked: blocked });
    await expect(throughProxy(egress, `http://127.0.0.1:${port}/`)).resolves.toMatchObject({ status: 403 });
    expect(reached).not.toHaveBeenCalled();
    expect(blocked).toHaveBeenCalledWith(expect.objectContaining({ code: 'SSRF_BLOCKED' }));
  });

  it('blocks an alias with mixed public and private DNS answers', async () => {
    const resolve: typeof resolveTarget = (url) => resolveTarget(url, {
      lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }],
    });
    const egress = await proxy({ resolve });
    await expect(throughProxy(egress, 'http://fixture.example/')).resolves.toMatchObject({ status: 403 });
  });

  it('forwards a redirect without following it and validates the next client request', async () => {
    const reached = vi.fn();
    const port = await listen(createHttpServer((incoming, response) => {
      reached(incoming.url);
      response.writeHead(302, { location: `http://127.0.0.1:${port}/private` });
      response.end();
    }));
    const resolve: typeof resolveTarget = (url) => new URL(url).hostname === 'fixture.example'
      ? fixtureResolver(url) : resolveTarget(url);
    const egress = await proxy({ resolve });
    const first = await throughProxy(egress, `http://fixture.example:${port}/start`);
    expect(first.status).toBe(302);
    await expect(throughProxy(egress, first.headers.location!)).resolves.toMatchObject({ status: 403 });
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('rejects HTTP credentials and origin-form requests', async () => {
    const egress = await proxy();
    await expect(throughProxy(egress, 'http://user:password@fixture.example/')).resolves.toMatchObject({ status: 400 });
    await expect(throughProxy(egress, '/local-api')).resolves.toMatchObject({ status: 400 });
  });

  it('opens a CONNECT tunnel directly to the approved IP', async () => {
    const port = await listen(createTcpServer((socket) => socket.pipe(socket)));
    const resolve = vi.fn(fixtureResolver);
    const egress = await proxy({ resolve });
    const { status, socket } = await tunnel(egress, `fixture.example:${port}`);
    expect(status).toBe(200);
    const answer = new Promise<string>((resolveData) => socket.once('data', (data: Buffer) => resolveData(data.toString())));
    socket.write('pinned tunnel');
    await expect(answer).resolves.toBe('pinned tunnel');
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('carries an encrypted TLS exchange inside CONNECT', async () => {
    // Ephemeral test-only PSK avoids storing a private key or requiring an external CA.
    const key = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex');
    const port = await listen(createTlsServer({
      minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', ciphers: 'PSK-AES128-CBC-SHA256',
      pskCallback: (_socket, identity) => identity === 'speclens-fixture' ? key : null,
    }, (socket) => {
      socket.once('data', () => socket.end('HTTP/1.1 200 OK\r\nContent-Length: 6\r\n\r\nsecure'));
    }));
    const egress = await proxy({ resolve: fixtureResolver });
    const { status, socket } = await tunnel(egress, `fixture.example:${port}`);
    expect(status).toBe(200);
    const secured = tlsConnect({
      socket, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', ciphers: 'PSK-AES128-CBC-SHA256',
      checkServerIdentity: () => undefined,
      pskCallback: () => ({ identity: 'speclens-fixture', psk: key }),
    });
    const answer = new Promise<string>((resolveData, reject) => {
      let contents = '';
      secured.on('data', (chunk: Buffer) => { contents += chunk.toString(); });
      secured.once('end', () => resolveData(contents));
      secured.once('error', reject);
    });
    secured.write('GET / HTTP/1.1\r\nHost: fixture.example\r\nConnection: close\r\n\r\n');
    await expect(answer).resolves.toContain('200 OK\r\nContent-Length: 6\r\n\r\nsecure');
  });

  it('blocks loopback CONNECT with the default resolver', async () => {
    const reached = vi.fn();
    const port = await listen(createTcpServer((socket) => { reached(); socket.end(); }));
    const egress = await proxy();
    const { status } = await tunnel(egress, `127.0.0.1:${port}`);
    expect(status).toBe(403);
    expect(reached).not.toHaveBeenCalled();
  });

  it.each(['fixture.example:0', 'fixture.example:65536', 'fixture.example:443/path', 'user@fixture.example:443', 'fixture.example'])(
    'rejects ambiguous CONNECT authority %s', async (authority) => {
      const resolve = vi.fn(fixtureResolver);
      const egress = await proxy({ resolve });
      const { status } = await tunnel(egress, authority);
      expect(status).toBe(400);
      expect(resolve).not.toHaveBeenCalled();
    },
  );

  it('rejects HTTP Upgrade before opening an outbound connection', async () => {
    const resolve = vi.fn(fixtureResolver);
    const egress = await proxy({ resolve });
    await expect(throughProxy(egress, 'http://fixture.example/', { connection: 'upgrade', upgrade: 'websocket' }))
      .resolves.toMatchObject({ status: 403 });
    expect(resolve).not.toHaveBeenCalled();
  });

  it('enforces a finite byte budget on streaming responses', async () => {
    const port = await listen(createHttpServer((_incoming, response) => response.end('x'.repeat(1024))));
    const egress = await proxy({ resolve: fixtureResolver, maxBytes: 32 });
    await expect(throughProxy(egress, `http://fixture.example:${port}/`)).rejects.toBeInstanceOf(Error);
    await expect(throughProxy(egress, `http://fixture.example:${port}/another`)).resolves.toMatchObject({ status: 413 });
    const nextTunnel = await tunnel(egress, `fixture.example:${port}`);
    expect(nextTunnel.status).toBe(413);
  });

  it('aborts active sockets and supports repeated close calls', async () => {
    let acknowledge: (() => void) | undefined;
    const accepted = new Promise<void>((resolve) => { acknowledge = resolve; });
    const port = await listen(createHttpServer(() => acknowledge?.()));
    const controller = new AbortController();
    const egress = await proxy({ resolve: fixtureResolver, signal: controller.signal });
    const result = throughProxy(egress, `http://fixture.example:${port}/`);
    const rejected = expect(result).rejects.toBeInstanceOf(Error);
    await accepted;
    controller.abort();
    await rejected;
    await egress.close();
    await egress.close();
  });

  it('fails before listening when supplied an already aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(startEgress({ signal: controller.signal })).rejects.toHaveProperty('name', 'AbortError');
  });

  it('maps resolver failures to safe responses', async () => {
    const egress = await proxy({ resolve: async () => { throw new NetworkError('DNS_FAILED', 'Não foi possível resolver o destino.'); } });
    const result = await throughProxy(egress, 'http://fixture.example/');
    expect(result).toEqual(expect.objectContaining({ status: 502, body: '' }));
  });
});
