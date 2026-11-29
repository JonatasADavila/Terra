import { env } from 'cloudflare:workers';
import { point, modes, categories, normalizeTransit, normalizeDepartures, spArrival, validateTrack } from '../../../lib/mobility';
import {dayPointLimit,progress,rankingPeriods,rankingWindow,rewardModes,type RankingPeriod} from '../../../lib/challenge';
import {airStations,airUrl} from '../../../lib/urban-air';
import {readTrafficArchive,trafficSegments} from '../../../lib/sp-traffic';
import {fetchNews} from '../../../lib/news';
import {manualEntry} from '../../../lib/mobility-log';
import {database} from '../../../db/database';
export const dynamic='force-dynamic';
const E=env as any;
const response=(v:any,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
class ApiError extends Error{constructor(message:string,public status=400){super(message);}}
const db=()=>database(E);
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function takeGate(key:string,ms:number){return db().takeGate(key,Date.now(),ms);}
async function gate(key:string,ms:number){if(!await takeGate(key,ms))throw new ApiError('Aguarde um instante antes de tentar novamente.',429);}
async function upstream(url:string,ttl=60,queue=false){
 const key=new Request(url);let cache:any;try{cache=(globalThis as any).caches?.default;const found=await cache?.match(key);if(found)return await found.json();}catch{console.warn('terra-provider-cache-read-unavailable');}
 const keyRate='provider:'+new URL(url).hostname;
 if(queue){
  const deadline=Date.now()+4600;
  while(!await takeGate(keyRate,1100)){
   if(Date.now()+1120>deadline)throw new ApiError('Muitas rotas em consulta. Tente novamente em instantes.',429);
   await sleep(1120);
  }
 }else await gate(keyRate,1100);
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),17000);
 try{const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'TerraA3/2.0 (+https://terra-move-jonatas.davilajonatas.chatgpt.site)'},signal:c.signal});if(!r.ok)throw new ApiError('A fonte de dados está indisponível neste momento.',503);const data=await r.json();try{await cache?.put(key,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':'public,max-age='+ttl}}));}catch{console.warn('terra-provider-cache-write-unavailable');}return data;}catch(e){if(e instanceof ApiError)throw e;throw new ApiError('A consulta não terminou. Tente novamente em instantes.',503);}finally{clearTimeout(timer);}
}
// SPTrans session stays server-side. Never return credentials or upstream URLs.
let spSession={cookie:'',expires:0,token:''};
async function spFetch(path:string,archive=false){
 if(!E.SPTRANS_TOKEN)throw new ApiError('Ônibus ao vivo de São Paulo ainda não ativados. A integração aguarda a chave da SPTrans.',503);
 async function request(path:string,method='GET',cookie=''){const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);try{return await fetch('https://api.olhovivo.sptrans.com.br/v2.1'+path,{method,headers:{Accept:archive&&method==='GET'?'application/vnd.google-earth.kmz, application/octet-stream, */*':'application/json',...(cookie?{Cookie:cookie}:{})},signal:c.signal,redirect:'error'});}catch{throw new ApiError('SPTrans indisponível. Tente novamente em instantes.',503);}finally{clearTimeout(timer);}}
 if(spSession.expires<Date.now()||spSession.token!==E.SPTRANS_TOKEN){const login=await request('/Login/Autenticar?token='+encodeURIComponent(E.SPTRANS_TOKEN),'POST');if(!login.ok||await login.json()!==true)throw new ApiError('Não foi possível autenticar a integração SPTrans.',503);const cookie=(login.headers as any).getSetCookie?.().map((x:string)=>x.split(';')[0]).join('; ')||login.headers.get('set-cookie')?.split(';')[0]||'';if(!cookie)throw new ApiError('SPTrans não iniciou uma sessão de consulta.',503);spSession={cookie,expires:Date.now()+20*60000,token:E.SPTRANS_TOKEN};}
 const r=await request(path,'GET',spSession.cookie);if(!r.ok){if(r.status===401||r.status===403)spSession.expires=0;throw new ApiError('A consulta à SPTrans não está disponível agora.',503);}return archive?r:r.json() as Promise<any>;
}
async function identity(req:Request,storage:ReturnType<typeof database>){const id=req.headers.get('oai-authenticated-user-id');if(!id)throw new ApiError('Entre na sua conta para continuar.',401);const email=req.headers.get('oai-authenticated-user-email')||'';let name=req.headers.get('oai-authenticated-user-full-name')||email.split('@')[0]||'Viajante';try{if(req.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8')name=decodeURIComponent(name);}catch{}
 const role=E.ADMIN_EMAIL&&email.toLowerCase()===E.ADMIN_EMAIL.toLowerCase()?'manager':'citizen';
 const query=()=>storage.prepare('SELECT * FROM users WHERE id=?').bind(id).first();
 const existing=await query();
 if(existing?.role===role)return existing;
 await storage.upsertUser(id,name.slice(0,100),role,Date.now());return await query();}
async function body(req:Request){if(+(req.headers.get('content-length')||0)>900000)throw new ApiError('Envio muito grande.',413);const text=await req.text();if(text.length>900000)throw new ApiError('Envio muito grande.',413);try{const parsed=JSON.parse(text);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();return parsed;}catch{throw new ApiError('Dados inválidos.');}}
async function handle(req:Request){
 try{
 const url=new URL(req.url),p=url.pathname.replace(/^\/api\/?/,''),method=req.method;
 if(method!=='GET'&&(req.headers.get('x-terra-client')!=='1'||(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)))throw new ApiError('Origem inválida.',403);
 if(p==='news'&&method==='GET'){
  const key=new Request('https://terra-cache.invalid/news/v1');
  let cache:Cache|undefined;try{cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;const hit=await cache?.match(key);if(hit)return hit;}catch{}
  const sources=await fetchNews();const online=sources.some(s=>s.state==='online');
  const result=Response.json({sources},{headers:{'Cache-Control':online?'public,max-age=300':'no-store','X-Content-Type-Options':'nosniff'}});
  if(online)try{await cache?.put(key,result.clone());}catch{}
  return result;
 }
 if(p==='urban/air/sp'&&method==='GET'){
  const key=new Request('https://terra-cache.invalid/urban/air/sp-v1');
  let cache:Cache|undefined;try{cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;const hit=await cache?.match(key);if(hit)return hit;}catch{}
  try{
   const upstream=await fetch(airUrl,{signal:AbortSignal.timeout(6500),redirect:'error'});
   if(!upstream.ok)throw Error();
   const stations=airStations(await upstream.json());
   if(!stations.length)throw Error();
   const result=Response.json({stations},{headers:{'Cache-Control':'public,max-age=300','X-Content-Type-Options':'nosniff'}});
   try{await cache?.put(key,result.clone());}catch{}
   return result;
  }catch{throw new ApiError('Leituras da CETESB indisponíveis agora.',503);}
 }
 if(E.TERRA_DATABASE==='mysql'?!(E.TERRA_MYSQL_BRIDGE_URL&&E.TERRA_MYSQL_BRIDGE_TOKEN):!E.DB)throw new ApiError('Banco em preparação. Tente novamente.',503);
 const storage=db(),q=(sql:string,...args:any[])=>storage.prepare(sql).bind(...args);
 const user=await identity(req,storage),uid=user.id;
 if(p==='me'&&method==='GET'){const totals=await q("SELECT count(*) AS trips,COALESCE(sum(meters),0) AS meters,COALESCE(sum(points),0) AS points FROM journeys WHERE user_id=? AND status='completed'",uid).first();return response({user,totals});}
 if(p==='me'&&method==='PATCH'){const b=await body(req);if(typeof b.name!=='string'||b.name.trim().length<2||b.name.length>100||typeof b.consent!=='boolean')throw new ApiError('Nome ou autorização inválidos.');await q('UPDATE users SET name=?,consent=? WHERE id=?',b.name.trim(),b.consent?1:0,uid).run();if(!b.consent)await q("UPDATE journeys SET status='cancelled' WHERE user_id=? AND status='active'",uid).run();return response({ok:true});}
 if(p==='ranking/profile'&&method==='PATCH'){
  const b=await body(req);if(b.alias!==null&&typeof b.alias!=='string')throw new ApiError('Apelido inválido.');
  const alias=b.alias===null?null:b.alias.trim().toLowerCase();
  if(alias!==null&&!/^[a-z0-9][a-z0-9_-]{2,19}$/.test(alias))throw new ApiError('Use de 3 a 20 caracteres: letras sem acento, números, hífen ou sublinhado.');
  try{await q('UPDATE users SET ranking_alias=? WHERE id=?',alias,uid).run();}catch(e){if(/unique constraint/i.test(String(e))||(e as any)?.code==='ER_DUP_ENTRY')throw new ApiError('Este apelido já está em uso.',409);throw e;}
  return response({alias});
 }
 if(p==='ranking'&&method==='GET'){
  const period=(url.searchParams.get('period')||'week') as RankingPeriod;if(!rankingPeriods.includes(period))throw new ApiError('Período inválido.');
  const window=rankingWindow(period),scores=await q(`WITH scores AS (
    SELECT u.id, u.ranking_alias AS alias, SUM(j.points) AS points
    FROM journeys j JOIN users u ON u.id=j.user_id
    WHERE j.status='completed' AND j.finished>=? AND j.finished<? AND j.points>0 AND u.ranking_alias IS NOT NULL
    GROUP BY u.id,u.ranking_alias
   ), positions AS (
    SELECT *, DENSE_RANK() OVER(ORDER BY points DESC) AS place,
    ROW_NUMBER() OVER(ORDER BY points DESC,alias) AS row_numbered FROM scores
   ) SELECT alias,points,place,row_numbered AS rank_row,(id=?) AS mine FROM positions WHERE row_numbered<=20 OR id=? ORDER BY row_numbered`,window.start,window.end,uid,uid).all();
  const personal=await q("SELECT COALESCE(SUM(points),0) AS points FROM journeys WHERE user_id=? AND status='completed' AND finished>=? AND finished<?",uid,window.start,window.end).first();
  const totals=await q("SELECT COALESCE(SUM(points),0) AS points FROM journeys WHERE user_id=? AND status='completed'",uid).first();
  const entries=scores.results as {alias:string;points:number;place:number;rank_row:number;mine:number}[];
  return response({period,...window,alias:user.ranking_alias,entries:entries.filter(x=>x.rank_row<=20).map(({alias,points,place,mine})=>({alias,points,place,mine:!!mine})),me:{points:personal.points,place:entries.find(x=>x.mine)?.place??null,total:totals.points,...progress(totals.points)}});
 }
 if(p==='me/export'&&method==='GET'){const [favorites,alerts,confirmations,journeys,mobilityLogs]=await Promise.all([q('SELECT * FROM favorites WHERE user_id=?',uid).all(),q('SELECT * FROM alerts WHERE user_id=?',uid).all(),q('SELECT * FROM confirmations WHERE user_id=?',uid).all(),q('SELECT * FROM journeys WHERE user_id=?',uid).all(),q('SELECT * FROM mobility_logs WHERE user_id=?',uid).all()]);return response({exportedAt:new Date().toISOString(),user,favorites:favorites.results,alerts:alerts.results,confirmations:confirmations.results,journeys:journeys.results,mobilityLogs:mobilityLogs.results});}
 if(p==='me'&&method==='DELETE'){const b=await body(req);if(b.confirm!=='EXCLUIR')throw new ApiError('Confirmação necessária.');await storage.batch([q('DELETE FROM confirmations WHERE user_id=? OR alert_id IN (SELECT id FROM alerts WHERE user_id=?)',uid,uid),q('DELETE FROM favorites WHERE user_id=?',uid),q('DELETE FROM alerts WHERE user_id=?',uid),q('DELETE FROM journeys WHERE user_id=?',uid),q('DELETE FROM mobility_logs WHERE user_id=?',uid),q('DELETE FROM users WHERE id=?',uid)]);return response({ok:true});}
 if(p==='search'&&method==='GET'){const term=url.searchParams.get('q')?.trim();if(!term||term.length<3||term.length>200)throw new ApiError('Digite de 3 a 200 caracteres.');const data=await upstream('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=pt-BR&q='+encodeURIComponent(term),300) as any[];return response(data.map(x=>({lat:+x.lat,lng:+x.lon,name:x.display_name})));}
 if(p==='transit/status'&&method==='GET')return response({sptransConfigured:!!E.SPTRANS_TOKEN,journeyCoverage:'Berlim e Brandemburgo',spJourneyPlanner:false});
 if(p==='traffic/sp'&&method==='GET'){
  if(!E.SPTRANS_TOKEN)throw new ApiError('Fluidez oficial de São Paulo aguarda ativação da SPTrans.',503);
  const key=new Request('https://terra-cache.invalid/sptrans/corridors-v1');let cache:any;
  try{cache=(globalThis as any).caches?.default;const hit=await cache?.match(key);if(hit)return response(await hit.json());}catch{}
  await gate('sp-traffic:'+uid,12000);
  try{const archive=await spFetch('/KMZ/Corredor',true);const timeout=AbortSignal.timeout(12000);const xml=await readTrafficArchive(archive,timeout);const data={...trafficSegments(xml),source:'SPTrans · Olho Vivo · corredores',fetchedAt:new Date().toISOString()};try{await cache?.put(key,Response.json(data,{headers:{'Cache-Control':'public,max-age=90'}}));}catch{}return response(data);}
  catch(e){if(e instanceof ApiError)throw e;throw new ApiError('Não foi possível ler a fluidez dos corredores agora.',503);}
 }
 if(p==='transit/departures'&&method==='GET'){const stop=url.searchParams.get('stop')||'',direction=url.searchParams.get('direction')||'';if(!/^\d{5,14}$/.test(stop)||direction&&!/^\d{5,14}$/.test(direction))throw new ApiError('Parada inválida.');return response(normalizeDepartures(await upstream('https://v6.vbb.transport.rest/stops/'+stop+'/departures?duration=60&results=12&remarks=true'+(direction?'&direction='+direction:''),20)));}
 if(p==='transit/refresh'&&method==='POST'){const b=await body(req);if(typeof b.token!=='string'||!b.token.length||b.token.length>20000)throw new ApiError('Identificador de viagem inválido.');const d:any=await upstream('https://v6.vbb.transport.rest/journeys/'+encodeURIComponent(b.token)+'?polylines=true&stopovers=true&tickets=true',20);return response({routes:normalizeTransit({journeys:[d.journey||d]})});}
 if(p==='transit/sp/lines'&&method==='GET'){const term=url.searchParams.get('q')?.trim();if(!term||term.length<2||term.length>80)throw new ApiError('Digite pelo menos 2 caracteres da linha ou destino.');await gate('sp-lines:'+uid,1000);const data=await spFetch('/Linha/Buscar?termosBusca='+encodeURIComponent(term));return response({lines:(Array.isArray(data)?data:[]).slice(0,30).map((l:any)=>({id:l.cl,name:l.lt+'-'+l.tl,direction:l.sl===1?l.tp:l.ts,from:l.sl===1?l.ts:l.tp,circular:!!l.lc}))});}
 if(p==='transit/sp/stops'&&method==='GET'){const line=url.searchParams.get('line')||'';if(!/^\d{1,8}$/.test(line))throw new ApiError('Linha inválida.');await gate('sp-stops:'+uid,1000);const data=await spFetch('/Parada/BuscarParadasPorLinha?codigoLinha='+line);return response({stops:(Array.isArray(data)?data:[]).slice(0,250).map((s:any)=>({id:s.cp,name:s.np,address:s.ed,lat:s.py,lng:s.px}))});}
 if(p==='transit/sp/live'&&method==='GET'){const line=url.searchParams.get('line')||'',stop=url.searchParams.get('stop')||'';if(!/^\d{1,8}$/.test(line)||stop&&!/^\d{1,12}$/.test(stop))throw new ApiError('Linha ou parada inválida.');await gate('sp-live:'+uid,10000);
 const positions=await spFetch('/Posicao/Linha?codigoLinha='+line);let forecast:any=null,forecastError=null;if(stop){try{forecast=await spFetch('/Previsao?codigoParada='+stop+'&codigoLinha='+line);}catch{forecastError='Previsão de chegada indisponível. As posições continuam sendo exibidas.';}}
 const now=Date.now();return response({fetchedAt:new Date(now).toISOString(),source:'SPTrans · Olho Vivo',sourceTime:positions.hr,vehicles:(positions.vs||[]).filter((v:any)=>point({lat:v.py,lng:v.px})).map((v:any)=>({id:String(v.p),lat:v.py,lng:v.px,accessible:!!v.a,updatedAt:typeof v.ta==='string'&&Number.isFinite(Date.parse(v.ta))?v.ta:null})),stopName:forecast?.p?.np||null,forecastTime:forecast?.hr||null,forecastUpdatedAt:forecast?.hr?spArrival(forecast.hr,forecast.hr,now):null,forecastError,arrivals:(forecast?.p?.l||[]).filter((l:any)=>String(l.cl)===line).flatMap((l:any)=>(l.vs||[]).map((v:any)=>({vehicle:String(v.p),when:spArrival(v.t,forecast.hr,now),accessible:!!v.a})))});
 }
 if(p==='route'&&method==='POST'){const b=await body(req);if(!point(b.from)||!point(b.to)||!modes.includes(b.mode))throw new ApiError('Origem, destino ou modo inválidos.');
 if(b.mode==='transit'){
  const inside=(a:any)=>a.lat>=51.35&&a.lat<=53.65&&a.lng>=11.2&&a.lng<=14.8;
  if(!inside(b.from)||!inside(b.to)){const inSp=(a:any)=>a.lat>=-24&&a.lat<=-23&&a.lng>=-47&&a.lng<=-46;return response({routes:[],coverage:false,message:inSp(b.from)&&inSp(b.to)?'São Paulo ainda não tem itinerário integrado. Na aba Transporte, consulte a cobertura e as opções de ônibus.':'Transporte público entre endereços disponível em Berlim e Brandemburgo.'});}
  const params=new URLSearchParams({'from.latitude':String(b.from.lat),'from.longitude':String(b.from.lng),'from.address':String(b.from.name||'Origem').slice(0,120),'to.latitude':String(b.to.lat),'to.longitude':String(b.to.lng),'to.address':String(b.to.name||'Destino').slice(0,120),results:'3',polylines:'true',stopovers:'true',transfers:'3',language:'en',tickets:'true'});
  if(b.departure){const d=Date.parse(b.departure);if(!Number.isFinite(d)||Math.abs(d-Date.now())>86400000*7)throw new ApiError('Escolha uma partida nos próximos 7 dias.');params.set('departure',new Date(d).toISOString());}
  const data=await upstream('https://v6.vbb.transport.rest/journeys?'+params,30);return response({routes:normalizeTransit(data),coverage:true});
 }
 const data:any=await upstream(`https://routing.openstreetmap.de/routed-${b.mode==='scooter'?'bike':b.mode}/route/v1/driving/${b.from.lng},${b.from.lat};${b.to.lng},${b.to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`,300,true);
 if(data?.code==='NoRoute'||data?.code==='NoSegment'||Array.isArray(data?.routes)&&!data.routes.length)throw new ApiError('Não há caminho terrestre disponível entre esses pontos.',422);
 if(data?.code!=='Ok'||!Array.isArray(data.routes))throw new ApiError('A fonte de rotas retornou dados incompletos. Tente novamente.',503);
 const drawable=data.routes.filter((r:any)=>Number.isFinite(r?.duration)&&r.duration>0&&Number.isFinite(r.distance)&&r.distance>0&&Array.isArray(r.legs)&&r.legs.every((l:any)=>Array.isArray(l?.steps))&&Array.isArray(r.geometry?.coordinates)&&r.geometry.coordinates.length>1&&r.geometry.coordinates.every((c:any)=>Array.isArray(c)&&point({lng:c[0],lat:c[1]})));
 if(!drawable.length)throw new ApiError('Não foi possível desenhar o trajeto retornado pela fonte.',503);
 if(data.waypoints?.some((x:any)=>x.distance>1000))throw new ApiError('Um dos pontos está longe da rede viária. Ajuste-o no mapa.',422);
 const byMode=(mode:string)=>drawable.slice(0,2).map((r:any,i:number)=>({...r,id:mode+'-'+i,mode,duration:mode==='scooter'?Math.max(r.duration,r.distance/4.17):r.duration,source:mode==='scooter'?'OpenStreetMap · rota ciclável estimada; confira as regras locais':'OpenStreetMap · OSRM / FOSSGIS',snapped:data.waypoints?.some((x:any)=>x.distance>100)}));
 return response({routes:byMode(b.mode),...(b.mode==='bike'&&b.includeScooter===true?{scooterRoutes:byMode('scooter')}:{})});
 }
 if(p==='favorites'&&method==='GET')return response((await q('SELECT id,name,kind,lat,lng,created FROM favorites WHERE user_id=? ORDER BY created DESC',uid).all()).results);
 if(p==='favorites'&&method==='POST'){await gate('favorites:'+uid,1000);const b=await body(req);if(!point(b)||typeof b.name!=='string'||!b.name.trim()||b.name.length>140||!['home','work','place'].includes(b.kind))throw new ApiError('Lugar inválido.');const count:any=await q('SELECT count(*) AS n FROM favorites WHERE user_id=?',uid).first();if(count.n>=100)throw new ApiError('Limite de 100 lugares atingido.');const id=crypto.randomUUID();await q('INSERT INTO favorites(id,user_id,name,kind,lat,lng,created) VALUES(?,?,?,?,?,?,?)',id,uid,b.name.trim(),b.kind,b.lat,b.lng,Date.now()).run();return response({id},201);}
 if(p.startsWith('favorites/')&&method==='DELETE'){await q('DELETE FROM favorites WHERE id=? AND user_id=?',p.split('/')[1],uid).run();return response({ok:true});}
 if(p==='alerts'&&method==='GET'){const n=+(url.searchParams.get('north')||90),s=+(url.searchParams.get('south')||-90),w=+(url.searchParams.get('west')||-180),e=+(url.searchParams.get('east')||180);if(![n,s,w,e].every(Number.isFinite))throw new ApiError('Área inválida.');const rows=await q("SELECT a.id,a.category,a.description,a.lat,a.lng,a.severity,a.status,a.created,a.expires,(a.user_id=?) AS mine,(SELECT count(*) FROM confirmations c WHERE c.alert_id=a.id) AS confirmations,EXISTS(SELECT 1 FROM confirmations c WHERE c.alert_id=a.id AND c.user_id=?) AS confirmedByMe FROM alerts a WHERE a.status='active' AND a.expires>? AND a.lat BETWEEN ? AND ? AND a.lng BETWEEN ? AND ? ORDER BY a.created DESC LIMIT 200",uid,uid,Date.now(),Math.max(-90,s),Math.min(90,n),Math.max(-180,w),Math.min(180,e)).all();return response(rows.results);}
 if(p==='alerts'&&method==='POST'){await gate('alert:'+uid,5000);const b=await body(req);if(!point(b)||!categories.includes(b.category)||typeof b.description!=='string'||b.description.length<3||b.description.length>300||![1,2,3].includes(b.severity))throw new ApiError('Preencha categoria, descrição e localização válidas.');const id=crypto.randomUUID(),now=Date.now(),ttl=b.category==='crowding'?900000:b.category==='delay'||b.category==='collision'||b.category==='congestion'?3600000:86400000;await q('INSERT INTO alerts(id,user_id,category,description,lat,lng,severity,created,expires) VALUES(?,?,?,?,?,?,?,?,?)',id,uid,b.category,b.description,b.lat,b.lng,b.severity,now,now+ttl).run();return response({id},201);}
 if(/^alerts\/[^/]+\/confirm$/.test(p)&&method==='POST'){await gate('vote:'+uid,1000);const id=p.split('/')[1];const a:any=await q("SELECT * FROM alerts WHERE id=? AND status='active' AND expires>?",id,Date.now()).first();if(!a)throw new ApiError('Alerta encerrado ou inexistente.',404);if(a.user_id===uid)throw new ApiError('Você não pode confirmar o próprio alerta.');await q('INSERT OR IGNORE INTO confirmations(alert_id,user_id,created) VALUES(?,?,?)',id,uid,Date.now()).run();return response({ok:true});}
 if(/^alerts\/[^/]+$/.test(p)&&method==='PATCH'){const id=p.split('/')[1];const r=await q("UPDATE alerts SET status='resolved' WHERE id=? AND (user_id=? OR ?='manager')",id,uid,user.role).run();if(!r.meta.changes)throw new ApiError('Sem permissão para encerrar este alerta.',403);return response({ok:true});}
 if(p==='mobility/summary'&&method==='GET'){
  const period=(url.searchParams.get('period')||'week') as RankingPeriod;
  if(!rankingPeriods.includes(period))throw new ApiError('Período inválido.');
  const window=rankingWindow(period);
  const results=await Promise.all([
   q("SELECT mode,COUNT(*) trips,COALESCE(SUM(meters),0) meters FROM journeys WHERE user_id=? AND status='completed' AND finished>=? AND finished<? GROUP BY mode",uid,window.start,window.end).all(),
   q("SELECT mode,COUNT(*) trips,COALESCE(SUM(meters),0) meters,COALESCE(SUM(CASE WHEN replaced_car=1 THEN meters ELSE 0 END),0) replaced_meters FROM mobility_logs WHERE user_id=? AND traveled_at>=? AND traveled_at<? GROUP BY mode",uid,window.start,window.end).all(),
   q("SELECT id,mode,traveled_at,meters,replaced_car FROM mobility_logs WHERE user_id=? AND traveled_at>=? AND traveled_at<? ORDER BY traveled_at DESC,created DESC LIMIT 20",uid,window.start,window.end).all()
  ]);
  return response({period,...window,gps:results[0].results,manual:results[1].results,recent:results[2].results,consent:!!user.consent});
 }
 if(p==='mobility/log'&&method==='POST'){
  if(!user.consent)throw new ApiError('Ative o registro de deslocamentos em Minha conta.',403);
  const entry=manualEntry(await body(req));
  if(!entry)throw new ApiError('Confira o modal, a data e a distância entre 0,1 e 1.000 km.');
  const existing=await q('SELECT mode,traveled_at,meters,replaced_car FROM mobility_logs WHERE id=? AND user_id=?',entry.id,uid).first();
  if(existing){
   if(existing.mode!==entry.mode||Number(existing.traveled_at)!==entry.traveledAt||Number(existing.meters)!==entry.meters||Number(existing.replaced_car)!==entry.replacedCar)throw new ApiError('Este registro já existe com outros dados.',409);
   return response({id:entry.id});
  }
  await gate('mobility:'+uid,1200);
  try{
   const row=await q('INSERT INTO mobility_logs(id,user_id,mode,traveled_at,meters,replaced_car,created) SELECT ?,?,?,?,?,?,? FROM users WHERE id=? AND consent=1',entry.id,uid,entry.mode,entry.traveledAt,entry.meters,entry.replacedCar,Date.now(),uid).run();
   if(!row.meta.changes)throw new ApiError('O consentimento foi retirado.',403);
  }catch(e:any){if(e?.code==='ER_DUP_ENTRY'||/unique constraint/i.test(String(e)))throw new ApiError('Registro já existente. Atualize o painel.',409);throw e;}
  return response({id:entry.id},201);
 }
 if(/^mobility\/log\/[a-z\d-]{36}$/i.test(p)&&method==='DELETE'){
  await q('DELETE FROM mobility_logs WHERE id=? AND user_id=?',p.split('/')[2],uid).run();
  return response({ok:true});
 }
 if(p==='journeys'&&method==='GET')return response((await q('SELECT id,mode,status,started,finished,meters,seconds,points FROM journeys WHERE user_id=? ORDER BY started DESC LIMIT 50',uid).all()).results);
 if(p==='journeys'&&method==='POST'){if(!user.consent)throw new ApiError('Autorize o registro de deslocamentos em Minha conta.',403);const b=await body(req);if(!rewardModes.includes(b.mode))throw new ApiError('Registre caminhada, bicicleta ou patinete.');await gate('journey:'+uid,2000);const id=crypto.randomUUID(),now=Date.now();await storage.batch([q("UPDATE journeys SET status='cancelled' WHERE user_id=? AND status='active'",uid),q('INSERT INTO journeys(id,user_id,mode,started) VALUES(?,?,?,?)',id,uid,b.mode,now)]);return response({id,started:now},201);}
 if(/^journeys\/[^/]+\/finish$/.test(p)&&method==='POST'){if(!user.consent)throw new ApiError('O consentimento foi retirado.',403);const id=p.split('/')[1];const trip:any=await q('SELECT * FROM journeys WHERE id=? AND user_id=?',id,uid).first();if(!trip)throw new ApiError('Viagem inexistente.',404);if(trip.status==='completed')return response(trip);if(trip.status!=='active')throw new ApiError('Sessão encerrada.');const b=await body(req);let v;try{v=validateTrack(b.points,trip.mode,trip.started,Date.now());}catch(e:any){throw new ApiError(e.message);}
 const now=Date.now(),day=rankingWindow('day',now);
 await storage.finishTrip([now,v.meters,v.seconds,v.points,dayPointLimit,uid,day.start,day.end,id,uid,uid]);const saved=await q('SELECT id,mode,status,meters,seconds,points FROM journeys WHERE id=? AND user_id=?',id,uid).first();if(saved?.status!=='completed')throw new ApiError('O registro foi cancelado ou o consentimento foi retirado.',409);return response(saved);}
 if(/^journeys\/[^/]+$/.test(p)&&method==='DELETE'){await q("UPDATE journeys SET status='cancelled' WHERE id=? AND user_id=? AND status='active'",p.split('/')[1],uid).run();return response({ok:true});}
 if(p==='dashboard'&&method==='GET'){if(user.role!=='manager')throw new ApiError('Acesso exclusivo do gestor.',403);const now=Date.now();const [totals,alerts,byMode,byDay,heat]=await Promise.all([q("SELECT count(*) trips,COALESCE(sum(meters),0) meters,COALESCE(sum(points),0) points FROM journeys WHERE status='completed'").first(),q("SELECT category,count(*) count FROM alerts WHERE status='active' AND expires>? GROUP BY category",now).all(),q("SELECT mode,count(*) count,sum(meters) meters FROM journeys WHERE status='completed' GROUP BY mode").all(),q("SELECT date(finished/1000,'unixepoch') day,count(*) count FROM journeys WHERE status='completed' AND finished>? GROUP BY day ORDER BY day",now-7*86400000).all(),q("SELECT round(lat,2) lat,round(lng,2) lng,count(*) count FROM alerts WHERE status='active' AND expires>? GROUP BY round(lat,2),round(lng,2)",now).all()]);return response({totals,alerts:alerts.results,byMode:byMode.results,byDay:byDay.results,heat:heat.results,generatedAt:new Date().toISOString(),note:'Somente dados registrados no Terra. O mapa de calor representa incidentes, não trajetórias pessoais.'});}
 throw new ApiError('Recurso não encontrado.',404);
 }catch(e:any){if(e instanceof ApiError)return response({error:e.message},e.status);console.error('terra-api-failure',e?.name);return response({error:'Não foi possível concluir. Tente novamente.'},500);}
}
export {handle as GET,handle as POST,handle as PATCH,handle as DELETE};
