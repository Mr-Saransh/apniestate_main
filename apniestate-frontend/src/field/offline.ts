import {apiClient,ApiError} from "@/api/client";
import {clearAllOfflineData} from "@/lib/offlineSync";
import type {AuthUser} from "@/api/auth";

type Scope=Pick<AuthUser,"id"|"company_id"|"role">;
export type Choice={id:string;name:string};
type Setup={sites:Choice[];trades:Choice[];until:number;issued:number};
type Item={endpoint:"/field"|"/labour-logs";payload:Record<string,unknown>;photo?:Blob};
type Cipher={iv:Uint8Array<ArrayBuffer>;bytes:ArrayBuffer};
const encode=new TextEncoder();
const dbName="apni-field-v1";
export const changed="field:changed";
const announce=()=>window.dispatchEvent(new Event(changed));
const prefix=(u:Scope)=>JSON.stringify([u.id,u.company_id,u.role])+"/";
const current=():Scope=>JSON.parse(localStorage.user||"null");
const keyFor=(u:Scope)=>{
  if(!u||u.role!=="SITE_SUPERVISOR"||!u.company_id||!localStorage.access_token||prefix(u)!==prefix(current())) throw Error("Sign in to your assigned workspace.");
  return prefix(u);
};
let database:Promise<IDBDatabase>|undefined;
async function store<T>(operation:(s:IDBObjectStore)=>IDBRequest<T>,mode:IDBTransactionMode="readonly"){
  database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,1);
    req.onupgradeneeded=()=>req.result.createObjectStore("local");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  const db=await database;
  return new Promise<T>((resolve,reject)=>{
    const tx=db.transaction("local",mode);
    const r=operation(tx.objectStore("local"));
    tx.oncomplete=()=>resolve(r.result);
    tx.onabort=()=>reject(tx.error);
  });
}
async function encryptionKey(scope:string):Promise<CryptoKey>{
  const id=scope+"key";
  const key=await store(s=>s.get(id));
  if(key)return key;
  const fresh=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  try{await store(s=>s.add(fresh,id),"readwrite");return fresh;}
  catch{return store(s=>s.get(id));}
}
async function save(scope:string,id:string,value:unknown,photo?:Blob){
  const key=await encryptionKey(scope);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encode.encode(id)},key,
    await new Blob([JSON.stringify(value),"\n",photo||""]).arrayBuffer());
  await store(s=>s.put({iv,bytes},id),"readwrite");
}
async function read<T>(scope:string,id:string):Promise<{data:T;photo?:Blob}|undefined>{
  const row:Cipher=await store(s=>s.get(id));
  if(!row)return;
  const bytes=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:row.iv,additionalData:encode.encode(id)},
    await encryptionKey(scope),row.bytes));
  const split=bytes.indexOf(10);
  return {data:JSON.parse(new TextDecoder().decode(bytes.subarray(0,split))),
    photo:split+1<bytes.length?new Blob([bytes.slice(split+1)],{type:"image/jpeg"}):undefined};
}
export async function clearOffline(){
  await clearAllOfflineData().catch(()=>{});
  if(!window.indexedDB)return;
  await writes;
  await store(s=>s.clear(),"readwrite");
  announce();
}
async function setup(u:Scope){
  const scope=keyFor(u);
  const data=(await read<Setup>(scope,scope+"setup"))?.data;
  return data||{sites:[],trades:[],issued:0,until:0};
}
export async function available(u:Scope){
  const data=await setup(u);
  if(Date.now()<data.issued||Date.now()>=data.until) throw Error("Reconnect to verify access.");
  return data;
}
let writes:Promise<unknown>=Promise.resolve();
export function remember(u:Scope,part:Partial<Setup>){
  if(u?.role!=="SITE_SUPERVISOR"||!window.indexedDB)return;
  writes=writes.then(async()=>{
    const scope=keyFor(u);
    const data=await setup(u);
    await save(scope,scope+"setup",{...data,...part});
  }).catch(()=>{});
}
export async function queued(u:Scope){
  const start=keyFor(u)+"job/";
  return await store(s=>s.getAllKeys(IDBKeyRange.bound(start,start+"~"))) as string[];
}
export async function discard(u:Scope,id:string){
  if(!id.startsWith(keyFor(u)+"job/"))return;
  await store(s=>s.delete(id),"readwrite");announce();
}
async function send(item:Item){
  if(item.photo){
    const body=new FormData();
    body.set("photo",item.photo,"group.jpg");body.set("payload",JSON.stringify(item.payload));
    return apiClient.upload(item.endpoint,body);
  }
  return apiClient.post(item.endpoint,item.payload,{skipOfflineQueue:true});
}
export async function submitField(u:Scope,item:Item){
  if(navigator.onLine){
    try{await send(item);return "Saved";}
    catch(e){if(!(e instanceof TypeError || (e instanceof ApiError&&e.status===0)))throw e;}
  }
  await writes;
  const scope=keyFor(u);
  await available(u);
  if((await queued(u)).length>=30)throw Error("Sync your pending items before adding more.");
  const {photo,...data}=item;
  await save(scope,scope+"job/"+Date.now()+"-"+crypto.randomUUID(),data,photo);
  announce();
  return "Queued on this device. Reconnect to sync.";
}
let syncing=false;
export async function sync(u:Scope){
  if(syncing||!navigator.onLine)return;
  syncing=true;
  try{
    const scope=keyFor(u);
    const jobs=await queued(u);
    if(!jobs.length)return;
    const {data}=await apiClient.get<{company_id:string;is_active:boolean;actor_id:string;role:string}>("/subscription/entitlements",{noCache:true});
    if(!data?.is_active||data.company_id!==u.company_id||data.actor_id!==u.id||data.role!==u.role)
      throw Error("Sign in to the original workspace.");
    const token=localStorage.access_token;
    for(const id of jobs){
      const item=await read<Item>(scope,id);
      if(!item)continue;
      if(keyFor(u)!==scope||token!==localStorage.access_token)break;
      await send({...item.data,photo:item.photo});
      await discard(u,id);
    }
    apiClient.clearCache();
    window.dispatchEvent(new Event("field:synced"));
  }finally{syncing=false;}
}
