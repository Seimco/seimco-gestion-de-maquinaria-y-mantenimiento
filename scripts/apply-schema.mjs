// Applies the Drizzle SQL schema to the Supabase database in DATABASE_URL.
// Safe to re-run: skips table creation if the tables already exist.
// Also enables Row Level Security on every table so Supabase's public
// REST API (anon key) cannot read or write them; the app connects as the
// postgres role, which bypasses RLS.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'drizzle');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const { rows } = await client.query(
  "select 1 from information_schema.tables where table_schema='public' and table_name='usuarios'",
);

if (rows.length) {
  console.log('Tables already exist, skipping creation.');
} else {
  for (const f of files) {
    const statements = fs
      .readFileSync(path.join(dir, f), 'utf8')
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    await client.query('begin');
    for (const s of statements) await client.query(s);
    await client.query('commit');
    console.log(`Applied ${f} (${statements.length} statements)`);
  }
}

// Incremental changes (idempotent)
await client.query(
  'alter table public.usuarios add column if not exists must_change_password boolean not null default false',
);
await client.query("alter table public.usuarios add column if not exists title text not null default ''");
await client.query("alter table public.usuarios add column if not exists phone text not null default ''");
await client.query('alter table public.usuarios add column if not exists allowed_client_ids jsonb');

// Indexes on the foreign keys used by the equipment history and photo lookups
await client.query('create index if not exists intervenciones_equipment_id_idx on public.intervenciones (equipment_id)');
await client.query('create index if not exists fotos_intervencion_intervention_id_idx on public.fotos_intervencion (intervention_id)');
await client.query('create index if not exists fotos_intervencion_equipment_id_idx on public.fotos_intervencion (equipment_id)');
await client.query('create index if not exists equipos_client_id_idx on public.equipos (client_id)');

const tables = [
  'usuarios', 'clientes', 'equipos', 'mantenciones', 'intervenciones',
  'fotos_intervencion', 'codigos_qr', 'configuracion_empresa',
];
for (const t of tables) {
  await client.query(`alter table public."${t}" enable row level security`);
}
console.log('Row Level Security enabled on all tables.');

await client.end();
