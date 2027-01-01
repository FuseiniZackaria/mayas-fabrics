import { startDb } from '../../dev/local-db.ts'

/** One local PostgreSQL for the whole test run. Each test file then gets its own copy of the shop's database. */
let db: Awaited<ReturnType<typeof startDb>> | undefined
export async function globalSetup() { db = await startDb(); process.env.TEST_DB_PORT = String(db.port) }
export async function globalTeardown() { await db?.stop() }
