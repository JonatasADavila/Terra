import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const nodes=new Map();function node(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,value:'',dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelector(){return node('child')},appendChild(){}});return nodes.get(id)}
const context={console,AbortController,setTimeout,clearTimeout,setInterval(){},navigator:{geolocation:{}},innerWidth:1200,window:{addEventListener(){}},document:{addEventListener(){},body:node("body"),getElementById:node,querySelectorAll:()=>[],createElement:()=>node('created')},TerraGPS:{create:()=>({locate:async()=>({coords:{latitude:12,longitude:13,accuracy:8},timestamp:Date.now()})})},fetch:async()=>{throw Error('network offline')}};
vm.createContext(context);vm.runInContext(fs.readFileSync('public/navigation.js','utf8'),context);vm.runInContext(fs.readFileSync('public/core.js','utf8'),context);context.TerraCore=context.window.TerraCore;vm.runInContext(fs.readFileSync('public/transit.js','utf8'),context);
const source=fs.readFileSync('public/terra.js','utf8').replace('\nboot();','\n');vm.runInContext(source,context);

context.setTimeout=(fn)=>{fn();return 1};
vm.runInContext("selectRoute=id=>{S.selected=id;};S.mode='all';S.from={lat:1,lng:1};S.to={lat:2,lng:2};",context);
node('walk-limit').value='25';node('bike-limit').value='40';
context.fixtures={foot:{id:'walk',mode:'foot',duration:1200,distance:1500,geometry:{coordinates:[[1,1],[2,2]]}},bike:{id:'bike',mode:'bike',duration:400,distance:1800,geometry:{coordinates:[[1,1],[2,2]]}},car:{id:'car',mode:'car',duration:300,distance:2200}};
vm.runInContext("api=async(path,method,body)=>({routes:fixtures[body.mode]?[fixtures[body.mode]]:[],coverage:body.mode==='transit'?false:true,message:'Sem cobertura de transporte.'})",context);
vm.runInContext("S.user={name:'Pessoa de teste'}",context);
await vm.runInContext('findRoutes()',context);assert.equal(node('challenge-card').open,true);assert.match(node('challenge-copy').textContent,/Caminhada/);node('challenge-close').onclick();assert.equal(node('challenge-card').open,false);vm.runInContext('showChallenge()',context);assert.equal(node('challenge-card').open,false);vm.runInContext('showChallenge(true)',context);assert.equal(node('challenge-card').open,true);assert.equal(vm.runInContext('S.nav',context),null);assert.equal(vm.runInContext('S.selected',context),'walk');assert.equal(node('eco-recommendation').hidden,false);assert.match(node('eco-recommendation').innerHTML,/Que tal ir a pé/);
node('walk-limit').value='0';node('bike-limit').value='0';await vm.runInContext('findRoutes()',context);assert.match(node('eco-recommendation').innerHTML,/Nenhuma opção sustentável/);assert.doesNotMatch(node('eco-recommendation').innerHTML,/Que tal ir a pé/);vm.runInContext("selectRoute('bike');showChallenge(false,current());",context);assert.equal(node('challenge-card').open,true);assert.match(node('challenge-copy').textContent,/Bicicleta/);assert.match(node('challenge-copy').textContent,/Confira se/);node('challenge-later').onclick();assert.equal(node('challenge-card').open,false);
node('walk-limit').value='15';node('bike-limit').value='20';
context.fixtures.foot.duration=7200;context.fixtures.bike.duration=4800;
await vm.runInContext('findRoutes()',context);
assert.equal(vm.runInContext('S.selected',context),'car');assert.equal(node('challenge-card').open,true);
assert.match(node('challenge-copy').textContent,/Confira se/);node('challenge-later').onclick();
node('walk-limit').value='25';vm.runInContext("api=async()=>{throw Error('Provedor indisponível')}",context);await vm.runInContext('findRoutes()',context);assert.equal(node('eco-recommendation').hidden,true);assert.equal(vm.runInContext('S.selected',context),null);
console.log('Fluxo de recomendação: cálculo multimodal, seleção automática, preferências e falha total: OK.');

// Mobile route selection requires confirmed points, offers a real bike route
// before showing the map, and keeps the alternatives available after dismissal.
context.innerWidth=390;
vm.runInContext("setPhoneView('entry');S.to=null;S.from=null;S.routes=[]",context);
await node('phone-next').onclick();
assert.equal(node('body').dataset.phoneView,'entry');
assert.match(node('phone-entry-status').textContent,/selecione o destino/);
node('bike-limit').value='40';context.fixtures.bike.duration=900;
vm.runInContext("S.from={lat:1,lng:1,name:'Origem'};S.to={lat:2,lng:2,name:'Destino'};api=async(path,method,body)=>({routes:fixtures[body.mode]?[fixtures[body.mode]]:[]})",context);
await node('phone-next').onclick();
assert.equal(node('body').dataset.phoneView,'options');
assert.equal(node('phone-summary').textContent,'Origem → Destino');
assert.equal(node('challenge-title').textContent,'Que tal ir de bicicleta?');
assert.equal(vm.runInContext('S.selected',context),null);
node('challenge-later').onclick();
assert.equal(node('challenge-card').open,false);
assert.equal(node('body').dataset.phoneView,'options');
vm.runInContext("map={invalidateSize(){},getContainer:()=>({style:{}})};fit=()=>{};openRoute('bike');",context);
assert.equal(node('body').dataset.phoneView,'map');
assert.equal(node('body').dataset.phoneMap,'route');
assert.equal(vm.runInContext('S.selected',context),'bike');
node('jump-plan').onclick();
assert.equal(node('body').dataset.phoneView,'options');
node('phone-edit').onclick();
assert.equal(node('body').dataset.phoneView,'entry');
await node('phone-next').onclick();
vm.runInContext("globalThis.startedRoute=null;startNavigation=async()=>{startedRoute=S.selected;}",context);
await node('challenge-start').onclick();
assert.equal(context.startedRoute,'bike');
assert.equal(node('body').dataset.phoneView,'map');
console.log('Fluxo móvel: pontos confirmados, convite de bicicleta, alternativas, mapa e retorno: OK.');

// Show an available route even while another provider is still working.
vm.runInContext("setPhoneView('options');S.mode='all';globalThis.finishCar=null;api=async(p,m,b)=>b.mode==='car'?new Promise(resolve=>finishCar=resolve):{routes:fixtures[b.mode]?[fixtures[b.mode]]:[]};",context);
const pending=vm.runInContext('findRoutes()',context);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(vm.runInContext('S.busy',context),true);
assert.equal(vm.runInContext('S.routes.some(r=>r.mode===\'bike\')',context),true);
vm.runInContext("openRoute('bike');finishCar({routes:[fixtures.car]});",context);
await pending;
assert.equal(node('body').dataset.phoneView,'map');
assert.equal(vm.runInContext('S.selected',context),'bike');
assert.equal(vm.runInContext('S.routes.some(r=>r.mode===\'car\')',context),false);
