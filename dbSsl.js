// Render's managed Postgres does not publish a standard downloadable CA
// bundle the way AWS RDS does (confirmed via research — this is a
// documented, common limitation on Render specifically, not an oversight
// in this code). rejectUnauthorized: false has been the working default
// here for exactly that reason: setting it to true without a CA the
// client actually trusts would break every database connection outright.
//
// This is a real, accepted residual risk — mitigated in practice by
// always using Render's INTERNAL database URL (same private network,
// traffic never crosses the public internet) rather than the external
// one. If your provider does give you a CA certificate, set PGSSL_CA to
// its PEM contents to enable full verification without any code change.
function getDbSslConfig(connectionString) {
  connectionString = connectionString || "";
  if (connectionString.includes("localhost")) return undefined;

  if (process.env.PGSSL_CA) {
    return { rejectUnauthorized: true, ca: process.env.PGSSL_CA };
  }
  if (process.env.DB_SSL_REJECT_UNAUTHORIZED === "true") {
    // Opt-in, no CA supplied — only works if your provider's cert chains
    // to a publicly-trusted root already. Test this before relying on it;
    // it's very likely to break the connection on Render specifically.
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

module.exports = { getDbSslConfig };
