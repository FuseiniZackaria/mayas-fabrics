import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onlyLocal } from './only-local.ts'

const PASSWORD = 'local-only'
export const connection = (port: number, database: string) => `postgres://postgres:${PASSWORD}@127.0.0.1:${port}/${database}`
export const freePort = () => new Promise<number>((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => ok(port)) }) })

/** What Supabase has before our own SQL runs: its roles, the auth and storage schemas, and its open default grants. */
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, email_confirmed_at timestamptz, encrypted_password text,
  raw_user_meta_data jsonb not null default '{}', created_at timestamptz not null default now());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
`

/** Our own files, in the order from supabase/migrations/README.md. */
export function ourSql(): { name: string; sql: string }[] {
  const dir = 'supabase/migrations', files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const last = files.filter((f) => f.startsWith('0006'))
  return ['supabase/setup.sql', ...files.filter((f) => !last.includes(f)).map((f) => `${dir}/${f}`), 'supabase/seed.sql', ...last.map((f) => `${dir}/${f}`)]
    .map((name) => ({ name, sql: readFileSync(name, 'utf8') }))
}

/** A real PostgreSQL server on this computer, in a temporary folder that is removed afterwards. */
export async function startDb() {
  onlyLocal()
  const folder = mkdtempSync(join(tmpdir(), 'mayas-db-')), port = await freePort()
  const server = new EmbeddedPostgres({
    databaseDir: join(folder, 'data'), user: 'postgres', password: PASSWORD, port, persistent: true, onLog() {}, onError() {},
    initdbFlags: ['--encoding=UTF8', '--locale=C', '--no-sync'], postgresFlags: ['-c', 'fsync=off', '-c', 'full_page_writes=off', '-c', 'listen_addresses=127.0.0.1', '-c', 'max_connections=200'],
  })
  await server.initialise(); await server.start()
  const run = async (database: string, todo: (c: pg.Client) => Promise<void>) => {
    const c = new pg.Client({ connectionString: connection(port, database) })
    await c.connect()
    try { await todo(c) } finally { await c.end() }
  }
  await run('postgres', async (c) => { await c.query('create database shop') })
  await run('shop', async (c) => {
    await c.query(SUPABASE)
    for (const f of ourSql()) await c.query(f.sql).catch((e: Error) => { throw new Error(`${f.name}: ${e.message}`) })
  })
  const stop = async () => {
    await server.stop()
    for (let i = 0; i < 20; i++) { try { rmSync(folder, { recursive: true, force: true }); return } catch { await new Promise((ok) => setTimeout(ok, 250)) } }
  }
  return { port, stop }
}
