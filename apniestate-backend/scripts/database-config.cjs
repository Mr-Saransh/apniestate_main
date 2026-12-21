// Maintenance scripts require an explicit operator-supplied database URL.
module.exports = function databaseConfig() {
  const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("Database configuration missing");
  const url = new URL(raw);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(ssl|uselibpqcompat)/i.test(key)) url.searchParams.delete(key);
  }
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n") || (/\.supabase\.(com|co)$/.test(url.hostname)
    ? require("node:fs").readFileSync(require("node:path").join(__dirname, "supabase-ca.crt"), "utf8") : undefined);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && process.env.NODE_ENV !== "production";
  return { connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: true, ...(ca && { ca }) } };
};
