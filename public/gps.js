/* Device location only: never substitutes an IP or a demonstration coordinate. */
(function(root){
'use strict';
function create(env=root){
 const nav=env.navigator||{},doc=env.document||{};
 function failure(code){const e=new Error(code);e.code=code;return e;}
 function check(){
  if(env.isSecureContext===false)throw failure('insecure');
  const policy=doc.permissionsPolicy||doc.featurePolicy;
  if(policy?.allowsFeature?.('geolocation')===false)throw failure('policy');
  if(typeof nav.geolocation?.getCurrentPosition!=='function')throw failure('unsupported');
 }
 function valid(p){const c=p?.coords;return c&&Number.isFinite(c.latitude)&&Math.abs(c.latitude)<=90&&Number.isFinite(c.longitude)&&Math.abs(c.longitude)<=180&&Number.isFinite(c.accuracy)&&c.accuracy>=0&&Number.isFinite(p.timestamp);}
 function once(high,timeout,first,onWaiting){return new Promise((resolve,reject)=>{
  let done=false;
  // The browser's timeout covers acquisition. Give its permission prompt time
  // to resolve before imposing our own limit on a browser that never calls back.
  const timer=env.setTimeout(()=>finish(null,failure('no-response')),first?60000:timeout+2000);
  const hint=first&&onWaiting?env.setTimeout(onWaiting,8000):null;
  function finish(p,e){if(done)return;done=true;env.clearTimeout(timer);if(hint!==null)env.clearTimeout(hint);if(e)reject(e);else if(valid(p))resolve(p);else reject(failure(2));}
  try{nav.geolocation.getCurrentPosition(p=>finish(p),e=>finish(null,e),{enableHighAccuracy:high,timeout,maximumAge:high?0:15000});}catch(e){finish(null,e);}
 });}
 async function locate(onRetry=()=>{},options={}){
  check();const desired=options.accuracy??100;let best=null,lastError=null,attempt=0;
  for(const [high,timeout] of options.navigation?[[true,14000],[false,5000],[true,7000]]:[[false,12000],[true,9500]]){
   const first=attempt++===0;
   if(!first)onRetry(best);
   try{const p=await once(high,timeout,first,options.onWaiting);if(!best||p.coords.accuracy<best.coords.accuracy)best=p;if(best.coords.accuracy<=desired)return best;}
   catch(e){if(e.code===1||e.name==='NotAllowedError'||e.name==='SecurityError')throw e;if(e.code==='no-response'&&first)throw e;lastError=e;}
  }
  if(best)return best;throw lastError||failure(2);
 }
 function watch(success,error){check();let active=true;
  const id=nav.geolocation.watchPosition(p=>{if(active&&valid(p))success(p);},e=>{if(active)error(e);},{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  return()=>{if(active){active=false;nav.geolocation.clearWatch(id);}};
 }
 return{locate,watch};
}
function distanceToRoute(point,coordinates){
 // Local metric projection measures distance to segments, not just sparse vertices.
 const scale=111195,cos=Math.cos(point.lat*Math.PI/180);let best=Infinity;
 const project=c=>[(((c[0]-point.lng+180)%360+360)%360-180)*scale*cos,(c[1]-point.lat)*scale];
 for(let i=1;i<coordinates.length;i++){const a=project(coordinates[i-1]),b=project(coordinates[i]),dx=b[0]-a[0],dy=b[1]-a[1],len=dx*dx+dy*dy,t=len?Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/len)):0;best=Math.min(best,Math.hypot(a[0]+t*dx,a[1]+t*dy));}return best;
}
root.TerraGPS={create,distanceToRoute};
})(globalThis);
