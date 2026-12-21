// Isolated in-memory PostgreSQL. No application environment files or external services.
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const path = require("node:path");
const Module = require("node:module");
const { PGlite } = require("@electric-sql/pglite");
const { PGLiteSocketServer } = require("@electric-sql/pglite-socket");
const { NextRequest } = require("next/server");
const bcrypt = require("bcryptjs");
const port = 49000 + Math.floor(Math.random() * 10000);
const database = "postgresql://postgres@127.0.0.1:" + port + "/postgres";
Object.assign(process.env, {
  DATABASE_URL: database, DIRECT_URL: database, NODE_ENV: "test",
  JWT_SECRET: randomBytes(48).toString("hex"), JWT_REFRESH_SECRET: randomBytes(48).toString("hex"),
});
for (const key of Object.keys(process.env)) {
  if (/^(ADMIN_|CLOUDINARY_|SMTP_|RESEND_|EMAIL_|RAZORPAY_)/.test(key)) delete process.env[key];
}
require("ts-node").register({ transpileOnly: true, compilerOptions: { module: "CommonJS", moduleResolution: "node" } });
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...rest) {
  return resolve.call(this, name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, ...rest);
};
let tests = 0;
function check(label, condition) {
  assert.ok(condition, label);
  console.log("ok", ++tests, label);
}

async function run() {
  const db = await PGlite.create();
  const schema = require("node:child_process").execFileSync(process.execPath, [
    require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty", "--to-schema-datamodel",
    "prisma/schema.prisma", "--script",
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const migration = require("node:fs").readFileSync("prisma/migrations/202612170001_session_security/migration.sql", "utf8");
  await db.exec("BEGIN; CREATE SCHEMA migration_test; SET LOCAL search_path TO migration_test; " +
    "CREATE TYPE " + '"Role"' + " AS ENUM ('BUILDER'); CREATE TABLE refresh_tokens (id TEXT PRIMARY KEY); " +
    "INSERT INTO refresh_tokens VALUES ('legacy'); " + migration);
  check("migration preserves old rows", (await db.query("SELECT id FROM refresh_tokens WHERE active_role IS NULL")).rows[0].id === "legacy");
  await db.exec("ROLLBACK");
  await db.exec(schema);
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port, maxConnections: 8 });
  await server.start();
  const { prisma: p } = require("@/lib/prisma");
  // Prisma may populate unrelated keys from .env while loading the client.
  assert.equal(process.env.DATABASE_URL, database);
  for (const key of Object.keys(process.env)) {
    if (/^(ADMIN_|CLOUDINARY_|SMTP_|RESEND_|EMAIL_|RAZORPAY_)/.test(key)) delete process.env[key];
  }
  const auth = require("@/modules/auth/auth.service");
  const otp = require("@/modules/auth/token.util");
  const password = randomBytes(24).toString("hex");
  const password_hash = await bcrypt.hash(password, 4);
  const date = new Date("2026-01-02");
  async function account(id, company_id, role) {
    await p.user.create({ data: { id, company_id, role, name: id, email: id + "@example.invalid", password_hash } });
    await p.companyMembership.create({ data: { company_id, user_id: id, roles: [role] } });
  }
  const login = id => auth.loginUser({ identifier: id + "@example.invalid", password });
  async function call(route, method, session, body, id, query = "") {
    const req = new NextRequest("http://localhost/api/" + route.replace("[id]", id) + query, {
      method, headers: session ? { authorization: "Bearer " + session.accessToken } : {},
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
    const response = await require("@/app/api/" + route + "/route")[method](req, { params: Promise.resolve({ id }) });
    if(response.headers.get("content-type")==="image/jpeg") return {status:response.status,photo:await response.arrayBuffer()};
    const json = response.status === 204 ? {} : await response.json();
    assert.ok(!JSON.stringify(json).includes(password_hash), "Credential in response");
    return { status: response.status, data: json.data };
  }
  try {
    const { seedPermissions } = require("@/modules/permissions/permissions.service");
    await seedPermissions();
    for (const c of ["a","b"]) {
      await p.company.create({ data: { id: c, name: c } });
      await account(c, c, "BUILDER");
      await account("sub"+c, c, "SUB_CONTRACTOR");
      await p.project.create({ data: { id: "p"+c, company_id: c, builder_id: c, name: c, start_date: date } });
      await p.site.create({ data: { id: "s"+c, company_id: c, project_id: "p"+c, name: c, location: c } });
      await p.worker.create({ data: { id: "w"+c, name: c, trade: "Steel", company_id: c, site_id: "s"+c, daily_rate: 800 } });
      await p.leave.create({ data: { id: "l"+c, worker_id: "w"+c, from_date: date, to_date: date } });
      await p.budget.create({ data: { id: "b"+c, project_id: "p"+c, created_by: c, allocated: 1000 } });
      await p.labourCategory.create({ data: { id: "c"+c, company_id: c, name: c, daily_wage: 800 } });
      await p.expense.create({ data: { id: "e"+c, company_id: c, user_id: c, project_id: "p"+c, category: "OTHER", date, amount: 100 } });
      await p.subContractorProjectAssignment.create({ data: { id: "sc"+c, company_id: c, project_id: "p"+c, user_id: "sub"+c, work_type: "Trade" } });
      await p.subContractorExpense.create({ data: { id: "se"+c, assignment_id: "sc"+c, amount: 300 } });
      await p.subContractorTask.create({ data: { id: "st"+c, assignment_id: "sc"+c, description: "Work", status: "COMPLETED_PENDING_APPROVAL" } });
    }
    for (const company_id of ["a","b"]) await p.subscription.create({data:{company_id,user_id:company_id,status:"TRIAL_ACTIVE",type:"TRIAL",end_date:new Date(Date.now()+86400000)}});
    await account("super", "a", "SITE_SUPERVISOR");
    await account("manager", "a", "PROJECT_MANAGER");
    await p.project.create({ data: { id: "restricted", company_id: "a", name: "Restricted", builder_id: "a", start_date: date } });
    await p.site.create({ data: { id: "hidden", company_id: "a", name: "Private", project_id: "restricted", location: "A" } });
    await p.projectAssignment.create({ data: { user_id: "super", project_id: "pa", role: "SITE_SUPERVISOR", company_id: "a", assigned_by: "a" } });
    const a = await login("a"), b = await login("b"), staff = await login("super");
    const get = (route, user, id) => call(route, "GET", user, undefined, id);
    const post = (route, user, body) => call(route, "POST", user, body);
    for (const role of ["ADMIN", "BUILDER"]) {
      check("block self grant " + role, (await call("users/me/role", "PATCH", staff, { role })).status === 403);
    }
    check("deny other workspace", (await post("auth/switch-workspace", staff, { role: "BUILDER", company_id: "b" })).status === 403);
    check("deny access to global permissions", [401,403].includes((await post("permissions", a, {})).status));
    const member = { name: "New member", email: "b@example.invalid", password: randomBytes(12).toString("hex"), role: "SITE_SUPERVISOR" };
    for (const route of ["team/create-member","users"]) {
      check(route + " collision", (await post(route, a, member)).status === 409);
    }
    check("credentials preserved", !!await login("b") && await p.companyMembership.count({ where: { user_id: "b" } }) === 1);
    check("deny foreign project", (await call("users/[id]/assignments", "PUT", a, { project_ids: ["pb"] }, "super")).status === 403);
    check("retain existing assignment", await p.projectAssignment.count({ where: { user_id: "super", project_id: "pa" } }) === 1);
    const projects = (await get("projects", staff)).data;
    check("assigned project list", projects.length === 1 && projects[0].id === "pa");
    for (const [route, id] of [["budgets","ba"],["leaves","la"]]) {
      const rows = (await get(route, a)).data;
      check(route + " tenant list", rows.length === 1 && rows[0].id === id);
    }
    const approve = { action: "approve", entity_type: "EXPENSE", entity_id: "eb" };
    check("deny other expense", (await post("approvals", a, approve)).status === 404);
    check("deny supervisor approval", (await post("approvals", staff, { ...approve, entity_id: "ea" })).status === 403);
    check("no unauthorized logs", await p.approvalLog.count() === 0);
    check("allow builder approval", (await post("approvals", b, approve)).status === 200);
    check("approval log isolation", (await call("approvals","GET",a,null,null,"?type=logs&entity_type=EXPENSE&entity_id=eb")).data.length === 0);
    for (const [endpoint, id, body] of [["expenses/[id]","se",{ status: "APPROVED" }],["tasks/[id]/approve","st",{action:"APPROVE"}]]) {
      const route = "subcontractors/" + endpoint;
      check("deny foreign " + endpoint, (await call(route, "PATCH", a, body, id+"b")).status >= 400);
      check("allow own " + endpoint, (await call(route, "PATCH", a, body, id+"a")).status === 200);
    }
    const labour = { site_id: "sa", date, entries: [{ category_id: "ca", present_count: 2, half_day_count: 1, ot_hours: 2 }] };
    for (const site_id of ["sb","hidden"]) check("deny site " + site_id, (await post("labour-logs",staff,{ ...labour, site_id })).status === 403);
    check("deny foreign category", (await post("labour-logs",staff,{ ...labour, entries: [{ category_id:"cb", present_count:1 }] })).status === 403);
    for (let i=0;i<2;i++) check("save labour", (await post("labour-logs",staff,labour)).status === 200);
    check("labour cost and idempotency", await p.expense.count({ where: { amount: 2300 } }) === 1);
    check("labour list isolated", (await get("labour-logs",b)).data.length === 0);
    check("payroll scoped", (await post("payroll",a,{month:1,year:2026})).status === 201 && await p.workerWage.count() === 1);
    const file = { entity_type:"PROJECT", entity_id:"pa", file_url:"https://example.invalid/test.pdf", name:"test" };
    check("deny unassigned document", (await post("documents",staff,{ ...file,entity_id:"restricted" })).status === 403);
    const doc = (await post("documents",staff,file)).data;
    check("allow assigned document", !!doc.id);
    check("deny foreign delete", (await call("documents/[id]", "DELETE",b,undefined,doc.id)).status === 403);
    const attachment = { entity_type:"PROJECT", entity_id:"pa", secure_url:file.file_url, file_name:"test",mime_type:"application/pdf",file_size:32 };
    const att = (await post("attachments",staff,attachment)).data;
    check("attachment isolated", (await get("attachments/[id]",b,att.id)).status === 404);
    check("attachment available", (await get("attachments/[id]",a,att.id)).status === 200);
    const newMember = await post("team/create-member", a, { ...member, email:"new@example.invalid", project_ids:["pa"] });
    check("team creation and HRM sync", newMember.status === 201 && await p.hrmEmployee.count({where:{user_id:newMember.data.id}}) === 1);
    check("assigned supervisor can open sites", (await get("sites", staff)).data.some(site => site.id === "sa"));
    check("builder dashboard", (await get("dashboard/builder", a)).status === 200);
    check("supervisor dashboard", (await get("dashboard/supervisor", staff)).status === 200);
    check("deny supervisor company creation", (await post("companies/create",staff,{name:"Fake"})).status === 403);
    const invited = newMember.data;
    const invitation = await p.invitation.create({data:{company_id:"b", email:invited.email, invited_by:"b", role:"PROJECT_MANAGER",
      project_ids:["pb"], expires_at:new Date(Date.now()+60000)}});
    const invitee = await auth.loginUser({identifier:invited.email,password:member.password});
    check("invitation requires email proof", (await call("invitations/[id]","PATCH",invitee,{action:"accept"},invitation.id)).status === 400);
    const invitationOtp = String(require("node:crypto").randomInt(100000,1000000));
    await p.otpVerification.create({data:{email:invited.email,otp:otp.otpHash(invited.email,"invitation",invitationOtp),expires_at:new Date(Date.now()+60000)}});
    check("invitation acceptance", (await call("invitations/[id]","PATCH",invitee,{action:"accept",otp:invitationOtp},invitation.id)).status === 200);
    check("deny shared credential reset", (await call("users/[id]","PATCH",a,{password},invited.id)).status === 404);
    const subA = await login("suba");
    check("subcontractor dashboard", (await get("subcontractors/me",subA)).status === 200);
    check("subcontractor cannot read payroll", (await get("payroll",subA)).status === 403);
    check("builder HRM stats", (await get("crm/hrm/stats",a)).status === 200);
    check("builder CRM team", (await get("crm/team",a)).status === 200);
    check("supervisor cannot administer HRM", (await get("crm/hrm/stats",staff)).status === 403);
    const hrEmployee = await p.hrmEmployee.findFirstOrThrow({ where: { user_id: invited.id, company_id: "a" } });
    const salary = { employee_id:hrEmployee.id, payroll_month:"2026-01", monthly_salary:30000, allowances:1200, deduction:500, advance:1500 };
    const record = await post("crm/hrm/salary",a,salary);
    check("HRM salary and advance recovery", record.status === 200 && Number(record.data.final_payable) === 29200);
    check("supervisor cannot write salary", (await post("crm/hrm/salary",staff,salary)).status === 403);
    check("salary snapshots restricted", (await get("documents/snapshots",staff)).status === 403);
    check("reject cross-company leave review", (await call("leaves/[id]","PATCH",a,{status:"APPROVED"},"lb")).status === 404);
    check("leave stays pending", (await p.leave.findUnique({where:{id:"lb"}})).status === "PENDING");
    check("assignment cannot grant unheld role", (await post("assignments",a,{user_id:"super",role:"ADMIN",type:"project",entity_id:"pa"})).status === 400);
    check("no access to unassigned project detail", (await get("projects/[id]",staff,"restricted")).status === 404);
    check("deny arbitrary upload signature", (await post("attachments/signature",staff,{folder:"ApniEstate/PROJECT/restricted"})).status === 403);
    const changePlan = data=>p.subscription.updateMany({where:{company_id:"a"},data});
    await changePlan({end_date:new Date(Date.now()-1000)});
    for (const group of ["projects","documents","dashboard/builder","crm/team","crm/hrm/stats","reports","labour-logs","payroll","subcontractors"])
      check("expired trial blocks "+group,(await get(group,a)).status===402);
    check("existing employee session locked",(await get("projects",staff)).status===402);
    check("billing available",(await get("subscription/history",a)).status===200);
    check("no employee checkout",(await get("subscription/renew",staff)).status===403);
    await changePlan({type:"PAID",status:"ACTIVE",is_demo:true});
    check("explicit demo",(await get("projects",staff)).status===200);
    await changePlan({is_demo:false});
    check("expired paid",(await get("projects",staff)).status===402);
    process.env.RAZORPAY_KEY_ID="fixture"; process.env.RAZORPAY_KEY_SECRET=randomBytes(32).toString("hex");
    const originalFetch=global.fetch;let issued,captured=false;
    global.fetch=async(url,opts)=>{
      if(opts.body)issued={...JSON.parse(opts.body),id:"order_fixture"};
      if(url.includes("/payments/"))return Response.json({id:"pay_fixture",order_id:issued.id,status:"captured",captured,amount:issued.amount,currency:"INR"});
      return Response.json({...issued,amount_paid:issued.amount,status:"paid"});
    };
    const orderResult = await call("subscription/renew","GET",a,null,null,"?plan_id=ENTERPRISE&duration_months=4");
    check("server renewal amount",orderResult.data?.amount===14400000);
    const input={razorpay_order_id:issued.id,razorpay_payment_id:"pay_fixture",plan_id:"ENTERPRISE",duration_months:4,razorpay_signature:require("node:crypto").createHmac("sha256",process.env.RAZORPAY_KEY_SECRET).update(issued.id+"|pay_fixture").digest("hex")};
    const renew=(who,patch={})=>post("subscription/renew",who,{...input,...patch});
    check("wrong owner",(await renew(b)).status===400);
    check("bad signature",(await renew(a,{razorpay_signature:"0".repeat(64)})).status===400);
    check("plan substitution",(await renew(a,{plan_id:"BASIC"})).status===400);
    check("duration substitution",(await renew(a,{duration_months:12})).status===400);
    check("uncaptured",(await renew(a)).status===400);
    captured=true;issued.amount++;
    check("wrong amount",(await renew(a)).status===400);
    issued.amount--;
    check("renewed",(await renew(a)).status===200);
    check("idempotent replay",(await renew(a)).status===200 && await p.subscription.count({where:{payment_id:"pay_fixture"}})===1);
    global.fetch=originalFetch;
    check("restored existing organization",(await get("projects",staff)).status===200);
    const fence={latitude:0,longitude:0,geofence_radius:150,location_verification:true};
    const configure=(who,id,patch={})=>call("sites/[id]/geofence","PATCH",who,{...fence,...patch},id);
    check("default site unconfigured",(await p.site.findUnique({where:{id:"sa"}})).latitude===null);
    check("invalid coordinates",(await configure(a,"sa",{latitude:91})).status===400);
    check("forbid staff site change",(await configure(staff,"sa")).status===403);
    check("foreign fence",(await configure(a,"sb")).status===404);
    check("save site",(await configure(a,"sa")).status===200);
    const {verifyLocation,workDay}=require("@/lib/location");
    const gps={position:{latitude:0,longitude:0,accuracy:10},captured_at:new Date().toISOString()};
    const denied={...gps,position:null,reason:"Permission denied"};
    for(const [longitude,accuracy,result] of [[0,10,"ON_SITE"],[.004,10,"OUTSIDE_GEOFENCE"],[.00135,15,"VERIFICATION_REQUIRED"],[0,130,"LOW_ACCURACY"]])
      check(result,verifyLocation(fence,{...gps,position:{latitude:0,longitude,accuracy}}).result===result);
    check("missing site",verifyLocation({...fence,latitude:null},gps).result==="SITE_NOT_CONFIGURED");
    check("location denied",verifyLocation(fence,denied).result==="LOCATION_UNAVAILABLE");
    check("stale location",verifyLocation(fence,{...gps,captured_at:date.toISOString()}).result==="VERIFICATION_REQUIRED");
    const uid=()=>require("node:crypto").randomUUID();
    const field=(actor,action,body={})=>post("field",actor,{site_id:"sa",action,...body});
    const requestLocation=()=>field(a,"REQUEST",{supervisor_id:"super"});
    const clockIn={submission_id:uid(),reading:gps};
    check("foreign workforce denied",(await field(b,"REQUEST",{supervisor_id:"super"})).status===403);
    check("unassigned site denied",(await field(staff,"CHECK_IN",{...clockIn,site_id:"hidden"})).status===403);
    await p.hrmEmployee.updateMany({where:{user_id:"super"},data:{status:"INACTIVE"}});
    check("employee link required",(await field(staff,"CHECK_IN",clockIn)).status===409);
    const linked=await p.hrmEmployee.upsert({where:{uq_hrm_employee_company_user:{company_id:"a",user_id:"super"}},create:{name:"Employee",user_id:"super",company_id:"a",joining_date:date,monthly_salary:30000},update:{status:"ACTIVE"}});

    await p.subscription.updateMany({where:{payment_id:"pay_fixture"},data:{plan:"BASIC"}});
    check("basic can self check-in",(await field(staff,"CHECK_IN",clockIn)).status===200);
    check("check-in replay",(await field(staff,"CHECK_IN",clockIn)).status===200 && await p.hrmAttendance.count({where:{employee_id:linked.id}})===1);
    check("basic HRM administration denied",(await get("crm/hrm/stats",a)).status===403);
    const roster=()=>call("field","GET",staff,null,null,"?site_id=sa");
    check("roster linked",(await roster()).data[0].attendance.status==="PRESENT");
    check("builder requests",(await requestLocation()).status===200);
    check("no repeated notification",(await requestLocation()).status===200&&await p.notification.count({where:{type:"FIELD",user_id:"super"}})===1);
    const reply={submission_id:uid(),request_id:(await roster()).data[0].request.request_id};
    check("wrong response id",(await field(staff,"DECLINE",{...reply,request_id:uid()})).status===403);
    check("decline",(await field(staff,"DECLINE",reply)).status===200);
    check("cooldown",(await requestLocation()).status===409);
    await p.fieldRequest.updateMany({data:{created_at:date}});
    await requestLocation();
    await p.fieldRequest.updateMany({data:{expires_at:date,created_at:date}});
    check("expired request",(await roster()).data[0].request.status==="EXPIRED");
    await requestLocation();
    const submit={request_id:(await roster()).data[0].request.request_id,submission_id:uid(),reading:denied};
    check("flag unavailable",(await field(staff,"SUBMIT",submit)).status===200 && (await roster()).data[0].request.status==="VERIFICATION_REQUIRED");
    check("request replay",(await field(staff,"SUBMIT",submit)).status===200);
    check("check out",(await field(staff,"CHECK_OUT",{reading:{...gps,captured_at:new Date().toISOString()},submission_id:uid()})).status===200);
    check("latest snapshot and same daily HRM record",await p.fieldEvent.count()===1 && await p.hrmAttendance.count({where:{employee_id:linked.id,checked_out_at:{not:null}}})===1);
    await p.subscription.updateMany({where:{payment_id:"pay_fixture"},data:{plan:"ENTERPRISE"}});
    const {privatePhotos}=require("@/storage/evidence");
    const photos=new Map();
    privatePhotos.put=async bytes=>{const key=uid();photos.set(key,bytes);return key;};
    privatePhotos.read=async key=>photos.get(key);
    privatePhotos.remove=async key=>photos.delete(key);
    const jpeg=await require("sharp")({create:{width:160,height:120,channels:3,background:"blue"}}).jpeg().toBuffer();
    const today=workDay();
    const morning={...labour,date:today,evidence:{kind:"MORNING",submission_id:uid(),reading:gps}};
    const upload=(who,body,bytes=jpeg)=>{
      const form=new FormData();
      form.set("photo",new Blob([bytes],{type:"image/jpeg"}),"photo.jpg");
      form.set("payload",JSON.stringify(body));
      return post("labour-logs",who,form);
    };
    check("reject false JPEG",(await upload(staff,morning,Buffer.alloc(220))).status===400);
    check("reject large image",(await upload(staff,morning,Buffer.alloc(1200001))).status===400);
    check("reject wrong site",(await upload(staff,{...morning,site_id:"hidden"})).status===403);
    check("morning evidence",(await upload(staff,morning)).status===200);
    const firstExpense=await p.expense.findFirstOrThrow({where:{date:today,site_id:"sa",category:"Labour"}});
    const evening={...morning,entries:[{...labour.entries[0],ot_hours:4}],evidence:{kind:"EVENING",submission_id:uid(),reading:denied}};
    check("evening with GPS unavailable",(await upload(staff,evening)).status===200);
    check("morning replay after evening",(await upload(staff,morning)).status===200 && photos.size===2);
    check("one corrected expense",await p.expense.count({where:{date:today,category:"Labour",site_id:"sa"}})===1 &&
      (await p.expense.findUnique({where:{id:firstExpense.id}})).amount===2600);
    const pair=await call("labour-logs/evidence","GET",a,null,null,"?site_id=sa&date="+today.toISOString().slice(0,10));
    check("review missing GPS",pair.data.items.length===2 && pair.data.items.some(item=>item.result==="LOCATION_UNAVAILABLE"&&item.review));
    const ev=await p.labourEvidence.findFirstOrThrow();
    check("attachment protected",(await get("attachments/[id]",a,ev.attachment_id)).status>=400);
    check("foreign photo denied",(await get("labour-logs/evidence/[id]",b,ev.id)).status===404);
    check("authorized private preview",(await get("labour-logs/evidence/[id]",a,ev.id)).photo.byteLength>100);
    await p.labourEvidence.update({where:{id:ev.id},data:{expires_at:date}});
    check("retention enforced",(await get("labour-logs/evidence/[id]",a,ev.id)).status===404);
    const lead=await post("crm/leads",a,{name:"Isolated lead",phone:"9876543210",project_id:"pa"});
    check("enterprise builder lead creation",lead.status===201);
    check("lead list isolated",!(JSON.stringify((await get("crm/leads",b)).data)||"").includes(lead.data.id));
    check("lead details scoped to workspace",(await get("crm/leads/[id]",b,lead.data.id)).status>=400);
    check("HRM mark half-day",(await post("crm/hrm/attendance",a,{employee_id:linked.id,date:"2026-01-15",status:"HALF_DAY"})).status===200);
    check("HRM duplicate rejected",(await post("crm/hrm/attendance",a,{employee_id:linked.id,date:"2026-01-15",status:"PRESENT"})).status===400);
    const manualEntry=await p.hrmAttendance.findFirstOrThrow({where:{employee_id:linked.id,date:new Date("2026-01-15")}});
    check("HRM attendance edit",(await call("crm/hrm/attendance/[id]","PATCH",a,{status:"PRESENT"},manualEntry.id)).status===200);
    check("HRM single daily record",await p.hrmAttendance.count({where:{employee_id:linked.id,date:new Date("2026-01-15")}})===1);
    check("builder project budget",(await post("budgets",a,{project_id:"pa",category:"EQUIPMENT",allocated:2000})).status===201);
    await p.material.create({data:{id:"material-a",name:"Cement",unit:"bag",company_id:"a"}});
    check("inventory create",(await post("inventory",a,{site_id:"sa",material_id:"material-a",quantity:12})).status===201);
    check("foreign inventory excluded",!JSON.stringify((await get("inventory",b)).data).includes("material-a"));
    check("assigned supervisor DPR",(await post("dpr",staff,{project_id:"pa",site_id:"sa",summary:"Synthetic daily report"})).status===201);
    check("foreign DPR excluded",!JSON.stringify((await get("dpr",b)).data).includes("Synthetic daily report"));
    const change = await p.rolePermission.deleteMany({where:{role:"SITE_SUPERVISOR",permission:{module:"attendance",action:"create"}}});
    check("permission revocation effective immediately", change.count === 1 && (await post("labour-logs",staff,labour)).status === 403);
    const two = await login("super");
    const results = await Promise.all([auth.refreshUserTokens(two.refreshToken),auth.refreshUserTokens(two.refreshToken)]);
    check("concurrent rotation has one winner", results.filter(Boolean).length === 1);
    const rotated = await auth.refreshUserTokens(staff.refreshToken);
    check("refresh rotated", !!rotated && !await auth.refreshUserTokens(staff.refreshToken));
    await post("auth/logout", rotated, {});
    check("logout invalidates both tokens", !await auth.refreshUserTokens(rotated.refreshToken) && (await get("projects",staff)).status === 401);
    const old = await login("super");
    await p.companyMembership.updateMany({where:{user_id:"super"},data:{roles:["ACCOUNTANT"]}});
    check("stale role rejected", (await get("projects",old)).status === 401 && !await auth.refreshUserTokens(old.refreshToken));
    await p.companyMembership.create({data:{user_id:"super",company_id:"b",roles:["TELECALLER"]}});
    const fresh = await login("super");
    const switched = await post("auth/switch-workspace",fresh,{company_id:"b",role:"TELECALLER"});
    check("verified workspace switch", switched.data.user.role === "TELECALLER" && switched.data.user.company_id === "b");
    check("old workspace token rejected", (await get("projects",fresh)).status === 401);
    check("CRM-only member denied ERP", (await get("payroll",switched.data)).status === 403);
    await p.companyMembership.updateMany({where:{user_id:"super",company_id:"b"},data:{status:"INACTIVE"}});
    check("inactive membership rejected", (await get("permissions/my",switched.data)).status === 401 && !await auth.refreshUserTokens(fresh.refreshToken));
    await p.user.update({where:{id:"b"},data:{is_active:false}});
    check("inactive user rejected", (await get("projects",b)).status === 401 && !await auth.refreshUserTokens(b.refreshToken));
    const removed = await login("manager");
    await p.activityLog.deleteMany({where:{user_id:"manager"}});
    await p.user.delete({where:{id:"manager"}});
    check("deleted user rejected", (await get("projects",removed)).status === 401);
    const email = "a@example.invalid", code = String(require("node:crypto").randomInt(100000,1000000));
    await p.otpVerification.create({data:{email,otp:otp.otpHash(email,"login",code),expires_at:new Date(Date.now()+60000)}});
    check("OTP purpose, single use", !await otp.consumeOtp(email,"signup",code) && await otp.consumeOtp(email,"login",code) && !await otp.consumeOtp(email,"login",code));
    check("persistent limit", await otp.allowAttempt("cooldown",email,1) && !await otp.allowAttempt("cooldown",email,1));
    check("admin without secrets disabled", (await post("admin-panel/login",null,{username:"fixture",password})).status === 401);
    const { configureCloudinary } = require("@/lib/cloudinary");
    assert.throws(configureCloudinary);
    check("storage without secrets disabled", true);
    const { secret } = require("@/lib/jwt");
    assert.throws(() => secret("ADMIN_JWT_SECRET"));
    check("unconfigured signing key rejected", true);
    const mail = require("@/modules/auth/mailer.service").mailerService;
    let delivered;
    mail.sendOtpEmail = async (_, value) => { delivered = value; return true; };
    const address = "new-signup@example.invalid";
    check("OTP send", (await post("auth/send-otp",null,{email:address,type:"signup"})).status === 200);
    const stored = await p.otpVerification.findUnique({where:{email:address}});
    check("OTP hash at rest", stored.otp !== delivered && stored.otp.length === 64);
    check("OTP cooldown", (await post("auth/send-otp",null,{email:address,type:"signup"})).status === 429);
    const signed = await post("auth/signup",null,{email:address,password,otp:delivered});
    check("signup without workspace", signed.status === 200 && (await get("projects",signed.data)).status === 403);
    check("no membership self provisioning", (await post("companies/create",signed.data,{name:"Company"})).status === 403);
    check("profile available", (await get("permissions/my",signed.data)).status === 200);
    const first = await post("auth/login",null,{identifier:email,password});
    check("login and refresh API", first.status === 200 && (await post("auth/refresh",null,{refreshToken:first.data.refreshToken})).status === 200);
    check("reject replay API", (await post("auth/refresh",null,{refreshToken:first.data.refreshToken})).status === 401);
    const trialAccount=signed;
    const pendingTrial=await post("subscription/request-trial",trialAccount.data,{});
    check("pending trial locks workspace",pendingTrial.status===200 && (await get("projects",pendingTrial.data)).status===402);
    process.env.ADMIN_PANEL_USERNAME="operator";
    process.env.ADMIN_PANEL_PASSWORD=randomBytes(32).toString("hex");
    const operator=await post("admin-panel/login",null,{username:"operator",password:process.env.ADMIN_PANEL_PASSWORD});
    const root={accessToken:operator.data.token};
    check("approve pending from existing panel",(await post("admin-panel/approve-trial",root,{user_id:pendingTrial.data.user.id,reason:"Approve isolated trial"})).status===200);
    check("approval activates original workspace",(await get("projects",pendingTrial.data)).status===200);
    await p.subscription.updateMany({where:{company_id:pendingTrial.data.user.company_id},data:{expires_at:date}});
    check("earlier trial cutoff enforced",(await get("projects",pendingTrial.data)).status===402);
    check("no repeat trial",(await post("subscription/request-trial",pendingTrial.data,{})).status===400);
    check("expired trial locks new routes",(await get("field",pendingTrial.data)).status===402 &&
      (await get("labour-logs/evidence/[id]",pendingTrial.data,ev.id)).status===402);
    const orgId=pendingTrial.data.user.company_id;
    const adminRoute="admin-panel/companies/[id]";
    const control=(body,who=root,id=orgId)=>call(adminRoute,"POST",who,body,id);
    const panel=()=>call("admin-panel/companies","GET",root,null,null,"?q="+encodeURIComponent(address));
    const selected=async()=>(await panel()).data.items[0];
    const planChange=async (action,opts={})=>{
      const c=await selected();
      return {action,request_id:uid(),subscription_id:c.subscription_id,version:c.version,reason:"Isolated test",...opts};
    };
    check("super admin search and status",(await selected()).id===orgId&&(await selected()).status==="TRIAL_EXPIRED");
    const again=await planChange("REACTIVATE",{days:15});
    await account("ordinary","a","ADMIN");
    for(const session of [null,a,b,staff,await login("ordinary")]){
      check("deny company list",(await get("admin-panel/companies",session)).status===401);
      check("deny trial edit",(await control(again,session)).status===401);
    }
    check("admin edit requires reason",(await control({...again,reason:""})).status===400);
    check("protect paid",(await control(again,root,"a")).status===400);
    check("reactivate expired",(await control(again)).status===200 && (await get("projects",pendingTrial.data)).status===200);
    const activeEnd=+new Date((await selected()).expiry);
    check("admin retry idempotent",(await control(again)).status===200 && +new Date((await selected()).expiry)===activeEnd);
    let end=activeEnd;
    for(const days of [7,15,30]){
      const extend=await planChange("EXTEND",{days});
      end+=days*86400000;
      check("extend "+days,(await control(extend)).status===200&&+new Date((await selected()).expiry)===end);
      check("stale form rejected",(await control({...extend,request_id:uid()})).status===400);
    }
    const target=new Date(Date.now()+90*86400000).toISOString().slice(0,10);
    check("custom expiry IST",(await control(await planChange("SET_EXPIRY",{date:target}))).status===200&&
      (await selected()).expiry===target+"T18:29:59.999Z");
    check("manual termination locks old token",(await control(await planChange("TERMINATE"))).status===200&&
      (await get("projects",pendingTrial.data)).status===402);
    const history=await get(adminRoute,root,orgId);
    check("complete trial history",history.data.items.length===7&&history.data.items.every(i=>i.reason&&i.actor==="operator"&&i.previous_expiry&&i.new_expiry));
    await p.user.update({where:{id:"a"},data:{platform_controlled:true}});
    const manage=action=>({action,reason:"Account control",request_id:uid(),user_id:"a"});
    check("company admin cannot disable",(await control(manage("DISABLE_ACCOUNT"),a,"a")).status===401);
    check("managed account disabled",(await control(manage("DISABLE_ACCOUNT"),root,"a")).status===200&&
      (await get("projects",a)).status===401);
    check("managed account restored",(await control(manage("ENABLE_ACCOUNT"),root,"a")).status===200&&
      (await get("projects",a)).status===401);
    await p.user.update({where:{id:"a"},data:{platform_controlled:false}});
    Object.assign(a,await login("a"));
    const pm = await post("auth/switch-workspace",invitee,{company_id:"b",role:"PROJECT_MANAGER"});
    check("verified project manager workspace", pm.status === 200);
    const memberChange = await p.companyMembership.updateMany({where:{company_id:"a",user_id:"a"},data:{roles:["BUILDER","ACCOUNTANT"]}});
    const switchedRole = await call("users/me/role","PATCH",a,{role:"ACCOUNTANT"});
    check("legitimate role switch", memberChange.count === 1 && switchedRole.status === 200 &&
      (await get("payroll",switchedRole.data)).status === 200 && (await get("projects",a)).status === 401);
    const refreshedRole = await auth.refreshUserTokens(a.refreshToken);
    check("refresh respects switched role", refreshedRole.user.role === "ACCOUNTANT");
    console.log(tests, "checks passed");
  } finally {
    await p.$disconnect();
    if (global.pool && !global.pool.ended) await global.pool.end();
    await server.stop();
    await db.close();
  }
}
run().catch(err => {
  console.error(err.name, err.code || "", err.name === "AssertionError" ? err.message : "",
    err.stack?.split("\n").filter(l => l.includes("    at ")).slice(0,6).join("\n"));
  process.exitCode = 1;
});
