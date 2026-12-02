import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import * as schema from './schema.js';

export function createPostgresDatabase(connectionString: string) {
  const client = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  return {
    kind: 'postgres' as const,
    db: drizzlePostgres(client, { schema }),
    close: () => client.end(),
  };
}

export function createPgliteDatabase(dataDir?: string) {
  const client = new PGlite(dataDir);
  return {
    kind: 'pglite' as const,
    db: drizzlePglite(client, { schema }),
    close: () => client.close(),
  };
}

export type DatabaseConnection = ReturnType<typeof createPostgresDatabase>
  | ReturnType<typeof createPgliteDatabase>;
export type Database = DatabaseConnection['db'];
