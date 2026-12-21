// Logical data backup for additive migrations. Windows CurrentUser encryption.
// No unencrypted files, shell arguments or row data in logs.
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const { gzipSync, gunzipSync } = require("node:zlib");
const { createHash } = require("node:crypto");
const { Client } = require("pg");
const crypt = (input, action) => {
  const script = "Add-Type -AssemblyName System.Security; $data=New-Object IO.MemoryStream; " +
    "[Console]::OpenStandardInput().CopyTo($data); $raw=[Security.Cryptography.ProtectedData]::" +
    action + "($data.ToArray(),$null,'CurrentUser'); [Console]::OpenStandardOutput().Write($raw,0,$raw.Length)";
  const child = spawnSync("powershell.exe", ["-NoProfile","-NonInteractive","-Command",script],
    {input, windowsHide:true,maxBuffer:256*1024*1024});
  if (child.status || !child.stdout?.length) throw new Error("Backup encryption failed");
  return child.stdout;
};
const hash = b => createHash("sha256").update(b).digest("hex");
const client = new Client({ ...require("./database-config.cjs")(), connectionTimeoutMillis:15000 });
async function backup() {
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await client.query("SET LOCAL row_security = off");
  const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
  if (tables.length < 102) throw new Error("Unexpected schema");
  const data = {
    timestamp: new Date(), prisma: fs.readFileSync("prisma/schema.prisma","utf8"),
    columns: (await client.query("select * from information_schema.columns where table_schema='public' order by table_name,ordinal_position")).rows,
    constraints: (await client.query("select conrelid::regclass::text as parent, conname, pg_get_constraintdef(oid) as definition from pg_constraint where connamespace='public'::regnamespace")).rows,
    indexes: (await client.query("select * from pg_indexes where schemaname='public'")).rows,
    sequences: (await client.query("select * from pg_sequences where schemaname='public'")).rows,
    enums: (await client.query("select typname,enumlabel from pg_type t join pg_enum e on e.enumtypid=t.oid where typnamespace='public'::regnamespace order by typname,enumsortorder")).rows,
    records: {},
  };
  // Store the PostgreSQL text representation verbatim, including NULLs,
  // arrays, numeric and temporal values. No JS parsing or precision loss.
  let rows = 0;
  const quote = s => '"' + s.replaceAll('"','""') + '"';
  for (const {tablename} of tables) {
    const cols = data.columns.filter(c=>c.table_name===tablename).map(c=>c.column_name);
    const source = 'public.' + quote(tablename);
    const records = (await client.query({ text:"SELECT "+cols.map(c=>quote(c)+"::text").join(",")+" FROM "+source, rowMode:"array" })).rows;
    const count = Number((await client.query("SELECT count(*) FROM "+source)).rows[0].count);
    if (records.length !== count || !cols.length) throw new Error("Row count mismatch");
    data.records[tablename] = {cols, records};
    rows += count;
  }
  await client.query("COMMIT");
  const buffer = Buffer.from(JSON.stringify(data));
  const directory = ".private-backups";
  fs.mkdirSync(directory,{recursive:true});
  const file = directory+"/public-"+Date.now()+".json.gz.dpapi";
  fs.writeFileSync(file,crypt(gzipSync(buffer),"Protect"),{flag:"wx"});
  const copy = gunzipSync(crypt(fs.readFileSync(file),"Unprotect"));
  if (hash(buffer)!==hash(copy)) throw new Error("Backup mismatch");
  const restored = JSON.parse(copy);
  if (Object.values(restored.records).reduce((sum,t)=>sum+t.records.length,0)!==rows) throw new Error("Backup row mismatch");
  console.log("Verified encrypted public data snapshot",file,tables.length,"tables",rows,"rows");
}
async function verify(file) {
  if(!/^public-[0-9]+[.]json[.]gz[.]dpapi$/.test(file))throw Error("Expected backup filename");
  const snapshot=JSON.parse(gunzipSync(crypt(fs.readFileSync(".private-backups/"+file),"Unprotect")));
  const quote=s=>'"'+s.replaceAll('"','""')+'"';
  const digest=rows=>hash(JSON.stringify(rows.map(row=>hash(JSON.stringify(row))).sort()));
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await client.query("SET LOCAL row_security=off");
  let tables=0,records=0,changed=0;
  for(const [name,prior] of Object.entries(snapshot.records)){
    if(process.argv[4]&&!process.argv.slice(4).includes(name))continue;
    const text="SELECT "+prior.cols.map(c=>quote(c)+"::text").join(",")+" FROM public."+quote(name);
    const result=await client.query({text,rowMode:"array"});
    if(digest(result.rows)!==digest(prior.records)){
      const rows=new Set(result.rows.map(row=>hash(JSON.stringify(row))));
      const unmatched=prior.records.filter(row=>!rows.has(hash(JSON.stringify(row)))).length;
      console.log({table:name,prior:prior.records.length,now:result.rows.length,unmatched});
      if(unmatched){
        changed++;
        const key=prior.cols.indexOf("id");
        if(key>=0){
          const byId=new Map(result.rows.map(row=>[row[key],row]));
          const fields=new Set();
          let missing=0,protectedChanges=0;
          for(const row of prior.records){
            const after=byId.get(row[key]);
            if(!after){missing++;continue;}
            if(name==="subscriptions"&&(row[prior.cols.indexOf("type")]==="PAID"||row[prior.cols.indexOf("is_demo")]==="true"||row[prior.cols.indexOf("payment_id")]!==null)&&JSON.stringify(row)!==JSON.stringify(after))protectedChanges++;
            row.forEach((v,i)=>{if(v!==after[i])fields.add(prior.cols[i]);});
          }
          console.log({missing,changedFields:[...fields],protectedChanges});
        }
      }
    }
    tables++;records+=result.rows.length;
  }
  const secured=await client.query("SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1) AND relrowsecurity AND NOT has_table_privilege('anon',oid,'select') AND NOT has_table_privilege('authenticated',oid,'select')",
    [["auth_rate_limits","billing_orders","field_requests","field_events","labour_evidence","platform_actions"]]);
  await client.query("SELECT latitude,longitude,geofence_radius,location_verification FROM sites LIMIT 0");
  await client.query("SELECT checked_in_at,checked_out_at,check_in_key,check_out_key FROM hrm_attendances LIMIT 0");
  await client.query("COMMIT");
  const protectedTables=Number(secured.rows[0].count);
  console.log({tables,records,changed,protectedTables});
  if(changed||protectedTables!==6)process.exitCode=1;
}
(process.argv[2]==="--verify-live"?verify(process.argv[3]):backup()).catch(err=>{console.error("Snapshot check failed",err.code || err.name);process.exitCode=1}).finally(()=>client.end());
