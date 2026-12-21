import cloudinary,{configureCloudinary} from "@/lib/cloudinary";
import {S3StorageProvider} from "./s3.provider";
import {randomUUID} from "node:crypto";

export function retentionDays(){
  const days=Number(process.env.LABOUR_PHOTO_RETENTION_DAYS);
  return Number.isSafeInteger(days)&&days>=1&&days<=3650?days:90;
}

// Only internal locators are persisted. Delivery always goes through our API.
export const privatePhotos={
  async put(bytes:Buffer){
    const key="workforce/"+randomUUID();
    if(process.env.STORAGE_PROVIDER==="s3"){
      await new S3StorageProvider().upload(bytes,key,"image/jpeg");
      return "s3:"+key;
    }
    configureCloudinary();
    await new Promise<void>((resolve,reject)=>{
      cloudinary.uploader.upload_stream({resource_type:"image",type:"authenticated",public_id:key,
        overwrite:false,format:"jpg",timeout:20000},(error,asset)=>{
          if(error||asset?.public_id!==key||asset.type!=="authenticated") reject(Error("Private upload failed"));
          else resolve();
        }).end(bytes);
    });
    return "cloud:"+key;
  },
  async read(locator:string){
    const {s3,key}=parse(locator);
    if(s3) return new S3StorageProvider().read(key);
    configureCloudinary();
    const url=cloudinary.utils.private_download_url(key,"jpg",{type:"authenticated",expires_at:Math.floor(Date.now()/1000)+60});
    const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(15000)});
    if(!res.ok||!res.headers.get("content-type")?.startsWith("image/jpeg")) throw Error("Photo unavailable");
    return new Uint8Array(await res.arrayBuffer());
  },
  async remove(locator:string){
    const {s3,key}=parse(locator);
    if(s3) return new S3StorageProvider().delete(key);
    configureCloudinary();
    const res=await cloudinary.uploader.destroy(key,{resource_type:"image",type:"authenticated",invalidate:true});
    if(!["ok","not found"].includes(res.result)) throw Error("Storage delete failed");
  }
};
function parse(value:string){
  if(!/^(s3|cloud):workforce\/[0-9a-f-]{36}$/.test(value)) throw Error("Invalid photo reference");
  const [provider,key]=value.split(":");
  return {s3:provider==="s3",key};
}
