import fs from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';

const path='app/api/[...path]/route.ts';
const tree=ts.createSourceFile(path,fs.readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
const registry={};
function collect(node){
 if(ts.isCallExpression(node)&&(ts.isIdentifier(node.expression)&&node.expression.text==='q'||ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='prepare')){
  const text=node.arguments[0];
  if(ts.isPropertyAccessExpression(node.expression)&&text?.getText(tree)==='sql')return;
  if(!text||(!ts.isStringLiteral(text)&&!ts.isNoSubstitutionTemplateLiteral(text)))throw Error('A consulta precisa ser literal.');
  const source=text.text,id=createHash('sha256').update(source).digest('hex').slice(0,24);
  const sql=source.replace('INSERT OR IGNORE INTO confirmations(alert_id,user_id,created) VALUES(?,?,?)','INSERT INTO confirmations(alert_id,user_id,created) VALUES(?,?,?) ON DUPLICATE KEY UPDATE created=confirmations.created')
   .replace("date(finished/1000,'unixepoch')","DATE_FORMAT(DATE_ADD('1970-01-01', INTERVAL FLOOR(finished/86400000) DAY),'%Y-%m-%d')");
  registry[id]={sql,source};
 }
 ts.forEachChild(node,collect);
}
collect(tree);
const output=JSON.stringify(Object.fromEntries(Object.entries(registry).sort(([a],[b])=>a.localeCompare(b))),null,2)+'\n';
const dest='db/mysql/queries.json';
if(process.argv.includes('--check')){
 if(fs.readFileSync(dest,'utf8')!==output)throw Error('Execute node scripts/generate-mysql-queries.mjs');
}else fs.writeFileSync(dest,output);
