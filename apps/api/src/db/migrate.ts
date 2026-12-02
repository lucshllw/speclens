import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate as migratePostgres } from 'drizzle-orm/node-postgres/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import type { DatabaseConnection } from './client.js';

const migrationsFolder = fileURLToPath(new URL('../../drizzle/', import.meta.url));

export async function migrateDatabase(connection: DatabaseConnection): Promise<void> {
  if (connection.kind === 'postgres') {
    await migratePostgres(connection.db, { migrationsFolder });
  } else {
    await migratePglite(connection.db, { migrationsFolder });
  }
}

/** Rolls back the initial migration. Intended for a disposable local database. */
export async function rollbackDatabase(connection: DatabaseConnection): Promise<void> {
  const rollback = await readFile(new URL('../../drizzle/rollback/0000.sql', import.meta.url), 'utf8');
  await connection.db.transaction(async (tx) => {
    const result = await tx.execute<{ count: number }>(sql`
      select count(*)::integer as count from drizzle.__drizzle_migrations
    `);
    if (result.rows[0]?.count !== 1) {
      throw new Error('Rollback exige exatamente a migração inicial aplicada.');
    }
    for (const statement of rollback.split('--> statement-breakpoint')) {
      await tx.execute(sql.raw(statement));
    }
  });
}
