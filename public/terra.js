'use strict';
const $=id=>document.getElementById(id),C=TerraCore,esc=C.escapeHTML,GPS=TerraGPS.create();
const Nav=TerraNavigation,Voice=Nav.voice();
const Transit=window.TerraTransit;
let L=window.TerraMap||window.L;
let locating=false,startingNavigation=false,originRevision=0,locationCircle,lastLocation,routeController,mapGL,rasterLayer,alertLoading=null,alertSeq=0,lastAlertMove=0,poiCategory="all",basePoiConfig=[];
const icon=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const rewardModes=['foot','bike','scooter'],recordSpeed={foot:4.5,bike:15,scooter:7.5};
const names={scooter:'Patinete elétrico',bike:'Bicicleta',foot:'Caminhada',car:'Carro',transit:'Transporte público'};
const colors={bike:'#1a73e8',foot:'#1a73e8',car:'#1a73e8',transit:'#1a73e8'};
const icons={scooter:'scooter',bike:'bike',foot:'walk',car:'car',transit:'bus'};
const cats={roadwork:'Obras na via',collision:'Colisão',congestion:'Lentidão',cycleway:'Ciclovia bloqueada',lighting:'Iluminação deficiente',crowding:'Lotação extrema',delay:'Atraso no transporte',obstacle:'Obstáculo na via'};
const S={from:{lat:-23.5614,lng:-46.6559,name:'Avenida Paulista, São Paulo'},to:{lat:-23.585,lng:-46.6577,name:'Parque Ibirapuera, São Paulo'},routes:[],selected:null,mode:'all',tab:'plan',busy:false,pick:null,pickData:null,user:null,totals:{trips:0,meters:0,points:0},favorites:[],alerts:[],nav:null,searchSeq:0,routeSeq:0};
let phoneView='entry',phoneMapReturn='entry';
let map,routeLayer,pointLayer,alertLayer,favoriteLayer,transitLayer,heatLayer,locationMarker,toastTimer,alertTimer;
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),4800);}
function modal(html){$('modal-content').innerHTML=html;if(!$('modal').open)$('modal').showModal();}
function closeModal(){$('modal').close();}
$('close-modal').onclick=closeModal;
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
async function api(path,method='GET',body,signal){const r=await fetch('/api/'+path,{method,signal,headers:{'Content-Type':'application/json','X-Terra-Client':'1'},body:body===undefined?undefined:JSON.stringify(body)});let data;try{data=await r.json();}catch{const e=new Error(r.status===401?'Entre na sua conta para continuar.':'O serviço não retornou uma resposta válida. Tente novamente.');e.status=r.status;throw e;}if(!r.ok){const e=new Error(data.error||'Não foi possível concluir.');e.status=r.status;throw e;}return data;}
const safe=fn=>async(...args)=>{try{return await fn(...args);}catch(e){toast(e.message||'Não foi possível concluir.');}};
const km=n=>(n/1000).toLocaleString('pt-BR',{maximumFractionDigits:1});
const date=t=>new Date(t).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'});
const time=t=>t?new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'—';
const current=()=>S.routes.find(r=>r.id===S.selected);
function status(s){$('route-status').textContent=s;}
async function tab(name){if((S.nav||startingNavigation)&&onPhone())return toast('Encerre a navegação antes de trocar de tela.');if(onPhone()){if(S.busy)clearRoutes();cancelPick();setPhoneView('entry');}const wasWide=['sustain','news'].includes(S.tab);S.tab=name;const wide=['sustain','news'].includes(name);document.body.dataset.terraWide=wide?'true':'false';if(wasWide&&!wide&&typeof requestAnimationFrame==='function')requestAnimationFrame(resizeMap);if(name!=='plan')hideChallenge();if(name!=='plan'){spLayer?.clearLayers();spMonitoring=false;}['plan','favorites','community','rewards','sustain','news','dashboard'].forEach(t=>$(t+'-panel').hidden=t!==name);document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===name);b.setAttribute('aria-pressed',String(b.dataset.tab===name));});if(!S.nav)jumpTo(name+'-panel');if(heatLayer&&name!=='dashboard')heatLayer.clearLayers();if(name==='favorites')await loadFavorites();if(name==='community')await loadAlerts();if(name==='rewards')await rewards();if(name==='dashboard')await dashboard();if(wide){const side=document.querySelector('.side-panel');if(side)side.scrollTop=0;window.TerraHub?.open(name);}}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=safe(()=>tab(b.dataset.tab));
function mkIcon(text,type=''){return L.divIcon({className:'',html:`<div class="pin ${type}"><span>${esc(text)}</span></div>`,iconSize:[32,32],iconAnchor:[16,31]});}
function setPins(){if(!map)return;pointLayer.clearLayers();if(S.from)L.marker([S.from.lat,S.from.lng],{icon:mkIcon('A','origin')}).bindTooltip(esc(S.from.name)).addTo(pointLayer);if(S.to)L.marker([S.to.lat,S.to.lng],{icon:mkIcon('B')}).bindTooltip(esc(S.to.name)).addTo(pointLayer);}
function clearRoutes(){hideChallenge();S.routeSeq++;routeController?.abort();routeController=null;busy(false);S.routes=[];S.selected=null;routeLayer?.clearLayers();transitLayer?.clearLayers();$('route-detail').hidden=true;status('');renderRoutes();}
function setPoint(which,p){if(onPhone())$('phone-entry-status').textContent='';if(which==='origin')originRevision++;S[which==='origin'?'from':'to']=p;$(which).value=p.name;S.searchSeq++;$('search-results').innerHTML='';clearRoutes();setPins();}
function initMap(){if(!L){$('map-error').hidden=false;return;}try{map=L.map('map',{zoomControl:false,minZoom:2,maxZoom:19,maxBounds:[[-85,-Infinity],[85,Infinity]],maxBoundsViscosity:1,worldCopyJump:true}).setView([-23.575,-46.661],13);}catch{L=window.L;try{map=L.map('map',{zoomControl:false,minZoom:2,maxZoom:19}).setView([-23.575,-46.661],13);}catch{$('map-error').hidden=false;return;}}
 initBasemap();
 routeLayer=L.layerGroup().addTo(map);pointLayer=L.layerGroup().addTo(map);alertLayer=L.layerGroup().addTo(map);favoriteLayer=L.layerGroup().addTo(map);transitLayer=L.layerGroup().addTo(map);heatLayer=L.layerGroup().addTo(map);setPins();
 map.on('dragstart',()=>{if(S.nav){S.nav.follow=false;$('center-nav').textContent='◎ Retomar acompanhamento';}});
 map.on('moveend',()=>{clearTimeout(alertTimer);if(!S.user||S.nav||!$('show-alerts').checked)return;alertTimer=setTimeout(()=>{if(S.user&&!S.nav){lastAlertMove=Date.now();loadAlerts().catch(()=>{});}},Math.max(900,10000-(Date.now()-lastAlertMove)));});
 map.on('click',e=>{if(!S.pick)return;const p={lat:e.latlng.lat,lng:((e.latlng.lng+180)%360+360)%360-180};p.name=`${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;if(S.pick==='origin-only'){setPoint('origin',p);cancelPick();status('Origem marcada. Confira o destino e calcule a rota.');leavePhoneMap();}else if(S.pick==='destination-only'){setPoint('destination',p);cancelPick();leavePhoneMap();}else if(S.pick==='origin'){setPoint('origin',p);S.pick='destination';$('map-instruction-text').textContent='Agora selecione o destino no mapa.';}else if(S.pick==='destination'){setPoint('destination',p);cancelPick();toast('Pontos definidos. Toque em Encontrar caminhos.');leavePhoneMap();}else if(S.pick==='alert'){cancelPick();leavePhoneMap();alertForm(p);}else if(S.pick==='favorite'){const data=S.pickData;cancelPick();leavePhoneMap();favoriteForm(data?.kind||'place',p);}});
}
function beginPick(kind,data){if(S.busy||S.nav||startingNavigation)return toast('Conclua a consulta ou o percurso atual primeiro.');if(onPhone())openPhoneMap('pick');else closeUrban();if(!map){leavePhoneMap();toast('Mapa indisponível.');return;}closeModal();S.pick=kind;S.pickData=data;$('map-instruction').hidden=false;$('map-instruction-text').textContent=kind==='alert'?'Toque no local do alerta.':kind==='favorite'?'Toque no lugar que deseja salvar.':kind==='destination-only'?'Toque no mapa para escolher o destino.':'Toque no mapa para escolher a origem.';map.getContainer().style.cursor='crosshair';jumpTo('map-stage');}
function cancelPick(){S.pick=null;S.pickData=null;$('map-instruction').hidden=true;if(map)map.getContainer().style.cursor='';}
$('cancel-pick').onclick=()=>{cancelPick();leavePhoneMap();};$('pick-map').onclick=()=>beginPick(onPhone()?'destination-only':'origin');$('new-alert').onclick=()=>beginPick('alert');$('map-report').onclick=()=>beginPick('alert');
$('zoom-in').onclick=()=>map?.zoomIn();$('zoom-out').onclick=()=>map?.zoomOut();$('fit-route').onclick=()=>{const r=current();if(r)fit(r);else if(S.from&&S.to)map?.fitBounds([[S.from.lat,S.from.lng],[S.to.lat,S.to.lng]],{padding:[50,50]});};
const onPhone=()=>innerWidth<801;
function setPhoneView(view,focusId){
 phoneView=view;document.body.dataset.phoneView=view;
 if(!onPhone())return;
 if(view==='map'||focusId)window.scrollTo?.(0,0);
 if(focusId)$(focusId).focus?.({preventScroll:true});
}
function openPhoneMap(kind,r){
 if(!onPhone())return;
 if(kind!=='browse')closeUrban();
 if(phoneView!=='map')phoneMapReturn=phoneView;
 const labels={route:'ETAPA 3 DE 3 · MAPA',pick:'ESCOLHER NO MAPA',browse:'EXPLORAR O MAPA',nav:'NAVEGAÇÃO'};
 $('route-detail').hidden=true;
 $('phone-map-kicker').textContent=labels[kind];
 $('phone-map-title').textContent=kind==='route'||kind==='nav'?names[r?.mode]||'Seu trajeto':kind==='pick'?'Marque um ponto':'Mapa Terra';
 $('jump-plan').hidden=kind==='nav';
 document.body.dataset.phoneMap=kind;
 setPhoneView('map','phone-map-title');
 if(!map){initMap();if(map&&S.user){renderFavorites();renderAlerts();}}
 resizeMap();
}
function alignTripFields(){
 const box=$('origin-row').parentElement;
 if(!box)return;const first=onPhone()?$('destination-row'):$('origin-row');if(box.firstElementChild!==first){box.insertBefore(first,box.firstElementChild);const line=box.querySelector('.connector-line'),swap=$('swap');box.insertBefore(line,first.nextElementSibling);box.insertBefore(swap,line.nextElementSibling);}
}
function resizeMap(){map?.invalidateSize?.({pan:false});}
function leavePhoneMap(){
 if(!onPhone()||phoneView!=='map'||S.nav)return;
 setPhoneView(phoneMapReturn, S.tab==='plan'?(phoneMapReturn==='options'?'phone-option-title':'phone-entry-title'):undefined);
}
function openRoute(id){
 if(startingNavigation)return;
 if(S.busy){S.routeSeq++;routeController?.abort();routeController=null;busy(false);status('Trajeto selecionado.');}
 if(onPhone()){const r=S.routes.find(x=>x.id===id);if(!r)return;openPhoneMap('route',r);}
 selectRoute(id);
 if(!onPhone())showChallenge(false,current());
}
function openPhoneRouteStep(){
 if(S.busy||S.nav||startingNavigation||locating){$('phone-entry-status').textContent='Aguarde a consulta ou a localização antes de continuar.';return;}
 const field=!S.to?'destination':!S.from?'origin':null;
 if(field){
  const input=$(field);$('phone-entry-status').textContent=field==='destination'?'Digite e selecione o destino para continuar.':'Confirme a origem pelo GPS ou pela busca.';
  input.focus?.();if(input.value.trim().length>=3)return search(field);return;
 }
 if(C.haversine(S.from,S.to)<30){$('phone-entry-status').textContent='Escolha origem e destino a pelo menos 30 metros de distância.';return;}
 $('phone-entry-status').textContent='';
 $('phone-summary').textContent=S.from.name+' → '+S.to.name;
 setMode('all');
 setPhoneView('options','phone-option-title');
 return findRoutes(true);
}
function jumpTo(id){if(onPhone())$(id).scrollIntoView?.({block:'start',behavior:'instant'});}
function embedded(){return window.top!==window.self;}
function gpsStatus(message,state='idle'){
 for(const id of ['gps-status','map-gps-status']){$(id).textContent=message;$(id).dataset.state=state;}
 $('map-gps').hidden=state==='idle'||!!S.nav;
 $('map-gps-help').hidden=state!=='error'&&state!=='loading';
 $('gps-open').hidden=!embedded()&&state!=='error';
}
function showLocation(p,center=false){
 const point={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,time:p.timestamp};lastLocation=point;
 if(map){const ll=[point.lat,point.lng];if(!locationMarker){locationCircle=L.circle(ll,{radius:point.accuracy,weight:1,color:'#367ece',fillOpacity:.09}).addTo(map);locationMarker=L.circleMarker(ll,{radius:7,color:'#fff',weight:3,fillColor:'#367ece',fillOpacity:1}).bindTooltip('Sua localização').addTo(map);}else{locationMarker.setLatLng(ll);locationCircle.setLatLng(ll).setRadius(point.accuracy);}if(center)map.setView(ll,point.accuracy>1000?12:point.accuracy>100?14:16);}
 gpsStatus(`Localização ${point.accuracy>100?'aproximada':'encontrada'} · precisão ±${Math.round(point.accuracy)} m · ${time(point.time)}`,point.accuracy>100?'warning':'ready');return point;
}
function gpsMessage(error){
 const code=error?.code;
 if(!error)return 'Você pode planejar digitando a origem ou marcando um ponto no mapa.';
 if(code==='policy'||(embedded()&&(code===1||error.name==='NotAllowedError'||error.name==='SecurityError')))return 'A localização está bloqueada nesta visualização. Abra o link diretamente no Chrome ou Safari.';
 if(code==='insecure')return 'A localização precisa de uma conexão HTTPS. Abra o link original do Terra.';
 if(code==='unsupported')return 'Este navegador não oferece localização. Abra o link no Chrome ou Safari.';
 if(code===1||error.name==='NotAllowedError'||error.name==='SecurityError')return 'A localização foi bloqueada. Libere a localização para o Terra nas permissões do navegador e confira se ela está ligada no aparelho.';
 if(code==='no-response')return 'O navegador não respondeu. Se o aviso de permissão estiver aberto, responda e toque em Minha localização novamente.';
 if(code===3)return 'O GPS demorou a responder. Confira se a localização do aparelho está ligada e tente novamente.';
 return 'O aparelho não conseguiu obter uma posição. Verifique se a localização está ativada e tente novamente.';
}
function gpsHelp(error,retry=locate){
 const message=gpsMessage(error);
 if(error)gpsStatus(message,'error');
 modal(`<h2>Localização do Terra</h2><p>${message}</p><ol class="gps-help"><li>Se abriu pelo WhatsApp ou outro app, use o menu dele para <strong>abrir no navegador</strong> ou copie o endereço para o Chrome ou Safari.</li><li>Nas permissões do site, permita <strong>Localização</strong>. Ative também os serviços de localização do próprio aparelho.</li><li>Se o sinal estiver fraco, tente perto de uma janela ou em área aberta.</li></ol><a class="secondary gps-external" href="/" target="_blank" rel="noopener">Abrir Terra em outra aba ↗</a><button class="primary" id="retry-gps">Tentar localização novamente</button><button class="secondary" id="manual-gps">Marcar só a origem no mapa</button><p class="small">Origem manual permite calcular o caminho. A navegação ao vivo e o registro de pontos precisam de localização do aparelho.</p>`);
 $('retry-gps').onclick=safe(async()=>{closeModal();await retry();});$('manual-gps').onclick=pickManualOrigin;
}
function pickManualOrigin(){if(S.nav||startingNavigation){toast('Encerre o percurso ou aguarde o GPS antes de alterar a origem.');return;}originRevision++;if(S.busy)clearRoutes();if(onPhone()&&S.tab==='plan'&&phoneView==='map'){phoneMapReturn='entry';}beginPick('origin-only');}
async function locate(centerOnly=false){
 if(locating||startingNavigation)return;
 if(S.nav){if(lastLocation){map?.setView([lastLocation.lat,lastLocation.lng],16);toast('Localização mais recente centralizada.');}else toast('Aguardando o sinal do percurso.');return;}
 const revision=originRevision;
 const stillCurrent=()=>centerOnly===true?phoneView==='map':revision===originRevision&&!S.pick;
 locating=true;$('my-location').disabled=true;$('locate-map').disabled=true;$('my-location').textContent='Buscando localização…';
 gpsStatus('Buscando sua localização. Se o navegador pedir, toque em Permitir.','loading');
 try{
  const p=await GPS.locate(best=>{if(stillCurrent())gpsStatus(best?'Posição aproximada encontrada. Tentando melhorar a precisão…':'Tentando uma nova leitura da localização…','loading');},{onWaiting:()=>{if(stillCurrent())gpsStatus('Ainda aguardando. Se não aparecer um pedido de permissão, confira a Ajuda com GPS.','loading');}});
  if(S.nav||!stillCurrent()){gpsStatus('A origem escolhida foi mantida.','idle');return;}
  const point=showLocation(p,true);if(centerOnly===true)return;if(point.accuracy>1000){gpsStatus(`A estimativa tem precisão de ±${Math.round(point.accuracy)} m. Digite seu endereço ou marque a origem no mapa.`,'warning');return;}
  setPoint('origin',{lat:point.lat,lng:point.lng,name:'Minha localização'});$('city-label').textContent='Sua região';status(point.accuracy>100?'Origem aproximada. Confira o pino antes de seguir.':'Origem atualizada. Escolha o destino e encontre seu caminho.');
 }catch(e){
  gpsStatus(stillCurrent()?gpsMessage(e):'A origem escolhida foi mantida.',stillCurrent()?'error':'idle');
 }finally{
  locating=false;$('my-location').disabled=false;$('locate-map').disabled=false;$('my-location').textContent='◎ Minha localização';
 }
}
$('my-location').onclick=()=>locate();$('locate-map').onclick=()=>locate(onPhone());$('gps-help').onclick=()=>gpsHelp();$('map-gps-help').onclick=()=>gpsHelp(undefined,()=>locate(onPhone()));$('manual-origin').onclick=pickManualOrigin;
$('phone-next').onclick=safe(openPhoneRouteStep);
$('phone-edit').onclick=()=>{if(S.busy)clearRoutes();setPhoneView('entry','phone-entry-title');};
$('phone-browse').onclick=()=>{if(S.busy||S.nav||startingNavigation)return;openPhoneMap('browse');};
$('jump-plan').onclick=()=>{if(startingNavigation)return toast('Aguarde a localização antes de voltar.');cancelPick();leavePhoneMap();};
window.addEventListener('resize',()=>{alignTripFields();if(!onPhone()&&!map)initMap();});
if(embedded())$('gps-open').hidden=false;
async function search(which){if(S.busy||S.nav||startingNavigation)return;const val=$(which).value.trim(),id=++S.searchSeq;const coords=C.parseCoordinates(val);if(coords){setPoint(which,coords);status(which==='origin'?'Origem definida. Confira o destino e calcule a rota.':'Destino definido. Encontre seus caminhos.');return;}if(val.length<3){toast('Digite endereço, cidade e país.');return;}$('search-results').textContent='Procurando lugares…';try{const places=await api('search?q='+encodeURIComponent(val));if(id!==S.searchSeq)return;$('search-results').innerHTML='';if(!places.length){$('search-results').textContent='Nenhum resultado. Tente cidade e país, ou escolha no mapa.';return;}$('search-results').textContent=which==='origin'?'Selecione a origem correta:':'Selecione o destino correto:';places.forEach(p=>{const b=document.createElement('button');b.className='search-option';b.textContent=p.name;b.onclick=()=>{setPoint(which,p);map?.setView([p.lat,p.lng],14);$('city-label').textContent=p.name.split(',').slice(0,2).join(',');status(which==='origin'?'Origem selecionada. Confira o destino e calcule a rota.':'Destino selecionado. Toque em Encontrar caminhos.');};$('search-results').appendChild(b);});}catch(e){if(id===S.searchSeq)$('search-results').textContent=e.message;}}
for(const b of document.querySelectorAll('[data-search]'))b.onclick=()=>search(b.dataset.search);
for(const id of ['origin','destination']){$(id).oninput=()=>{if(id==='origin')originRevision++;S.searchSeq++;S[id==='origin'?'from':'to']=null;clearRoutes();setPins();$('search-results').innerHTML='';};$(id).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search(id);}};}
$('swap').onclick=()=>{if(S.busy||S.nav||startingNavigation)return;originRevision++;[S.from,S.to]=[S.to,S.from];const v=$('origin').value;$('origin').value=$('destination').value;$('destination').value=v;clearRoutes();setPins();};
function busy(v){S.busy=v;$('find-routes').disabled=v;$('find-routes').innerHTML=v?'Encontrando seus caminhos…':'Encontrar caminhos <span>→</span>';for(const id of ['origin','destination','swap'])$(id).disabled=v||!!S.nav;}
function setMode(mode){hideChallenge();S.mode=mode;document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('selected',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode));});$('transit-options').hidden=mode!=='transit';renderRoutes();if(mode==='transit')loadTransitStatus();else {$('sp-transit-panel').hidden=true;spLayer?.clearLayers();spMonitoring=false;}}
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{if(S.nav||S.busy||startingNavigation){toast('Aguarde o cálculo ou encerre o percurso para trocar de modo.');return;}setMode(b.dataset.mode);if(onPhone()&&S.mode!=='transit')status(S.mode==='all'||S.routes.some(r=>r.mode===S.mode)?'':'Toque em Encontrar caminhos para calcular este meio de transporte.');if(S.mode==='transit'&&!S.routes.some(r=>r.mode==='transit')){S.selected=null;routeLayer?.clearLayers();transitLayer?.clearLayers();$('route-detail').hidden=true;status('Calcule o transporte público para consultar linhas e conexões dentro do Terra.');}else if(S.mode!=='all'){const r=S.routes.find(r=>r.mode===S.mode);if(r){if(onPhone()){$('route-detail').hidden=true;}else{selectRoute(r.id);showChallenge(false,r);}}else{S.selected=null;routeLayer?.clearLayers();transitLayer?.clearLayers();$('route-detail').hidden=true;}}};
async function findRoutes(mobileOffer=false){
 if(S.busy||startingNavigation)return;
 if(S.nav){toast('Encerre o acompanhamento atual primeiro.');return;}
 if(!S.from){status('Escolha um resultado para confirmar a origem.');$('origin').focus?.();return search('origin');}
 if(!S.to){status('Escolha um resultado para confirmar o destino.');$('destination').focus?.();return search('destination');}
 if(C.haversine(S.from,S.to)<30){status('Escolha pontos a pelo menos 30 metros de distância.');return;}
 spMonitoring=false;spSequence++;spLayer?.clearLayers();cancelPick();clearRoutes();
 const seq=S.routeSeq,controller=new AbortController();routeController=controller;
 const from={...S.from},to={...S.to},mode=S.mode;
 const types=mode==='all'?['foot','bike','transit','car']:[mode];
 const wantScooter=mode==='all'&&$('use-scooter').checked;
 const slots=new Map(), failures=new Map();
 let coverageMessage='';
 busy(true);
 status('Calculando '+(types.length===1?names[mode].toLowerCase():'as opções de trajeto')+'…');
 try{
  await Promise.all(types.map(async type=>{
   try{
    const data=await api('route','POST',{from,to,mode:type,includeScooter:type==='bike'&&wantScooter||undefined,departure:type==='transit'&&$('departure').value?new Date($('departure').value).toISOString():undefined},controller.signal);
    if(seq!==S.routeSeq)return;
    if(data.coverage===false)coverageMessage=data.message;
    slots.set(type,data.routes);
    if(type==='bike'&&wantScooter)slots.set('scooter',data.scooterRoutes||[]);
    S.routes=(wantScooter?['foot','bike','scooter','transit','car']:types).flatMap(t=>slots.get(t)||[]);
    if(types.length>1&&S.routes.length)status('Já encontramos opções. Conferindo as restantes…');
    renderRoutes();
   }catch(e){if(seq===S.routeSeq&&e.name!=='AbortError')failures.set(type,names[type]+': '+e.message);}
  }));
  if(seq!==S.routeSeq)return;
  status([coverageMessage,...types.map(t=>failures.get(t))].filter(Boolean).join(' ')||(S.routes.length?(S.routes.some(eligibleChallenge)?'Rotas disponíveis. Selecione uma alternativa ou inicie um desafio.':'Rotas disponíveis. Não há trajeto ativo calculado para um desafio nesta busca.'):'Nenhum itinerário encontrado. Tente outros pontos ou horário.'));
 }finally{
  if(seq===S.routeSeq){
   routeController=null;busy(false);renderRoutes();
   if(!S.selected&&S.routes.length&&!onPhone()){
    const recommendation=ecoRanking(),pick=recommendation.best||recommendation.ranked[0];if(pick)selectRoute(pick.id);
   }
   const invite=onPhone()?mobileOffer&&(Number($('bike-limit').value)>0&&S.routes.find(r=>r.mode==='bike'&&eligibleChallenge(r))||suggestedChallenge()):eligibleChallenge(current())?current():suggestedChallenge();
   if(invite)showChallenge(false,invite);
  }
 }
}
$('find-routes').onclick=safe(()=>findRoutes());
function ecoRanking(){return C.recommend(S.routes.filter(r=>S.mode==='all'||r.mode===S.mode),{walkMinutes:Number($('walk-limit').value||25),bikeMinutes:Number($('bike-limit').value||40),hasBike:$('bike-limit').value!=='0',hasScooter:S.mode==='scooter'||$('use-scooter').checked===true});}
function renderAdvice(result){const box=$('eco-recommendation');box.hidden=!S.routes.length||S.busy;if(box.hidden)return;const r=result.best;box.innerHTML=r?`<span class="section-kicker">SUGESTÃO TERRA · ${esc(names[r.mode].toUpperCase())}</span><h3>${r.mode==='foot'?'Um bom caminho começa a pé.':r.mode==='bike'?'Mais pedal, menos combustível.':'Compartilhe o caminho.'}</h3><p>${esc(C.advice(r,S.routes))}</p><button class="secondary" id="choose-eco">${r.id===S.selected?'✓ Sugestão no mapa':'Ver caminho recomendado →'}</button>`:'<h3>Vamos respeitar seu ritmo.</h3><p>Nenhuma opção sustentável calculada cabe nas suas preferências atuais. Compare os trajetos abaixo, ajuste seus limites ou consulte o transporte público da região. O carro fica como referência, sem forçar uma caminhada ou pedal longo.</p>';box.innerHTML+='<p class="eco-limits">Sem trânsito ao vivo: não podemos afirmar qual rua está menos congestionada. Caminhada e bike reduzem a dependência do carro, mas cruzamentos e vias compartilhadas ainda podem ter trânsito. Recomendação por tempo e distância; relevo, clima e segurança não foram avaliados. Veja as estimativas separadas em Comparar custos diretos.</p>';const invite=eligibleChallenge(r)?r:suggestedChallenge();if(invite){box.innerHTML+='<button class="inline challenge-reopen" id="challenge-reopen">Ver desafio deste trajeto →</button>';$('challenge-reopen').onclick=()=>showChallenge(true,invite); }if(r)$('choose-eco').onclick=()=>{if(S.nav)return toast('Encerre o percurso para mudar de trajeto.');openRoute(r.id);};}
for(const id of ['walk-limit','bike-limit','use-scooter'])$(id).onchange=()=>{if(S.nav)return;hideChallenge();renderRoutes();const r=ecoRanking().best;if(r&&!S.busy&&!onPhone()){selectRoute(r.id);showChallenge(true);}};
function renderCosts(){
 const box=$('route-cost');box.hidden=!S.routes.length||S.busy;if(box.hidden)return;
 const car=S.routes.find(r=>r.mode==='car'),co2=car?C.gasolineCo2(car.distance,Number($('fuel-economy').value)):null;
 $('co2-estimate').textContent=co2===null?'Informe o consumo do carro para estimar o CO₂ do trajeto.':`Carro: cerca de ${co2.toLocaleString('pt-BR',{maximumFractionDigits:2})} kg de CO₂ no escapamento (cenário com gasolina C e 30% de etanol). A pé ou de bicicleta: zero emissão de escapamento.`;
 const routes=S.routes.filter(r=>r.mode!=='scooter'||S.mode==='scooter'||$('use-scooter').checked);
 const values=C.directCosts(routes,{fuelPrice:$('fuel-price').value,fuelEconomy:$('fuel-economy').value,scooterCost:$('scooter-cost').value,bikeOwned:$('bike-limit').value!=='0'});
 const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});const grouped=new Map();for(const v of values)if(!grouped.has(v.mode))grouped.set(v.mode,v.amount);
 $('cost-result').innerHTML=grouped.size?`<dl>${[...grouped].map(([mode,amount])=>`<div><dt>${names[mode]}</dt><dd>${currency.format(amount)}</dd></div>`).join('')}</dl>`:'<p class="small">Nenhum custo informado para as alternativas encontradas.</p>';
}
for(const id of ['fuel-price','fuel-economy','scooter-cost'])$(id).oninput=renderCosts;
function renderRoutes(){renderCosts();const recommendation=ecoRanking(),routes=recommendation.ranked;renderAdvice(recommendation);$('routes').innerHTML='';$('result-count').textContent=routes.length?routes.length+' ALTERNATIVAS':'ROTAS REAIS';$('route-empty').hidden=routes.length>0||S.busy;routes.forEach((r,i)=>{const t=C.duration(r.duration),b=document.createElement('button');b.className='route-card'+(r.id===S.selected?' active':'');b.setAttribute('aria-pressed',String(r.id===S.selected));const transit=r.mode==='transit';const sub=transit?r.legs.filter(l=>!l.walking).map(l=>l.name).join(' → '):C.km(r.distance)+' · '+(r.mode==='car'?'Sem trânsito ao vivo':'Rota pelas vias');const badge=r.cancelled?'Viagem com cancelamento':r.id===recommendation.best?.id?'✳ Sugestão para você':r.mode==='car'?'Referência de carro':transit?r.transfers+' transferência'+(r.transfers!==1?'s':''):'Sem emissão direta de escapamento';b.innerHTML=`<div class="route-card-top"><span class="mode-icon ${r.mode==='car'?'blue':r.mode==='foot'?'gold':''}">${icon(icons[r.mode])}</span><div><div class="route-title">${names[r.mode]}${r.id.endsWith('-1')&&!transit?' · alternativa':''}</div><div class="route-sub">${esc(sub)}</div></div><span class="route-time">${t.value}<small>${t.unit}</small></span></div><div class="route-card-bottom"><span class="tag ${r.mode==='car'?'blue':''}">${esc(badge)}</span><span class="selected-label">${r.id===S.selected?'✓ No mapa':'Ver trajeto ↗'}</span></div>${transit?`<div class="route-alternative">${Transit.clock(r.legs[0].departure)} → ${Transit.clock(r.legs.at(-1).arrival)} · ${esc(Transit.fare(r))} · horário local de Berlim</div>`:''}`;b.onclick=()=>{if(S.nav){toast('Encerre o percurso para mudar de trajeto.');return;}openRoute(r.id);};$('routes').appendChild(b);});}
function fit(r){if((onPhone()&&phoneView!=='map')||!map||!r.geometry?.coordinates?.length)return;map.fitBounds(L.latLngBounds(r.geometry.coordinates.map(p=>[p[1],p[0]])),{paddingTopLeft:onPhone()?[22,105]:[45,85],paddingBottomRight:onPhone()?[60,34]:[80,175],maxZoom:16});}
function instruction(s={}){const m=s.maneuver||{},d={left:'à esquerda',right:'à direita','slight left':'levemente à esquerda','slight right':'levemente à direita','sharp left':'acentuadamente à esquerda','sharp right':'acentuadamente à direita',straight:'em frente',uturn:'fazendo o retorno'};let text=m.type==='depart'?'Inicie seu trajeto':m.type==='arrive'?'Você chegou ao destino':['roundabout','rotary'].includes(m.type)?'Entre na rotatória'+(m.exit?' e use a saída '+m.exit:''):m.type==='turn'?'Vire '+(d[m.modifier]||''):m.type==='fork'?'Mantenha-se '+(d[m.modifier]||'em frente'):'Siga '+(d[m.modifier]||'em frente');return text+(s.name?' pela '+s.name:'');}
function selectRoute(id,focus=true){const r=S.routes.find(x=>x.id===id);if(!r)return;S.selected=id;renderRoutes();routeLayer?.clearLayers();transitLayer?.clearLayers();if(map){S.routes.filter(x=>x.id!==id&&x.mode===r.mode).forEach(x=>{if(x.geometry?.coordinates?.length)L.polyline(x.geometry.coordinates.map(c=>[c[1],c[0]]),{color:'#9abbea',weight:4,opacity:.65}).on('click',()=>{if(!S.nav)selectRoute(x.id);}).addTo(routeLayer);});if(r.mode==='transit'){for(const leg of r.legs){if(leg.coordinates?.length>1)L.polyline(leg.coordinates.map(c=>[c[1],c[0]]),{color:leg.color||'#1a73e8',weight:leg.walking?4:6}).addTo(routeLayer);for(const p of leg.stopovers||[])if(Number.isFinite(p.lat)&&Number.isFinite(p.lng))L.marker([p.lat,p.lng],{icon:mkIcon('T','station')}).bindTooltip(esc(p.name||'Parada')).addTo(transitLayer);}}else{const pts=r.geometry.coordinates.map(c=>[c[1],c[0]]);L.polyline(pts,{color:'#1a73e8',weight:6,opacity:1}).addTo(routeLayer);}if(focus&&!onPhone())fit(r);}
const transit=r.mode==='transit';const steps=transit?r.legs.map((l,i)=>`<li><span class="step-number">${i+1}</span><div class="step-text"><strong>${esc(l.walking?'Caminhe':l.name)}</strong> · ${esc(l.from)} → ${esc(l.to)}<small>${time(l.departure)}–${time(l.arrival)} · ${l.cancelled?'CANCELADO':l.realtime?'Previsão fornecida pelo operador':'Horário programado'}${l.stopovers?.length?' · '+l.stopovers.length+' paradas':''}</small></div></li>`).join(''):r.legs.flatMap(l=>l.steps).map((s,i)=>`<li><span class="step-number">${Nav.arrow(s)}</span><div class="step-text">${esc(instruction(s))}<small>${s.distance<1000?Math.round(s.distance)+' m':C.km(s.distance)}</small></div></li>`).join('');
$('route-detail').hidden=false;$('route-detail').innerHTML=`<div class="detail-head"><span class="mode-icon">${icon(icons[r.mode])}</span><div><h3>${names[r.mode]}${r.distance?' · '+C.km(r.distance):''}</h3><p>${esc(r.source)}${r.snapped?' · Ponto ajustado à via':''}</p></div><div class="detail-actions"><button class="secondary" id="save-destination" title="Salvar destino">☆ Salvar</button><button class="secondary" id="toggle-steps">Etapas ↓</button>${transit?'':`<button class="mini-primary" id="start-nav">Navegar com voz →</button>`}</div></div><div id="steps-box" ${transit?'':'hidden'}>${transit?Transit.detail(r):`<ol class="steps">${steps}</ol>`}<p class="detail-disclaimer">${transit?'Previsões do operador quando disponíveis; horários programados nos demais casos. Consulte a data da última atualização.':'Acompanhamento GPS dentro do Terra. Confira a sinalização e as condições da via; o aplicativo não considera trânsito ao vivo.'}</p></div>`;
$('save-destination').onclick=()=>favoriteForm('place',S.to);$('toggle-steps').onclick=()=>{$('steps-box').hidden=!$('steps-box').hidden;$('toggle-steps').textContent=$('steps-box').hidden?'Etapas ↓':'Etapas ↑';if(onPhone())resizeMap();};if(!transit){$('start-nav').onclick=safe(()=>startNavigation());if(eligibleChallenge(r)){const b=document.createElement('button');b.className='secondary detail-challenge';b.textContent='Fazer este trajeto como desafio';b.onclick=()=>showChallenge(true,r);$('route-detail').querySelector('.detail-actions').appendChild(b);}}else bindTransit(r);if(onPhone()&&phoneView==='map'){resizeMap();if(focus)fit(r);}}
async function loadMe(){const data=await api('me');S.user=data.user;S.totals=data.totals;$('profile-name').textContent=S.user.name.split(' ')[0];$('profile-initial').textContent=S.user.name.charAt(0).toUpperCase();$('manager-nav').hidden=S.user.role!=='manager';}
async function loadFavorites(){const list=$('favorites-list');list.innerHTML='<p class="small">Carregando seus lugares…</p>';S.favorites=await api('favorites');renderFavorites();}
function renderFavorites(){favoriteLayer?.clearLayers();$('favorites-list').innerHTML='';for(const kind of ['home','work']){const f=S.favorites.find(f=>f.kind===kind);$('save-'+kind).querySelector('small').textContent=f?f.name:'Adicionar endereço';}
if(!S.favorites.length)$('favorites-list').innerHTML='<div class="empty-card"><div class="empty-symbol">☆</div><h3>Guarde seus próximos destinos.</h3><p>Adicione casa, trabalho ou aquele lugar que você quer conhecer.</p></div>';
for(const f of S.favorites){const card=document.createElement('div');card.className='place-card';card.innerHTML=`<div class="place-card-head"><span class="place-icon">${f.kind==='home'?'⌂':f.kind==='work'?'▣':'☆'}</span><div><h3>${esc(f.name)}</h3><span class="small">${f.kind==='home'?'Casa':f.kind==='work'?'Trabalho':'Lugar favorito'}</span></div></div><div class="card-actions"><button class="secondary">Traçar caminho →</button><button class="delete" aria-label="Excluir ${esc(f.name)}">Excluir</button></div>`;card.querySelector('.secondary').onclick=safe(async()=>{if(S.busy||S.nav){toast('Finalize a consulta ou percurso primeiro.');return;}setPoint('destination',{lat:f.lat,lng:f.lng,name:f.name});await tab('plan');map?.setView([f.lat,f.lng],14);toast('Destino definido. Confira sua origem e calcule.');});card.querySelector('.delete').onclick=safe(async()=>{await api('favorites/'+f.id,'DELETE');await loadFavorites();toast('Lugar removido.');});$('favorites-list').appendChild(card);if(map)L.marker([f.lat,f.lng],{icon:mkIcon('☆','favorite')}).bindTooltip(esc(f.name)).addTo(favoriteLayer);}}
function favoriteForm(kind='place',p=null){let chosen=p;modal(`<h2>${kind==='home'?'Onde é sua casa?':kind==='work'?'Seu lugar de trabalho.':'Salve um lugar especial.'}</h2><p>O endereço fica privado na sua conta.</p><label for="fav-search">BUSCAR ENDEREÇO OU LUGAR</label><div class="input-line"><input id="fav-search" placeholder="Endereço, cidade e país" value="${esc(p?.name||'')}"><button class="secondary" id="fav-search-btn">Buscar</button></div><div id="fav-search-results"></div><button class="inline" id="fav-pick" style="margin-top:10px">Ou escolher no mapa ↗</button><label for="fav-name">NOME DO LUGAR</label><input id="fav-name" maxlength="140" value="${esc(kind==='home'?'Casa':kind==='work'?'Trabalho':p?.name?.split(',')[0]||'')}"><button class="primary" id="fav-save">Salvar lugar <span>☆</span></button>`);
$('fav-search').oninput=()=>{chosen=null;};$('fav-search-btn').onclick=safe(async()=>{const val=$('fav-search').value.trim();const coords=C.parseCoordinates(val);const result=coords?[coords]:await api('search?q='+encodeURIComponent(val));$('fav-search-results').innerHTML='';if(!result.length)$('fav-search-results').textContent='Nenhum resultado.';for(const item of result){const b=document.createElement('button');b.className='search-option';b.textContent=item.name;b.onclick=()=>{chosen=item;$('fav-search').value=item.name;$('fav-search-results').innerHTML='';if(!$('fav-name').value)$('fav-name').value=item.name.split(',')[0];};$('fav-search-results').appendChild(b);}});$('fav-pick').onclick=()=>beginPick('favorite',{kind});$('fav-save').onclick=safe(async()=>{if(!chosen){toast('Busque e selecione um endereço ou escolha no mapa.');return;}const name=$('fav-name').value.trim();if(!name){toast('Dê um nome ao lugar.');return;}const b=$('fav-save');b.disabled=true;try{await api('favorites','POST',{...chosen,name,kind});closeModal();await loadFavorites();toast('Lugar salvo na sua conta.');}finally{b.disabled=false;}});}
$('new-favorite').onclick=()=>favoriteForm();$('save-home').onclick=()=>{const f=S.favorites.find(f=>f.kind==='home');f?useFavorite(f):favoriteForm('home');};$('save-work').onclick=()=>{const f=S.favorites.find(f=>f.kind==='work');f?useFavorite(f):favoriteForm('work');};function useFavorite(f){if(S.busy||S.nav)return toast('Finalize o percurso atual.');setPoint('destination',{lat:f.lat,lng:f.lng,name:f.name});safe(()=>tab('plan'))();}
async function loadAlerts(){if(alertLoading)return alertLoading;const seq=++alertSeq;alertLoading=(async()=>{let params='';if(map){const b=map.getBounds();params='?'+new URLSearchParams({north:String(Math.min(90,b.getNorth())),south:String(Math.max(-90,b.getSouth())),west:String(Math.max(-180,b.getWest())),east:String(Math.min(180,b.getEast()))});}const alerts=await api('alerts'+params);if(seq!==alertSeq)return;if(JSON.stringify(alerts)!==JSON.stringify(S.alerts)) {S.alerts=alerts;renderAlerts();}else if(!$('alerts-list').innerHTML)renderAlerts();if(urbanMode==='traffic')redrawUrban();})();try{return await alertLoading;}finally{alertLoading=null;}}
function alertForm(p){modal(`<h2>O que aconteceu por aqui?</h2><p>Seu relato aparece no mapa para os usuários com acesso ao Terra. Não inclua nomes, telefones ou outros dados pessoais.</p><form id="alert-form"><label for="alert-category">CATEGORIA</label><select id="alert-category">${Object.entries(cats).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select><label for="alert-severity">GRAVIDADE OBSERVADA</label><select id="alert-severity"><option value="1">Atenção — passagem possível</option><option value="2">Moderada — exige cuidado</option><option value="3">Alta — obstáculo importante</option></select><label for="alert-description">DESCREVA A SITUAÇÃO</label><textarea id="alert-description" maxlength="300" minlength="3" required placeholder="Ex.: obras bloqueando a ciclovia perto do cruzamento."></textarea><p class="small">Ponto: ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}. Lotação expira em 15 min; atrasos, colisões e lentidão em 1 h; demais relatos em 24 h.</p><button class="primary" type="submit">Publicar alerta <span>→</span></button></form>`);$('alert-form').onsubmit=safe(async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{await api('alerts','POST',{lat:p.lat,lng:p.lng,category:$('alert-category').value,description:$('alert-description').value.trim(),severity:+$('alert-severity').value});closeModal();await loadAlerts();toast('Alerta publicado no mapa.');}finally{b.disabled=false;}});}
function renderAlerts(){alertLayer?.clearLayers();$('alerts-total').textContent=S.alerts.length;$('alerts-confirmed').textContent=S.alerts.filter(a=>a.confirmations>0).length;$('alerts-list').innerHTML='';if(!S.alerts.length)$('alerts-list').innerHTML='<div class="empty-card"><div class="empty-symbol">☀</div><h3>Nenhum relato ativo nesta área.</h3><p>Isso não garante ausência de obstáculos. Viu algo no caminho? Contribua com o primeiro alerta.</p></div>';
for(const a of S.alerts){const title=cats[a.category]||'Alerta';const card=document.createElement('div');card.className='alert-card';card.innerHTML=`<div class="alert-label"><span class="alert-icon">!</span><div><h3>${title}</h3><span class="small">${['','Atenção','Moderado','Grave'][a.severity]}${a.mine?' · seu relato':''}</span></div></div><p>${esc(a.description)}</p><div class="alert-meta"><span>${a.confirmations} ${a.confirmations===1?'confirmação':'confirmações'}</span><span>Expira ${time(a.expires)}</span></div><div class="card-actions"><button class="secondary" data-action="view">Ver no mapa</button>${!a.mine?`<button class="secondary" data-action="confirm" ${a.confirmedByMe?'disabled':''}>${a.confirmedByMe?'✓ Confirmado':'Eu também vi'}</button>`:''}${a.mine||S.user?.role==='manager'?'<button class="delete" data-action="resolve">Encerrar</button>':''}</div>`;
card.querySelector('[data-action=view]').onclick=()=>{if(onPhone())openPhoneMap('browse');map?.setView([a.lat,a.lng],17);};const confirm=card.querySelector('[data-action=confirm]');if(confirm)confirm.onclick=safe(async()=>{confirm.disabled=true;try{await api('alerts/'+a.id+'/confirm','POST',{});await loadAlerts();toast('Confirmação registrada.');}catch(e){confirm.disabled=false;throw e;}});const resolve=card.querySelector('[data-action=resolve]');if(resolve)resolve.onclick=safe(async()=>{await api('alerts/'+a.id,'PATCH',{});await loadAlerts();toast('Alerta encerrado.');});$('alerts-list').appendChild(card);
if(map){const wrap=document.createElement('div');const h=document.createElement('strong');h.textContent=title;const para=document.createElement('p');para.textContent=a.description;const button=document.createElement('button');button.className='secondary';button.textContent='Ver na comunidade';button.onclick=safe(()=>tab('community'));wrap.append(h,para,button);L.marker([a.lat,a.lng],{icon:mkIcon('!','alert')}).bindPopup(wrap).addTo(alertLayer);}}}
$('refresh-alerts').onclick=safe(loadAlerts);
const rankLabels={day:'Dia',week:'Semana',month:'Mês',year:'Ano'};
let rankPeriod='week',rankRequest=0,rewardsRequest=0,rankProfileBusy=false;
function rankingFailure(box,e){box.textContent=e.message||'Não foi possível carregar o ranking.';const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Tentar novamente';b.onclick=safe(()=>rewards());box.appendChild(b);}
async function rewards(){
 const view=++rewardsRequest;rankRequest++;
 const join=$('rank-join'),board=$('ranking-board'),impact=$('impact-content');
 join.textContent='Carregando suas opções de participação…';
 board.innerHTML=`<div class="results-head"><h2>Classificação</h2><span>COMUNIDADE</span></div><div class="ranking-periods" aria-label="Período do ranking">${Object.entries(rankLabels).map(([k,v])=>`<button type="button" class="secondary" data-rank-period="${k}" disabled>${v}</button>`).join('')}</div><div id="ranking-content" aria-live="polite"></div>`;
 impact.textContent='';
 try{await loadMe();}catch(e){if(view===rewardsRequest&&S.tab==='rewards')rankingFailure(join,e);return;}
 if(view!==rewardsRequest||S.tab!=='rewards')return;
 renderRankProfile();for(const b of document.querySelectorAll('[data-rank-period]')){b.disabled=false;b.onclick=safe(()=>loadRanking(b.dataset.rankPeriod));}
 const t=S.totals;
 impact.innerHTML=`<div class="impact-hero"><span class="section-kicker">TRILHA DE EVOLUÇÃO</span><div class="impact-number">${Number(t.points)}<small>pontos Terra</small></div><div id="rank-progress"></div></div><div class="impact-grid"><div class="stat-card"><strong>${km(t.meters)} <small>km</small></strong><span>registrados em modos sustentáveis</span></div><div class="stat-card"><strong>${Number(t.trips)}</strong><span>percursos concluídos</span></div></div><div class="results-head"><h2>Suas conquistas</h2></div><div class="badges">${[[t.trips>=1,'↗','Primeiro passo'],[t.meters>=10000,'✳','10 km em movimento'],[t.points>=350,'☆','Navegador']].map(([yes,i,n])=>`<div class="badge ${yes?'earned':''}"><div class="badge-icon">${i}</div>${n}${yes?' ✓':''}</div>`).join('')}</div><div class="notice">Caminhada, bicicleta e patinete: 1 ponto a cada 100 m validados e mais 1 a cada 5 min em movimento. Limite: 100 pontos por dia (horário de São Paulo). GPS não comprova sozinho o veículo usado. Carro não soma nem desconta pontos.</div><div class="results-head"><h2>Simule o impacto ambiental</h2></div><p class="small">Se esses ${km(t.meters)} km substituíssem um carro com 180 g CO₂/km e uma pessoa, a referência seria <strong>${(t.meters*.00018).toLocaleString('pt-BR',{maximumFractionDigits:2})} kg de CO₂</strong>. Fator ilustrativo de emissões diretas; não é redução medida.</p><button id="plan-sustainable" class="primary">Planejar próximo percurso <span>→</span></button><div class="results-head"><h2>Seus últimos percursos</h2></div><div id="trip-history"></div>`;
 $('plan-sustainable').onclick=safe(()=>tab('plan'));
 const ranking=loadRanking(rankPeriod);
 try{const trips=await api('journeys');if(view!==rewardsRequest||S.tab!=='rewards')return;
 const completed=trips.filter(t=>t.status==='completed');$('trip-history').innerHTML=completed.length?completed.map(t=>`<div class="trip-card"><span class="mode-icon">${icon(icons[t.mode]||'walk')}</span><div><strong>${names[t.mode]||'Percurso'} · ${C.km(t.meters)}</strong><small>${date(t.finished)} · ${Math.round(t.seconds/60)} min em movimento</small></div><strong>+${Number(t.points)} pts</strong></div>`).join(''):'<div class="empty-card"><h3>Sua história começa no caminho.</h3><p>Registre pelo menos 100 m e 1 min em movimento com GPS válido.</p></div>';
 }catch(e){if(view===rewardsRequest&&S.tab==='rewards')$('trip-history').textContent=e.message;}
 await ranking;
}
function renderRankProfile(){
 const alias=S.user?.ranking_alias||null,box=$('rank-join');
 box.innerHTML=`<span class="section-kicker">${alias?'✓ PARTICIPAÇÃO ATIVA':'JOGUE COM A COMUNIDADE'}</span><h2>${alias?'Você está no ranking':'Participe do Ranking Terra'}</h2><p>${alias?'Seu apelido aparece com seus pontos na classificação.':'Escolha seu apelido abaixo para aparecer na classificação com os pontos dos seus percursos.'}</p><form id="rank-profile" class="rank-profile"><label for="rank-alias">Seu apelido</label><div class="input-line"><input id="rank-alias" value="${esc(alias||'')}" placeholder="Ex.: pedal-jota" minlength="3" maxlength="20" required autocomplete="off" autocapitalize="none" spellcheck="false"><button class="primary" type="submit">${alias?'Salvar apelido':'Participar do ranking'} <span>→</span></button></div><p class="small">Use de 3 a 20 letras sem acento, números, hífen ou sublinhado. Participar é opcional. Só seu apelido e seus pontos aparecem para as contas com acesso.</p><p id="rank-profile-status" aria-live="polite" class="small"></p>${alias?'<button type="button" class="inline" id="rank-leave">Sair do ranking</button>':''}</form>`;
 async function saveAlias(value){
  if(rankProfileBusy)return;rankProfileBusy=true;const form=$('rank-profile');const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  $('rank-profile-status').textContent=value===null?'Retirando sua participação…':'Salvando seu apelido…';
  try{const d=await api('ranking/profile','PATCH',{alias:value});if(S.user)S.user.ranking_alias=d.alias;
   if(S.tab==='rewards'&&$('rank-profile')){renderRankProfile();$('rank-profile-status').textContent=d.alias?'Pronto, você está participando!':'Você saiu da classificação. Seus pontos pessoais continuam.';await loadRanking(rankPeriod);}
  }catch(e){if(S.tab==='rewards'&&form.isConnected)$('rank-profile-status').textContent=e.message;}
  finally{rankProfileBusy=false;buttons.forEach(b=>b.disabled=false);}
 }
 $('rank-profile').onsubmit=safe(async e=>{e.preventDefault();await saveAlias($('rank-alias').value);});
 if(alias)$('rank-leave').onclick=safe(()=>saveAlias(null));
}
async function loadRanking(period){
 const seq=++rankRequest,box=$('ranking-content');rankPeriod=period;
 for(const b of document.querySelectorAll('[data-rank-period]'))b.setAttribute('aria-pressed',String(b.dataset.rankPeriod===period));
 box.textContent='Carregando ranking…';let d;try{d=await api('ranking?period='+encodeURIComponent(period));}catch(e){if(seq===rankRequest&&S.tab==='rewards')rankingFailure(box,e);return;}
 if(seq!==rankRequest||S.tab!=='rewards')return;
 $('rank-progress').innerHTML=`<strong>${esc(d.me.rank.name)}</strong><p>${d.me.next?Number(d.me.next.points-d.me.total)+' pontos para '+esc(d.me.next.name):'Categoria máxima alcançada.'}</p>`;
 box.innerHTML=`<p class="rank-my"><strong>${Number(d.me.points)} pts</strong> seus neste período${d.me.place?' · posição '+Number(d.me.place):''}</p>${d.entries.length?`<ol class="rank-list">${d.entries.map(e=>`<li${e.mine?' class="rank-mine"':''}><span>#${Number(e.place)}</span><strong>${esc(e.alias)}${e.mine?' (você)':''}</strong><b>${Number(e.points)} pts</b></li>`).join('')}</ol>`:'<p class="small">Nenhum participante pontuou neste período ainda.</p>'}<p class="small">Períodos seguem o horário de São Paulo. Você pode participar antes de ter pontos.</p>`;
}
async function dashboard(){const d=await api('dashboard');$('dashboard-content').innerHTML=`<div class="impact-grid"><div class="stat-card"><strong>${d.totals.trips}</strong><span>viagens concluídas</span></div><div class="stat-card"><strong>${km(d.totals.meters)} km</strong><span>deslocamento registrado</span></div><div class="stat-card"><strong>${d.alerts.reduce((s,a)=>s+a.count,0)}</strong><span>alertas ativos</span></div><div class="stat-card"><strong>${d.totals.points}</strong><span>pontos atribuídos</span></div></div><div class="results-head"><h2>Incidentes por categoria</h2></div>${d.alerts.length?d.alerts.map(a=>`<div class="bar-row"><span class="bar-label">${cats[a.category]}</span><span class="bar-track"><span class="bar-fill" style="display:block;width:${a.count/Math.max(...d.alerts.map(x=>x.count))*100}%"></span></span><strong>${a.count}</strong></div>`).join(''):'<div class="empty-card"><p>Sem alertas ativos. Os indicadores são calculados a partir dos registros reais.</p></div>'}<div class="results-head"><h2>Viagens nos últimos 7 dias</h2></div>${d.byDay.length?d.byDay.map(a=>`<div class="bar-row"><span class="bar-label">${esc(a.day)}</span><span class="bar-track"><span class="bar-fill" style="display:block;width:${a.count/Math.max(...d.byDay.map(x=>x.count))*100}%"></span></span><strong>${a.count}</strong></div>`).join(''):'<p class="small">Nenhum percurso concluído nesse período.</p>'}<button id="heatmap" class="primary">Ver concentração de incidentes <span>◎</span></button><button id="export-dashboard" class="secondary" style="width:100%;margin-top:10px">Baixar relatório CSV ↓</button><p class="small">${esc(d.note)} Atualizado às ${time(d.generatedAt)}.</p>`;
$('heatmap').onclick=()=>{heatLayer?.clearLayers();if(!d.heat.length){toast('Sem incidentes para mostrar.');return;}if(map){d.heat.forEach(h=>L.circle([h.lat,h.lng],{radius:250+Math.min(h.count,20)*40,color:'#dc984e',fillColor:'#e6a348',fillOpacity:.28,weight:1}).bindTooltip(`${h.count} incidentes na célula`).addTo(heatLayer));map.fitBounds(d.heat.map(h=>[h.lat,h.lng]),{maxZoom:14,padding:[50,50]});}if(innerWidth<801)$('map').scrollIntoView({behavior:'smooth'});};$('export-dashboard').onclick=()=>{const rows=[['indicador','valor'],['viagens_concluidas',d.totals.trips],['distancia_m',d.totals.meters],['pontos',d.totals.points],...d.alerts.map(a=>['alertas_'+a.category,a.count])];download('terra-relatorio.csv',rows.map(r=>r.join(';')).join('\n'),'text/csv;charset=utf-8');};}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function account(){if(!S.user){modal('<h2>Seu Terra começa aqui.</h2><p>Entre para guardar lugares e acompanhar suas contribuições.</p><a class="primary" href="/signin-with-chatgpt?return_to=/" target="_top">Entrar com ChatGPT →</a>');return;}modal(`<h2>Seu espaço no Terra.</h2><p>Você entrou com ChatGPT. Seu perfil Terra é criado automaticamente no primeiro acesso. Seus lugares e registros ficam vinculados à sua conta.</p><div class="login-provider"><span>◎</span><div><strong>ChatGPT</strong><small>Conta conectada · acesso seguro</small></div><b>✓</b></div><form id="account-form"><label for="account-name">COMO VOCÊ QUER SER CHAMADO?</label><input id="account-name" minlength="2" maxlength="100" required value="${esc(S.user.name)}"><label class="checkbox-label"><input id="tracking-consent" type="checkbox" ${S.user.consent?'checked':''}> Autorizo o registro dos meus deslocamentos para calcular distância e pontos.</label><p class="small">A localização é consultada ao tocar em Minha localização e acompanhada após Iniciar. Os pontos são enviados ao concluir para validação e não são gravados no banco; ficam armazenados apenas os totais da viagem. Você pode registrar manualmente apenas o modal, a data, a distância e a indicação de substituição do carro, sem endereço ou GPS. Você pode retirar essa autorização. O ranking é opcional e usa apenas o apelido e os pontos do período.</p><button class="primary" type="submit">Salvar preferências <span>✓</span></button></form><div class="card-actions"><button class="secondary" id="export-me">Exportar meus dados</button><button class="delete danger" id="delete-me">Excluir meus dados</button></div><p class="small">Perfil: ${S.user.role==='manager'?'Gestor':'Cidadão'} · <a href="/signout-with-chatgpt?return_to=/" target="_top">Sair</a></p>`);$('account-form').onsubmit=safe(async e=>{e.preventDefault();const consent=$('tracking-consent').checked;await api('me','PATCH',{name:$('account-name').value.trim(),consent});if(!consent&&S.nav)await endNavigation(false);await loadMe();closeModal();if(S.tab==='sustain')window.TerraHub?.open('sustain');toast('Preferências salvas.');});$('export-me').onclick=safe(async()=>download('terra-meus-dados.json',JSON.stringify(await api('me/export'),null,2),'application/json'));$('delete-me').onclick=()=>{modal('<h2>Excluir seus dados?</h2><p>Remove favoritos, alertas, confirmações e viagens do Terra. A conta do ChatGPT permanece. Ao voltar, um perfil vazio será criado.</p><label for="delete-confirm">DIGITE EXCLUIR PARA CONFIRMAR</label><input id="delete-confirm" autocomplete="off"><button id="confirm-delete" class="primary">Excluir dados do Terra</button>');$('confirm-delete').onclick=safe(async()=>{if($('delete-confirm').value!=='EXCLUIR')return toast('Digite EXCLUIR exatamente.');if(S.nav)await endNavigation(false);await api('me','DELETE',{confirm:'EXCLUIR'});closeModal();location.reload();});};}
$('profile-button').onclick=safe(account);$('privacy-btn').onclick=safe(account);
function about(){modal(`<h2>Todo caminho pode ser melhor.</h2><p>Terra A3 é um aplicativo próprio de mobilidade sustentável. Pesquisa, trajetos, instruções, favoritos e relatos acontecem aqui.</p><ul><li><strong>Mapa e busca:</strong> estilo Terra com OpenFreeMap / OpenStreetMap e Nominatim. Os pontos de interesse dependem da cobertura cartográfica.</li><li><strong>Navegação:</strong> instruções de manobra e voz do navegador em português. Mantenha a página aberta; não há navegação em segundo plano garantida.</li><li><strong>Rotas de ruas:</strong> OSRM/FOSSGIS. Sem trânsito ao vivo ou garantia de segurança.</li><li><strong>Transporte público integrado:</strong> VBB via transport.rest, em Berlim e Brandemburgo. Horários em outras regiões ainda não estão conectados.</li><li><strong>Comunidade:</strong> registros reais da base Terra. Acesso atualmente privado; compartilhar o aplicativo exige alterar sua audiência.</li><li><strong>Recompensas:</strong> percursos GPS passam por verificações de plausibilidade. Sem certificação de carbono.</li></ul><p>Os provedores de mapa, pesquisa e rotas recebem os dados necessários para atender às consultas. O protótipo hospedado usa banco gerenciado e autenticação da plataforma; a arquitetura C#/PostGIS completa ainda é uma etapa separada.</p><p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">OSRM/FOSSGIS</a> · <a href="https://v6.vbb.transport.rest" target="_blank" rel="noopener">Transporte integrado</a></p>`);}
$('about-btn').onclick=about;
const cities=[{name:'São Paulo',country:'Brasil',lat:-23.5505,lng:-46.6333},{name:'Lisboa',country:'Portugal',lat:38.7223,lng:-9.1393},{name:'Amsterdã',country:'Países Baixos',lat:52.3676,lng:4.9041},{name:'Nova York',country:'Estados Unidos',lat:40.7128,lng:-74.006},{name:'Tóquio',country:'Japão',lat:35.6762,lng:139.6503},{name:'Berlim',country:'Alemanha · transporte integrado',lat:52.5200,lng:13.4050}];
$('world-btn').onclick=()=>{modal('<h2>Seu próximo capítulo.</h2><p>Explore cidades pelo mundo e escolha seus pontos no mapa.</p><div class="city-grid">'+cities.map((c,i)=>`<button class="city-button" data-city="${i}"><strong>${c.name}</strong><small>${c.country}</small></button>`).join('')+'</div><button id="world-all" class="secondary">Ver o mundo inteiro ◎</button>');document.querySelectorAll('[data-city]').forEach(b=>b.onclick=()=>{const c=cities[+b.dataset.city];map?.setView([c.lat,c.lng],12);$('city-label').textContent=c.name;closeModal();});$('world-all').onclick=()=>{map?.setView([22,0],2);$('city-label').textContent='O mundo é seu';closeModal();};};
$('berlin-example').onclick=safe(async()=>{if(S.busy||S.nav)return;setPoint('origin',{lat:52.521508,lng:13.411267,name:'Alexanderplatz, Berlim'});setPoint('destination',{lat:52.507208,lng:13.332432,name:'Zoologischer Garten, Berlim'});$('city-label').textContent='Berlim, Alemanha';if(onPhone())$('phone-summary').textContent=S.from.name+' → '+S.to.name;setMode('transit');await findRoutes();});
function showLayerMenu(open){$('layer-menu').hidden=!open;$('layers-btn').setAttribute('aria-expanded',String(open));}
$('layers-btn').onclick=()=>showLayerMenu($('layer-menu').hidden);for(const [id,layer] of [['show-alerts',()=>alertLayer],['show-favorites',()=>favoriteLayer],['show-transit',()=>transitLayer]])$(id).onchange=()=>{const l=layer();if(!l||!map)return;$(id).checked?map.addLayer(l):map.removeLayer(l);};
let urbanLayer,urbanRequest=0,urbanMode='',urbanData,urbanBound=false;
const urbanCache=new Map(),urbanNumber=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const urbanSources={
 crashes:'<div class="urban-legend"><span><i style="--swatch:#e6a13d"></i>3–5</span><span><i style="--swatch:#db6c31"></i>6–11</span><span><i style="--swatch:#a83639"></i>12+</span></div><p>Ocorrências fatais e não fatais agrupadas em áreas de cerca de 250 m, com no mínimo 3 registros. Cor e tamanho representam a contagem; não são uma taxa de risco. O círculo é aproximado e pode abranger mais de uma via. Áreas sem marca também podem ter registros.</p><a href="https://infosiga.detran.sp.gov.br/" target="_blank" rel="noopener noreferrer">Infosiga · Detran-SP</a>',
 traffic:'<div class="urban-legend"><span><i style="--swatch:#2665ae"></i>Contagem de carros · 2019</span><span><i style="--swatch:#dd8c31"></i>Relato de lentidão</span></div><p>As contagens da CET são de um ponto e sentido, na hora indicada. São uma amostra histórica. Relatos recentes dependem de usuários e não são verificados. A camada de fluidez dos corredores é separada e só mostra velocidades quando a fonte as fornece.</p><a href="https://www.cetsp.com.br/media/1113490/relatorio-msvp-2019-revisao-2-junho-22.pdf" target="_blank" rel="noopener noreferrer">CET · MSVP 2019, tabelas 4 e 5</a>',
 air:'<div class="urban-legend"><span><i style="--swatch:#298b67"></i>Boa</span><span><i style="--swatch:#e0b13a"></i>Moderada</span><span><i style="--swatch:#df9139"></i>Ruim</span><span><i style="--swatch:#b34439"></i>Muito ruim</span><span><i style="--swatch:#734287"></i>Péssima</span><span><i style="--swatch:#87938f"></i>Sem leitura recente</span></div><p>Índice medido na estação. Não é uma medição de CO₂ nem prova que a poluição veio do trânsito. Não extrapolamos a leitura para ruas vizinhas.</p><a href="https://cetesb.sp.gov.br/ar/qualar/" target="_blank" rel="noopener noreferrer">CETESB · QUALAR</a>'
};
function urbanCenter(){
 if(!map)return;
 if(urbanMode==='air'){
  const rows=urbanData?.stations||[];
  if(rows.length){map.fitBounds(L.latLngBounds(rows.map(s=>[s.lat,s.lng])),{padding:[38,38],maxZoom:11});return;}
 }
 map.setView([-23.558,-46.645],11);
}
function urbanSelection(title,detail){
 const box=$('urban-selection');box.hidden=false;
 const head=document.createElement('strong');head.textContent=title;
 const p=document.createElement('div');p.textContent=detail;
 box.replaceChildren(head,p);
}
function urbanDot(lat,lng,color,radius,action){
 const marker=L.circleMarker([lat,lng],{radius,color:'#fff',weight:1.5,fillColor:color,fillOpacity:.92});
 marker.on('click',()=>{if(!S.nav&&!S.pick&&$('show-urban').checked)action();}).addTo(urbanLayer);
}
function redrawUrban(){
 if(!map||!urbanData||!$('show-urban').checked)return;
 urbanLayer??=L.layerGroup().addTo(map);
 urbanLayer.clearLayers();
 const zoom=map.getZoom(),bounds=map.getBounds();
 const inside=(lat,lng)=>lat>=bounds.getSouth()-.04&&lat<=bounds.getNorth()+.04&&lng>=bounds.getWest()-.04&&lng<=bounds.getEast()+.04;
 if(urbanMode==='crashes'){
  const {rows,shown}=urbanData;
  const threshold=zoom>=14?3:zoom>=12?6:zoom>=10?12:Infinity;
  let painted=0;
  for(const [lat,lng,n,fatal,roads] of rows){
   if(n<threshold||!inside(lat,lng))continue;
   painted++;
   urbanDot(lat,lng,n>=12?'#a83639':n>=6?'#db6c31':'#e6a13d',Math.min(11,4+Math.sqrt(n)),()=>urbanSelection(roads.join(' / ')||'Área aproximada de 250 m',`${n} sinistros registrados em 2025 · ${fatal} fatais. O ponto representa o centro da área.`));
  }
  $('urban-status').textContent=zoom<10?'Aproxime em São Paulo para ver os sinistros de 2025.':!painted?'Nenhuma concentração da base neste recorte. '+(zoom<14?'Aproxime para ver áreas com menos registros.':''):`Capital · 2025 · ${urbanNumber.format(shown)} registros nas áreas exibíveis. `+(zoom<14?'Aproxime para ver áreas com menos registros.':'Toque num ponto.');
 }else if(urbanMode==='traffic'){
  for(const [lat,lng,name,ref,direction,hour,cars] of urbanData.rows)if(inside(lat,lng))urbanDot(lat,lng,'#2665ae',10,()=>urbanSelection(name,`${urbanNumber.format(cars)} automóveis · ${hour} · sentido ${direction.toLowerCase()} · perto de ${ref}. Contagem da CET em 2019.`));
  const reports=S.alerts.filter(a=>a.category==='congestion'&&a.expires>Date.now()&&inside(a.lat,a.lng));
  for(const a of reports)urbanDot(a.lat,a.lng,'#dd8c31',7,()=>urbanSelection('Lentidão relatada',`Relato da comunidade · ${a.confirmations} confirmações · ${time(a.created)}. Sem verificação oficial.`));
  $('urban-status').textContent=`CET · 3 pontos históricos de contagem na capital. ${reports.length} relato(s) ativo(s) de lentidão nesta área.`;
 }else{
  const grades=['','Boa','Moderada','Ruim','Muito ruim','Péssima'];
  const palette=['#87938f','#298b67','#e0b13a','#df9139','#b34439','#734287'];
  for(const a of urbanData.stations)if(inside(a.lat,a.lng))urbanDot(a.lat,a.lng,palette[a.level||0],a.level?8:5,()=>urbanSelection(a.name,a.level?`${grades[a.level]} · índice ${a.index}${a.pollutant?' · '+a.pollutant:''} · CETESB · ${new Date(a.observedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} (SP).`:'Estação da CETESB sem leitura recente disponível.'));
  const recent=urbanData.stations.filter(a=>a.level).length;
  const reference=urbanData.referenceAt;
  $('urban-status').textContent=reference?`Ao vivo indisponível · referência de ${new Date(reference).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} (SP) · ${recent} estações com leitura na coleta.`:`Estado de SP · ${recent} de ${urbanData.stations.length} estações com leitura recente. Toque numa estação para ver o horário.`;
  $('urban-retry').hidden=!reference;
 }
}
function closeUrban(){
 urbanRequest++;$('show-urban').checked=false;$('urban-panel').hidden=true;urbanData=null;urbanLayer?.clearLayers();
}
async function loadUrban(center=false){
 if(!map||S.nav||S.pick||startingNavigation){closeUrban();return;}
 const request=++urbanRequest, mode=$('urban-mode').value||'crashes';
 showLayerMenu(false);$('urban-panel').hidden=false;
 $('urban-selection').hidden=true;$('urban-retry').hidden=true;$('urban-status').textContent='Carregando dados…';
 $('urban-sources').innerHTML=urbanSources[mode];
 urbanData=null;urbanLayer?.clearLayers();urbanMode=mode;
 try{
  let record=urbanCache.get(mode);
  if(!record||record.expiry<Date.now()){
   const path={crashes:'/data/sp-crashes-2025.json',traffic:'/data/sp-traffic-sample.json',air:'/api/urban/air/sp'}[mode];
   async function getData(url){
    const response=await fetch(url,{signal:AbortSignal.timeout(8500)});
    if(!response.ok)throw Error();
    const data=await response.json();if(!Array.isArray(mode==='air'?data.stations:data.rows))throw Error();
    return data;
   }
   let data;
   try{data=await getData(path);}catch(error){
    if(mode!=='air'||request!==urbanRequest)throw error;
    data=await getData('/data/sp-air-reference.json?v=2');
   }
   record={data,expiry:mode==='air'?Date.now()+300000:Infinity};urbanCache.set(mode,record);
  }
  if(request!==urbanRequest||!$('show-urban').checked)return;
  urbanData=record.data;
  if(!urbanBound){urbanBound=true;map.on('moveend',redrawUrban);}
  if(center)urbanCenter();
  redrawUrban();
 }catch{
  if(request!==urbanRequest)return;
  $('urban-status').textContent='Dados desta camada indisponíveis no momento.';
  $('urban-retry').hidden=false;
 }
}
$('show-urban').onchange=()=>{$('show-urban').checked?loadUrban(true):closeUrban();};
$('urban-mode').onchange=()=>loadUrban(true);
$('urban-close').onclick=closeUrban;
$('urban-center').onclick=urbanCenter;
$('urban-retry').onclick=()=>{urbanCache.delete(urbanMode);loadUrban(false);};
setInterval(()=>{if(!document.hidden&&$('show-urban').checked&&urbanMode==='air')loadUrban(false);},300000);
let trafficLayer,trafficBusy=false,trafficLoadedAt=null,trafficSeenAt=0,trafficSeq=0,trafficLast=null;
const trafficColor=speed=>speed===null?'#84978e':speed<15?'#d34440':speed<25?'#db8c28':'#2a9e68';
function trafficStatus(message){const box=$('traffic-status');box.hidden=false;box.textContent=message;const link=document.createElement('a');link.href='https://www.cetsp.com.br/';link.target='_blank';link.rel='noopener';link.textContent=' Ver Trânsito Agora da CET ↗';box.appendChild(link);}
async function loadTraffic(show=true){
 if(trafficBusy||!$('show-traffic').checked||!map||S.nav)return;
 const seq=trafficSeq;trafficBusy=true;if(show)trafficStatus('Consultando os corredores de São Paulo…');
 try{const d=await api('traffic/sp');if(seq!==trafficSeq||!$('show-traffic').checked)return;
 if(!trafficLayer){trafficLayer=L.layerGroup().addTo(map);map.removeLayer(routeLayer);map.addLayer(routeLayer);}
 trafficSeenAt=Date.parse(d.fetchedAt);
 if(trafficLoadedAt!==d.fetchedAt){trafficLayer.clearLayers();for(const x of d.segments){const paint={color:trafficColor(x.speed),weight:4,opacity:.85,interactive:false};L.polyline(x.coordinates.map(c=>[c[1],c[0]]),paint).addTo(trafficLayer);}trafficLoadedAt=d.fetchedAt;trafficLast=d.segments.length;}
 trafficStatus(`${trafficLast} trechos monitorados · recebidos às ${new Date(d.fetchedAt).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})} (SP). Verde ≥25, laranja 15–24, vermelho <15 km/h, cinza sem velocidade. Não altera a rota.${d.clipped?' Cobertura parcial nesta exibição.':''}`);
 }catch(e){if(seq!==trafficSeq||!$('show-traffic').checked)return;const stale=Date.now()-trafficSeenAt>180000;if(stale){trafficLayer?.clearLayers();trafficLoadedAt=null;}trafficStatus(e.message+(trafficLoadedAt?' Exibindo a última consulta válida temporariamente.':''));}
 finally{trafficBusy=false;if(seq!==trafficSeq&&$('show-traffic').checked)loadTraffic().catch(()=>{});}
}
$('show-traffic').onchange=()=>{trafficSeq++;if($('show-traffic').checked){if(!map){trafficStatus('O mapa não está disponível.');return;}loadTraffic().catch(()=>{});}else{trafficLayer?.clearLayers();trafficLoadedAt=null;$('traffic-status').hidden=true;}};
setInterval(()=>{if(document.hidden||S.nav||!$('show-traffic').checked)return;loadTraffic(false).catch(()=>{});},90000);
function hideChallenge(){const card=$('challenge-card');if(card?.open)card.close();}
function suggestedChallenge(){
 const option=ecoRanking().best;if(eligibleChallenge(option))return option;
 if(S.mode!=='all')return null;
 return S.routes.find(r=>eligibleChallenge(r)&&(r.mode==='foot'?Number($('walk-limit').value)>0:r.mode==='bike'?Number($('bike-limit').value)>0:$('use-scooter').checked))||null;
}
function eligibleChallenge(r){return !!r&&!r.cancelled&&rewardModes.includes(r.mode)&&Number.isFinite(r.distance)&&r.distance>0&&Number.isFinite(r.duration)&&r.duration>0&&r.geometry?.coordinates?.length>1;}
function showChallenge(force=false,route=null){
 const r=route||(eligibleChallenge(current())?current():suggestedChallenge());if(!S.user||S.tab!=='plan'||S.nav||S.busy||startingNavigation||$('modal').open||!eligibleChallenge(r))return;
 const card=$('challenge-card');if(!card||card.open)return;const offer=`${S.routeSeq}:${r.id}`;if(!force&&card.dataset.offer===offer)return;
 card.dataset.offer=offer;const t=C.duration(r.duration);const goal=ecoRanking().best;
 $('challenge-title').textContent=r.mode==='foot'?'Que tal ir a pé?':r.mode==='bike'?'Que tal ir de bicicleta?':'Que tal ir de patinete?';
 $('challenge-later').textContent=onPhone()?'Escolher outro transporte':'Agora não';
 $('challenge-icon').innerHTML=icon(icons[r.mode]);$('challenge-copy').textContent=`${names[r.mode]} · ${C.km(r.distance)} · ${t.value}${t.unit?' '+t.unit:''}.${goal?.id!==r.id?' Confira se a distância e o tempo funcionam para você.':''}`;
 $('challenge-start').onclick=safe(async()=>{if(S.busy||S.nav||!S.routes.includes(r))return;if(locating){toast('Aguarde a localização antes de iniciar o desafio.');return;}hideChallenge();if(onPhone())openPhoneMap('route',r);if(current()!==r||onPhone())selectRoute(r.id,onPhone());await startNavigation();});card.showModal();
}
$('challenge-close').onclick=hideChallenge;$('challenge-later').onclick=hideChallenge;
$('challenge-ranking').onclick=safe(async()=>{hideChallenge();await tab('rewards');});
async function startNavigation(){
 const r=current();if(!r||S.nav||startingNavigation)return;if(!eligibleChallenge(r)&&r.mode!=='car')return;if(locating){toast('Aguarde a localização antes de iniciar o percurso.');return;}
 hideChallenge();
 if(rewardModes.includes(r.mode)&&!S.user?.consent){modal('<h2>Seu caminho pode contar.</h2><p>Para registrar distância, tempo em movimento e pontos, autorize a localização durante o percurso. As coordenadas são usadas ao concluir para validar o registro; só os totais são guardados no histórico.</p><button id="allow-track" class="primary">Autorizar e iniciar <span>→</span></button><button id="nav-only" class="secondary" style="margin-top:12px;width:100%">Apenas acompanhar, sem registrar</button>');$('allow-track').onclick=safe(async()=>{Voice.enable();await api('me','PATCH',{name:S.user.name,consent:true});await loadMe();closeModal();await beginNavigation(r,true);});$('nav-only').onclick=safe(async()=>{Voice.enable();closeModal();await beginNavigation(r,false);});return;}
 Voice.enable();await beginNavigation(r,!!S.user?.consent&&rewardModes.includes(r.mode));
}
async function beginNavigation(r,record){
 if(S.nav||startingNavigation||locating)return;startingNavigation=true;routeController?.abort();routeController=null;S.routeSeq++;busy(false);
 try{await beginNavigationReady(r,record);}finally{startingNavigation=false;if(!S.nav)Voice.disable();}
}
async function beginNavigationReady(r,record){
 let position;try{gpsStatus('Preparando o GPS para o percurso…','loading');position=await GPS.locate(()=>gpsStatus('Tentando refinar a localização para navegar…','loading'),{navigation:true,accuracy:100,onWaiting:()=>gpsStatus('Aguardando o GPS. Se o navegador pedir, toque em Permitir.','loading')});}catch(e){gpsHelp(e,()=>startNavigation());return;}
 showLocation(position,true);
 if(position.coords.accuracy>100){gpsStatus(`Precisão de ±${Math.round(position.coords.accuracy)} m. A rota continua disponível; para navegar, tente novamente em uma área aberta.`,'warning');toast('A rota está disponível. O GPS ainda precisa de uma posição mais precisa para navegar.');return;}
 if(current()!==r||S.tab!=='plan'||(onPhone()&&phoneView!=='map')){toast('Selecione o trajeto novamente para iniciar.');return;}
 const initial={lat:position.coords.latitude,lng:position.coords.longitude};
 if(C.haversine(initial,S.from)>500){modal('<h2>Você está longe da origem.</h2><p>Para acompanhar este percurso, calcule uma rota a partir da sua localização atual.</p><button id="reroute-location" class="primary">Usar minha localização <span>→</span></button>');$('reroute-location').onclick=safe(async()=>{setPoint('origin',{...initial,name:'Minha localização'});closeModal();setMode(r.mode);await findRoutes();});return;}
 const session=record?await api('journeys','POST',{mode:r.mode}):null;
 if(current()!==r||S.tab!=='plan'||(onPhone()&&phoneView!=='map')){if(session)await api('journeys/'+session.id,'DELETE').catch(()=>{});toast('A rota mudou. Inicie o trajeto selecionado novamente.');return;}
 closeUrban();
 const nav={route:r,session,points:[],stop:null,marker:null,meters:0,activeSeconds:0,started:Date.now(),last:null,next:0,ending:false,tracker:Nav.tracker(r),follow:true,offCount:0,offSince:0,recalcAt:0,recalculating:false,recalcController:null};S.nav=nav;busy(false);$('route-detail').hidden=true;$('navigation-panel').hidden=false;
 document.body.classList.add('navigating');trafficSeq++;trafficLayer?.clearLayers();trafficLoadedAt=null;
 $('navigation-panel').innerHTML=`<div class="nav-title">${record?'PERCURSO COM REGISTRO':'NAVEGAÇÃO SEM REGISTRO'}</div><div class="maneuver-row"><div id="nav-arrow" class="maneuver-arrow" aria-hidden="true">↑</div><div><div id="nav-distance" class="maneuver-distance">Preparando…</div><div id="nav-next" class="nav-next">Aguardando GPS</div></div></div><div id="nav-remaining" class="nav-remaining"></div>${record?'<div id="challenge-timer" class="nav-remaining">Desafio em andamento · 0:00</div>':''}<div id="nav-stats" class="nav-stats">Mantenha esta tela aberta durante o percurso.</div><div class="nav-actions"><button id="finish-nav" class="finish">${record?'Concluir e salvar':'Encerrar'}</button><button id="cancel-nav">Cancelar</button><button id="center-nav">◎ Seguindo você</button><button id="voice-nav" aria-pressed="${Voice.enabled}">${Voice.enabled?'Voz ligada':'Ativar voz'}</button><button id="repeat-nav" aria-label="Repetir instrução">Ouvir novamente</button><button id="reroute-nav">Recalcular</button></div>`;
 if(record)nav.clock=setInterval(()=>{if(S.nav!==nav||nav.ending)return;const elapsed=Math.floor((Date.now()-nav.started)/1000);$('challenge-timer').textContent=`Desafio em andamento · ${Math.floor(elapsed/60)}:${String(elapsed%60).padStart(2,'0')}`;},1000);
 $('finish-nav').onclick=safe(()=>endNavigation(true));$('cancel-nav').onclick=safe(()=>endNavigation(false));$('center-nav').onclick=()=>{nav.follow=true;$('center-nav').textContent='◎ Seguindo você';if(lastLocation)followNavigation(lastLocation);};
 $('voice-nav').onclick=()=>{Voice.enabled?Voice.disable():Voice.enable();$('voice-nav').textContent=Voice.enabled?'Voz ligada':'Ativar voz';$('voice-nav').setAttribute('aria-pressed',String(Voice.enabled));if(!Voice.supported)toast('Este navegador não oferece síntese de voz. As instruções continuam na tela.');};
 $('repeat-nav').onclick=()=>{if(!Voice.enabled)Voice.enable();const n=nav.tracker.last;if(n)Voice.say('Em '+Nav.distance(n.distance)+', '+instruction(n.step),'repeat',true);};
 $('reroute-nav').onclick=safe(()=>recalculate(nav,true));
 Voice.reset();drawNavigationRoute(nav);renderNavigation(nav,{...initial,accuracy:position.coords.accuracy,time:position.timestamp});

 const update=p=>{
  if(S.nav!==nav||nav.ending)return;
  const point={lat:p.coords.latitude,lng:p.coords.longitude,time:p.timestamp,accuracy:p.coords.accuracy};
  if(!Number.isFinite(point.time)||!Number.isFinite(point.accuracy))return;
  if(nav.last&&point.time<=nav.last.time)return;
  if(nav.session&&nav.points.length>=5000){$('nav-stats').textContent='Limite de pontos alcançado. Conclua o percurso para salvar.';nav.stop?.();return;}
  if(nav.session&&point.accuracy<=50){if(nav.last){const d=C.haversine(nav.last,point),dt=(point.time-nav.last.time)/1000;if(dt<=90&&d/dt<=recordSpeed[r.mode]&&d>Math.max(5,(point.accuracy+nav.last.accuracy)*.25)){nav.meters+=d;nav.activeSeconds+=dt;}}nav.last=point;nav.points.push(point);}
  showLocation(p);
  renderNavigation(nav,point);

 };
 // Do not send the pre-session fix for reward validation: the first watch sample is authoritative.
 try{nav.stop=GPS.watch(update,e=>{gpsStatus(e.code===1?'Permissão retirada. Acompanhamento interrompido.':'Sinal indisponível. Aguardando uma nova posição…','error');$('nav-stats').textContent='Sem novas posições. Verifique a localização do aparelho e mantenha esta tela aberta.';if(e.code===1){endNavigation(false).catch(()=>{});gpsHelp(e);}});}catch(e){await endNavigation(false);gpsHelp(e);return;}
 if(onPhone())openPhoneMap('nav',r);if(map){map.setZoom(17);followNavigation(initial);}
}
async function endNavigation(save){
 const nav=S.nav;if(!nav||nav.ending)return;nav.ending=true;clearInterval(nav.clock);nav.stop?.();nav.recalcController?.abort();Voice.disable();$('finish-nav').disabled=true;
 try{
  if(nav.session){if(save){const result=await api('journeys/'+nav.session.id+'/finish','POST',{points:nav.points});toast(`Percurso salvo: ${C.km(result.meters)} e +${result.points} pontos.`);}else{await api('journeys/'+nav.session.id,'DELETE');toast('Registro cancelado.');}}
  else toast('Acompanhamento encerrado.');
 }catch(e){if(save){$('finish-nav').disabled=false;$('finish-nav').textContent='Tentar salvar novamente';$('nav-stats').textContent='GPS parado. '+e.message+' Você pode tentar salvar novamente ou cancelar.';nav.ending=false;throw e;}toast('GPS encerrado neste aparelho. Não foi possível sincronizar o cancelamento.');}
 nav.stop?.();nav.marker?.remove();S.nav=null;document.body.classList.remove('navigating');$('navigation-panel').hidden=true;busy(false);if(current()){if(onPhone())openPhoneMap('route',current());selectRoute(S.selected);}gpsStatus('Acompanhamento encerrado. A localização não está sendo atualizada.');await loadMe();if($('show-traffic').checked)loadTraffic(false).catch(()=>{});
}
window.addEventListener('beforeunload',e=>{if(S.nav){e.preventDefault();e.returnValue='';}});
async function boot(){alignTripFields();if(onPhone()){setPhoneView('entry');S.to=null;S.from=null;$('destination').value='';$('origin').value='';}else initMap();try{await loadMe();await Promise.all([loadFavorites(),loadAlerts()]);if(!onPhone()&&!S.busy&&!S.routes.length)status('Use Minha localização ou escolha a origem no mapa para começar.');}catch(e){status(e.message);if(e.status===401)$('route-empty').innerHTML='<h3>Entre para explorar.</h3><p>Acesse sua conta para calcular trajetos e guardar seus lugares.</p><a class="primary" href="/signin-with-chatgpt?return_to=/" target="_top">Entrar →</a>';else toast(e.message);if(onPhone()&&e.status===401)$('phone-signin').hidden=false;}}
let transitUpdating=false,transitAuto=true,departureRequest=0,spLayer=null,spMonitoring=false,spSequence=0,spBusy=false,spLine=null,spStop='',spData=null,spStatusLoaded=false;
function bindTransit(r){
 $('auto-transit').checked=transitAuto;$('auto-transit').onchange=()=>transitAuto=$('auto-transit').checked;
 $('refresh-transit').onclick=safe(()=>refreshTransit());
 document.querySelectorAll('[data-transit-stop]').forEach(b=>b.onclick=()=>{const [i,j]=b.dataset.transitStop.split(':').map(Number),p=r.legs[i].stopovers[j];map?.setView([p.lat,p.lng],16);});
 document.querySelectorAll('[data-departures]').forEach(b=>b.onclick=safe(async()=>{const seq=++departureRequest,leg=r.legs[+b.dataset.departures],box=$('departure-board');box.hidden=false;box.innerHTML='<p>Consultando saídas…</p>';try{const d=await api('transit/departures?stop='+encodeURIComponent(leg.fromId)+(leg.toId?'&direction='+encodeURIComponent(leg.toId):''));if(current()!==r||seq!==departureRequest)return;box.innerHTML=Transit.board(d);}catch(e){if(current()===r&&seq===departureRequest)box.textContent=e.message;}}));
}
async function refreshTransit(){const r=current();if(transitUpdating||S.busy||r?.mode!=='transit'||!r.refreshToken)return;transitUpdating=true;const seq=S.routeSeq;$('refresh-transit').disabled=true;try{const d=await api('transit/refresh','POST',{token:r.refreshToken});if(current()!==r||seq!==S.routeSeq)return;if(!d.routes?.length)throw Error('A fonte não retornou esta viagem. Calcule um novo itinerário.');const fresh={...d.routes[0],id:r.id};S.routes=S.routes.map(x=>x===r?fresh:x);selectRoute(fresh.id,false);$('transit-update-status').textContent='Consulta atualizada às '+Transit.clock(fresh.fetchedAt)+' (horário local de Berlim).';}catch(e){if(current()===r)$('transit-update-status').textContent='Não foi possível atualizar. Dados da consulta anterior: '+e.message;}finally{transitUpdating=false;if(current()?.mode==='transit'&&$('refresh-transit'))$('refresh-transit').disabled=!current().refreshToken;}}
async function loadTransitStatus(){
 const box=$('sp-transit-panel');box.hidden=false;if(spStatusLoaded)return;
 box.innerHTML='<p class="small">Verificando cobertura de São Paulo…</p>';
 try{const d=await api('transit/status');spStatusLoaded=true;box.innerHTML=`<section class="sp-transit"><span class="section-kicker">SÃO PAULO · ÔNIBUS MUNICIPAIS</span><h3>Seu ônibus, seu ponto.</h3><p class="small">${d.sptransConfigured?'Consulte a linha e escolha o ponto para acompanhar posições e previsões da SPTrans.':'A consulta ao vivo aguarda ativação da conexão SPTrans. Nenhum veículo ou horário será simulado.'}</p><label for="sp-line-query">LINHA OU DESTINO</label><div class="input-line"><input id="sp-line-query" placeholder="Ex.: 8000 ou Lapa" maxlength="80" ${d.sptransConfigured?'':'disabled'}><button class="secondary" id="sp-search-lines" ${d.sptransConfigured?'':'disabled'}>Buscar</button></div><div id="sp-lines"></div><div id="sp-stop-choice"></div><div id="sp-live" aria-live="polite"></div><details class="sp-fares"><summary>Valores de referência · São Paulo</summary><dl><div><dt>Ônibus municipal · comum</dt><dd>R$ 5,30</dd></div><div><dt>Metrô/trem · unitário</dt><dd>R$ 5,40</dd></div><div><dt>Ônibus + trilhos · Bilhete Único Comum</dt><dd>R$ 9,38</dd></div></dl><p class="small">Tabela consultada em 14/10/2026. Valores de referência, não o total calculado de uma viagem. Integração depende do bilhete, quantidade de embarques e janelas de tempo. Gratuidades, domingos e benefícios podem alterar o valor.</p><a href="https://www.sptrans.com.br/tarifas/" target="_blank" rel="noopener">Fonte: tarifas da SPTrans ↗</a></details><p class="small">O planejamento completo entre endereços, a sequência do trajeto e a duração da viagem em São Paulo ainda dependem da integração da rede e dos horários GTFS. Os pontos consultados por linha não são usados para inventar um traçado.</p></section>`;
 $('sp-search-lines').onclick=safe(searchSpLines);$('sp-line-query').onkeydown=e=>{if(e.key==='Enter'&&d.sptransConfigured)searchSpLines().catch(e=>toast(e.message));};
 }catch(e){box.textContent='Não foi possível verificar a conexão: '+e.message;}
}
async function searchSpLines(){const term=$('sp-line-query').value.trim();if(term.length<2)return toast('Digite pelo menos 2 caracteres.');const seq=++spSequence;spMonitoring=false;spLayer?.clearLayers();$('sp-lines').textContent='Buscando linhas…';$('sp-stop-choice').innerHTML='';$('sp-live').innerHTML='';try{const d=await api('transit/sp/lines?q='+encodeURIComponent(term));if(seq!==spSequence)return;$('sp-lines').innerHTML=d.lines.length?d.lines.map((l,i)=>`<button class="sp-line-option" data-sp-line="${i}"><strong>${esc(l.name)}</strong><span>Sentido ${esc(l.direction)}${l.circular?' · Circular':''}</span></button>`).join(''):'<p>Nenhuma linha encontrada.</p>';document.querySelectorAll('[data-sp-line]').forEach(b=>b.onclick=safe(()=>chooseSpLine(d.lines[+b.dataset.spLine])));}catch(e){if(seq===spSequence)$('sp-lines').textContent=e.message;}}
async function chooseSpLine(line){if(S.nav)return toast('Encerre a navegação antes de acompanhar ônibus.');const seq=++spSequence;spLine=line;spStop='';spData=null;spMonitoring=false;spLayer?.clearLayers();clearRoutes();$('sp-stop-choice').textContent='Carregando pontos desta linha…';$('sp-live').innerHTML='';try{const d=await api('transit/sp/stops?line='+encodeURIComponent(line.id));if(seq!==spSequence)return;$('sp-stop-choice').innerHTML=`<h4>${esc(line.name)} · ${esc(line.direction)}</h4><label for="sp-stop">PONTO PARA PREVISÃO DE CHEGADA</label><select id="sp-stop"><option value="">Somente posições dos ônibus</option>${d.stops.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}${p.address?' · '+esc(p.address):''}</option>`).join('')}</select><button class="secondary" id="sp-start">Acompanhar no mapa ↻</button><button class="inline" id="sp-stop-live">Parar acompanhamento</button><p class="small">Atualização a cada 30 s enquanto esta tela estiver aberta. Pontos da lista podem não cobrir todas as paradas.</p>`;$('sp-stop').onchange=()=>{spSequence++;spStop=$('sp-stop').value;spMonitoring=false;spData=null;spLayer?.clearLayers();$('sp-live').textContent='Ponto alterado. Toque em Acompanhar para consultar.';const p=d.stops.find(p=>String(p.id)===spStop);if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng))map?.setView([p.lat,p.lng],16);};$('sp-start').onclick=safe(async()=>{spMonitoring=true;await updateSpLive();});$('sp-stop-live').onclick=()=>{spMonitoring=false;spSequence++;spData=null;spLayer?.clearLayers();$('sp-live').textContent='Acompanhamento pausado.';};}catch(e){if(seq===spSequence)$('sp-stop-choice').textContent=e.message;}}
async function updateSpLive(){if(spBusy||!spMonitoring||!spLine)return;spBusy=true;const seq=spSequence;try{const d=await api('transit/sp/live?line='+encodeURIComponent(spLine.id)+(spStop?'&stop='+encodeURIComponent(spStop):''));if(seq!==spSequence||!spMonitoring)return;spData=d;drawSpLive();}catch(e){if(seq===spSequence){spData=null;spLayer?.clearLayers();$('sp-live').textContent='Atualização indisponível: '+e.message;}}finally{spBusy=false;}}
function drawSpLive(){if(!spData)return;const d=spData,now=Date.now();if(map&&!spLayer)spLayer=L.layerGroup().addTo(map);spLayer?.clearLayers();const fresh=d.vehicles.filter(v=>Number.isFinite(Date.parse(v.updatedAt))&&now-Date.parse(v.updatedAt)<=180000&&now-Date.parse(v.updatedAt)>=-30000);for(const v of fresh){if(map)L.marker([v.lat,v.lng],{icon:mkIcon('B','live-bus')}).bindTooltip(esc('Ônibus '+v.id+' · '+spLine.name+' · posição '+Transit.clock(v.updatedAt,'America/Sao_Paulo'))).addTo(spLayer);}
 const forecastFresh=Number.isFinite(Date.parse(d.forecastUpdatedAt))&&Math.abs(now-Date.parse(d.forecastUpdatedAt))<180000;
 $('sp-live').innerHTML=`<p class="service-state">${fresh.length} ônibus com posição recente</p><p class="small">Consulta ${Transit.clock(d.fetchedAt,'America/Sao_Paulo')} · horário de São Paulo. Posições com mais de 3 min ou sem horário são ocultadas.</p>${spStop?`<h4>Chegadas em ${esc(d.stopName||'seu ponto')}</h4>${d.forecastError?`<p>${esc(d.forecastError)}</p>`:!forecastFresh?'<p>Sem previsão recente para este ponto.</p>':d.arrivals.length?d.arrivals.map(a=>`<div class="departure-row"><div><strong>Ônibus ${esc(a.vehicle)}</strong><small>${Transit.clock(a.when,'America/Sao_Paulo')} · previsão SPTrans${a.accessible?' · acessibilidade informada':''}</small></div><b>${Transit.wait(a.when)}</b></div>`).join(''):'<p>Nenhuma chegada prevista retornada. Isso não significa ausência de serviço.</p>'}`:'<p>Escolha seu ponto para consultar o tempo de espera.</p>'}${fresh.length?'<button id="sp-fit" class="inline">Enquadrar ônibus no mapa →</button>':''}`;
 if(fresh.length)$('sp-fit').onclick=()=>map?.fitBounds(L.latLngBounds(fresh.map(v=>[v.lat,v.lng])),{padding:[60,60],maxZoom:15});
}
setInterval(()=>{if(document.hidden||S.tab!=='plan'||S.nav||S.busy)return;if(S.mode==='transit'&&spMonitoring)updateSpLive();else if(transitAuto&&current()?.mode==='transit')refreshTransit();},30000);
setInterval(()=>{if(!document.hidden&&S.tab==='plan'&&S.mode==='transit'&&spMonitoring&&spData)drawSpLive();},15000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)spLayer?.clearLayers();else if(S.tab==='plan'&&S.mode==='transit'&&spMonitoring)updateSpLive();});

boot();
setInterval(()=>{if(S.user&&!document.hidden&&S.tab==='community')loadAlerts().catch(()=>{});},30000);

function drawNavigationRoute(nav){if(!map)return;routeLayer.clearLayers();const coords=nav.route.geometry.coordinates.map(c=>[c[1],c[0]]);nav.ahead=L.polyline(coords,{color:'#1a73e8',weight:6,opacity:1}).addTo(routeLayer);}
function renderNavigation(nav,point){
 if(S.nav!==nav||nav.ending)return;const result=nav.tracker.update(point);
 if(result.state==='uncertain'){$('nav-distance').textContent='Sinal impreciso';$('nav-next').textContent='Aguardando uma posição melhor para orientar.';return;}
 if(result.state==='offroute'){nav.offCount++;if(!nav.offSince)nav.offSince=Date.now();$('nav-distance').textContent='Fora do trajeto';$('nav-next').textContent=nav.recalculating?'Recalculando seu caminho…':'Conferindo sua posição…';if(nav.offCount>=3&&Date.now()-nav.offSince>=6000){Voice.say('Você saiu do trajeto. Aguarde o recálculo.','offroute');recalculate(nav).catch(e=>{if(S.nav===nav){$('nav-next').textContent=e.message;}});}return;}
 nav.offCount=0;nav.offSince=0;const arrive=result.state==='arrived';$('nav-arrow').textContent=arrive?'⚑':Nav.arrow(result.step);$('nav-distance').textContent=arrive?'Você chegou':Nav.distance(result.distance);$('nav-next').textContent=arrive?'Confira o destino e encerre o percurso.':instruction(result.step);
 $('nav-remaining').textContent=`${Nav.distance(result.remaining)} restantes · ${Math.max(0,Math.ceil(result.seconds/60))} min estimados · chegada ${time(Date.now()+result.seconds*1000)}`;
 $('nav-stats').textContent=`Precisão ±${Math.round(point.accuracy)} m${nav.session?' · '+km(nav.meters)+' km · '+Math.floor(nav.activeSeconds/60)+'min '+Math.floor(nav.activeSeconds%60)+'s em movimento · até +'+Math.min(100,Math.floor(nav.meters/100)+Math.floor(nav.activeSeconds/300))+' pts estimados':''}. Mantenha a tela aberta.`;
 if(map){const coords=nav.route.geometry.coordinates,cut=result.hit.coordinate,remaining=[cut,...coords.slice(result.hit.index+1)];if(nav.paintProgress===undefined||Math.abs(result.progress-nav.paintProgress)>5||arrive){nav.ahead?.setLatLngs(remaining.map(c=>[c[1],c[0]]));nav.paintProgress=result.progress;}const markerIcon=L.divIcon({className:'direction-marker',html:`<div style="transform:rotate(${result.hit.bearing}deg)">▲</div>`,iconSize:[34,34],iconAnchor:[17,17]});if(!nav.marker)nav.marker=L.marker([point.lat,point.lng],{icon:markerIcon,zIndexOffset:1000,interactive:false}).addTo(map);else nav.marker.setLatLng([point.lat,point.lng]).setIcon(markerIcon);if(nav.follow)followNavigation(point);}
 Voice.announce(result,instruction);
}
async function recalculate(nav,manual=false){if(S.nav!==nav||nav.ending||nav.recalculating||!lastLocation)return;if(lastLocation.accuracy>100||Date.now()-lastLocation.time>30000){if(manual)toast('Aguarde uma localização recente e precisa.');return;}if(!manual&&Date.now()-nav.recalcAt<30000)return;nav.recalcAt=Date.now();nav.recalculating=true;nav.recalcController=new AbortController();$('reroute-nav').disabled=true;try{const data=await api('route','POST',{from:{lat:lastLocation.lat,lng:lastLocation.lng},to:S.to,mode:nav.route.mode},nav.recalcController.signal);if(S.nav!==nav||nav.ending)return;if(!data.routes?.length)throw Error('Não foi encontrado um novo trajeto.');nav.route=data.routes[0];nav.tracker=Nav.tracker(nav.route);nav.paintProgress=undefined;S.routes=data.routes;S.selected=nav.route.id;S.from={lat:lastLocation.lat,lng:lastLocation.lng,name:'Minha localização'};$('origin').value=S.from.name;setPins();nav.offCount=0;Voice.reset();drawNavigationRoute(nav);renderNavigation(nav,lastLocation);Voice.say('Trajeto recalculado. Siga as novas instruções.','recalculated');}catch(e){if(e.name!=='AbortError'&&S.nav===nav){$('nav-next').textContent='Não foi possível recalcular. Toque em Recalcular para tentar novamente.';if(manual)toast(e.message);}}finally{nav.recalculating=false;if(S.nav===nav)$('reroute-nav').disabled=false;}}
window.addEventListener('terra-voice-error',()=>{Voice.disable();if(S.nav){$('voice-nav').textContent='Tentar ativar voz';$('voice-nav').setAttribute('aria-pressed','false');}toast('A voz não pôde ser reproduzida. Confira o áudio do aparelho e tente ativá-la novamente.');});

function initBasemap(){
 const fallback=()=>{if(rasterLayer)return;rasterLayer=true;mapGL=null;const attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';if(map.native){map.native.setStyle({version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution}},layers:[{id:'osm',type:'raster',source:'osm'}]});}else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution}).addTo(map);$('map-style-status').textContent='Mapa padrão · fonte vetorial indisponível';document.querySelectorAll('[data-poi]').forEach(b=>b.disabled=true);};
 if(!map.native){fallback();return;}
 mapGL=map.native;let loaded=false;const timeout=setTimeout(()=>{if(!loaded)fallback();},18000);mapGL.once('load',()=>{if(!mapGL)return;loaded=true;clearTimeout(timeout);basePoiConfig=mapGL.getStyle().layers.filter(l=>l['source-layer']==='poi'||l['source-layer']==='aerodrome_label').map(l=>({id:l.id,filter:l.filter,minzoom:l.minzoom||0,source:l['source-layer']}));$('map-style-status').textContent='Terra Claro · mapa com motor único';});mapGL.on('error',()=>{if(!loaded){clearTimeout(timeout);fallback();}});
 map.on('click',e=>{if(S.pick||S.nav||!mapGL||!mapGL.loaded())return;const pixel=mapGL.project([e.latlng.lng,e.latlng.lat]);const features=mapGL.queryRenderedFeatures([[pixel.x-12,pixel.y-12],[pixel.x+12,pixel.y+12]]).filter(f=>['poi','aerodrome_label'].includes(f.sourceLayer)&&f.geometry.type==='Point');if(!features.length)return;const f=features[0],coord=f.geometry.coordinates,name=f.properties['name:pt']||f.properties.name||'Ponto de interesse';const wrap=document.createElement('div'),title=document.createElement('strong'),button=document.createElement('button');title.textContent=name;button.className='secondary';button.textContent='Ir para este lugar →';button.onclick=()=>{if(S.nav)return;setPoint('destination',{lat:coord[1],lng:coord[0],name});map.closePopup();tab('plan');};wrap.append(title,document.createElement('br'),button);L.popup().setLatLng([coord[1],coord[0]]).setContent(wrap).openOn(map);});
}
function filterPlaces(category){if(!mapGL||!basePoiConfig.length){toast('Aguarde o carregamento do mapa claro.');return;}poiCategory=poiCategory===category?'all':category;const classes={hospital:['hospital','clinic','doctors','pharmacy'],food:['restaurant','cafe','fast_food','bar'],shop:['shop','supermarket','mall','clothing_store','bakery'],airport:['airport','aerodrome']};for(const layer of basePoiConfig){if(poiCategory==='all'){mapGL.setFilter(layer.id,layer.filter);mapGL.setLayerZoomRange(layer.id,layer.minzoom,24);mapGL.setLayoutProperty(layer.id,'visibility','visible');continue;}if(layer.source==='aerodrome_label'){mapGL.setLayoutProperty(layer.id,'visibility',poiCategory==='airport'?'visible':'none');continue;}mapGL.setLayoutProperty(layer.id,'visibility',layer.id==='poi_r1'?'visible':'none');if(layer.id==='poi_r1'){mapGL.setFilter(layer.id,['any',['match',['get','class'],classes[poiCategory],true,false],['match',['get','subclass'],classes[poiCategory],true,false]]);mapGL.setLayerZoomRange(layer.id,13,24);}}document.querySelectorAll('[data-poi]').forEach(b=>{const active=b.dataset.poi===poiCategory;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});if(map.getZoom()<14&&poiCategory!=='airport'&&poiCategory!=='all')map.setZoom(15);toast(poiCategory==='all'?'Todos os lugares visíveis novamente.':'Categoria destacada nesta área. Toque em um ícone para escolher o destino.');}
for(const button of document.querySelectorAll('[data-poi]'))button.onclick=()=>filterPlaces(button.dataset.poi);

function followNavigation(point){if(!map)return;const zoom=map.getZoom(),pixel=map.project([point.lat,point.lng],zoom);if(innerWidth<801)pixel.y-=map.getSize().y*.17;map.panTo(map.unproject(pixel,zoom),{animate:false});}

window.TerraHub?.init({api,routeDistance:()=>S.routes.find(r=>r.mode==='car')?.distance??current()?.distance??null});
if(window.TerraHub){$('open-co2-calculator').onclick=safe(async()=>{await tab('sustain');if(S.tab==='sustain')window.TerraHub.goToCalculator(true);});}

if(window.TerraHub){
 const openHubFromHash=()=>{const t={'#impacto':'sustain','#noticias':'news'}[window.location.hash];if(t&&S.tab!==t)tab(t).catch(()=>{});};
 window.addEventListener('hashchange',openHubFromHash);openHubFromHash();
}
