import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

const queries=JSON.parse(fs.readFileSync(new URL('./queries.json',import.meta.url),'utf8'));
function input(ok){if(!ok)throw Object.assign(new Error('invalid'),{status:400});}
function query(id,args,write){
 input(typeof id==='string'&&Object.hasOwn(queries,id)&&Array.isArray(args));
 const {sql}=queries[id];
 const isRead=/^\s*(WITH|SELECT)\b/i.test(sql);
 input(isRead!==write&&args.length===(sql.match(/\?/g)||[]).length);
 input(args.every(v=>v===null||typeof v==='string'&&v.length<=1024||typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'));
 return [sql,args];
}
const changes=r=>({meta:{changes:r.affectedRows}});
async function transaction(pool,fn){
 const conn=await pool.getConnection();
 try{await conn.beginTransaction();const value=await fn(conn);await conn.commit();return value;}
 catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
export async function command(pool,operation,args){
 input(Array.isArray(args));
 if(['first','all','run'].includes(operation)){
  input(args.length===2);
  const [result]=await pool.execute(...query(...args,operation==='run'));
  return operation==='first'?result[0]??null:operation==='all'?{results:result}:changes(result);
 }
 if(operation==='upsertUser'){
  input(args.length===4&&args.slice(0,3).every(v=>typeof v==='string')&&Number.isSafeInteger(args[3]));
  return changes((await pool.execute('INSERT INTO users(id,name,role,created) VALUES(?,?,?,?) AS incoming ON DUPLICATE KEY UPDATE role=incoming.role',args))[0]);
 }
 if(operation==='takeGate'){
  const [id,now,ms]=args;
  input(args.length===3&&typeof id==='string'&&id.length<=512&&Number.isSafeInteger(now)&&Number.isSafeInteger(ms)&&ms>=0);
  return transaction(pool,async c=>{
   await c.execute('INSERT INTO provider_gate(id,last) VALUES(?,0) ON DUPLICATE KEY UPDATE last=provider_gate.last',[id]);
   const [r]=await c.execute('UPDATE provider_gate SET last=? WHERE id=? AND last<=?',[now,id,now-ms]);
   return r.changedRows===1;
  });
 }
 if(operation==='batch'){
  input(args.length>0&&args.length<=6);
  const statements=args.map(v=>query(v?.id,v?.args,true));
  return transaction(pool,async c=>{
   const uid=statements[0][1][0];
   if(typeof uid==='string')await c.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[uid]);
   const rows=[];for(const stmt of statements){const [r]=await c.execute(...stmt);rows.push(changes(r));}
   return rows;
  });
 }
 if(operation==='finishTrip'){
  const [now,meters,seconds,score,limit,uid,start,end,id,subject,owner]=args;
  input(args.length===11&&uid===subject&&uid===owner&&typeof uid==='string'&&typeof id==='string'&&[now,meters,seconds,score,limit,start,end].every(Number.isFinite));
  return transaction(pool,async c=>{
   const [[user]]=await c.execute('SELECT consent FROM users WHERE id=? FOR UPDATE',[uid]);
   if(!user?.consent)return {meta:{changes:0}};
   const [[total]]=await c.execute("SELECT COALESCE(SUM(points),0) AS scored FROM journeys WHERE user_id=? AND finished>=? AND finished<? AND status='completed'",[uid,start,end]);
   const points=Math.min(score,Math.max(0,limit-total.scored));
   const [res]=await c.execute("UPDATE journeys SET status='completed',finished=?,meters=?,seconds=?,points=? WHERE id=? AND user_id=? AND status='active'",[now,meters,seconds,points,id,uid]);
   return changes(res);
  });
 }
 input(false);
}
export function bridgeServer(pool,token){
 if(typeof token!=='string'||token.length<32)throw Error('TERRA_MYSQL_BRIDGE_TOKEN precisa ter pelo menos 32 caracteres.');
 const expected=Buffer.from('Bearer '+token);
 return createServer({requestTimeout:10000},async (req,res)=>{
  function send(status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify(data));}
  if(req.url!=='/terra-db'||req.method!=='POST')return send(404,{error:'not_found'});
  const supplied=Buffer.from(req.headers.authorization||'');
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return send(401,{error:'unauthorized'});
  if(req.headers['content-type']!=='application/json')return send(415,{error:'invalid_type'});
  try{
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>16384){send(413,{error:'too_large'});return;}chunks.push(chunk);}
   let payload;try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,{error:'invalid'});}
   const {operation,args}=payload||{};
   return send(200,await command(pool,operation,args));
  }catch(e){
   return send(e.status===400?400:e.code==='ER_DUP_ENTRY'?409:503,{error:e.code==='ER_DUP_ENTRY'?'duplicate':'request_failed'});
  }
 });
}
export function mysqlOptions(value,ca){
 if(!value)throw Error('Defina TERRA_MYSQL_URL.');
 const url=new URL(value),local=['localhost','127.0.0.1','::1','[::1]'].includes(url.hostname);
 if(url.protocol!=='mysql:'||url.search||url.hash||!url.pathname.slice(1))throw Error('TERRA_MYSQL_URL inválida.');
 return {host:url.hostname.replace(/^\[|\]$/g,''),port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:decodeURIComponent(url.pathname.slice(1)),connectionLimit:8,queueLimit:24,connectTimeout:4000,decimalNumbers:true,supportBigNumbers:true,timezone:'Z',...(local&&!ca?{}:{ssl:{rejectUnauthorized:true,verifyIdentity:true,...(ca?{ca:fs.readFileSync(ca)}:{})}})};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {createPool}=await import('mysql2/promise');
 const {TERRA_MYSQL_URL,TERRA_MYSQL_BRIDGE_TOKEN,TERRA_MYSQL_CA_FILE,PORT}=process.env;
 const pool=createPool(mysqlOptions(TERRA_MYSQL_URL,TERRA_MYSQL_CA_FILE));
 const server=bridgeServer(pool,TERRA_MYSQL_BRIDGE_TOKEN);
 server.listen(Number(PORT||8090),'127.0.0.1',()=>console.log('Terra MySQL pronto no loopback.'));
}
