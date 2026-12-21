import {z} from "zod";

const coordinates = z.object({
  latitude:z.number().min(-90).max(90), longitude:z.number().min(-180).max(180)
});
export const fence = coordinates.extend({
  geofence_radius:z.number().int().min(1).max(50000),
  location_verification:z.boolean()
}).strict();
export const capture = z.object({
  captured_at:z.string().datetime(),
  position:coordinates.extend({accuracy:z.number().positive().max(1000000)}).strict().nullable(),
  reason:z.string().trim().min(1).max(300).optional()
}).strict().refine(x=>x.position || x.reason,"Give a reason if location is unavailable.");

type Site = {latitude:number|null;longitude:number|null;geofence_radius:number;location_verification:boolean};
export function verifyLocation(site:Site, input:z.infer<typeof capture>, now=new Date()) {
  const {position,reason}=capture.parse(input);
  const captured_at=new Date(input.captured_at);
  const age=now.getTime()-captured_at.getTime();
  const limit=Number(process.env.GPS_ACCURACY_METRES);
  const accuracyLimit=Number.isFinite(limit)&&limit>0?limit:100;
  let distance_m:number|null=null;
  if (position && site.latitude!=null && site.longitude!=null) {
    const rad=Math.PI/180;
    const a=Math.sin((position.latitude-site.latitude)*rad/2)**2 +
      Math.cos(site.latitude*rad)*Math.cos(position.latitude*rad)*Math.sin((position.longitude-site.longitude)*rad/2)**2;
    distance_m=12742000*Math.asin(Math.min(1,Math.sqrt(a)));
  }
  const result=!position?"LOCATION_UNAVAILABLE":distance_m===null?"SITE_NOT_CONFIGURED":
    age < -60000 || age>300000?"VERIFICATION_REQUIRED":
    position.accuracy>accuracyLimit?"LOW_ACCURACY":
    Math.abs(distance_m-site.geofence_radius)<=position.accuracy?"VERIFICATION_REQUIRED":
    distance_m<site.geofence_radius?"ON_SITE":"OUTSIDE_GEOFENCE";
  return {latitude:position?.latitude??null,longitude:position?.longitude??null,
    accuracy:position?.accuracy??null,captured_at,received_at:now,reason:reason||null,
    distance_m,result,review:result!=="ON_SITE" && (site.location_verification || result!=="SITE_NOT_CONFIGURED")};
}

// All daily workforce records share the Indian business date.
export function workDay(time=new Date()) {
  return new Date(new Date(time.getTime()+330*60000).toISOString().slice(0,10));
}
