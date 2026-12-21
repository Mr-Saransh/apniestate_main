// One fixed campaign. A committed marker freezes the original cohort, even on later reruns.
const fs=require("node:fs");
const {Client}=require("pg");
const batch="trial-release-2026-12-17-v1";

async function release(db,email,actor,commit=false,expected){
  if(!email||!actor)throw Error("Missing operator or managed account");
  const counts={};
  await db.query("BEGIN");
  try{
    for(const statement of ["SET LOCAL search_path=public","SET LOCAL TIME ZONE 'UTC'","SET LOCAL lock_timeout='5s'","SET LOCAL statement_timeout='30s'"]) await db.query(statement);
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",[batch]);
    if((await db.query("SELECT id FROM platform_actions WHERE operation_key=$1",[batch])).rowCount){
      await db.query("ROLLBACK");
      return {alreadyApplied:true};
    }
    // Freeze only during the small, bounded data change, with concurrent reads allowed.
    await db.query("LOCK TABLE companies,subscriptions,company_memberships,users IN SHARE ROW EXCLUSIVE MODE");
    const audit=async (name,source,params=[])=>{
      const result=await db.query(source.replace(/SELECT (id|user_id) subject/,", affected AS (SELECT $1 subject")+") "+
        "INSERT INTO platform_actions(id,operation_key,company_id,subscription_id,user_id,action,actor,reason,previous_expiry,new_expiry,previous_status,new_status) "+
        "SELECT gen_random_uuid()::text,$1::text||'/'||action||'/'||subject,company_id,subscription_id,user_id,action,$2,reason,previous_expiry,new_expiry,previous_status,new_status FROM affected RETURNING action",
        [batch,actor,...params]);
      counts[name]=result.rowCount;
      return result.rows;
    };
    const managed=await audit("managed",`
      WITH target AS (
        SELECT u.id,u.company_id,u.is_active FROM users u
        JOIN company_memberships m ON m.user_id=u.id AND m.company_id=u.company_id AND m.status='ACTIVE'
        WHERE lower(u.email)=lower($3) AND EXISTS(
          SELECT 1 FROM subscriptions s WHERE s.company_id=u.company_id AND s.is_demo AND s.status='ACTIVE')
      ), changed AS (
        UPDATE users u SET platform_controlled=true,is_active=true,updated_at=now() FROM target t WHERE t.id=u.id
        RETURNING u.id,u.company_id,t.is_active)
      SELECT id subject,company_id,null::text subscription_id,id user_id,'MANAGE_ACCOUNT' action,
        'Keep existing demo account enabled under platform control' reason,
        null::timestamp previous_expiry,null::timestamp new_expiry,
        CASE WHEN is_active THEN 'ENABLED' ELSE 'DISABLED' END previous_status,'ENABLED' new_status FROM changed`,[email]);
    if(managed.length!==1)throw Error("Expected one verified demo account");
    await audit("restored",`
      WITH evidence AS (
        SELECT DISTINCT u.id,u.company_id,a.role
        FROM users u JOIN project_assignments a ON a.user_id=u.id AND a.company_id=u.company_id AND a.role=u.role
        JOIN projects p ON p.id=a.project_id AND p.company_id=a.company_id
        JOIN company_memberships m ON m.company_id=p.company_id AND m.user_id=a.assigned_by
        JOIN users owner ON owner.id=m.user_id AND owner.is_active
        WHERE u.is_active AND a.role IN ('SITE_SUPERVISOR','PROJECT_MANAGER') AND a.assigned_by<>u.id
          AND m.status='ACTIVE' AND 'BUILDER'=ANY(m.roles)
          AND NOT EXISTS(SELECT 1 FROM company_memberships x WHERE x.user_id=u.id)
          AND NOT EXISTS(SELECT 1 FROM resignations r WHERE r.user_id=u.id)
          AND NOT EXISTS(SELECT 1 FROM invitations i WHERE i.company_id=u.company_id AND lower(i.email)=lower(u.email)
            AND i.status IN ('REJECTED','CANCELLED'))
      ), changed AS (
        INSERT INTO company_memberships(id,user_id,company_id,roles,status,updated_at)
        SELECT gen_random_uuid()::text,id,company_id,ARRAY[role],'ACTIVE',now() FROM evidence
        ON CONFLICT (user_id,company_id) DO NOTHING RETURNING *)
      SELECT user_id subject,company_id,null::text subscription_id,user_id,'RESTORE_MEMBERSHIP' action,
        'Same-company project assignment from an active builder matches role' reason,
        null::timestamp previous_expiry,null::timestamp new_expiry,'MISSING' previous_status,roles[1]::text new_status FROM changed`);
    const updated=await audit("extended",`
      WITH latest AS (
        SELECT DISTINCT ON (company_id) * FROM subscriptions WHERE company_id IS NOT NULL
        ORDER BY company_id,created_at DESC,id DESC
      ), eligible AS (
        SELECT l.*,LEAST(l.end_date,l.expires_at) prior FROM latest l
        WHERE NOT l.is_demo AND (l.type='TRIAL' OR (l.type IS NULL AND l.status IN ('TRIAL_ACTIVE','TRIAL_EXPIRED')))
          AND l.status IN ('TRIAL_ACTIVE','TRIAL_EXPIRED','EXPIRED','ACTIVE','EXPIRING_SOON')
          AND l.price=0 AND l.payment_id IS NULL AND l.razorpay_order_id IS NULL AND coalesce(l.amount,0)=0
          AND NOT EXISTS(SELECT 1 FROM subscriptions s WHERE s.company_id=l.company_id AND
            (s.is_demo OR s.type='PAID' OR s.price>0 OR s.payment_id IS NOT NULL) AND
            s.status IN ('ACTIVE','EXPIRING_SOON','TRIAL_ACTIVE') AND (s.is_demo OR LEAST(s.end_date,s.expires_at)>now()))
      ), calc AS (
        SELECT *,CASE WHEN status IN ('EXPIRED','TRIAL_EXPIRED') OR prior<=now() THEN now()::timestamp(3) ELSE prior END base FROM eligible
      ), changed AS (
        UPDATE subscriptions s SET end_date=c.base+interval '15 days',expires_at=c.base+interval '15 days',
          status='TRIAL_ACTIVE',updated_at=now() FROM calc c WHERE c.id=s.id
        RETURNING s.id,s.company_id,s.user_id,c.prior,s.end_date,c.status,c.base)
      SELECT id subject,company_id,id subscription_id,user_id,
        CASE WHEN base=now()::timestamp(3) THEN 'REACTIVATE' ELSE 'EXTEND' END action,
        'One-time release grant, 15 days' reason,prior previous_expiry,end_date new_expiry,
        status::text previous_status,'TRIAL_ACTIVE' new_status FROM changed`);
    counts.reactivated=updated.filter(row=>row.action==="REACTIVATE").length;
    await audit("fresh",`
      WITH owners AS (
        SELECT DISTINCT ON (m.company_id) m.company_id,m.user_id
        FROM company_memberships m JOIN users u ON m.user_id=u.id AND u.is_active
        WHERE m.status='ACTIVE' AND 'BUILDER'=ANY(m.roles) AND NOT EXISTS(
          SELECT 1 FROM subscriptions s WHERE s.company_id=m.company_id)
        ORDER BY m.company_id,m.created_at,m.id
      ), changed AS (
        INSERT INTO subscriptions(id,company_id,user_id,type,plan,status,duration_months,start_date,starts_at,end_date,expires_at,price,currency,is_demo,updated_at)
        SELECT gen_random_uuid()::text,company_id,user_id,'TRIAL','ENTERPRISE','TRIAL_ACTIVE',1,now(),now(),
          now()::timestamp(3)+interval '15 days',now()::timestamp(3)+interval '15 days',0,'INR',false,now() FROM owners RETURNING *)
      SELECT id subject,company_id,id subscription_id,user_id,'GRANT' action,
        'One-time 15-day trial for verified builder workspace without a plan' reason,
        null::timestamp previous_expiry,end_date new_expiry,'NONE' previous_status,'TRIAL_ACTIVE' new_status FROM changed`);
    const verification=await db.query(`SELECT count(*) invalid FROM platform_actions a LEFT JOIN subscriptions s ON a.subscription_id=s.id
      WHERE a.operation_key LIKE $1 AND a.subscription_id IS NOT NULL AND (s.id IS NULL OR s.company_id<>a.company_id
      OR s.status<>'TRIAL_ACTIVE' OR s.is_demo OR s.payment_id IS NOT NULL OR s.end_date IS DISTINCT FROM a.new_expiry
      OR s.expires_at IS DISTINCT FROM a.new_expiry OR a.new_expiry IS DISTINCT FROM
      (CASE WHEN a.action='EXTEND' THEN a.previous_expiry ELSE now()::timestamp(3) END + interval '15 days'))`,[batch+"/%"]);
    if(expected&&Object.entries(expected).some(([key,n])=>counts[key]!==n))throw Error("Changed preview");
    if(Number(verification.rows[0].invalid))throw Error("Grant verification failed");
    await db.query("INSERT INTO platform_actions(id,operation_key,action,actor,reason) VALUES(gen_random_uuid()::text,$1,'RELEASE',$2,$3)",[batch,actor,JSON.stringify(counts)]);
    await db.query(commit?"COMMIT":"ROLLBACK");
    return {...counts,committed:commit};
  }catch(error){await db.query("ROLLBACK");throw error;}
}
module.exports={release};
if(require.main===module){
  const db=new Client({...require("./database-config.cjs")(),connectionTimeoutMillis:15000});
  (async()=>{
    const [file,email,mode]=process.argv.slice(2);
    if(!/^public-[0-9]+[.]json[.]gz[.]dpapi$/.test(file)||!fs.statSync(".private-backups/"+file).size)throw Error("Backup required");
    await db.connect();
    console.log(await release(db,email,"release/"+require("node:os").userInfo().username,mode==="--apply",mode==="--apply"?{managed:1,restored:2,extended:23,reactivated:16,fresh:6}:undefined));
  })().catch(e=>{console.error("Release failed",["Changed preview","Expected one verified demo account","Grant verification failed","Backup required"].includes(e.message)?e.message:e.code||e.name);process.exitCode=1;}).finally(()=>db.end());
}
