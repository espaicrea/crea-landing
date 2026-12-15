import { Pool, type QueryResultRow } from "pg";

export interface Database {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}
const globalDb = globalThis as unknown as { creaPool?: Pool };
export function configured() {
  return Boolean(process.env.DATABASE_URL);
}
export function pool() {
  if (!configured()) throw new Error("Database is not configured");
  return (globalDb.creaPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: process.env.CREA_EMBEDDED_DB === "1" ? 1 : 10,
  }));
}
export async function transaction<T>(fn: (db: Database) => Promise<T>) {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
