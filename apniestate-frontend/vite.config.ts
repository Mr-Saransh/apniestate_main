import { defineConfig, loadEnv } from 'vite'
import {readFileSync} from "node:fs"
import {createHash} from "node:crypto"
import type {Plugin} from "vite"
import react from '@vitejs/plugin-react'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'

function offlineShell():Plugin {
  return {name:"offline-shell",apply:"build",enforce:"post",generateBundle(_,bundle){
    const paths=new Set(["/index.html","/manifest.json","/branding/favicon.ico","/branding/apple-touch-icon.png","/branding/manifest-icon-192.png","/branding/manifest-icon-512.png"]);
    const add=(key:string)=>{
      const chunk=bundle[key];
      if(!chunk||paths.has("/"+key))return;
      paths.add("/"+key);
      if(chunk.type==="chunk")chunk.imports.forEach(add);
    };
    for(const [key,chunk] of Object.entries(bundle)){
      if((chunk.type==="chunk"&&!key.includes("html2canvas"))||key.endsWith(".css"))add(key);
    }
    const source=readFileSync("worker.js","utf8").replace("__FILES__",JSON.stringify([...paths]));
    const version=createHash("sha256").update(source).update(readFileSync("index.html")).update(readFileSync("public/manifest.json")).digest("hex").slice(0,16);
    this.emitFile({type:"asset",fileName:"sw.js",source:source.replace("__VERSION__",version)});
  }};
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), tailwindcss(), offlineShell()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_API_TARGET || 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
    preview: {
      port: 4173,
      proxy: {
        '/api': {
          target: env.VITE_API_TARGET || 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 600,
    },
  }
})
