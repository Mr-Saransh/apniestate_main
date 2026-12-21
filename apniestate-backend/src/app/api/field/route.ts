import {randomUUID} from "node:crypto";
import {z} from "zod";
import {prisma} from "@/lib/prisma";
import {withAuth} from "@/middleware/auth.middleware";
import {capture,verifyLocation,workDay} from "@/lib/location";
import {ok,badRequest,forbidden,conflict} from "@/lib/response";
import type {Site} from "@prisma/client";

function assigned(site:Site,company_id:string,id?:string){
  const role="SITE_SUPERVISOR" as const;
  return prisma.user.findMany({where:{id,is_active:true,
    memberships:{some:{company_id,status:"ACTIVE",roles:{has:role}}},
    OR:[{id:site.supervisor_id||""},{site_assignments:{some:{company_id,role,site_id:site.id}}},
      {project_assignments:{some:{company_id,role,project_id:site.project_id}}}]
  },select:{id:true,name:true},orderBy:{name:"asc"}});
}

export const GET=withAuth(async(req,user)=>{
  const site_id=req.nextUrl.searchParams.get("site_id");
  const company_id=user.company_id!;
  const site=site_id&&await prisma.site.findFirst({where:{id:site_id}});
  if(!site) return forbidden();
  const supervisors=await assigned(site,company_id,user.role==="SITE_SUPERVISOR"?user.sub:undefined);
  const ids=supervisors.map(s=>s.id);
  const where={company_id,site_id:site.id,supervisor_id:{in:ids}};
  const [events,requests,employees]=await Promise.all([
    prisma.fieldEvent.findMany({where}),
    prisma.fieldRequest.findMany({where}),
    prisma.hrmEmployee.findMany({where:{company_id,status:"ACTIVE",user_id:{in:ids}},
      select:{id:true,user_id:true}})
  ]);
  const attendance=await prisma.hrmAttendance.findMany({where:{company_id,date:workDay(),employee_id:{in:employees.map(e=>e.id)}},
    select:{employee_id:true,checked_in_at:true,checked_out_at:true,status:true}});
  return ok(supervisors.map(s=>{
    const employee=employees.find(e=>e.user_id===s.id);
    const request=requests.find(r=>r.supervisor_id===s.id);
    return {...s,linked:!!employee,attendance:attendance.find(a=>a.employee_id===employee?.id),
      last:events.find(e=>e.supervisor_id===s.id),
      request:request&&{request_id:request.request_id,expires_at:request.expires_at,
        status:request.status==="PENDING"&&request.expires_at<=new Date()?"EXPIRED":request.status}};
  }));
});

const base=z.object({site_id:z.string().min(1).max(100)});
const response=base.extend({submission_id:z.string().uuid(),request_id:z.string().uuid()});
const schema=z.union([
  base.extend({action:z.literal("REQUEST"),supervisor_id:z.string().min(1).max(100)}).strict(),
  response.extend({action:z.literal("DECLINE")}).strict(),
  response.extend({action:z.literal("SUBMIT"),reading:capture}).strict(),
  base.extend({action:z.enum(["CHECK_IN","CHECK_OUT"]),reading:capture,submission_id:z.string().uuid()}).strict()
]);

export const POST=withAuth(async(req,user)=>{
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success) return badRequest("Invalid workforce submission");
  const body=parsed.data;
  const self=user.role==="SITE_SUPERVISOR";
  if(self===(body.action==="REQUEST")) return forbidden();
  const company_id=user.company_id!;
  const supervisor_id=body.action==="REQUEST"?body.supervisor_id:user.sub;
  const site_id=body.site_id;
  const site=await prisma.site.findFirst({where:{id:site_id}});
  if(!site||!(await assigned(site,company_id,supervisor_id)).length) return forbidden();
  const scope={company_id,project_id:site.project_id,site_id,supervisor_id};
  const note={company_id,type:"FIELD",link:"/workforce?site="+encodeURIComponent(site_id),entity_id:site_id,entity_type:"Site"};
  return prisma.$transaction(async tx=>{
    const key=company_id+"/attendance/"+supervisor_id;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const now=new Date();
    let attendance_id:string|null=null;
    if(body.action==="REQUEST" || "request_id" in body){
      const prior=await tx.fieldRequest.findFirst({where:scope});
      if(body.action==="REQUEST"){
        if(prior?.status==="PENDING"&&prior.expires_at>now) return ok({status:"PENDING"});
        if(prior&&now.getTime()-prior.created_at.getTime()<300000) return conflict("Please wait five minutes between requests.");
        const data={...scope,requester_id:user.sub,request_id:randomUUID(),response_id:null,status:"PENDING",
          created_at:now,expires_at:new Date(+now+900000)};
        if(prior) await tx.fieldRequest.update({where:{id:prior.id},data});
        else await tx.fieldRequest.create({data});
        await tx.notification.create({data:{...note,user_id:supervisor_id,title:"Location requested",
          message:"Open Site Workforce to share your location once or decline for "+site.name+"."}});
        return ok({status:"PENDING"});
      }
      if(!prior||prior.request_id!==body.request_id) return forbidden();
      if(prior.response_id===body.submission_id) return ok({status:prior.status});
      if(prior.status!=="PENDING"||prior.expires_at<=now) return conflict("Request closed or expired.");
      const status=body.action==="DECLINE"?"DECLINED":verifyLocation(site,body.reading,now).result==="ON_SITE"?"SUBMITTED":"VERIFICATION_REQUIRED";
      await tx.fieldRequest.update({where:{id:prior.id},data:{response_id:body.submission_id,status}});
      await tx.notification.create({data:{...note,user_id:prior.requester_id,title:"Location request updated",
        message:site.name+" / "+status.replaceAll("_"," ")}});
      if(body.action==="DECLINE") return ok({status});
    }
    const verified=verifyLocation(site,body.reading,now);
    if(body.action!=="SUBMIT"){
      const employee=await tx.hrmEmployee.findFirst({where:{company_id,user_id:supervisor_id,status:"ACTIVE"}});
      if(!employee) return conflict("Ask HR to link your employee profile.");
      const date=workDay(verified.captured_at);
      if(+date>+workDay(now)||+date<+workDay(now)-86400000) return badRequest("Check the capture date. Contact HR for older entries.");
      const daily={employee_id:employee.id,company_id,date};
      const prior=await tx.hrmAttendance.findFirst({where:daily});
      const time=verified.captured_at;
      if(body.action==="CHECK_IN"){
        if(prior?.check_in_key===body.submission_id) return ok({saved:true});
        if(prior?.checked_in_at) return conflict("Already checked in.");
        const data={checked_in_at:time,check_in_key:body.submission_id};
        attendance_id=prior?(await tx.hrmAttendance.update({where:{id:prior.id},data})).id:
          (await tx.hrmAttendance.create({data:{...daily,...data,status:site.location_verification&&verified.review?"REVIEW":"PRESENT"}})).id;
      }else{
        if(prior?.check_out_key===body.submission_id) return ok({saved:true});
        if(!prior?.checked_in_at||prior.checked_out_at||time<prior.checked_in_at) return conflict("A valid open check-in is required.");
        attendance_id=prior.id;
        await tx.hrmAttendance.update({where:{id:prior.id},data:{checked_out_at:time,check_out_key:body.submission_id}});
      }
    }else{
      const record=await tx.hrmAttendance.findFirst({where:{company_id,date:workDay(now),employee:{user_id:supervisor_id}}});
      attendance_id=record?.id||null;
    }
    const last=await tx.fieldEvent.findFirst({where:scope});
    const data={...scope,...verified,action:body.action,submission_id:body.submission_id,attendance_id};
    if(!last) await tx.fieldEvent.create({data});
    else if(last.captured_at<=verified.captured_at||last.captured_at>now)
      await tx.fieldEvent.update({where:{id:last.id},data});
    return ok({result:verified.result,review:verified.review});
  },{timeout:15000});
});
