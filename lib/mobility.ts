import {earnedPoints,maxRewardSpeed,rewardModes} from './challenge';
export const modes=['bike','foot','car','transit','scooter'];
export const categories=['cycleway','lighting','crowding','delay','obstacle','roadwork','collision','congestion'];
export const point=(p:any)=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
export function distance(a:any,b:any){const r=(n:number)=>n*Math.PI/180;const h=Math.sin(r(b.lat-a.lat)/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(r(b.lng-a.lng)/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));}
export function validateTrack(points:any[],mode:string,started:number,now:number){
 if(!rewardModes.includes(mode)||!Array.isArray(points)||points.length<3||points.length>5000)throw Error('Trajeto GPS insuficiente ou inválido.');
 let meters=0,activeSeconds=0;let prev:any=null;let accepted=0;
 for(const p of points){if(!point(p)||!Number.isFinite(p.time)||!Number.isFinite(p.accuracy)||p.accuracy<0||p.time<started-5000||p.time>now+10000)throw Error('Dados GPS inválidos.');if(p.accuracy>50)continue;
 if(prev){const dt=(p.time-prev.time)/1000;if(dt<=0)throw Error('Pontos fora de ordem.');const d=distance(prev,p);if(d/dt>maxRewardSpeed[mode])throw Error('Velocidade incompatível com o modo escolhido.');if(dt<=90&&d>Math.max(5,(p.accuracy+prev.accuracy)*.25)){meters+=d;activeSeconds+=dt;}}
 prev=p;accepted++;
 }
 const seconds=Math.floor(activeSeconds);
 if(accepted<3||seconds<60||meters<100)throw Error('Registre pelo menos 100 m e 1 minuto com GPS confiável.');
 if(now-started>86400000||meters>200000)throw Error('Sessão fora dos limites permitidos.');
 return {meters:Math.round(meters),seconds,points:earnedPoints(meters,seconds)};
}

const iso=(v:any)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
export function transitColor(line:any,walking=false){
 const raw=line?.color||line?.colour;return typeof raw==='string'&&/^#?[0-9a-f]{6}$/i.test(raw)?'#'+raw.replace('#',''):walking?'#657b83':({subway:'#2563eb',suburban:'#16834b',tram:'#be185d',bus:'#a34c13',ferry:'#087e8b',regional:'#7044a0',express:'#7044a0'} as any)[line?.product]||'#475569';
}
export function normalizeTransit(data:any){return (data.journeys||[]).filter((j:any)=>j.legs?.length&&j.legs.some((l:any)=>!l.walking)).slice(0,3).map((j:any,i:number)=>{
 const legs=j.legs.map((l:any)=>{
 const coords=(l.polyline?.features||[]).flatMap((f:any)=>f.geometry?.type==='Point'?[f.geometry.coordinates]:f.geometry?.type==='LineString'?f.geometry.coordinates:[]).filter((c:any)=>Array.isArray(c)&&point({lat:c[1],lng:c[0]}));
 const departure=iso(l.departure)||iso(l.plannedDeparture),arrival=iso(l.arrival)||iso(l.plannedArrival);
 return {walking:!!l.walking,name:l.line?.name||'Caminhada',lineId:l.line?.id||null,tripId:l.tripId||null,product:l.line?.product||'walking',color:transitColor(l.line,!!l.walking),officialColor:!!(l.line?.color||l.line?.colour)&&/^#?[0-9a-f]{6}$/i.test(l.line?.color||l.line?.colour),direction:l.direction||null,fromId:l.origin?.id||null,toId:l.destination?.id||null,from:l.origin?.name||l.origin?.address||'Origem',to:l.destination?.name||l.destination?.address||'Destino',departure,arrival,plannedDeparture:iso(l.plannedDeparture),plannedArrival:iso(l.plannedArrival),duration:departure&&arrival?Math.max(0,(Date.parse(arrival)-Date.parse(departure))/1000):null,departureDelay:Number.isFinite(l.departureDelay)?l.departureDelay:null,arrivalDelay:Number.isFinite(l.arrivalDelay)?l.arrivalDelay:null,realtime:Number.isFinite(l.departureDelay)||Number.isFinite(l.arrivalDelay),cancelled:!!l.cancelled,platform:l.departurePlatform||l.plannedDeparturePlatform||null,coordinates:coords,remarks:(l.remarks||[]).map((r:any)=>r.text||r.summary).filter(Boolean).slice(0,6),stopovers:(l.stopovers||[]).map((s:any)=>({id:s.stop?.id,name:s.stop?.name||'Parada',lat:s.stop?.location?.latitude,lng:s.stop?.location?.longitude,departure:iso(s.departure)||iso(s.plannedDeparture),arrival:iso(s.arrival)||iso(s.plannedArrival),cancelled:!!s.cancelled}))};});
 const duration=(Date.parse(legs.at(-1).arrival)-Date.parse(legs[0].departure))/1000;
 const fare=Number.isFinite(j.price?.amount)&&j.price.amount>=0&&/^[A-Z]{3}$/.test(j.price.currency)?{amount:j.price.amount,currency:j.price.currency,hint:j.price.hint||null}:null;
 return {id:'transit-'+i,mode:'transit',duration,distance:null,legs,geometry:{type:'LineString',coordinates:legs.flatMap((l:any)=>l.coordinates)},transfers:Math.max(0,legs.filter((l:any)=>!l.walking).length-1),cancelled:legs.some((l:any)=>l.cancelled),fare,refreshToken:typeof j.refreshToken==='string'?j.refreshToken:null,source:'VBB · transport.rest',fetchedAt:new Date().toISOString(),timezone:'Europe/Berlin'};
 }).filter((r:any)=>Number.isFinite(r.duration)&&r.duration>0);}
export function normalizeDepartures(data:any){return {departures:(data.departures||[]).slice(0,20).map((d:any)=>({tripId:d.tripId||null,line:d.line?.name||'Linha',color:transitColor(d.line),direction:d.direction||'',when:iso(d.when)||iso(d.plannedWhen),plannedWhen:iso(d.plannedWhen),realtime:Number.isFinite(d.delay),delay:Number.isFinite(d.delay)?d.delay:null,cancelled:!!d.cancelled,platform:d.platform||d.plannedPlatform||null})),fetchedAt:new Date().toISOString(),sourceUpdatedAt:Number.isFinite(data.realtimeDataUpdatedAt)?new Date(data.realtimeDataUpdatedAt*1000).toISOString():null};}
export function spArrival(clock:any,reference:any,now=Date.now()){
 const parse=(v:any)=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
 const t=parse(clock),ref=parse(reference);if(t===null||ref===null)return null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);const n=Number(parts.find(p=>p.type==='hour')?.value)*60+Number(parts.find(p=>p.type==='minute')?.value);
 const delta=(a:number,b:number)=>((a-b+2160)%1440)-720;
 return new Date(now-(now%60000)+delta(ref,n)*60000+delta(t,ref)*60000).toISOString();
}
