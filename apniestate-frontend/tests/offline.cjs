// A real localhost service worker. Chrome intercepts all non-static app traffic.
const {chromium}=require("playwright-core");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,"../dist");
const files={".js":"application/javascript",".css":"text/css",".html":"text/html",".json":"application/json",".png":"image/png"};
const server=http.createServer((req,res)=>{
  const name=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  const file=name.startsWith(root+path.sep)&&fs.existsSync(name)&&fs.statSync(name).isFile()?name:path.join(root,"index.html");
  res.setHeader("Content-Type",files[path.extname(file)]||"application/octet-stream");
  res.end(fs.readFileSync(file));
});
async function run(){
  const browser=await chromium.launch({channel:"chrome",headless:true,args:["--disable-background-networking"]});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+server.address().port;
  const context=await browser.newContext({viewport:{width:390,height:780},serviceWorkers:"allow"});
  const page=await context.newPage();
  let offline=false,active=true;
  const submissions=[];
  const actor={id:"fixture",name:"Team",company_id:"a",role:"SITE_SUPERVISOR",company_roles:["SITE_SUPERVISOR"],
    profile_completed:true,onboarded:true,subscription_status:"ACTIVE"};
  const sites=[{id:"sa",name:"Site A",project_id:"pa",latitude:null,longitude:null,geofence_radius:150}];
  await page.addInitScript(actor=>{
    if(!localStorage.user){
      localStorage.setItem("user",JSON.stringify(actor));
      localStorage.setItem("activeProjectId","pa");
      localStorage.setItem("access_token","fixture");
    }
    Object.defineProperty(navigator.geolocation,"getCurrentPosition",{value:(_,fail)=>fail({code:1})});
  },actor);
  await context.route("**/*",async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if(!["fetch","xhr"].includes(request.resourceType())&&!url.pathname.includes("/api/")){
      if(url.origin!==origin)return route.abort();
      return route.continue();
    }
    if(url.origin===origin&&!url.pathname.includes("/api/"))return route.continue();
    if(offline)return route.abort();
    const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true",
      "Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":request.headers()["access-control-request-headers"]||"*"};
    if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(request.method()==="POST"&&/\/(labour-logs|field)$/.test(url.pathname)) submissions.push(request.postDataBuffer());
    const data=url.pathname.endsWith("/entitlements")?{is_active:active,company_id:"a",actor_id:"fixture",role:actor.role,
      server_time:new Date().toISOString(),expires_at:new Date(Date.now()+86400000).toISOString(),status:active?"ACTIVE":"EXPIRED"}:
      url.pathname.endsWith("/permissions/my")?{permissions:["attendance.read","attendance.create","sites.read","projects.read"]}:
      url.pathname.endsWith("/projects")?[{name:"Test",id:"pa",company_id:"a",status:"ACTIVE",sites}]:
      url.pathname.endsWith("/labour-categories")?[{id:"trade",name:"Helper",daily_wage:800,status:"ACTIVE"}]:
      url.pathname.endsWith("/evidence")?{items:[],days:90}:
      url.pathname.endsWith("/notifications")?{notifications:[]}: [];
    return route.fulfill({headers,json:{success:true,data}});
  });
  page.setDefaultTimeout(18000);
  try{
    await page.goto(origin+"/operations?tab=labour");
    await page.getByText("Take morning photo").waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const paths=await page.evaluate(async()=> (await(await caches.open((await caches.keys())[0])).keys()).map(r=>new URL(r.url).pathname));
    assert.ok(paths.includes("/index.html")&&!paths.some(p=>p.includes("/api/")));
    console.log("PASS installed worker and static cache",paths.length);
    offline=true;await context.setOffline(true);
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByText("Check in",{exact:true}).click();
    await page.getByText(/1 pending/).waitFor();
    await page.getByLabel("Present").fill("4");
    const jpeg=await page.evaluate(()=>document.createElement("canvas").toDataURL("image/jpeg").split(",")[1]);
    await page.locator('input[type=file]').first().setInputFiles({name:"team.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
    await page.getByText("Save morning attendance and photo").click();
    await page.getByText(/2 pending/).waitFor();
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByText(/2 pending/).waitFor();
    assert.equal(submissions.length,0);
    console.log("PASS offline reload, queued attendance and photo");
    active=false;offline=false;await context.setOffline(false);
    await page.getByText("Subscription Expired",{exact:true}).waitFor();
    assert.equal(submissions.length,0);
    console.log("PASS no delivery after expiry");
    active=true;
    // The administrator extends the trial on another device. Refocus should restore automatically.
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await page.getByText("Take morning photo").waitFor();
    await page.waitForFunction(async()=>{
      const db=await new Promise(resolve=>{const r=indexedDB.open("apni-field-v1");r.onsuccess=()=>resolve(r.result);});
      const keys=await new Promise(resolve=>{const q=db.transaction("local").objectStore("local").getAllKeys();q.onsuccess=()=>resolve(q.result);});
      db.close();return !keys.some(k=>k.includes("/job/"));
    });
    await page.getByText(/pending. Signing/).waitFor({state:"hidden"});
    assert.equal(submissions.length,2);
    assert.ok(submissions[0].includes("CHECK_IN")&&submissions[1].includes("image/jpeg")&&submissions[1].includes("MORNING"));
    await page.reload();
    await page.getByText("Take morning photo").waitFor();
    assert.equal(submissions.length,2);
    console.log("PASS automatic restoration after simulated extension, ordered sync, no replay on reload");
  }catch(e){
    console.error((await page.locator("body").innerText()).slice(0,300));throw e;
  }finally{await browser.close();server.close();}
}
run().catch(e=>{console.error(e.message.slice(0,320));process.exitCode=1;});
