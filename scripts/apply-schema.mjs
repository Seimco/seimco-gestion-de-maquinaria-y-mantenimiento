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

// Category groups (filters), managed by Admin/Manager
await client.query(`create table if not exists public.grupos_categoria (
  id serial primary key,
  key text not null unique,
  name text not null unique,
  created_at timestamp not null default now()
)`);
await client.query(`insert into public.grupos_categoria (key, name) values
  ('VEHICULOS', 'Vehículos'), ('GRUAS', 'Grúas'), ('GRUPOS_ELECTROGENOS', 'Grupos electrógenos')
  on conflict do nothing`);

// Equipment category catalogue (Admin/Manager add and delete categories in the app)
await client.query(`create table if not exists public.categorias (
  id serial primary key,
  name text not null unique,
  group_key text not null,
  has_hour_meter boolean not null default true,
  created_at timestamp not null default now()
)`);
await client.query(`insert into public.categorias (name, group_key, has_hour_meter) values
  ('Grúa horquilla', 'GRUAS', true),
  ('Camión', 'VEHICULOS', true),
  ('Camioneta', 'VEHICULOS', true),
  ('Semirremolque', 'VEHICULOS', false),
  ('Grupo electrógeno', 'GRUPOS_ELECTROGENOS', true)
  on conflict (name) do nothing`);

// Normalize the free-text categories typed before the catalogue existed (only the category text changes).
// Agreed with the user on 2026-12-14: the generic "Vehículo" entries are all pickups/vans (Camioneta).
const key = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const CATEGORY_MAP = {
  'grua horquilla': 'Grúa horquilla',
  'camion': 'Camión',
  'camioneta': 'Camioneta',
  'vehiculo': 'Camioneta',
  'semirremolque': 'Semirremolque',
  'grupo electrogeno': 'Grupo electrógeno',
  'generador electrico': 'Grupo electrógeno',
};
const { rows: eqCats } = await client.query('select id, category from public.equipos');
let normalized = 0;
for (const r of eqCats) {
  const target = CATEGORY_MAP[key(r.category)];
  if (target && target !== r.category) {
    await client.query('update public.equipos set category = $1 where id = $2', [target, r.id]);
    normalized++;
  }
}
console.log(`Categories normalized on ${normalized} equipment.`);

const tables = [
  'usuarios', 'clientes', 'equipos', 'mantenciones', 'intervenciones',
  'fotos_intervencion', 'codigos_qr', 'configuracion_empresa', 'categorias', 'grupos_categoria',
];
for (const t of tables) {
  await client.query(`alter table public."${t}" enable row level security`);
}
console.log('Row Level Security enabled on all tables.');

await client.end();
