import registry from './mysql/queries.json';
const bySource=new Map(Object.entries(registry).map(([id,q])=>[q.source,id]));

interface Statement {
 bind(...args:any[]):Statement;
 first():Promise<any>;
 all():Promise<{results:any[]}>;
 run():Promise<{meta:{changes:number}}>;
}

export function database(env:any) {
 if(env.TERRA_DATABASE!=='mysql'){
  const db=env.DB;
  return {
   prepare:(sql:string)=>db.prepare(sql) as Statement,
   batch:(stmts:Statement[])=>db.batch(stmts),
   upsertUser:(id:string,name:string,role:string,created:number)=>db.prepare('INSERT INTO users(id,name,role,created) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET role=excluded.role').bind(id,name,role,created).run(),
   async takeGate(key:string,now:number,ms:number){
    return !!await db.prepare('INSERT INTO provider_gate(id,last) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET last=excluded.last WHERE provider_gate.last<=? RETURNING id').bind(key,now,now-ms).first();
   },
   finishTrip:(args:any[])=>db.prepare("UPDATE journeys SET status='completed',finished=?,meters=?,seconds=?,points=min(?,max(0,?-(SELECT COALESCE(sum(points),0) FROM journeys WHERE user_id=? AND finished>=? AND finished<? AND status='completed'))) WHERE id=? AND user_id=? AND status='active' AND EXISTS(SELECT 1 FROM users WHERE id=? AND consent=1)").bind(...args).run()
  };
 }
 const base=new URL(env.TERRA_MYSQL_BRIDGE_URL);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw new Error('TerraMysqlConfig');
 async function bridge(operation:string,args:any[]){
  const res=await fetch(base,{method:'POST',headers:{Authorization:'Bearer '+env.TERRA_MYSQL_BRIDGE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({operation,args}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!res.ok){
   const err=new Error('TerraMysqlRequest');
   if(res.status===409)Object.assign(err,{code:'ER_DUP_ENTRY'});
   throw err;
  }
  return await res.json() as any;
 }
 const prepared=new WeakMap<Statement,{id:string;args:any[]}>();
 function statement(sql:string,args:any[]=[]):Statement{
  const id=bySource.get(sql);if(!id)throw new Error('TerraMysqlQuery');
  const value={
   bind(...next:any[]){return statement(sql,next);},
   first:()=>bridge('first',[id,args]),
   all:()=>bridge('all',[id,args]),
   run:()=>bridge('run',[id,args]),
  };
  prepared.set(value,{id,args});
  return value;
 }
 return {
  prepare:statement,
  batch:(stmts:Statement[])=>bridge('batch',stmts.map(s=>prepared.get(s))),
  upsertUser:(...args:any[])=>bridge('upsertUser',args),
  takeGate:(...args:any[])=>bridge('takeGate',args),
  finishTrip:(args:any[])=>bridge('finishTrip',args)
 };
}
