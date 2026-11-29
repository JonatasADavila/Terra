import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const context={};vm.runInNewContext(fs.readFileSync('public/gps.js','utf8'),context);
const fix={coords:{latitude:-23.55,longitude:-46.63,accuracy:15},timestamp:Date.now()};
function setup(answers,extra={}){const calls=[];let stopped=0,watchSuccess;
 const env={isSecureContext:true,setTimeout,clearTimeout,document:{},navigator:{geolocation:{getCurrentPosition(ok,no,opts){calls.push(opts);const v=answers.shift();v?.coords?ok(v):no(v);},watchPosition(ok){watchSuccess=ok;return 42;},clearWatch(id){assert.equal(id,42);stopped++;}}},...extra};
 return{gps:context.TerraGPS.create(env),calls,get stopped(){return stopped},emit(p){watchSuccess(p)}};}
let x=setup([fix]);assert.equal(await x.gps.locate(),fix);assert.equal(x.calls[0].maximumAge,15000);
x=setup([{code:3},fix]);assert.equal(await x.gps.locate(),fix);assert.equal(x.calls.length,2);assert.equal(x.calls[1].enableHighAccuracy,true);
x=setup([{code:1},fix]);await assert.rejects(x.gps.locate(),e=>e.code===1);assert.equal(x.calls.length,1);
x=setup([{code:2},{code:3}]);await assert.rejects(x.gps.locate(),e=>e.code===3);
x=setup([],{isSecureContext:false});await assert.rejects(x.gps.locate(),e=>e.code==='insecure');assert.equal(x.calls.length,0);
x=setup([],{document:{featurePolicy:{allowsFeature:()=>false}}});await assert.rejects(x.gps.locate(),e=>e.code==='policy');
x=setup([fix]);let samples=0;const stop=x.gps.watch(()=>samples++,()=>{});x.emit(fix);stop();stop();x.emit(fix);assert.equal(samples,1);assert.equal(x.stopped,1);
x=setup([{coords:{latitude:NaN,longitude:0,accuracy:1},timestamp:Date.now()},fix]);assert.equal(await x.gps.locate(),fix);
const coarse={...fix,coords:{...fix.coords,accuracy:850}};
x=setup([coarse,fix]);let refining=false;assert.equal(await x.gps.locate(p=>refining=p===coarse),fix);assert.equal(refining,true);
x=setup([coarse,{code:3}]);assert.equal(await x.gps.locate(),coarse);
x=setup([coarse,{code:3},fix]);assert.equal(await x.gps.locate(undefined,{navigation:true}),fix);assert.deepEqual(x.calls.map(v=>v.enableHighAccuracy),[true,false,true]);
x=setup([coarse,{code:1},fix]);await assert.rejects(x.gps.locate(undefined,{navigation:true}),e=>e.code===1);assert.equal(x.calls.length,2);
// A permission decision can take longer than the browser's acquisition timer.
// The first request starts during the tap, and a slow decision never starts a duplicate request.
let timers=new Map(),clock=0,requestCount=0,resolveFix,waiting=0;
const slow=context.TerraGPS.create({
 isSecureContext:true,document:{},
 setTimeout(fn,delay){const id=++clock;timers.set(id,{fn,delay});return id;},
 clearTimeout(id){timers.delete(id);},
 navigator:{geolocation:{getCurrentPosition(ok){requestCount++;resolveFix=ok;}}}
});
const waitingFix=slow.locate(undefined,{onWaiting:()=>waiting++});
assert.equal(requestCount,1);
assert.deepEqual([...timers.values()].map(t=>t.delay),[60000,8000]);
timers.get(2).fn();assert.equal(waiting,1);assert.equal(requestCount,1);
resolveFix(fix);assert.equal(await waitingFix,fix);assert.equal(timers.size,0);
const silent=slow.locate();
timers.get(3).fn();await assert.rejects(silent,e=>e.code==='no-response');assert.equal(requestCount,2);
console.log('GPS: sucesso, fallback, permissão, timeout, HTTPS, incorporação, coordenadas e encerramento: OK.');
assert.ok(context.TerraGPS.distanceToRoute({lat:0,lng:.005},[[0,0],[.01,0]])<1);
assert.ok(context.TerraGPS.distanceToRoute({lat:.002,lng:.005},[[0,0],[.01,0]])>200);
console.log('Distância ao segmento do trajeto (evita falso desvio entre vértices): OK.');
