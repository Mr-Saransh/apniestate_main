// Operator-initiated bounded batch. No scheduling or public route.
const path=require("node:path");
const Module=require("node:module");
const resolve=Module._resolveFilename;
Module._resolveFilename=function(name,...rest){
  return resolve.call(this,name.startsWith("@/")?path.resolve("src",name.slice(2)):name,...rest);
};
require("ts-node").register({transpileOnly:true,compilerOptions:{module:"CommonJS",moduleResolution:"node"}});
const {prisma}=require("@/lib/prisma");
const {privatePhotos}=require("@/storage/evidence");
async function run(){
  const due=await prisma.labourEvidence.findMany({
    where:{expires_at:{lt:new Date()},purged_at:null},orderBy:{expires_at:"asc"},take:25
  });
  console.log("Expired photo batch",due.length);
  if(process.argv[2]!=="--purge-expired")return;
  for(const photo of due){
    const file=await prisma.attachment.findFirstOrThrow({where:{id:photo.attachment_id,entity_type:"LABOUR_EVIDENCE",
      entity_id:photo.id,company_id:photo.company_id}});
    await privatePhotos.remove(file.secure_url);
    await prisma.$transaction(async tx=>{
      await tx.attachment.update({where:{id:file.id},data:{deleted_at:new Date()}});
      await tx.labourEvidence.update({where:{id:photo.id},data:{purged_at:new Date(),latitude:null,longitude:null,
        accuracy:null,distance_m:null,reason:null}});
    });
  }
}
run().catch(()=>{console.error("Photo retention batch failed");process.exitCode=1;})
  .finally(async()=>{await prisma.$disconnect();if(global.pool&&!global.pool.ended)await global.pool.end();});
