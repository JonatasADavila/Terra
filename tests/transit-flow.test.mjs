import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const nodes=new Map();function node(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,value:'',dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelector(){return node('child')},appendChild(){}});return nodes.get(id)}
const context={console,AbortController,setTimeout,clearTimeout,setInterval(){},navigator:{geolocation:{}},innerWidth:1200,window:{addEventListener(){}},document:{addEventListener(){},body:node("body"),getElementById:node,querySelectorAll:()=>[],createElement:()=>node('created')},TerraGPS:{create:()=>({locate:async()=>({coords:{latitude:12,longitude:13,accuracy:8},timestamp:Date.now()})})},fetch:async()=>{throw Error('network offline')}};
vm.createContext(context);vm.runInContext(fs.readFileSync('public/navigation.js','utf8'),context);vm.runInContext(fs.readFileSync('public/core.js','utf8'),context);context.TerraCore=context.window.TerraCore;vm.runInContext(fs.readFileSync('public/transit.js','utf8'),context);
const source=fs.readFileSync('public/terra.js','utf8').replace('\nboot();','\n');vm.runInContext(source,context);

context.fixture={id:'transit-0',mode:'transit',duration:600,distance:null,refreshToken:'opaque',fetchedAt:new Date().toISOString(),legs:[{name:'U1',walking:false,duration:600,departure:new Date().toISOString(),arrival:new Date(Date.now()+600000).toISOString(),coordinates:[],stopovers:[],from:'A',to:'B'}]};
vm.runInContext("S.routes=[fixture];S.selected=fixture.id;S.mode='transit';",context);
await vm.runInContext("api=async()=>({routes:[{...fixture,cancelled:true}]});refreshTransit()",context);
assert.equal(vm.runInContext('current().cancelled',context),true);assert.match(node('route-detail').innerHTML,/etapa cancelada/);
vm.runInContext("globalThis.resolveRefresh=null;api=()=>new Promise(r=>resolveRefresh=r);globalThis.refresh=refreshTransit()",context);
vm.runInContext("clearRoutes();resolveRefresh({routes:[fixture]})",context);await context.refresh;assert.equal(vm.runInContext('S.routes.length',context),0);
vm.runInContext("S.routes=[fixture];S.selected=fixture.id;api=async()=>{throw Error('offline')}",context);await vm.runInContext('refreshTransit()',context);assert.match(node('transit-update-status').textContent,/consulta anterior/);
console.log('Interface transporte: cancelamento atualizado, resposta antiga descartada e atualização offline explícita: OK.');
