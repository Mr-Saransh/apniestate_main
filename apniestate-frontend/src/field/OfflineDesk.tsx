import {useEffect,useState} from "react";
import {useAuth} from "@/context/AuthContext";
import {available,changed,queued,discard,submitField,sync} from "./offline";
import {locate} from "./location";
import GroupPhotos,{today} from "./GroupPhotos";

export function SyncStatus(){
  const {user}=useAuth();
  const [jobs,set]=useState<string[]>([]);
  const [error,say]=useState("");
  async function retry(){
    if(!user)return;
    say("");
    try{await sync(user);}catch(e){say(e instanceof Error?e.message:"Sync failed");}
  }
  useEffect(()=>{
    if(!user||user.role!=="SITE_SUPERVISOR")return;
    const update=()=>queued(user).then(set).catch(()=>{});
    const online=()=>void retry();
    void update();online();
    window.addEventListener(changed,update);
    window.addEventListener("online",online);
    return ()=>{window.removeEventListener(changed,update);window.removeEventListener("online",online);};
  },[user?.id,user?.role,user?.company_id]);
  if(!jobs.length||!user||user.role!=="SITE_SUPERVISOR")return null;
  return <aside className="fixed bottom-2 inset-x-3 z-[1000] mx-auto max-w-lg rounded-xl p-3 bg-slate-900 text-white text-sm shadow-lg">
    {jobs.length} pending. Signing out clears this device. {error}
    <button className="p-2 underline" onClick={retry}>Sync now</button>
    <button className="p-2 underline" onClick={()=>{
      if(confirm("Discard the oldest unsent item from "+new Date(Number(jobs[0].split("job/")[1].split("-")[0])).toLocaleString()+"?"))
        void discard(user,jobs[0]);
    }}>Discard oldest</button>
  </aside>;
}

export function OfflineDesk({onOpenFullApp}:{onOpenFullApp?:()=>void}={}){
  const {user,logout}=useAuth();
  const [setup,set]=useState<Awaited<ReturnType<typeof available>>>();
  const [site,choose]=useState("");
  const [busy,wait]=useState(false);
  const [message,say]=useState("");
  const [counts,edit]=useState<Record<string,number>>({});
  useEffect(()=>{
    let timer:number;
    let valid=true;
    if(user)available(user).then(data=>{
      if(!valid)return;
      set(data);choose(data.sites[0]?.id||"");
      timer=window.setTimeout(()=>set(undefined),Math.max(1,data.until-Date.now()));
    }).catch(()=>say("Reconnect to verify access or prepare a site."));
    return ()=>{valid=false;clearTimeout(timer);};
  },[user?.id,user?.company_id]);
  async function mark(action:string){
    wait(true);
    try{
      say(await submitField(user!,{endpoint:"/field",payload:{site_id:site,action,reading:await locate(),submission_id:crypto.randomUUID()}}));
    }catch(e){say(e instanceof Error?e.message:"Could not save.");}finally{wait(false);}
  }
  const entries=setup?.trades.map(t=>({category_id:t.id,present_count:counts[t.id+"p"]||0,
    half_day_count:counts[t.id+"h"]||0,ot_hours:counts[t.id+"o"]||0}))||[];
  return <main className="mx-auto max-w-lg p-4 space-y-4 text-slate-800 bg-white min-h-screen pb-40">
    <h1 className="text-xl font-bold">Apni Estate / Offline</h1>
    <p>Reconnect for workspace records, requests and verification. Pending items stay on this device until synced or signed out.</p>
    <div className="flex flex-wrap gap-3 items-center">
      <button className="underline p-2" onClick={()=>location.reload()}>Reconnect</button>
      {onOpenFullApp&&<button className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-sm font-medium" onClick={onOpenFullApp}>Open Full App</button>}
      <button className="underline p-2" onClick={()=>void logout()}>Sign out</button>
    </div>
    <p role="status">{message}</p>
    {setup&&!site&&<p>Open Site Workforce or the labour register online to prepare your sites.</p>}
    {setup&&site&&<>
      <select className="border w-full p-3 rounded-lg" value={site} onChange={e=>{choose(e.target.value);edit({});}}>
        {setup.sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <p>Each attendance action requests your location once. Delayed entries may need review.</p>
      <div className="flex flex-wrap gap-2">
        {["CHECK_IN","CHECK_OUT"].map(action=><button key={action} className="p-3 rounded-lg text-white bg-blue-700" disabled={busy}
          onClick={()=>mark(action)}>{action==="CHECK_IN"?"Check in":"Check out"}</button>)}
      </div>
      {entries.length>0&&<>
        <p>Enter the full daily register. Evening counts replace the morning totals.</p>
        {setup.trades.map(t=><fieldset key={t.id} className="grid grid-cols-3 gap-2 text-sm">
          <legend className="font-bold">{t.name}</legend>
          {["Present","Half day","OT hours"].map((label,i)=>{
            const id=t.id+"pho"[i];
            return <label key={id}>{label}<input type="number" min={0} step={i===2?.5:1} value={counts[id]??""}
              className="border p-2 w-full rounded-lg" onChange={e=>edit({...counts,[id]:+e.target.value})}/></label>;
          })}
        </fieldset>)}
        <GroupPhotos key={site} site={site} date={today()} entries={entries} offline busy={busy} setBusy={wait}/>
      </>}
      <SyncStatus/>
    </>}
  </main>;
}
