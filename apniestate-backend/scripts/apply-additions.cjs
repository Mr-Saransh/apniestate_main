// Apply a single reviewed delta to an existing PostgreSQL database.
// The project predates the complete migration history, so never use db push here.
const fs = require("node:fs");
const {Client}=require("pg");
const db = new Client({...require("./database-config.cjs")(),connectionTimeoutMillis:15000});
const changes = {
  session_security: ["auth_rate_limits"],
  billing: ["billing_orders"],
  sites: [],
  workforce: ["field_requests","field_events"],
  evidence: ["labour_evidence"],
  trial_admin: ["platform_actions"],
};
const stage = process.argv[2];
async function run() {
  if (!Object.hasOwn(changes,stage)) throw Error("Unknown migration");
  const dir = "prisma/migrations/"+fs.readdirSync("prisma/migrations").find(n=>n.endsWith("_"+stage));
  const sql = fs.readFileSync(dir+"/migration.sql","utf8");
  if (/\b(DROP|TRUNCATE|UPDATE|DELETE|INSERT|RENAME)\b/i.test(sql)) throw Error("Unexpected migration");
  if (!fs.readdirSync(".private-backups").some(n=>n.endsWith(".dpapi"))) throw Error("Backup required");
  await db.connect();
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  await db.query("SET LOCAL lock_timeout = '4s'; SET LOCAL statement_timeout = '20s'; SET LOCAL search_path = public");
  const counts = async () => (await db.query("SELECT (SELECT count(*) FROM users) AS accounts, (SELECT count(*) FROM projects) AS projects, (SELECT count(*) FROM sites) AS sites, (SELECT count(*) FROM refresh_tokens) AS sessions,(SELECT count(*) FROM subscriptions) AS plans")).rows[0];
  const before = await counts();
  await db.query(sql);
  for (const table of changes[stage]) {
    await db.query("ALTER TABLE "+table+" ENABLE ROW LEVEL SECURITY; REVOKE ALL ON TABLE "+table+" FROM anon, authenticated");
    const check = await db.query("SELECT row_security_active($1::regclass) AS blocked, has_table_privilege('anon',$1,'select') AS anon, has_table_privilege('authenticated',$1,'select') AS direct",[table]);
    if (Object.values(check.rows[0]).some(Boolean)) throw Error("Unexpected access");
    if ((await db.query("SELECT * FROM "+table+" LIMIT 1")).rowCount) throw Error("Table was not empty");
  }
  if (stage === "session_security") await db.query("SELECT company_id, active_role FROM refresh_tokens LIMIT 0");
  if (stage === "sites") await db.query("SELECT latitude, longitude, geofence_radius, location_verification FROM sites LIMIT 0");
  if (JSON.stringify(before)!==JSON.stringify(await counts())) throw Error("Unexpected change");
  await db.query("COMMIT");
  console.log("Applied and verified",stage,"unchanged core row counts",before);
}
run().catch(async err=>{await db.query("ROLLBACK").catch(()=>{}); console.error("Migration failed",err.code||err.name);process.exitCode=1}).finally(()=>db.end());
