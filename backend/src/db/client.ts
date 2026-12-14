import fs from "fs";
import path from "path";
import { Pool, QueryResultRow } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { env } from "../config/env";

export interface QueryResult<T = any> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T extends QueryResultRow = any>(sql: string, params?: any[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

let pgPool: Pool | null = null;
let pgliteInstance: PGlite | null = null;
let pgliteInitPromise: Promise<PGlite> | null = null;

async function getPglite(): Promise<PGlite> {
  if (pgliteInstance) return pgliteInstance;
  if (!pgliteInitPromise) {
    pgliteInitPromise = (async () => {
      const dataDir = env.PGLITE_DATA_DIR;
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
      const instance = new PGlite(dataDir);
      await instance.waitReady;
      pgliteInstance = instance;
      return instance;
    })();
  }
  return pgliteInitPromise;
}

function getPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.DATABASE_URL
    });
  }
  return pgPool;
}

export const db: DbExecutor & {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  getDriverName(): string;
} = {
  getDriverName(): string {
    return env.DB_DRIVER === "postgres" ? "PostgreSQL (pg)" : "PostgreSQL (PGlite Embedded)";
  },

  async query<T extends QueryResultRow = any>(
    sql: string,
    params: any[] = []
  ): Promise<QueryResult<T>> {
    if (env.DB_DRIVER === "postgres") {
      const result = await getPool().query<T>(sql, params);
      return { rows: result.rows, rowCount: result.rowCount ?? result.rows.length };
    }
    const client = await getPglite();
    const result = await client.query<T>(sql, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  },

  async exec(sql: string): Promise<void> {
    if (env.DB_DRIVER === "postgres") {
      await getPool().query(sql);
      return;
    }
    const client = await getPglite();
    await client.exec(sql);
  },

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    if (env.DB_DRIVER === "postgres") {
      const client = await getPool().connect();
      try {
        await client.query("BEGIN");
        const executor: DbExecutor = {
          async query<R extends QueryResultRow = any>(sql: string, params: any[] = []) {
            const r = await client.query<R>(sql, params);
            return { rows: r.rows, rowCount: r.rowCount ?? r.rows.length };
          },
          async exec(sql: string) {
            await client.query(sql);
          }
        };
        const out = await fn(executor);
        await client.query("COMMIT");
        return out;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }

    const client = await getPglite();
    return client.transaction(async (pgTx) => {
      const executor: DbExecutor = {
        async query<R extends QueryResultRow = any>(sql: string, params: any[] = []) {
          const r = await pgTx.query<R>(sql, params);
          return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
        },
        async exec(sql: string) {
          await pgTx.exec(sql);
        }
      };
      return fn(executor);
    });
  },

  async close(): Promise<void> {
    if (pgPool) {
      await pgPool.end();
      pgPool = null;
    }
    if (pgliteInstance) {
      await pgliteInstance.close();
      pgliteInstance = null;
      pgliteInitPromise = null;
    }
  }
};
