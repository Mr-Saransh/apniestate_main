// One synthetic object only. Never accept a caller-supplied public ID for cleanup.
const path=require("node:path");
const Module=require("node:module");
const resolve=Module._resolveFilename;
Module._resolveFilename=function(name,...rest){
  return resolve.call(this,name.startsWith("@/")?path.resolve("src",name.slice(2)):name,...rest);
};
require("ts-node").register({transpileOnly:true,compilerOptions:{module:"CommonJS",moduleResolution:"node"}});
const cloudinary=require("@/lib/cloudinary").default;
const {privatePhotos}=require("@/storage/evidence");
const sharp=require("sharp");
let phase="local";
async function run(){
  if(process.env.STORAGE_PROVIDER==="s3")throw Error();
  const bytes=await sharp({create:{width:64,height:48,channels:3,background:"#194198"}}).jpeg().toBuffer();
  phase="upload";
  const locator=await privatePhotos.put(bytes);
  try{
    if(!locator.startsWith("cloud:workforce/")) throw Error();
    phase="unsigned";
    for(const type of ["authenticated","upload"]){
      const url=cloudinary.url(locator.slice(6),{type,secure:true,sign_url:false,format:"jpg"});
      const res=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
      console.log("Unsigned",type,res.status);
      if(![401,403,404].includes(res.status))throw Error();
    }
    phase="authenticated";
    const meta=await sharp(await privatePhotos.read(locator)).metadata();
    if(meta.width!==64||meta.height!==48||meta.format!=="jpeg")throw Error();
    console.log("PASS authenticated JPEG read");
  }finally{
    await privatePhotos.remove(locator);
    console.log("Removed synthetic object");
  }
}
run().catch(e=>{console.error("Verification failed during",phase,e.code||e.name||"provider error");process.exitCode=1;});
