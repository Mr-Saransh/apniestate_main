import {useRef,useState,useEffect} from "react";
import {Download,CheckCircle,Smartphone,X} from "lucide-react";

interface Prompt extends Event {
  prompt():Promise<void>;
  userChoice:Promise<{outcome:"accepted"|"dismissed"}>;
}
let available:Prompt|undefined;
const standalone=window.matchMedia("(display-mode: standalone)");
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
let installed=standalone.matches||!!(navigator as Navigator&{standalone?:boolean}).standalone;
// Imported at startup so navigation between landing and Settings keeps a single, one-use prompt.
window.addEventListener("beforeinstallprompt",event=>{
  event.preventDefault();
  available=event as Prompt;
});
window.addEventListener("appinstalled",()=>{
  installed=true;
  available=undefined;
});

export function InstallApp({landing=false}:{landing?:boolean}){
  const [ready,set]=useState(installed);
  const [busy,wait]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const done=()=>{set(true);dialog.current?.close();};
    window.addEventListener("appinstalled",done);
    return ()=>window.removeEventListener("appinstalled",done);
  },[]);
  async function install(){
    if(!available){dialog.current?.showModal();return;}
    const prompt=available;
    available=undefined;
    wait(true);
    try{
      await prompt.prompt();
      const result=await prompt.userChoice;
      if(result.outcome==="accepted"){installed=true;set(true);}
    }catch{dialog.current?.showModal();}finally{wait(false);}
  }
  const button=<button type="button" className={landing?"ae-btn ae-btn-outline":"inline-flex items-center justify-center gap-2 rounded-xl min-h-11 px-5 py-3 font-semibold text-sm text-white bg-[#2648E7]"}
    style={landing?{background:"white",color:"#163984",border:"1px solid #CBD5E1",fontSize:14,padding:"13px 22px",display:"inline-flex",alignItems:"center",gap:8}:undefined}
    onClick={install} disabled={ready||busy}>
    {ready?<CheckCircle size={17}/>:<Download size={17}/>}
    {ready?"App installed":landing?"Download App":"Install App"}
  </button>;
  return <>
    {landing?button:<section className="flex flex-wrap justify-between items-center gap-4 bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex gap-3 items-start flex-1 min-w-[190px]">
        <Smartphone className="text-blue-700 shrink-0" size={22}/>
        <div><h2 className="font-bold text-slate-900">Install App</h2>
          <p className="mt-1 text-sm text-slate-600">Open Apni Estate from your home screen or desktop. Supervisors can prepare field entries offline.</p></div>
      </div>{button}
    </section>}
    <dialog ref={dialog} aria-label="Install Apni Estate" className="rounded-2xl m-auto p-6 text-slate-900 w-[min(92vw,400px)] shadow-xl backdrop:bg-slate-900/50 bg-white">
      <div className="flex justify-between items-center gap-3">
        <img src="/branding/manifest-icon-192.png" width={48} height={48} alt="Apni Estate" className="rounded-xl"/>
        <button aria-label="Close instructions" className="p-2" onClick={()=>dialog.current?.close()}><X size={20}/></button>
      </div>
      <h2 className="text-lg font-bold my-4">Install Apni Estate</h2>
      <p className="text-sm text-slate-700 leading-6">{ios?
        "Open this page in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if offered and tap Add.":
        /Android/i.test(navigator.userAgent)?
        "Open this page in Chrome. Open the three-dot menu, choose Add to Home screen or Install app, then confirm.":
        "In Chrome or Edge, select the install icon in the address bar or choose Install from the browser menu. In Safari on Mac, choose File, then Add to Dock."}</p>
      <p className="text-xs text-slate-500 mt-3">If installation is unavailable, check whether the app is already installed or open the secure site in a supported browser.</p>
    </dialog>
  </>;
}
