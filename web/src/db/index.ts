import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pool?: Pool };

// Eén pool per proces, ook bij hot reload in ontwikkeling.
const pool =
  globalForDb.pool ??
  new Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://roostr:roostr@localhost:5432/roostr" });
if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
