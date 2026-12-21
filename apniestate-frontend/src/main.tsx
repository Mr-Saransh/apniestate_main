import "@/components/shared/InstallApp"
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'
import './styles/components.css'
import './styles/layout.css'
import './styles/dashboard.css'
import './i18n'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if(import.meta.env.PROD&&"serviceWorker" in navigator){
  window.addEventListener("load",async()=>{
    try{
      const registration=await navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"});
      const promptUpdate=()=>{
        if(!registration.waiting||!navigator.serviceWorker.controller||document.getElementById("install-update"))return;
        const button=document.createElement("button");
        button.id="install-update";
        button.className="fixed right-3 top-3 rounded-xl px-4 py-3 bg-blue-700 text-white shadow-lg z-[1100]";
        button.textContent="Update available / Reload";
        button.onclick=()=>{
          navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload(),{once:true});
          registration.waiting?.postMessage("activate");
        };
        document.body.append(button);
      };
      promptUpdate();
      registration.addEventListener("updatefound",()=>registration.installing?.addEventListener("statechange",promptUpdate));
      window.addEventListener("online", () => {
        registration.update().catch(() => {});
      });
    }catch{console.warn("Offline mode unavailable");}
  });
}
