import fs from 'node:fs';
import ts from 'typescript';
const opts={compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}};
export const data=s=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,opts).outputText).toString('base64');
export const challengeSource=data(fs.readFileSync('lib/challenge.ts','utf8'));
export const mobilitySource=data(fs.readFileSync('lib/mobility.ts','utf8').replace("'./challenge'",JSON.stringify(challengeSource)));
export const trafficSource=data(fs.readFileSync('lib/sp-traffic.ts','utf8'));
