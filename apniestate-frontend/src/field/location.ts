export type Point={latitude:number;longitude:number};
export type Reading={position:(Point & {accuracy:number})|null;captured_at:string;reason?:string};
export type Site={id:string;name:string;project_id:string;latitude:number|null;longitude:number|null;geofence_radius:number;location_verification:boolean};
export function locate():Promise<Reading>{
  return new Promise(resolve=>{
    const fail=(reason:string)=>resolve({position:null,reason,captured_at:new Date().toISOString()});
    if(!navigator.geolocation) return fail("GPS unavailable");
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
      const {latitude,longitude,accuracy}=coords;
      resolve({position:{latitude,longitude,accuracy},captured_at:new Date(timestamp).toISOString()});
    },e=>fail(e.code===1?"Location permission denied":"GPS unavailable or timed out"),
    {enableHighAccuracy:true,timeout:12000,maximumAge:0});
  });
}
