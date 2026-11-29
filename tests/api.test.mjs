import fs from 'node:fs';
import {data,mobilitySource,challengeSource,trafficSource} from './load-source.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
const useMysql=!!process.env.TERRA_MYSQL_TEST_URL;
let sql,pool,server,bridgeUrl;
const realFetch=globalThis.fetch;
if(useMysql){
 const {createPool}=await import(process.env.TERRA_MYSQL_TEST_DRIVER||'../db/mysql/node_modules/mysql2/promise.js');
 const {bridgeServer,mysqlOptions}=await import('../db/mysql/bridge.mjs');
 pool=createPool(mysqlOptions(process.env.TERRA_MYSQL_TEST_URL));
 const [[selected]]=await pool.query('SELECT DATABASE() AS db');
 assert.match(selected.db,/^terra_api_test_[a-z0-9]+$/,'Use um banco vazio exclusivo para o teste.');
 for(const statement of fs.readFileSync('db/mysql/schema.sql','utf8').split(';').filter(s=>s.trim()))await pool.query(statement);
 const token=crypto.randomUUID()+crypto.randomUUID();
 server=bridgeServer(pool,token);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 bridgeUrl='http://127.0.0.1:'+server.address().port+'/terra-db';
 globalThis.TEST_ENV={TERRA_DATABASE:'mysql',TERRA_MYSQL_BRIDGE_URL:'https://mysql-terra.test/terra-db',TERRA_MYSQL_BRIDGE_TOKEN:token,ADMIN_EMAIL:'manager@example.test'};
}else{
 sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const name of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+name,'utf8'));
function statement(query,args=[]){return{bind(...values){return statement(query,values)},async first(){return sql.prepare(query).get(...args)??null;},async all(){return{results:sql.prepare(query).all(...args)};},async run(){const r=sql.prepare(query).run(...args);return{meta:{changes:Number(r.changes)}};}};}
globalThis.TEST_ENV={DB:{prepare:statement,async batch(statements){sql.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}},ADMIN_EMAIL:'manager@example.test'};
}
const run=async(q,...args)=>useMysql?(await pool.execute(q,args))[0]:sql.prepare(q).run(...args);
const first=async(q,...args)=>useMysql?(await pool.execute(q,args))[0][0]:sql.prepare(q).get(...args);
const registry=JSON.parse(fs.readFileSync('db/mysql/queries.json','utf8'));
const dbSource=data(fs.readFileSync('db/database.ts','utf8').replace("import registry from './mysql/queries.json';",'const registry='+JSON.stringify(registry)+';'));
let source=fs.readFileSync('app/api/[...path]/route.ts','utf8').replace("import { env } from 'cloudflare:workers';","const env=globalThis.TEST_ENV;").replace("'../../../lib/mobility'",JSON.stringify(mobilitySource)).replace("'../../../lib/challenge'",JSON.stringify(challengeSource)).replace("'../../../lib/sp-traffic'",JSON.stringify(trafficSource)).replace("'../../../db/database'",JSON.stringify(dbSource));
source=source.replace("'../../../lib/urban-air'",JSON.stringify(data(fs.readFileSync('lib/urban-air.ts','utf8'))));
for(const file of ['news','mobility-log'])source=source.replace("'../../../lib/"+file+"'",JSON.stringify(data(fs.readFileSync('lib/'+file+'.ts','utf8'))));
const api=await import(data(source));
try{
async function call(path,method='GET',body,uid='a',email='a@example.test'){
 const headers={'Content-Type':'application/json','X-Terra-Client':'1','Origin':'https://test.example'};
 if(uid){headers['oai-authenticated-user-id']=uid;headers['oai-authenticated-user-email']=email;}
 const upstreamFetch=globalThis.fetch;
 if(useMysql)globalThis.fetch=(input,options)=>String(input)===globalThis.TEST_ENV.TERRA_MYSQL_BRIDGE_URL?realFetch(bridgeUrl,options):upstreamFetch(input,options);
 try{
 const r=await api[method](new Request('https://test.example/api/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}));return{status:r.status,data:await r.json()};
 }finally{globalThis.fetch=upstreamFetch;}
}
try{
 const spLocal=new Date(Date.now()-3*3600000).toISOString().slice(0,19).replace('T',' ');
 const station=(name,at,lng=-46.65)=>({geometry:{type:'Point',coordinates:[lng,-23.56]},properties:{Nome:name,Municipio:'SAO PAULO',DATA:at,Indice:51,Qualidade:'N2 - MODERADA',POLUENTE:'O3'}});
 globalThis.fetch=async input=>{
  assert.equal(new URL(input).hostname,'arcgis.cetesb.sp.gov.br');
  return Response.json({features:[station('Atual',spLocal),station('Antiga','2020-01-01 09:00:00'),station('Fora de SP',spLocal,10)]});
 };
 const air=await call('urban/air/sp','GET',undefined,null);
 assert.equal(air.status,200);
 assert.deepEqual(air.data.stations.map(a=>[a.name,a.level,a.index]),[['Atual',2,51],['Antiga',null,null]]);
 globalThis.fetch=async()=>Response.json({error:'indisponível'},{status:503});
 assert.equal((await call('urban/air/sp','GET',undefined,null)).status,503);
}finally{globalThis.fetch=realFetch;}
const logId='ae120c2f-12ee-48d8-a8e0-4fe1fad2ea7b';
const logDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const logDraft={id:logId,mode:'bike',date:logDate,km:3.5,replacedCar:true};
assert.equal((await call('mobility/summary','GET',undefined,null)).status,401);
assert.equal((await call('mobility/log','POST',logDraft,'traveler','t@example.test')).status,403);
assert.equal((await call('me','PATCH',{name:'Teste',consent:true},'traveler','t@example.test')).status,200);
assert.equal((await call('mobility/log','POST',{...logDraft,mode:'car'},'traveler','t@example.test')).status,400);
assert.equal((await call('mobility/log','POST',logDraft,'traveler','t@example.test')).status,201);
assert.equal((await call('mobility/log','POST',logDraft,'traveler','t@example.test')).status,200);
assert.equal((await call('mobility/log','POST',{...logDraft,km:4},'traveler','t@example.test')).status,409);
await call('mobility/log/'+logId,'DELETE',undefined,'intruder','i@example.test');
for(const period of ['day','week','month','year']){
 const {data:s,status}=await call('mobility/summary?period='+period,'GET',undefined,'traveler','t@example.test');
 assert.equal(status,200);assert.equal(s.manual.length,1);assert.equal(s.manual[0].mode,'bike');assert.equal(+s.manual[0].trips,1);assert.equal(+s.manual[0].replaced_meters,3500);
}
assert.equal((await call('mobility/summary?period=day','GET',undefined,'intruder','i@example.test')).data.manual.length,0);
assert.equal((await call('me/export','GET',undefined,'traveler','t@example.test')).data.mobilityLogs.length,1);
assert.equal((await call('me','DELETE',{confirm:'EXCLUIR'},'traveler','t@example.test')).status,200);
assert.equal((await call('mobility/summary','GET',undefined,'traveler','t@example.test')).data.manual.length,0);
assert.equal((await call('me','GET',undefined,null)).status,401);
assert.equal((await call('me')).data.user.role,'citizen');
assert.equal((await call('dashboard')).status,403);
assert.equal((await call('dashboard','GET',undefined,'manager','manager@example.test')).status,200);
const fav=await call('favorites','POST',{name:'Privado',kind:'home',lat:1,lng:2});assert.equal(fav.status,201);
assert.equal((await call('favorites','GET',undefined,'b')).data.length,0);
await call('favorites/'+fav.data.id,'DELETE',undefined,'b');assert.equal((await call('favorites')).data.length,1);
const alert=await call('alerts','POST',{category:'obstacle',description:'Teste interno',lat:1,lng:2,severity:2});assert.equal(alert.status,201);
assert.equal((await call('alerts/'+alert.data.id+'/confirm','POST',{})).status,400);
assert.equal((await call('alerts/'+alert.data.id+'/confirm','POST',{},'b')).status,200);
await run('DELETE FROM provider_gate WHERE id=?','vote:b');
assert.equal((await call('alerts/'+alert.data.id+'/confirm','POST',{},'b')).status,200);
assert.equal((await call('alerts')).data[0].confirmations,1);
assert.equal((await call('alerts/'+alert.data.id,'PATCH',{},'b')).status,403);
assert.equal((await call('journeys','POST',{mode:'foot'})).status,403);
await call('me','PATCH',{name:'Teste A',consent:true});
const trip=await call('journeys','POST',{mode:'foot'});assert.equal(trip.status,201);
const started=Date.now()-180000;await run('UPDATE journeys SET started=? WHERE id=?',started,trip.data.id);
const points=[{lat:0,lng:0,time:started+1000,accuracy:5},{lat:0,lng:.0006,time:started+61000,accuracy:5},{lat:0,lng:.0012,time:started+121000,accuracy:5}];
const completed=await call('journeys/'+trip.data.id+'/finish','POST',{points});assert.equal(completed.status,200);assert.equal(completed.data.points,1);
const twice=await call('journeys/'+trip.data.id+'/finish','POST',{points});assert.equal(twice.data.points,1);assert.equal((await call('me')).data.totals.points,1);
const ex=await call('me/export');assert.equal(ex.data.favorites.length,1);assert.equal(ex.data.journeys.length,1);
assert.equal((await call('me','DELETE',{confirm:'EXCLUIR'})).status,200);
assert.equal((await first("SELECT count(*) n FROM favorites WHERE user_id='a'")).n,0);
assert.equal((await first('SELECT count(*) n FROM confirmations')).n,0);
const forged=await api.POST(new Request('https://test.example/api/favorites',{method:'POST',headers:{'Origin':'https://evil.example','X-Terra-Client':'1'},body:'{}'}));assert.equal(forged.status,403);
console.log('API com '+(useMysql?'MySQL 8.4':'SQLite em memória')+': autenticação, RBAC, isolamento de favoritos, votos únicos, consentimento, pontuação idempotente, exportação/exclusão e origem: OK.');
// A platform without Cache API must still calculate routes; cache failures must not become HTTP 500.
let networkCalls=0;
globalThis.fetch=async()=>{networkCalls++;return Response.json({code:'Ok',waypoints:[{distance:0},{distance:0}],routes:[{distance:1200,duration:600,geometry:{type:'LineString',coordinates:[[0,0],[.01,.01]]},legs:[]}]});};
const payload={from:{lat:0,lng:0},to:{lat:.01,lng:.01},mode:'foot'};
for(const cache of [undefined,{get default(){throw Error('unavailable')}},{default:{async match(){throw Error('disabled')},async put(){throw Error('disabled')}}},{default:{async match(){},async put(){}}}]){
 globalThis.caches=cache;await run("DELETE FROM provider_gate WHERE id LIKE 'provider:%'");
 const r=await call('route','POST',payload);assert.equal(r.status,200);assert.equal(r.data.routes[0].mode,'foot');
}
assert.equal(networkCalls,4);globalThis.fetch=async()=>{throw new Error('offline')};await run("DELETE FROM provider_gate WHERE id LIKE 'provider:%'");assert.equal((await call('route','POST',payload)).status,503);
globalThis.fetch=async()=>{networkCalls++;return Response.json({code:'Ok',routes:[{distance:4200,duration:400,geometry:{type:'LineString',coordinates:[[0,0],[.01,.01]]},legs:[]}]});};
await run("DELETE FROM provider_gate WHERE id LIKE 'provider:%'");
const cycling=await call('route','POST',{...payload,mode:'bike',includeScooter:true});
assert.equal(cycling.status,200);
assert.equal(cycling.data.scooterRoutes[0].mode,'scooter');
assert.ok(cycling.data.scooterRoutes[0].duration>cycling.data.routes[0].duration);
assert.equal(networkCalls,5);
globalThis.fetch=realFetch;
console.log('Rotas: cache ausente, cache bloqueado, falha de gravação e provedor offline: OK.');
// Authenticated transit integration and credential boundaries, fixture-only upstreams.
assert.equal((await call('transit/status')).data.sptransConfigured,false);
assert.equal((await call('transit/sp/live?line=123')).status,503);
assert.equal((await call('transit/sp/live?line=../bad')).status,400);
assert.equal((await call('transit/status','GET',undefined,null)).status,401);
globalThis.TEST_ENV.SPTRANS_TOKEN='fixture-token';let logins=0,positionCalls=0;
globalThis.fetch=async(input,options={})=>{const u=new URL(input);assert.equal(u.hostname,'api.olhovivo.sptrans.com.br');
 if(u.pathname.endsWith('/Login/Autenticar')){logins++;assert.equal(options.method,'POST');assert.equal(u.searchParams.get('token'),'fixture-token');return Response.json(true,{headers:{'Set-Cookie':'session=fixture; Path=/; HttpOnly'}});}
 assert.match(options.headers.Cookie,/session=fixture/);
 if(u.pathname.endsWith('/Linha/Buscar'))return Response.json([{cl:123,lt:'8000',tl:10,sl:1,tp:'Centro',ts:'Bairro',lc:false}]);
 if(u.pathname.endsWith('/Parada/BuscarParadasPorLinha'))return Response.json([{cp:456,np:'Ponto A',ed:'Rua A',py:-23.5,px:-46.5}]);
 if(u.pathname.endsWith('/Posicao/Linha')){positionCalls++;return Response.json({hr:'23:59',vs:[{p:789,py:-23.5,px:-46.5,ta:new Date().toISOString(),a:true},{p:0,py:999,px:999}]});}
 if(u.pathname.endsWith('/Previsao'))return Response.json({hr:'23:59',p:{np:'Ponto A',l:[{cl:123,vs:[{p:789,t:'00:04',a:true}]},{cl:999,vs:[{p:111,t:'00:02'}]}]}});
 throw Error('Unexpected upstream');};
assert.equal((await call('transit/status')).data.sptransConfigured,true);
assert.equal((await call('transit/sp/lines?q=8000')).data.lines[0].direction,'Centro');
assert.equal((await call('transit/sp/stops?line=123')).data.stops[0].name,'Ponto A');
await run("DELETE FROM provider_gate WHERE id='sp-live:a'");
const live=await call('transit/sp/live?line=123&stop=456');assert.equal(live.status,200);assert.equal(live.data.vehicles.length,1);assert.equal(live.data.arrivals.length,1);assert.equal(live.data.arrivals[0].vehicle,'789');assert.equal(logins,1);assert.doesNotMatch(JSON.stringify(live.data),/fixture-token|session=fixture/);
assert.equal((await call('transit/sp/live?line=123&stop=456')).status,429);assert.equal(positionCalls,1);
delete globalThis.TEST_ENV.SPTRANS_TOKEN;
globalThis.fetch=async(input)=>{assert.equal(new URL(input).hostname,'v6.vbb.transport.rest');return Response.json({departures:[{when:new Date().toISOString(),line:{name:'U1',product:'subway'},delay:0}]});};
await run("DELETE FROM provider_gate WHERE id LIKE 'provider:%'");
assert.equal((await call('transit/departures?stop=900100001')).data.departures[0].realtime,true);
assert.equal((await call('transit/departures?stop=bad')).status,400);
assert.equal((await call('transit/refresh','POST',{token:''})).status,400);
globalThis.fetch=realFetch;
console.log('API transporte: autenticação, validação, SPTrans com cookie servidor, previsões filtradas, limites e ausência de vazamento de chave: OK.');

// Ranking: real SQL, opt-in, unique aliases, calendar windows, ties, removal.
const {rankingWindow}=await import(challengeSource);
const today=rankingWindow('day');
const seed=(...args)=>run("INSERT INTO journeys(id,user_id,mode,status,started,finished,meters,seconds,points) VALUES(?,?,?,'completed',?,?,1000,400,?)",...args);
for(const id of ['a','b','c'])await call('me','GET',undefined,id);
await seed('00000000-0000-4000-8000-00000000000a','a','foot',today.start-600000,today.start,10);
await seed('00000000-0000-4000-8000-00000000000b','b','bike',today.start-600000,today.start,10);
await seed('00000000-0000-4000-8000-00000000000c','c','scooter',today.start-600000,today.start,87);
await seed('00000000-0000-4000-8000-00000000000d','a','foot',today.start-900000,today.start-1,11);
assert.equal((await call('ranking?period=day')).data.entries.length,0);
assert.equal((await call('ranking?period=day')).data.me.points,10);
assert.equal((await call('ranking/profile','PATCH',{alias:' <svg> '})).status,400);
assert.equal((await call('ranking/profile','PATCH',{alias:'pedal-a'})).status,200);
assert.equal((await call('ranking/profile','PATCH',{alias:'PEDAL-A'},'b')).status,409);
assert.equal((await call('ranking/profile','PATCH',{alias:'pedal-b'},'b')).status,200);
const board=(await call('ranking?period=day')).data;
assert.deepEqual(board.entries,[{alias:'pedal-a',points:10,place:1,mine:true},{alias:'pedal-b',points:10,place:1,mine:false}]);
assert.equal(board.me.total,21);
assert.equal((await call('ranking?period=alltime')).status,400);
assert.equal((await call('ranking?period=day','GET',undefined,null)).status,401);
assert.equal((await call('ranking/profile','PATCH',null)).status,400);
assert.equal((await call('ranking/profile','PATCH',{alias:null})).status,200);
assert.equal((await call('ranking?period=day')).data.entries.length,1);
assert.equal((await call('ranking?period=day')).data.me.points,10);
await call('me','PATCH',{name:'Teste A',consent:true});
await seed('00000000-0000-4000-8000-00000000000e','a','bike',today.start-600000,today.start,88);
await run("DELETE FROM provider_gate WHERE id='journey:a'");
const newTrip=await call('journeys','POST',{mode:'scooter'});assert.equal(newTrip.status,201);
await run('UPDATE journeys SET started=? WHERE id=?',Date.now()-180000,newTrip.data.id);
const trial=points.map((p,i)=>({...p,lng:i*.003,time:Date.now()-150000+i*50000}));
const paid=await call('journeys/'+newTrip.data.id+'/finish','POST',{points:trial});assert.equal(paid.status,200);assert.equal(paid.data.points,2);
assert.equal((await call('journeys/'+newTrip.data.id+'/finish','POST',{points:trial})).data.points,2);
assert.equal((await call('ranking?period=day')).data.me.points,100);
assert.equal((await call('journeys','POST',{mode:'car'})).status,400);
assert.equal((await call('traffic/sp')).status,503);
console.log('Ranking e desafio: adesão opcional, janela SP, empate, apelido único, patinete, teto diário e idempotência: OK.');

// An invalid upstream geometry must not crash route cards or present a fake route.
globalThis.caches=undefined;globalThis.fetch=async()=>Response.json({code:'Ok',routes:[{distance:500,duration:80,legs:[],geometry:{coordinates:[[0,0],[200,0]]}}]});
await run("DELETE FROM provider_gate WHERE id LIKE 'provider:%'");
assert.equal((await call('route','POST',payload)).status,503);globalThis.fetch=realFetch;

}finally{if(server)await new Promise(resolve=>server.close(resolve));if(pool)await pool.end();}
