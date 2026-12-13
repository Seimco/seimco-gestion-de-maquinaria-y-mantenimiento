import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (connectionString) {
    // Supabase (or any hosted Postgres) via connection string. Supabase requires SSL.
    return {
      connectionString,
      ssl: { rejectUnauthorized: false },
      // Serverless functions: keep the pool small, Supabase's pooler multiplexes.
      max: process.env.VERCEL ? 3 : 10,
      connectionTimeoutMillis: 15000,
      // Keep connections open between requests: opening a new TLS connection costs several round trips
      idleTimeoutMillis: 60000,
    };
  }
  return {
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
