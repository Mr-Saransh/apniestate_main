const assert=require("node:assert/strict");
const {PGlite}=require("@electric-sql/pglite");
const {release}=require("../scripts/trial-release.cjs");
async function run(){
 const db=await PGlite.create();
 const schema=require("node:child_process").execFileSync(process.execPath,[require.resolve("prisma/build/index.js"),"migrate","diff","--from-empty","--to-schema-datamodel","prisma/schema.prisma","--script"],{encoding:"utf8",stdio:["ignore","pipe","pipe"]});
 await db.exec(schema);
 await db.exec(`
 INSERT INTO companies(id,name,updated_at) SELECT x,x,now() FROM unnest(array['demo','paid','expired','active','new','pending','orphan']) x;
 INSERT INTO users(id,name,email,password_hash,company_id,role,updated_at) SELECT id,id,id||'@example.invalid','fixture',id,'BUILDER',now() FROM companies;
 INSERT INTO company_memberships(id,company_id,user_id,roles,updated_at) SELECT id,id,id,ARRAY['BUILDER']::"Role"[],now() FROM companies WHERE id<>'orphan';
 INSERT INTO subscriptions(id,company_id,type,status,is_demo,end_date,updated_at)
 VALUES ('1','demo','PAID','ACTIVE',true,now()+interval '1 year',now()),
 ('2','paid','PAID','ACTIVE',false,now()+interval '1 month',now()),
 ('3','expired','TRIAL','TRIAL_EXPIRED',false,now()-interval '8 days',now()),
 ('4','active','TRIAL','TRIAL_ACTIVE',false,now()+interval '7 days',now()),
 ('5','pending','TRIAL','PENDING_TRIAL',false,now(),now());
 INSERT INTO users(id,name,email,password_hash,role,company_id,updated_at) VALUES ('ss','ss','ss@example.invalid','fixture','SITE_SUPERVISOR','active',now());
 INSERT INTO projects(id,name,builder_id,company_id,start_date,updated_at) VALUES ('p','p','active','active',now(),now());
 INSERT INTO project_assignments(id,project_id,user_id,assigned_by,company_id,role,updated_at) VALUES ('a','p','ss','active','active','SITE_SUPERVISOR',now());`);
 const invoke=commit=>release(db,"demo@example.invalid","test",commit);
 const before=await db.query("select * from subscriptions order by id");
 const dry=await invoke(false);
 assert.deepEqual((await db.query("select * from subscriptions order by id")).rows,before.rows);
 assert.deepEqual(dry,{managed:1,restored:1,extended:2,reactivated:1,fresh:1,committed:false});
 assert.deepEqual(await invoke(true),{...dry,committed:true});
 assert.deepEqual(await invoke(true),{alreadyApplied:true});
 assert.deepEqual((await db.query("select * from subscriptions where id in ('1','2','5') order by id")).rows,before.rows.filter(x=>['1','2','5'].includes(x.id)));
 console.log("PASS release rollback, active and expired trial arithmetic, verified grants, protected plans, restoration and idempotent replay");
 await db.close();
}
run().catch(e=>{console.error(e.code,e.message.slice(0,300));process.exitCode=1});
