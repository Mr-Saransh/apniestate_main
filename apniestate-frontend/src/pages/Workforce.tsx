import {lazy,Suspense,useEffect,useState} from "react";
import {Navigate,useSearchParams} from "react-router-dom";
import {apiClient} from "@/api/client";
import {useAuth} from "@/context/AuthContext";
import {useProject} from "@/context/ProjectContext";
import {remember,submitField} from "@/field/offline";
import {locate,type Site,type Point} from "@/field/location";
const SiteMap=lazy(()=>import("@/field/SiteMap"));
const button="min-h-11 rounded-lg bg-blue-700 text-white font-semibold px-4 py-2 disabled:opacity-50";
const input="block rounded-lg border bg-white px-3 py-2 w-full min-w-0";

export default function Workforce(){
  const {user}=useAuth();
  const {activeProjectId}=useProject();
  const [params,setParams]=useSearchParams();
  const [sites,setSites]=useState<Site[]>();
  const [error,fail]=useState("");
  const owner=["BUILDER","ADMIN"].includes(user?.role||"");
  useEffect(()=>{
    let current=true;
    apiClient.get<Site[]>("/sites",{noCache:true}).then(r=>{if(current){
      setSites(r.data||[]);
      if(user)remember(user,{sites:(r.data||[]).map(({id,name})=>({id,name}))});
    }})
      .catch(()=>fail("Could not load sites. Please reload."));
    return ()=>{current=false;};
  },[]);
  if(!owner&&user?.role!=="SITE_SUPERVISOR") return <Navigate to="/"/>;
  const site=sites?.find(s=>s.id===params.get("site"))||sites?.find(s=>s.project_id===activeProjectId)||sites?.[0];
  return <section className="mx-auto max-w-4xl space-y-4 p-3 text-sm text-slate-800">
    <h1 className="text-xl font-bold">Site Workforce</h1>
    {!site?error||(sites?"No assigned sites":"Loading sites..."):<>
      <label className="block">Project and site
        <select className={input} value={site.id} onChange={e=>setParams({site:e.target.value})}>
          {sites?.map(s=><option key={s.id} value={s.id}>{(s as Site & {project?:{name:string}}).project?.name} / {s.name}</option>)}
        </select>
      </label>
      <SitePanel key={site.id} site={site} owner={owner} save={updated=>setSites(list=>list?.map(s=>s.id===site.id?{...s,...updated}:s))}/>
    </>}
  </section>;
}

type Worker={
  id:string;name:string;linked:boolean;
  attendance?:{checked_in_at?:string;checked_out_at?:string;status:string};
  last?:{latitude:number|null;longitude:number|null;captured_at:string;result:string;distance_m:number|null;accuracy:number|null;reason?:string};
  request?:{request_id:string;status:string;expires_at:string};
};
function SitePanel({site,owner,save}:{site:Site;owner:boolean;save:(s:Site)=>void}){
  const {user}=useAuth();
  const [rows,show]=useState<Worker[]>();
  const [status,inform]=useState("");
  const [pending,wait]=useState(false);
  async function refresh(){
    try{show((await apiClient.get<Worker[]>("/field?site_id="+encodeURIComponent(site.id),{noCache:true})).data||[]);}
    catch{inform("Could not load the workforce. Please refresh.");}
  }
  useEffect(()=>{
    void refresh();
    const reload=()=>void refresh();
    window.addEventListener("field:synced",reload);
    return ()=>window.removeEventListener("field:synced",reload);
  },[site.id]);
  const markers=(rows||[]).flatMap(({last,name})=>last&&last.latitude!=null&&last.longitude!=null?[{
    latitude:last.latitude,longitude:last.longitude,label:name+" / "+new Date(last.captured_at).toLocaleString()+" / "+last.result
  }]:[]);
  async function submit(action:string,worker:Worker){
    wait(true);inform("Please wait...");
    try{
      const request=action==="REQUEST";
      const reading=request||action==="DECLINE"?undefined:await locate();
      const payload={site_id:site.id,action,reading,...(request?{supervisor_id:worker.id}:
        {submission_id:crypto.randomUUID(),request_id:["DECLINE","SUBMIT"].includes(action)?worker.request?.request_id:undefined})};
      const result=action.startsWith("CHECK_")?await submitField(user!,{endpoint:"/field",payload}):
        await apiClient.post("/field",payload).then(()=>"Saved");
      inform(result);if(result==="Saved")await refresh();
    }catch(e){inform(e instanceof Error?e.message:"Please try again.");}finally{wait(false);}
  }
  const [lat,setLat]=useState(String(site.latitude??""));
  const [lon,setLon]=useState(String(site.longitude??""));
  const [radius,setRadius]=useState(String(site.geofence_radius));
  const [enabled,toggle]=useState(site.location_verification);
  const [message,notice]=useState("");
  const [busy,setBusy]=useState(false);
  const select=(p:Point)=>{ setLat(p.latitude.toFixed(6));setLon(p.longitude.toFixed(6)); };
  const point=lat&&lon&&Math.abs(+lat)<=90&&Math.abs(+lon)<=180?{latitude:+lat,longitude:+lon}:undefined;
  async function run(fn:()=>Promise<void>){
    setBusy(true);notice("");
    try{await fn();}catch(e){notice(e instanceof Error?e.message:"Please try again.");}finally{setBusy(false);}
  }
  return <div className="space-y-4 rounded-xl bg-white border p-4">
    <h2 className="font-semibold">{site.latitude==null?"Location Not Configured":"Site boundary"}</h2>
    <Suspense fallback={<p>Loading map...</p>}><SiteMap markers={markers} point={point} radius={+radius} select={owner?select:undefined}/></Suspense>
    {owner&&<>
      <p>Tap the map, enter coordinates or use your current location once. Save to apply.</p>
      <div className="grid sm:grid-cols-3 gap-3">
        <label>Latitude<input className={input} type="number" step="any" value={lat} onChange={e=>setLat(e.target.value)}/></label>
        <label>Longitude<input className={input} type="number" step="any" value={lon} onChange={e=>setLon(e.target.value)}/></label>
        <label>Radius (metres)<input className={input} type="number" min={1} max={50000} value={radius} onChange={e=>setRadius(e.target.value)}/></label>
      </div>
      <label className="block"><input type="checkbox" checked={enabled} onChange={e=>toggle(e.target.checked)}/> Hold uncertain check-ins for HR review</label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={()=>run(async()=>{
          const reading=await locate();
          if(reading.position){select(reading.position);notice("Accuracy +/- "+Math.round(reading.position.accuracy)+" m");}
          else notice(reading.reason||"Location unavailable");
        })}>Use my location</button>
        <button className={button} disabled={!point||busy||!(+radius>=1&&+radius<=50000)} onClick={()=>run(async()=>{
          const {data}=await apiClient.patch<Site>("/sites/"+site.id+"/geofence",{...point,geofence_radius:+radius,location_verification:enabled});
          if(data){save(data);notice("Boundary saved");}
        })}>Save boundary</button>
      </div>
      <p role="status">{busy?"Please wait...":message}</p>
    </>}
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-bold">Last Verified Location</h2>
      <button className="text-blue-700 p-2" onClick={()=>void refresh()}>Refresh</button>
    </div>
    <p>{site.location_verification?"Uncertain check-ins require HR review.":"Location exceptions are flagged without blocking attendance."}</p>
    <p>Markers show past device readings. Check the time and verification result.</p>
    {!owner&&<p>Check-in, check-out and Share location each request one GPS reading. If unavailable, the submission is flagged for review. Declining uses no GPS.</p>}
    <p role="status">{status}</p>
    {rows?.length===0&&<p>No assigned supervisors</p>}
    {rows?.map(worker=>{
      const {last,request,attendance}=worker;
      const open=request?.status==="PENDING";
      const done=!!attendance?.checked_out_at;
      const started=!!attendance?.checked_in_at;
      return <article key={worker.id} className="border-t pt-4 space-y-2 break-words">
        <strong>{worker.name}</strong>
        <p>{done?"Checked out":started?"Checked in":"No check-in today"} {attendance?.status}</p>
        {last?<div>
          <span className={"inline-block rounded-lg px-2 py-1 font-semibold "+(last.result==="ON_SITE"?"bg-green-100 text-green-900":"bg-amber-100 text-amber-900")}>{last.result.replace(/_/g," ")}</span>
          <p>{new Date(last.captured_at).toLocaleString()} {last.reason}</p>
          {last.latitude!=null&&<p>{last.latitude.toFixed(5)}, {last.longitude?.toFixed(5)} (+/- {Math.round(last.accuracy||0)} m)
            {last.distance_m!=null&&" / "+Math.round(last.distance_m)+" m from site"}</p>}
        </div>:<p>No location submitted</p>}
        {request&&<p>Location request / {request.status.replace(/_/g," ")} {open&&"until "+new Date(request.expires_at).toLocaleTimeString()}</p>}
        <div className="flex gap-2 flex-wrap">
          {owner?<button disabled={pending||open} className={button} onClick={()=>submit("REQUEST",worker)}>Request Location</button>:<>
            {!worker.linked?<p>Ask HR to link your employee profile for attendance.</p>:!done&&
              <button disabled={pending} className={button} onClick={()=>submit(started?"CHECK_OUT":"CHECK_IN",worker)}>{started?"Check out":"Check in"}</button>}
            {open&&<>
              <button className={button} disabled={pending} onClick={()=>submit("SUBMIT",worker)}>Share location</button>
              <button className="border rounded-lg px-4 min-h-11" disabled={pending} onClick={()=>submit("DECLINE",worker)}>Decline</button>
            </>}
          </>}
        </div>
      </article>;
    })}
  </div>;
}
