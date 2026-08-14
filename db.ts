import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __checkpointPool: Pool | undefined;
}

// See lib/dbSsl.js for the full reasoning — this is the same logic,
// duplicated in TypeScript since this file is bundled by Next.js and
// can't cleanly require() that plain-CJS module. Render's managed
// Postgres doesn't publish a standard CA bundle, so rejectUnauthorized:
// false remains the safe default; set PGSSL_CA (PEM contents) to enable
// full verification if your provider supplies one.
function getDbSslConfig(connectionString: string | undefined) {
  const cs = connectionString || "";
  if (cs.includes("localhost")) return undefined;
  if (process.env.PGSSL_CA) return { rejectUnauthorized: true, ca: process.env.PGSSL_CA };
  if (process.env.DB_SSL_REJECT_UNAUTHORIZED === "true") return { rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}

// Reused across hot reloads in dev, and across requests in the same
// persistent Render process (this app assumes a long-lived Node server,
// not a serverless/edge runtime).
export const pool =
  global.__checkpointPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: getDbSslConfig(process.env.DATABASE_URL)
  });

if (!global.__checkpointPool) global.__checkpointPool = pool;
