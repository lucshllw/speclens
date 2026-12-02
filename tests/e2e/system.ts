import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from '../../packages/core/src/network.js';
import { AuditBrowser } from '../../apps/api/src/audit/index.js';
import { AuditRepository, createPgliteDatabase, migrateDatabase } from '../../apps/api/src/db/index.js';
import { seedDemos } from '../../apps/api/src/demos.js';
import { startFixtures } from '../../apps/api/src/fixtures.js';
import { createApi } from '../../apps/api/src/server.js';
import { fileStorage } from '../../apps/api/src/storage.js';

async function freePort(): Promise<number> {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = (socket.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

export async function startSystem() {
  const connection = createPgliteDatabase();
  const repository = new AuditRepository(connection.db);
  const browser = new AuditBrowser();
  const directory = await mkdtemp(join(tmpdir(), 'speclens-e2e-'));
  const cleanup: (() => Promise<unknown>)[] = [
    () => rm(directory, { recursive: true, force: true }),
    () => connection.close(),
    () => browser.close(),
  ];
  let log = '';
  try {
    await migrateDatabase(connection);
    const fixtures = await startFixtures();
    cleanup.push(() => fixtures.close());
    const storage = fileStorage(directory);
    await seedDemos(repository, storage, browser);
    const fixtureHost = `fixture.speclens.test:${new URL(fixtures.origin).port}`;
    const fixtureUrl = `http://${fixtureHost}/ecommerce/`;
    const resolver: typeof resolveTarget = async (input) => {
      const url = new URL(input);
      if (url.host === fixtureHost && url.protocol === 'http:') {
        return { url, addresses: [{ address: '127.0.0.1', family: 4 }] };
      }
      return resolveTarget(input);
    };
    const api = createApi({ repository, browser, storage, resolve: resolver });
    const apiOrigin = await api.listen({ host: '127.0.0.1', port: 0 });
    cleanup.push(() => api.close());
    const port = await freePort();
    const webOrigin = `http://127.0.0.1:${port}`;
    const webDirectory = fileURLToPath(new URL('../../apps/web/', import.meta.url));
    const nextCli = fileURLToPath(new URL('../../apps/web/node_modules/next/dist/bin/next', import.meta.url));
    const web = spawn(process.execPath, [nextCli, 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
      cwd: webDirectory,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', SPECLENS_API_URL: apiOrigin, NEXT_PUBLIC_SITE_URL: webOrigin },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    web.stdout.on('data', (chunk: Buffer) => { log = (log + chunk.toString()).slice(-8_000); });
    web.stderr.on('data', (chunk: Buffer) => { log = (log + chunk.toString()).slice(-8_000); });
    let spawnError: Error | null = null;
    web.once('error', (error) => { spawnError = error; });
    cleanup.push(async () => {
      if (web.exitCode !== null || web.signalCode !== null) return;
      const stopped = once(web, 'exit');
      web.kill('SIGTERM');
      await stopped;
    });
    const deadline = Date.now() + 30_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (web.exitCode !== null) throw new Error(`Next.js encerrou com ${web.exitCode}. ${log}`);
      try {
        const response = await fetch(webOrigin, { signal: AbortSignal.timeout(1_000) });
        if (response.ok) { ready = true; break; }
      } catch { /* Wait for the actual production HTTP listener. */ }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    if (!ready) throw new Error(`Next.js não respondeu. Execute o build antes do E2E. ${log}`);
    return {
      apiOrigin, webOrigin, fixtureUrl, repository,
      restoreFixture: (restored: boolean) => fixtures.setRestored(restored),
      logs: () => log,
      async close() {
        for (const close of cleanup.reverse()) await close();
      },
    };
  } catch (error) {
    for (const close of cleanup.reverse()) await close().catch(() => {});
    throw error;
  }
}

export type E2ESystem = Awaited<ReturnType<typeof startSystem>>;
