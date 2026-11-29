import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {mysqlOptions} from './bridge.mjs';

const tables={
 users:'id,name,role,consent,ranking_alias,created',
 favorites:'id,user_id,name,kind,lat,lng,created',
 alerts:'id,user_id,category,description,lat,lng,severity,status,created,expires',
 confirmations:'alert_id,user_id,created',
 journeys:'id,user_id,mode,status,started,finished,meters,seconds,points',
 provider_gate:'id,last',
 mobility_logs:'id,user_id,mode,traveled_at,meters,replaced_car,created'
};
export async function migrate(source,pool){
 const db=new DatabaseSync(source,{readOnly:true});
 let target;
 const stats={};
 try{
  target=await pool.getConnection();
  db.exec('BEGIN');
  if(db.prepare('PRAGMA foreign_key_check').get())throw Error('A origem SQLite contém vínculos inconsistentes.');
  await target.beginTransaction();
  for(const [table,cols] of Object.entries(tables)){
   const [[dest]]=await target.query('SELECT COUNT(*) AS n FROM '+table);
   if(+dest.n!==0)throw Error('O destino tem dados na tabela '+table+'. Use um banco dedicado vazio.');
   const columns=cols.split(',');
   const insert='INSERT INTO '+table+' ('+cols+') VALUES ('+columns.map(()=>'?').join(',')+')';
   if(table==='mobility_logs'&&!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mobility_logs'").get()){stats[table]=0;continue;}
   const select=db.prepare('SELECT '+cols+' FROM '+table);
   let count=0;
   for(const row of select.iterate()){
    await target.execute(insert,columns.map(c=>row[c]));
    count++;
   }
   stats[table]=count;
  }
  for(const [table,count] of Object.entries(stats)){
   const [[dest]]=await target.query('SELECT COUNT(*) AS n FROM '+table);
   if(+dest.n!==count)throw Error('Contagem divergente em '+table+'.');
  }
  await target.commit();
  return stats;
 }catch(e){
  if(target)await target.rollback();
  if(e.code==='ER_NO_SUCH_TABLE')throw Error('Importe db/mysql/schema.sql antes de migrar.');
  if(e.code||e.errcode)throw Error('A cópia foi revertida: '+(e.code||e.errcode)+'.');
  throw e;
 }finally{db.close();target?.release();}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const file=process.argv[2];
 if(process.argv.length!==3||!file||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){console.error('Uso: node migrate.mjs /caminho/copia.sqlite');process.exitCode=1;}
 else{
  const {createPool}=await import('mysql2/promise');
  const pool=createPool(mysqlOptions(process.env.TERRA_MYSQL_URL,process.env.TERRA_MYSQL_CA_FILE));
  try{console.table(await migrate(file,pool));}catch(e){console.error(e.message);process.exitCode=1;}finally{await pool.end();}
 }
}
