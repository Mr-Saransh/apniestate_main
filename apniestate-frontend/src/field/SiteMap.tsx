import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {useEffect,useRef} from "react";
import type {Point} from "./location";
export type Marker=Point & {label:string};
export default function SiteMap({point,radius,select,markers=[]}:{point?:Point;radius:number;select?:(p:Point)=>void;markers?:Marker[]}){
  const ref=useRef<HTMLDivElement>(null);
  const current=useRef<L.Map|null>(null);
  useEffect(()=>{
    const map=current.current=L.map(ref.current!,{scrollWheelZoom:false});
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      attribution:import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom:19,updateWhenIdle:true,keepBuffer:0
    }).addTo(map);
    if(!point) map.fitWorld();
    if(select) map.on("click",e=>select({latitude:e.latlng.lat,longitude:e.latlng.lng}));
    return ()=>{map.remove(); current.current=null;};
  },[]);
  useEffect(()=>{
    const map=current.current!;
    if(!point||!Number.isFinite(radius)||radius<1||radius>50000) return;
    const circle=L.circle([point.latitude,point.longitude],{radius,color:"#215dd4",weight:2}).addTo(map);
    map.fitBounds(circle.getBounds(),{padding:[15,15],maxZoom:18,animate:false});
    return ()=>{circle.remove();};
  },[point?.latitude,point?.longitude,radius]);
  useEffect(()=>{
    const map=current.current!;
    const layer=L.layerGroup().addTo(map);
    for(const m of markers){
      const label=document.createElement("span");
      label.textContent=m.label;
      L.circleMarker([m.latitude,m.longitude],{radius:7,color:"#b45309",fillOpacity:0.8}).bindPopup(label).addTo(layer);
    }
    if(markers.length && (!point||markers.some(m=>!map.getBounds().contains([m.latitude,m.longitude])))){
      const bounds=L.latLngBounds(markers.map(m=>L.latLng(m.latitude,m.longitude)));
      if(point) bounds.extend(L.latLng(point.latitude,point.longitude).toBounds(radius*2));
      map.fitBounds(bounds,{padding:[16,16],maxZoom:17,animate:false});
    }
    return ()=>{layer.remove();};
  },[markers]);
  return <div ref={ref} className="relative z-0 w-full h-72 rounded-lg" aria-label="Site boundary"/>;
}
