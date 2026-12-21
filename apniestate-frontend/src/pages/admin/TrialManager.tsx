import {useEffect,useState} from "react";
import {adminClient} from "@/api/adminPanel";

type Company={id:string;name:string;emails:string[];status:string;trial:boolean;demo:boolean;
  subscription_id?:string;version?:string;start?:string;expiry?:string;remaining:number;
  controlled:Array<{id:string;email:string;is_active:boolean}>};
type Entry={id:string;created_at:string;action:string;actor:string;reason:string;previous_expiry?:string;new_expiry?:string;previous_status:string;new_status:string};
const path="/admin-panel/companies";
const date=(value?:string)=>value?new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}):"None";
const label=(s:string)=>s.replace(/_/g," ");
const field="border border-white/20 bg-zinc-900 text-white rounded-lg p-2.5 min-w-0 text-sm";
export default function TrialManager({revision,onChange}:{revision:number;onChange:()=>void}){
  const [items,set]=useState<Company[]>([]);
  const [search,type]=useState("");
  const [filter,apply]=useState("");
  const [selected,pick]=useState("");
  const [page,go]=useState(0);
  const [more,next]=useState(false);
  const [update,reload]=useState(0);
  const [message,say]=useState("");
  const [loading,wait]=useState(true);
  useEffect(()=>{
    let live=true;
    wait(true);
    adminClient.get<{items:Company[];more:boolean}>(path+"?page="+page+"&q="+encodeURIComponent(filter))
      .then(({data})=>{if(live&&data){set(data.items);next(data.more);}})
      .catch(()=>{if(live){say("Unable to load companies. Check your admin session.");set([]);}})
      .finally(()=>{if(live)wait(false);});
    return ()=>{live=false;};
  },[revision,page,filter,update]);
  return <section className="trial-management mx-auto p-4 md:p-8 space-y-4 text-sm text-zinc-200">
    <div className="flex flex-wrap gap-3 justify-between items-center">
      <div><h2 className="text-white font-bold text-lg">Companies and trials</h2>
        <p className="text-zinc-400">All times in India Standard Time</p></div>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();pick("");apply(search.trim());go(0);say("");reload(n=>n+1);}}>
        <input aria-label="Company or email" placeholder="Company or registered email" value={search} onChange={e=>type(e.target.value)} className={field+" w-64 max-w-full"}/>
        <button className="admin-btn">Search</button>
      </form>
    </div>
    <p role="status">{loading?"Loading companies...":message||(!items.length?"No matching companies.":"")}</p>
    {!loading&&items.map(c=><article key={c.id} className="border rounded-xl border-white/10 bg-[#121212]">
      <div className="grid md:grid-cols-[2fr_1fr_1.6fr_auto] gap-3 items-center p-4">
        <div className="min-w-0 break-words"><h3 className="font-semibold text-white">{c.name}</h3>
          <p className="text-zinc-400 text-xs">{c.emails.join(", ")||"No registered builder email"}</p></div>
        <div><strong className="text-xs text-sky-300">{c.demo?"DEMO":label(c.status)}</strong>
          {c.trial&&<p>{c.remaining} days left</p>}</div>
        <div className="text-xs text-zinc-300">{c.start&&<p>Started {date(c.start)}</p>}
          {c.demo?"Ongoing demo":c.expiry&&<p>Expires {date(c.expiry)}</p>}</div>
        <button className="admin-btn" aria-expanded={selected===c.id} onClick={()=>{pick(selected===c.id?"":c.id);say("");}}>
          {selected===c.id?"Close":"Manage and history"}</button>
      </div>
      {selected===c.id&&<Details company={c} done={()=>{say("Changes saved.");reload(n=>n+1);onChange();}}/>}
    </article>)}
    <div className="flex items-center justify-end gap-3">
      <button className="admin-btn" disabled={!page||loading} onClick={()=>go(page-1)}>Previous</button>
      Page {page+1}
      <button className="admin-btn" disabled={!more||loading} onClick={()=>go(page+1)}>Next</button>
    </div>
  </section>;
}

function Details({company:c,done}:{company:Company;done:()=>void}){
  const [history,show]=useState<Entry[]>([]);
  const [more,next]=useState(false);
  const [error,warn]=useState("");
  const [reason,note]=useState("");
  const [customDays,setCustomDays]=useState("");
  const [custom,choose]=useState("");
  const [busy,wait]=useState(false);
  const endpoint=path+"/"+encodeURIComponent(c.id);
  async function load(cursor=""){
    try{
      const {data}=await adminClient.get<{items:Entry[];more:boolean}>(endpoint+(cursor?"?cursor="+encodeURIComponent(cursor):""));
      if(data){show(items=>cursor?[...items,...data.items]:data.items);next(data.more);}
    }catch{warn("Unable to load history.");}
  }
  useEffect(()=>{void load();},[endpoint]);
  async function save(action:string,details:Record<string,unknown>={}){
    if(reason.trim().length<3){warn("Enter a reason of at least three characters.");return;}
    const summary=details.days?" by "+details.days+" days":details.date?" to "+details.date:"";
    if(!confirm(label(action)+summary+" for "+c.name+"?"))return;
    wait(true);warn("");
    try{
      await adminClient.post(endpoint,{action,reason,subscription_id:c.subscription_id,version:c.version,
        request_id:crypto.randomUUID(),...details});
      done();
    }catch(e){warn(e instanceof Error?e.message:"Unable to save.");}finally{wait(false);}
  }
  const active=c.status==="TRIAL_ACTIVE"||c.status==="ACTIVE"||c.status==="EXPIRING_SOON";
  const parsedDays=Number.parseInt(customDays,10);
  const validDays=Number.isInteger(parsedDays)&&parsedDays>=1&&parsedDays<=365;
  return <div className="border-t border-white/10 p-4 space-y-4">
    {(c.trial||c.controlled.length>0)&&<fieldset disabled={busy} className="space-y-3 min-w-0">
      <label className="block">Reason for change
        <input className={field+" block w-full mt-1"} maxLength={400} value={reason} onChange={e=>note(e.target.value)}/>
      </label>
      {c.trial&&<div className="flex gap-2 flex-wrap items-center">
        {c.status==="PENDING_TRIAL"?<>
          <button className="admin-btn" onClick={()=>save("APPROVE")}>Approve 15 days</button>
          <button className="admin-btn danger" onClick={()=>save("REJECT")}>Reject</button>
        </>:<>
          {[7,15,30].map(days=><button className="admin-btn" key={days} onClick={()=>save(active?"EXTEND":"REACTIVATE",{days})}>
            {active?"Extend":"Reactivate"} {days} days</button>)}
          <input type="number" min={1} max={365} placeholder="Custom days" aria-label="Custom trial days" className={field+" w-32"} value={customDays} onChange={e=>setCustomDays(e.target.value)}/>
          <button className="admin-btn" disabled={!validDays} onClick={()=>save(active?"EXTEND":"REACTIVATE",{days:parsedDays})}>
            {active?"Extend":"Reactivate"} custom</button>
          <input type="date" aria-label="Custom trial expiry" className={field} value={custom} onChange={e=>choose(e.target.value)}/>
          <button className="admin-btn" disabled={!custom} onClick={()=>save("SET_EXPIRY",{date:custom})}>Set expiry</button>
          {active&&<button className="admin-btn danger" onClick={()=>save("TERMINATE")}>Terminate trial</button>}
        </>}
      </div>}
      {c.controlled.map(u=><div key={u.id} className="flex gap-3 flex-wrap items-center">
        <span>{u.email} / {u.is_active?"Enabled":"Disabled"}</span>
        <button className="admin-btn danger" onClick={()=>save(u.is_active?"DISABLE_ACCOUNT":"ENABLE_ACCOUNT",{user_id:u.id})}>
          {u.is_active?"Deactivate account":"Reactivate account"}</button>
      </div>)}
    </fieldset>}
    <p role="alert" className="text-rose-300">{error}</p>
    <h3 className="font-semibold">Change history</h3>
    {!history.length&&<p className="text-zinc-400">No recorded changes.</p>}
    {history.map(row=><div key={row.id} className="border-t border-white/10 pt-3 break-words">
      <p>{date(row.created_at)} / {row.actor} / {label(row.action)}</p>
      <p className="text-xs text-zinc-400">{row.previous_status} {row.previous_expiry&&date(row.previous_expiry)} &rarr; {row.new_status} {row.new_expiry&&date(row.new_expiry)}</p>
      <p>{row.reason}</p>
    </div>)}
    {more&&<button className="admin-btn" onClick={()=>load(history[history.length-1].id)}>Older changes</button>}
  </div>;
}
