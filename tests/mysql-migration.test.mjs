import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from '../db/mysql/migrate.mjs';
import {mysqlOptions} from '../db/mysql/bridge.mjs';

const target=process.env.TERRA_MYSQL_MIGRATION_TEST_URL;
if(target){
 const {createPool}=await import(process.env.TERRA_MYSQL_TEST_DRIVER||'../db/mysql/node_modules/mysql2/promise.js');
 const pool=createPool(mysqlOptions(target));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'terra-migration-'));
 const file=path.join(temp,'source.sqlite'),db=new DatabaseSync(file);
 try{
  for(const migration of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+migration,'utf8'));
  db.exec("INSERT INTO users(id,name,role,consent,created,ranking_alias) VALUES('a','Júlia 🚴','citizen',1,1700000000000,'ciclista-a'),('b','Caio','manager',0,1700000000001,NULL); INSERT INTO favorites VALUES('f','a','Estação Sé','place',-23.55,-46.63,1700000000000); INSERT INTO alerts VALUES('x','b','obstacle','Calçada danificada',-23.54,-46.62,2,'active',1700000000000,1700086400000); INSERT INTO confirmations VALUES('x','a',1700000000002); INSERT INTO journeys VALUES('j','a','bike','completed',1700000000000,1700000000030,1200.125,30,12); INSERT INTO provider_gate VALUES('test',1700000000000); INSERT INTO mobility_logs VALUES('m','a','car',1700000000000,3700,0,1700000000000);");
  const [[identity]]=await pool.query('SELECT DATABASE() AS db');
  assert.match(identity.db,/^terra_api_test_[a-z0-9]+$/);
  for(const s of fs.readFileSync('db/mysql/schema.sql','utf8').split(';').filter(s=>s.trim()))await pool.query(s);
  assert.deepEqual(await migrate(file,pool),{users:2,favorites:1,alerts:1,confirmations:1,journeys:1,provider_gate:1,mobility_logs:1});
  for(const table of ['users','favorites','alerts','confirmations','journeys','provider_gate','mobility_logs']){
   const sort=table==='confirmations'?'alert_id,user_id':'id';
   const [rows]=await pool.query('SELECT * FROM '+table+' ORDER BY '+sort);
   assert.deepEqual(rows.map(r=>({...r})),db.prepare('SELECT * FROM '+table+' ORDER BY '+sort).all().map(r=>({...r})),table);
  }
  await assert.rejects(migrate(file,pool),/destino tem dados/);
  assert.equal((await pool.query('SELECT COUNT(*) AS n FROM confirmations'))[0][0].n,1);
  console.log('SQLite → MySQL 8.4: sete tabelas, valores, vínculos e recusa de destino preenchido: OK.');
 }finally{db.close();await pool.end();fs.rmSync(temp,{recursive:true,force:true});}
}else console.log('Migração real: defina TERRA_MYSQL_MIGRATION_TEST_URL para ativar o teste.');
