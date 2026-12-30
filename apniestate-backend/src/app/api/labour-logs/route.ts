import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withAuth } from '@/middleware/auth.middleware';
import { isOrgFinanceRole } from '@/modules/finance/expense-auth';

export const GET = withAuth(async (request: any, user) => {
  try {
    const canSeeFinance = isOrgFinanceRole(user.role);
    const { searchParams } = new URL(request.url);
    const site_id = searchParams.get('site_id');
    const project_id = searchParams.get('project_id');
    const date = searchParams.get('date');
    const start_date = searchParams.get('start_date');
    const end_date = searchParams.get('end_date');

    const where: any = {};
    if (site_id) where.site_id = site_id;
    if (project_id) {
        const sites = await prisma.site.findMany({ where: { project_id }});
        where.site_id = { in: sites.map((s: any) => s.id) };
    }
    
    if (date) {
        where.date = new Date(date);
    } else if (start_date && end_date) {
        where.date = {
            gte: new Date(start_date),
            lte: new Date(end_date)
        };
    }

    const logs = await prisma.labourLog.findMany({
      where,
      include: {
        category: true
      },
      orderBy: { date: 'desc' }
    });

    const data = canSeeFinance
      ? logs
      : logs.map((l) => ({
          ...l,
          regular_cost: null,
          half_day_cost: null,
          ot_cost: null,
          total_cost: null,
          category: l.category
            ? {
                ...l.category,
                daily_wage: null,
                half_day_multiplier: null,
                ot_multiplier: null,
              }
            : null,
        }));

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Fetch logs error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to fetch logs' }, { status: 500 });
  }
});

import {z} from "zod";
import {randomUUID} from "node:crypto";
import sharp from "sharp";
import {badRequest,conflict,forbidden,ok,serverError} from "@/lib/response";
import {capture,verifyLocation,workDay} from "@/lib/location";
import {privatePhotos,retentionDays} from "@/storage/evidence";
import {syncProjectFinancialSnapshots} from "@/modules/budgets/budgets.service";

const count=z.number().int().min(0).max(100000);
const payload=z.object({
  site_id:z.string().min(1),date:z.string().date().or(z.string().datetime()),
  entries:z.array(z.object({category_id:z.string().min(1),present_count:count.default(0),
    half_day_count:count.default(0),ot_hours:z.number().min(0).max(100000).default(0)})).max(500),
  evidence:z.object({kind:z.enum(["MORNING","EVENING"]),submission_id:z.string().uuid(),reading:capture}).optional()
});

export const POST=withAuth(async(req,user)=>{
  const company_id=user.company_id!;
  if(Number(req.headers.get("content-length"))>1600000) return badRequest("Upload too large");
  const multipart=req.headers.get("content-type")?.startsWith("multipart/form-data");
  let input, photo;
  try{
    if(multipart){
      const form=await req.formData();
      input=JSON.parse(String(form.get("payload")));
      photo=form.get("photo");
    }else input=await req.json();
  }catch{return badRequest("Invalid submission");}
  const parsed=payload.safeParse(input);
  if(!parsed.success||!!multipart!==!!parsed.data.evidence) return badRequest("Check attendance and photograph details.");
  const {site_id,entries,evidence}=parsed.data;
  const date=new Date(parsed.data.date.slice(0,10));
  const site=await prisma.site.findFirst({where:{id:site_id}});
  if(!site) return forbidden();
  const ids=entries.map(e=>e.category_id);
  const categories=await prisma.labourCategory.findMany({where:{id:{in:ids},company_id}});
  if(categories.length!==ids.length) return forbidden();
  const daily={site_id,date};
  const scope={company_id,...daily};
  const present=entries.filter(e=>e.present_count||e.half_day_count||e.ot_hours);
  const verified=evidence&&verifyLocation(site,evidence.reading);
  let stored:string|undefined;
  let size=0;
  if(evidence&&verified){
    if(user.role!=="SITE_SUPERVISOR") return forbidden();
    const prior=await prisma.labourEvidence.findFirst({where:{...scope,kind:evidence.kind}});
    if(prior) return prior.supervisor_id===user.sub&&prior.submission_id===evidence.submission_id?
      ok({saved:true}):conflict("This photograph is already recorded.");
    if(!present.length||+date!==+workDay(verified.captured_at)||+date>+workDay()||+date<+workDay()-86400000)
      return badRequest("Use the capture day's register with at least one entry.");
    if(!photo||typeof photo==="string"||photo.type!=="image/jpeg"||photo.size>1200000||photo.size<100)
      return badRequest("Select a JPEG up to 1.2 MB.");
    let bytes;
    try{
      const source=Buffer.from(await photo.arrayBuffer());
      if(source.readUIntBE(0,3)!==0xffd8ff) return badRequest("Invalid JPEG");
      bytes=await sharp(source,{limitInputPixels:12000000,failOn:"warning"}).rotate()
        .resize(1920,1920,{fit:"inside",withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
      size=bytes.length;
    }catch{return badRequest("Invalid JPEG");}
    try{stored=await privatePhotos.put(bytes);}catch{return serverError("Private upload failed");}
  }
  try{
    await prisma.$transaction(async tx=>{
      const reference_id="LABOUR_LOG_"+site_id+"_"+date.toISOString().slice(0,10);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reference_id}))`;
      if(evidence&&verified&&stored){
        const id=randomUUID();
        const attachment=await tx.attachment.create({data:{entity_type:"LABOUR_EVIDENCE",entity_id:id,
          file_name:evidence.kind+".jpg",mime_type:"image/jpeg",file_size:size,company_id,secure_url:stored,uploaded_by:user.sub}});
        await tx.labourEvidence.create({data:{id,...scope,...verified,project_id:site.project_id,
          kind:evidence.kind,supervisor_id:user.sub,submission_id:evidence.submission_id,attachment_id:attachment.id,
          expires_at:new Date(Date.now()+retentionDays()*86400000)}});
      }
      const old=await tx.labourLog.findMany({where:daily});
      const keep:string[]=[];
      let amount=0;
      for(const e of present){
        const cat=categories.find(c=>c.id===e.category_id)!;
        const wage=Math.max(0,cat.daily_wage||0);
        const regular_cost=e.present_count*wage;
        const half_day_cost=e.half_day_count*wage*(cat.half_day_multiplier||0.5);
        const ot_cost=e.ot_hours*wage/8*(cat.ot_multiplier||1.5);
        const total_cost=regular_cost+half_day_cost+ot_cost;
        amount+=total_cost;
        const data={...daily,...e,regular_cost,half_day_cost,ot_cost,total_cost,marked_by:user.sub};
        const prior=old.find(l=>l.category_id===e.category_id);
        if(prior){keep.push(prior.id);await tx.labourLog.update({where:{id:prior.id},data});}
        else await tx.labourLog.create({data});
      }
      const removed=old.filter(l=>!keep.includes(l.id)).map(l=>l.id);
      if(removed.length) await tx.labourLog.deleteMany({where:{id:{in:removed}}});
      const expenses=await tx.expense.findMany({where:{reference_id,site_id}});
      if(expenses.length>1) throw Error("Duplicate expense requires review");
      const data={...scope,reference_id,amount,category:"Labour",project_id:site.project_id,user_id:user.sub,
        status:"APPROVED" as const,description:"Automated deduction for daily labour attendance on "+date.toISOString().slice(0,10)};
      if(expenses.length){
        if(amount>0) await tx.expense.update({where:{id:expenses[0].id},data});
        else await tx.expense.delete({where:{id:expenses[0].id}});
      }else if(amount>0) await tx.expense.create({data});
    },{timeout:20000});
    await syncProjectFinancialSnapshots(site.project_id);
    return ok({success:true,result:verified?.result});
  }catch(error){
    if(stored){
      const orphan=stored;
      const persisted=await prisma.attachment.count({where:{secure_url:orphan}}).catch(()=>null);
      if(persisted===0) await privatePhotos.remove(orphan).catch(()=>console.warn("Unreferenced private upload needs cleanup"));
    }
    if((error as {code?:string}).code==="P2002") return conflict("Photograph already submitted");
    return serverError();
  }
});
