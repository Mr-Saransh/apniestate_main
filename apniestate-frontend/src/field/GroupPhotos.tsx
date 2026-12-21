import {useEffect,useState} from "react";
import {useAuth} from "@/context/AuthContext";
import {apiClient} from "@/api/client";
import {submitField} from "./offline";
import {locate,type Reading} from "./location";

type Evidence={id:string;kind:string;review:boolean;result:string;captured_at:string;received_at:string;expires_at:string;
  reason?:string;accuracy:number|null;distance_m:number|null;latitude:number|null;longitude:number|null};
type List={days:number;items:Evidence[]};
type Draft={photo:File;kind:string;reading:Reading;submission_id:string};
export const today=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
const button="inline-block rounded-lg border px-4 py-3 font-semibold text-blue-800 bg-blue-50 cursor-pointer disabled:opacity-50";
function Preview({photo}:{photo:Blob}){
  const [url,set]=useState("");
  useEffect(()=>{
    const src=URL.createObjectURL(photo);set(src);
    return ()=>URL.revokeObjectURL(src);
  },[photo]);
  return url?<img src={url} className="max-w-full max-h-96 rounded-lg" alt="Labour group"/>:null;
}

export default function GroupPhotos({site,date,entries,busy,setBusy,offline=false}:{offline?:boolean;site:string;date:string;entries:unknown[];busy:boolean;setBusy:(b:boolean)=>void}){
  const {user}=useAuth();
  const [list,show]=useState<List>();
  const [draft,set]=useState<Draft>();
  const [preview,view]=useState<{id:string;photo:Blob}>();
  const [message,say]=useState("");
  const [reload,refresh]=useState(0);
  const eligible=["ADMIN","BUILDER","SITE_SUPERVISOR"].includes(user?.role||"");
  useEffect(()=>{
    if(!eligible)return;
    if(offline){show({items:[],days:0});return;}
    let valid=true;
    apiClient.get<List>("/labour-logs/evidence?site_id="+encodeURIComponent(site)+"&date="+date,{noCache:true})
      .then(({data})=>{if(valid)show(data);}).catch(()=>{if(valid)say("Could not load photographs.");});
    return ()=>{valid=false;};
  },[site,date,reload,eligible]);
  if(!eligible)return null;
  async function run(fn:()=>Promise<void>){
    setBusy(true);say("Please wait...");
    try{await fn();}catch(e){say(e instanceof Error?e.message:"Please try again.");}finally{setBusy(false);}
  }
  function prepare(file:File,kind:string){
    void run(async()=>{
      if(!file.type.startsWith("image/")||file.size>25000000) throw Error("Select an image up to 25 MB.");
      const [reading,{default:compress}]=await Promise.all([locate(),import("browser-image-compression")]);
      const photo=await compress(file,{fileType:"image/jpeg",maxSizeMB:.38,maxWidthOrHeight:1920,
        useWebWorker:false,initialQuality:.84,preserveExif:false});
      if(photo.size>1200000) throw Error("Try another photograph.");
      set({photo,kind,reading,submission_id:crypto.randomUUID()});say("");
    });
  }
  function send(item:Draft){
    void run(async()=>{
      const {photo,...evidence}=item;
      const result=await submitField(user!,{endpoint:"/labour-logs",payload:{site_id:site,date,entries,evidence},photo});
      say(result==="Saved"?"Register and photograph saved.":result);
      set(undefined);
      if(result==="Saved")refresh(n=>n+1);
    });
  }
  return <section className="border rounded-xl p-4 bg-white space-y-3 text-sm">
    <h3 className="font-semibold">Group photographs</h3>
    <p>Taking a photo requests one location reading from this device. The photo supports the group count and cannot verify each worker. Tell the group before capture.
      {list&&list.days>0&&" Photo access lasts "+list.days+" days from receipt."}</p>
    {list?.items.map(item=><article key={item.id} className="space-y-1 border-t pt-2 break-words">
      <strong>{item.kind} / </strong><span className={item.review?"text-amber-800":"text-slate-700"}>{item.result.replace(/_/g," ")} {item.reason}</span>
      <p>Captured {new Date(item.captured_at).toLocaleString()} / Received {new Date(item.received_at).toLocaleString()}</p>
      {item.latitude!=null&&<p>{item.latitude.toFixed(5)}, {item.longitude?.toFixed(5)} (+/- {Math.round(item.accuracy||0)} m)
        {item.distance_m!=null&&" / "+Math.round(item.distance_m)+" m from site"}</p>}
      {+new Date(item.expires_at)<=Date.now()?"Photo expired":preview?.id===item.id?
        <><button className={button} onClick={()=>view(undefined)}>Close photo</button><Preview photo={preview.photo}/></>:
        <button className={button} disabled={busy} onClick={()=>run(async()=>{
          const photo=await apiClient.privateImage("/labour-logs/evidence/"+item.id);view({id:item.id,photo});say("");
        })}>View photo</button>}
    </article>)}
    {list&&user?.role==="SITE_SUPERVISOR"&&date===today()&&!draft&&<div className="flex flex-wrap gap-2">
      {["MORNING","EVENING"].filter(k=>!list.items.some(e=>e.kind===k)).map(kind=>
        <label key={kind} className={button}>Take {kind.toLowerCase()} photo
          <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={busy}
            onChange={e=>{const file=e.target.files?.[0];if(file)prepare(file,kind);e.target.value="";}}/>
        </label>)}
    </div>}
    {draft&&<>
      <Preview photo={draft.photo}/>
      <p>{draft.reading.position?"GPS accuracy +/- "+Math.round(draft.reading.position.accuracy)+" m":draft.reading.reason+" / Flagged for review"}</p>
      <button className={button} disabled={busy} onClick={()=>send(draft)}>Save {draft.kind.toLowerCase()} attendance and photo</button>
      <button className="p-3" disabled={busy} onClick={()=>set(undefined)}>Discard</button>
    </>}
    <p role="status">{message||(!list?"Loading photographs...":"")}</p>
  </section>;
}
