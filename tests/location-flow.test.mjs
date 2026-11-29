import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const nodes=new Map();function node(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,value:'',dataset:{},style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelector(){return node('child')},appendChild(){}});return nodes.get(id)}
const context={console,AbortController,setTimeout,clearTimeout,clearInterval,setInterval(){},navigator:{geolocation:{}},innerWidth:1200,window:{addEventListener(){}},document:{addEventListener(){},body:node("body"),getElementById:node,querySelectorAll:()=>[],createElement:()=>node('created')},TerraGPS:{create:()=>({locate:async()=>({coords:{latitude:12,longitude:13,accuracy:8},timestamp:Date.now()})})},fetch:async()=>{throw Error('network offline')}};
vm.createContext(context);vm.runInContext(fs.readFileSync('public/navigation.js','utf8'),context);vm.runInContext(fs.readFileSync('public/core.js','utf8'),context);context.TerraCore=context.window.TerraCore;vm.runInContext(fs.readFileSync('public/transit.js','utf8'),context);
const source=fs.readFileSync('public/terra.js','utf8').replace('\nboot();','\n');vm.runInContext(source,context);
await vm.runInContext("S.busy=true;routeController=new AbortController();globalThis.oldSignal=routeController.signal;locate()",context);
assert.equal(vm.runInContext('S.from.lat',context),12);assert.equal(vm.runInContext('S.busy',context),false);assert.equal(context.oldSignal.aborted,true);
assert.match(node('gps-status').textContent,/precisão ±8 m/);
// A cancelled stale route cannot unlock or replace a newer request.
vm.runInContext('globalThis.resolveRoute=null;api=()=>new Promise(r=>{resolveRoute=r});S.to={lat:13,lng:14};S.mode="foot";globalThis.oldRequest=findRoutes();',context);
vm.runInContext('clearRoutes();busy(true);resolveRoute({routes:[]});',context);await context.oldRequest;assert.equal(vm.runInContext('S.busy',context),true);
// Stop watching even when server cancellation fails.
vm.runInContext("globalThis.stops=0;S.nav={stop:()=>stops++,session:{id:'test'},ending:false};S.routes=[];api=async()=>{throw Error('offline')};loadMe=async()=>{};",context);
await vm.runInContext('endNavigation(false)',context);assert.equal(vm.runInContext('S.nav',context),null);assert.ok(context.stops>=1);
// Failed save keeps points in memory for an explicit retry, with GPS stopped.
vm.runInContext("S.nav={stop:()=>stops++,session:{id:'test'},points:[{lat:1,lng:1}],ending:false};",context);
await assert.rejects(vm.runInContext('endNavigation(true)',context));assert.equal(vm.runInContext('S.nav.points.length',context),1);assert.equal(node('finish-nav').disabled,false);assert.match(node('nav-stats').textContent,/GPS parado/);
console.log('Fluxo GPS: localização durante cálculo, descarte de resposta antiga, cancelamento offline e nova tentativa de salvar: OK.');
// Live maneuver card uses distance along the road and recalculation replaces the active route.
context.routeFixture={id:'foot-0',mode:'foot',duration:200,geometry:{coordinates:[[13,12],[13.001,12],[13.001,12.001]]},legs:[{steps:[{name:'Rua A',maneuver:{type:'depart',location:[13,12]}},{name:'Rua B',maneuver:{type:'turn',modifier:'left',location:[13.001,12]}},{name:'Destino',maneuver:{type:'arrive',location:[13.001,12.001]}}]}]};
vm.runInContext("S.nav={route:routeFixture,tracker:Nav.tracker(routeFixture),ending:false,offCount:0,offSince:0,recalcAt:0};renderNavigation(S.nav,{lat:12,lng:13.0004,time:Date.now(),accuracy:5})",context);
assert.equal(node('nav-arrow').textContent,'←');assert.match(node('nav-next').textContent,/Rua B/);assert.match(node('nav-remaining').textContent,/restantes/);
vm.runInContext("api=async()=>({routes:[routeFixture]});lastLocation={lat:12,lng:13,accuracy:5,time:Date.now()};",context);await vm.runInContext('recalculate(S.nav,true)',context);assert.equal(vm.runInContext('S.selected',context),'foot-0');assert.equal(node('reroute-nav').disabled,false);
console.log('Interface: seta, rua, distância restante e substituição da rota após recálculo: OK.');

// A GPS response must not overwrite a manually chosen origin.
vm.runInContext("S.nav=null;globalThis.finishGps=null;GPS.locate=()=>new Promise(r=>finishGps=r);globalThis.acquisition=locate();setPoint('origin',{lat:1,lng:2,name:'Origem selecionada'});finishGps({coords:{latitude:4,longitude:5,accuracy:9},timestamp:Date.now()});",context);
await context.acquisition;assert.equal(vm.runInContext('S.from.name',context),'Origem selecionada');
assert.match(node('gps-status').textContent,/mantida/);
vm.runInContext("GPS.locate=async()=>({coords:{latitude:4,longitude:5,accuracy:1800},timestamp:Date.now()})",context);
await vm.runInContext('locate()',context);assert.equal(vm.runInContext('S.from.name',context),'Origem selecionada');
assert.match(node('gps-status').textContent,/marque a origem/);
vm.runInContext("GPS.locate=async()=>{throw Object.assign(Error('denied'),{code:1})};",context);
await vm.runInContext("locate()",context);
assert.match(node('gps-status').textContent,/bloqueada/);
assert.equal(node('map-gps-status').textContent,node('gps-status').textContent);
assert.equal(node('map-gps').hidden,false);
assert.equal(node('gps-open').hidden,false);
assert.equal(node('my-location').disabled,false);
assert.notEqual(node('modal').open,true);
