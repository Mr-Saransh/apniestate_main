// Run after the Vite build. Playwright intercepts every request, including API calls.
const { chromium, devices } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const dist = path.resolve(__dirname, "../dist");
const origin = "http://127.0.0.1:4173";
const actor = { id:"fixture", name:"Supervisor", email:"fixture@example.invalid", role:"SITE_SUPERVISOR",
  company_roles:["SITE_SUPERVISOR"], company_id:"a", onboarded:true, profile_completed:true, subscription_status:"ACTIVE" };

async function run() {
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--disable-background-networking"] });
  try {
    for (const profile of ["Desktop Chrome", "Pixel 7", "iPhone 13"]) {
      const context = await browser.newContext({ ...devices[profile], serviceWorkers: "block" });
      const page = await context.newPage();
      page.on("requestfailed", r => console.error("Intercept failure",new URL(r.url()).pathname.slice(0,70), r.failure()?.errorText));
      await page.addInitScript(user => {
        window.gpsCalls=0;
        Object.defineProperty(navigator.geolocation,"getCurrentPosition",{value:(_,fail)=>{window.gpsCalls++;fail({code:1});}});
        localStorage.setItem("activeProjectId", "pa");
        if(!localStorage.user) localStorage.setItem("user", JSON.stringify(user));
        localStorage.setItem("access_token", "fixture");
      }, actor);
      let active = true;
      let edited;
      const company={id:"a",name:"Acme Homes",emails:["owner@example.invalid"],status:"TRIAL_ACTIVE",trial:true,
        demo:false,controlled:[],remaining:4,version:new Date().toISOString(),subscription_id:"trial1",expiry:new Date().toISOString()};
      let grants = ["projects.read"];
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (["fetch","xhr"].includes(route.request().resourceType()) || url.pathname.includes("/api/")) {
          if (route.request().method() === "OPTIONS") return route.fulfill({status:204, headers:{
            "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Credentials":"true",
            "Access-Control-Allow-Methods":"GET,POST,OPTIONS",
            "Access-Control-Allow-Headers":route.request().headers()["access-control-request-headers"] || "*",
          }});
          if(url.pathname.endsWith("/admin-panel/companies/a")&&route.request().method()==="POST"){
            edited=route.request().postDataJSON();
            company.remaining+=edited.days;
          }
          const data = url.pathname.endsWith("/admin-panel/companies")?{items:[company],more:false}:
            url.pathname.endsWith("/admin-panel/companies/a")?{items:[],more:false}:
            url.pathname.endsWith("/labour-logs/evidence") ? {days:90,items:[]} :
            url.pathname.endsWith("/labour-categories") ? [{id:"trade",name:"Helper",daily_wage:800,half_day_multiplier:.5,ot_multiplier:1.5,status:"ACTIVE"}] :
            url.pathname.endsWith("/field") ? [{id:"fixture",name:"Supervisor",linked:true,request:{status:"PENDING",expires_at:new Date(Date.now()+600000).toISOString()}}] :
            url.pathname.endsWith("/sites") ? [{id:"sa",project_id:"pa",name:"Site",latitude:null,longitude:null,geofence_radius:150,location_verification:false}] :
            url.pathname.endsWith("/projects") ? [{id:"pa",name:"Test site",company_id:"a",status:"IN_PROGRESS",start_date:"2026-01-01",sites:[{id:"sa",name:"Site"}]}] :
            url.pathname.endsWith("/permissions/my") ? { permissions:grants,role:actor.role } :
            url.pathname.includes("/subscription/") ? {is_active:active, status:active?"ACTIVE":"EXPIRED", has_crm:false} :
            url.pathname.endsWith("/notifications") ? {notifications:[],unread_count:0} : [];
          return route.fulfill({ json:{success:true,data}, headers:{
            "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Credentials":"true",
            "Access-Control-Allow-Headers":"Authorization, Content-Type, Cache-Control, Pragma, Expires",
          } });
        }
        if (url.origin !== origin) return route.fulfill({status:204});
        const file = path.resolve(dist, "." + url.pathname);
        if (!file.startsWith(dist + path.sep)) return route.abort();
        if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
        if (route.request().isNavigationRequest()) return route.fulfill({path:path.join(dist,"index.html")});
        return route.abort();
      });
      await page.goto(origin + "/documents");
      await page.getByRole("heading", { name:"Access Denied" }).waitFor({timeout:12000});
      assert.equal(new URL(page.url()).pathname,"/documents");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      grants = ["documents.read","projects.read","sites.read"];
      await page.reload();
      await page.waitForFunction(() => /upload document|document vault|no documents|all documents|upload file/i.test(document.body.innerText),
        undefined,{timeout:12000}).catch(async error => {
          console.error("Fixture view", new URL(page.url()).pathname, (await page.locator("body").innerText()).slice(0,250));
          throw error;
        });
      assert.equal(await page.getByRole("heading", {name:"Access Denied"}).count(),0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      grants.push("attendance.read","attendance.create");
      await page.goto(origin+"/operations?tab=labour");
      await page.getByText("Take morning photo").waitFor({timeout:12000});
      assert.equal(await page.evaluate(()=>window.gpsCalls),0);
      const jpeg=await page.evaluate(()=>{
        const c=document.createElement("canvas");c.width=320;c.height=240;
        return c.toDataURL("image/jpeg").split(",")[1];
      });
      await page.locator('input[type=file][capture]').first().setInputFiles({name:"group.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
      await page.getByText("Save morning attendance and photo").waitFor({timeout:12000});
      assert.equal(await page.evaluate(()=>window.gpsCalls),1);
      await page.getByText("Save morning attendance and photo").click();
      await page.getByText("Register and photograph saved.").waitFor({timeout:12000});
      await page.goto(origin+"/workforce");
      await page.getByText("Location Not Configured").waitFor({timeout:10000});
      await page.locator(".leaflet-container").waitFor({timeout:10000});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.equal(await page.getByText("Save boundary").count(),0);
      await page.getByText("Share location",{exact:true}).waitFor({timeout:10000});
      assert.equal(await page.evaluate(()=>window.gpsCalls),0);
      await page.getByText("Share location",{exact:true}).click();
      await page.getByText("Saved",{exact:true}).waitFor({timeout:10000});
      assert.equal(await page.evaluate(()=>window.gpsCalls),1);
      active = false;
      await page.reload();
      await page.getByText("Subscription Expired",{exact:true}).waitFor({timeout:12000});
      assert.equal(await page.getByText("Renew subscription",{exact:true}).count(),0);
      await page.evaluate(()=>{ const user=JSON.parse(localStorage.user); user.role="BUILDER"; localStorage.user=JSON.stringify(user); });
      await page.reload();
      await page.getByText("Renew subscription",{exact:true}).waitFor({timeout:12000});
      active=true;
      await page.reload();
      await page.getByText("Save boundary").waitFor({timeout:12000});
      await page.getByLabel("Latitude").fill("19.12");
      await page.getByLabel("Longitude").fill("72.9");
      await page.locator(".leaflet-overlay-pane path").first().waitFor({state:"attached"});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.goto(origin+"/landing");
      await page.getByRole("button",{name:"Download App",exact:true}).click({timeout:12000});
      await page.getByRole("dialog",{name:"Install Apni Estate"}).waitFor({timeout:5000});
      if(profile==="iPhone 13")assert.match(await page.getByRole("dialog").innerText(),/Safari/);
      await page.goto(origin+"/settings");
      await page.getByRole("button",{name:"Install App",exact:true}).waitFor({timeout:12000});
      await page.evaluate(()=>{
        const event=new Event("beforeinstallprompt",{cancelable:true});
        event.prompt=async()=>{window.prompted=true};
        event.userChoice=Promise.resolve({outcome:"accepted"});
        window.dispatchEvent(event);
      });
      await page.getByRole("button",{name:"Install App",exact:true}).click();
      assert.ok(await page.evaluate(()=>window.prompted));
      await page.getByText("App installed",{exact:true}).waitFor({timeout:5000});
      await page.evaluate(()=>localStorage.setItem("admin_panel_token","fixture-admin"));
      await page.goto(origin+"/apni-admin/dashboard");
      await page.getByText("Acme Homes").waitFor({timeout:12000});
      await page.getByLabel("Company or email").fill("Acme");
      await page.getByRole("button",{name:"Search",exact:true}).click();
      await page.getByText("Manage and history").click({timeout:10000});
      await page.getByLabel("Reason for change").fill("Approved extension");
      page.once("dialog",dialog=>dialog.accept());
      await page.getByText("Extend 7 days").click();
      await page.getByText("11 days left").waitFor({timeout:10000});
      assert.equal(edited.reason,"Approved extension");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),"admin overflow");
      console.log("PASS", profile, "permissions, expiry, photos, GPS, install UI and trial administration");
      await context.close();
    }
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e.message.slice(0,350)); process.exitCode = 1; });
