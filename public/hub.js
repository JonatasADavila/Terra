'use strict';
(function(root){
 const $=id=>document.getElementById(id);
 const order=['foot','bike','scooter','transit','car'];
 const modes={foot:'A pé',bike:'Bicicleta',scooter:'Patinete elétrico',transit:'Transporte público',car:'Carro'};
 const labels={sptrans:'SPTrans',cet:'CET São Paulo',ebc:'Agência Brasil'};
 const links={sptrans:'https://www.sptrans.com.br/noticias/',cet:'https://www.cetsp.com.br/',ebc:'https://agenciabrasil.ebc.com.br/meio-ambiente'};
 const grade=['Sem leitura','Boa','Moderada','Ruim','Muito ruim','Péssima'];
 const zone='America/Sao_Paulo', fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
 const stamp=new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 const day=new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'short'});
 const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
 const normalize=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const amount=x=>fmt.format(x);
 const date=(value,time=true)=>value&&Number.isFinite(+new Date(value))?(time?stamp:day).format(new Date(value)):'';
 const esc=s=>TerraCore.escapeHTML(String(s??''));
 const signIn='<a class="hub-button strong" target="_top" href="/signin-with-chatgpt?return_to=%2F%23impacto">Entrar para ver meu histórico</a>';
 let api,routeDistance,page='',air,news,airBusy=false,newsBusy=false,lastNews=0,lastAir=0,summarySeq=0,saveId='',logDraft='',airLimit=9,newsLimit=12;
 async function local(url){
  const res=await fetch(url,{signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw Error();
  return res.json();
 }
 const online=(p)=>api(p,'GET',undefined,AbortSignal.timeout(9000));
 async function airDirect(){
  const {airStations,airUrl,airBackupUrl}=await import('/hub-air-source.mjs?v=1');
  return Promise.any([airUrl,airBackupUrl].map(async url=>{
   const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8200),redirect:'error'});
   if(!res.ok)throw Error();
   const stations=airStations(await res.json());if(!stations.some(a=>a.level))throw Error();
   return {stations};
  }));
 }
 async function newsDirect(ids){
  if(!ids.length)return [];
  try{const {fetchNews}=await import('/hub-news-source.mjs?v=1');return await fetchNews(ids);}catch{return [];}
 }
 const loadAir=async()=>{
  if(airBusy)return;
  airBusy=true;$('hub-air-refresh').disabled=true;
  if(!air)$('hub-air-status').textContent='Consultando as estações…';
  try{
   let next;
   try{next=await online('urban/air/sp');if(!Array.isArray(next.stations)||!next.stations.some(a=>a.level))throw Error();}
   catch{try{next=await airDirect();}catch{next=await local('/data/sp-air-reference.json?v=2');}}
   if(!Array.isArray(next.stations))throw Error();
   air=next;lastAir=Date.now();
   const city=$('hub-air-city'),value=city.value;
   city.replaceChildren(new Option('Todos os municípios',''));
   for(const name of [...new Set(air.stations.map(a=>a.municipality).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')))city.add(new Option(name,name));
   city.value=[...city.options].some(o=>o.value===value)?value:'';
   renderAir();
  }catch{
   if(air){air={...air,reused:true};renderAir();}
   else $('hub-air-status').textContent='As leituras não estão disponíveis no momento.';
  }finally{airBusy=false;$('hub-air-refresh').disabled=false;}
 };
 function renderAir(){
  if(!air)return;
  const city=$('hub-air-city').value, q=normalize($('hub-air-query').value.trim());
  const stations=air.stations.filter(a=>(!city||a.municipality===city)&&(!q||normalize(a.name).includes(q))).sort((a,b)=>(b.level||0)-(a.level||0)||a.name.localeCompare(b.name,'pt-BR'));
  const withReading=stations.filter(a=>a.level).length;
  $('hub-air-status').textContent=(air.referenceAt?'Coleta de referência de '+date(air.referenceAt)+' (SP). Consulta atual indisponível. ':air.reused?'Consulta indisponível; exibindo a última resposta recebida. ':'Consulta à CETESB. ') + withReading+' de '+stations.length+(air.referenceAt?' estações com leitura na coleta.':' estações com leitura retornada.');
  $('hub-air-results').innerHTML=stations.length?stations.slice(0,airLimit).map(a=>{
   const n=[1,2,3,4,5].includes(a.level)?a.level:0;
   return '<article class="hub-station"><span class="hub-grade grade-'+n+'">'+grade[n]+'</span><h3>'+esc(a.name)+'</h3><p>'+esc(a.municipality)+'</p><strong>'+(n?'IQA '+esc(a.index)+(a.pollutant?' · '+esc(a.pollutant):''):'Sem índice disponível')+'</strong>'+(n?'<time>'+esc(date(a.observedAt))+' (SP)</time>':'')+'</article>';
  }).join('')+(stations.length>airLimit?'<button class="hub-button" type="button" data-hub-more-air>Ver mais estações</button>':''):'<p class="hub-empty">Nenhuma estação corresponde ao filtro.</p>';
 }
 function byMode(gps,manual){
  return order.map(mode=>{
   const a=gps.find(r=>r.mode===mode)||{},b=manual.find(r=>r.mode===mode)||{};
   return {mode,trips:Number(a.trips||0)+Number(b.trips||0),meters:Number(a.meters||0)+Number(b.meters||0),replaced:Number(b.replaced_meters||0),gps:Number(a.trips||0)};
  });
 }
 function renderTrips(data){
  const rows=byMode(data.gps,data.manual),total=rows.reduce((a,b)=>a+b.trips,0),tripKm=rows.reduce((a,b)=>a+b.meters,0)/1000,max=Math.max(1,...rows.map(a=>a.trips)),replaced=rows.reduce((a,b)=>a+b.replaced,0);
  const reduction=TerraCore.gasolineCo2(replaced,10);
  const window=date(data.start,false)+' a '+date(data.end-1,false);
  $('hub-trip-summary').innerHTML='<p class="hub-meta">'+esc(window)+' · '+amount(total)+' deslocamento(s) · '+amount(tripKm)+' km</p>'+
   '<ul class="hub-bars">'+rows.map(r=>'<li><span>'+modes[r.mode]+'</span><span class="hub-track" aria-hidden="true"><i style="width:'+Math.round(100*r.trips/max)+'%"></i></span><b>'+amount(r.trips)+'</b><small>'+amount(r.meters/1000)+' km</small></li>').join('')+'</ul>'+
   '<div class="hub-insight"><p class="hub-eyebrow">Cenário declarado · CO₂ no escapamento</p><strong>'+(reduction===null?'Sem substituições declaradas':amount(reduction)+' kg de CO₂ potencialmente evitados')+'</strong><p>'+(reduction===null?'Ao registrar caminhada, bicicleta ou patinete elétrico, marque se a viagem substituiu um carro.':'O cenário usa '+amount(replaced/1000)+' km declarados e um carro de referência que faz 10 km/L.')+' Essa estimativa não mede mudanças na qualidade do ar.</p></div>'+
   '<p class="hub-note">Total: registros manuais e viagens com GPS concluídas. O GPS existente registra caminhada, bicicleta e patinete. Carro e transporte público entram pelos registros manuais.</p>'+
   (!data.consent?'<p class="hub-note">Para adicionar registros, ative a permissão de registro em <button type="button" class="hub-text-action" data-hub-account>Minha conta</button>.</p>':'');
  $('hub-log-details').hidden=!data.consent;
  const recent=data.recent.filter(r=>modes[r.mode]);
  $('hub-log-recent').innerHTML=recent.length?'<details class="hub-disclosure" id="hub-recent-details"><summary>Registros manuais recentes no período (até 20)</summary><ul class="hub-recent-list">'+recent.map(r=>'<li><span>'+esc(date(Number(r.traveled_at),false))+' · '+modes[r.mode]+' · '+amount(Number(r.meters)/1000)+' km'+(Number(r.replaced_car)?' · substituiu carro':'')+'</span><button type="button" class="hub-text-action" data-hub-remove="'+esc(r.id)+'">Remover</button></li>').join('')+'</ul></details>':'';
 }
 async function loadTrips(){
  const seq=++summarySeq, el=$('hub-trip-summary');
  el.textContent='Carregando seu histórico…';$('hub-log-details').hidden=true;$('hub-log-recent').replaceChildren();
  try{
   const data=await online('mobility/summary?period='+encodeURIComponent($('hub-period').value));
   if(seq===summarySeq)renderTrips(data);
  }catch(e){if(seq===summarySeq)el.innerHTML=e.status===401?'<p class="hub-empty">Seu histórico fica vinculado à sua conta. A qualidade do ar e a calculadora são públicas.</p>'+signIn:'<p class="hub-empty">Seu histórico não carregou. <button class="hub-text-action" data-hub-trip-refresh type="button">Tentar novamente</button></p>';}
 }
 async function saveLog(e){
  e.preventDefault();
  const button=$('hub-log-save'),status=$('hub-log-status');if(button.disabled)return;
  const draft={mode:$('hub-log-mode').value,date:$('hub-log-date').value,km:$('hub-log-km').valueAsNumber,replacedCar:$('hub-log-replacement').checked};
  const fingerprint=JSON.stringify(draft);
  if(logDraft!==fingerprint||!saveId){logDraft=fingerprint;saveId=crypto.randomUUID();}
  button.disabled=true;status.textContent='Salvando…';
  try{await api('mobility/log','POST',{id:saveId,...draft},AbortSignal.timeout(8000));saveId='';$('hub-log-km').value='';$('hub-log-replacement').checked=false;status.textContent='Registro salvo. Os totais seguem o período selecionado.';await loadTrips();}
  catch(e){status.textContent=e.message||'Não foi possível salvar.';}finally{button.disabled=false;}
 }
 function scenario(distance,economy,count,factor){
  if(!Number.isFinite(distance)||distance<.1||distance>2000||!Number.isInteger(count)||count<1||count>1000||!(factor===null||(Number.isFinite(factor)&&factor>=0&&factor<=3000)))return null;
  const total=distance*count,car=TerraCore.gasolineCo2(total*1000,economy),alt=factor===null?null:total*factor/1000;
  return car===null?null:{total,car,alt,difference:alt===null?null:car-alt};
 }
 function showCalc(){
  const mode=$('hub-calc-mode').value,input=$('hub-calc-factor');
  const value=scenario($('hub-calc-km').valueAsNumber,$('hub-calc-economy').valueAsNumber,$('hub-calc-count').valueAsNumber,mode==='transit'?(input.value===''?null:input.valueAsNumber):0);
  if(!value){$('hub-calc-result').textContent='Confira a distância, o consumo e a quantidade de trechos.';return;}
  const {total,car,alt,difference}=value;
  const compare=difference===null?'Informe um fator por passageiro para comparar.':Math.abs(difference)<.005?'Emissões diretas equivalentes neste cenário.':amount(Math.abs(difference))+' kg de CO₂ '+(difference>0?'a menos':'a mais')+' neste cenário';
  $('hub-calc-result').innerHTML='<p class="hub-eyebrow">Resultado para '+amount(total)+' km</p><strong>'+compare+'</strong><p>Carro: '+amount(car)+' kg CO₂ · '+modes[mode]+': '+(alt===null?'sem fator informado':amount(alt)+' kg CO₂')+'</p>';
 }
 function goToCalculator(prefill=false){
  const distance=routeDistance?.();
  if(prefill&&Number.isFinite(distance)&&distance>=100&&distance<=2000000){$('hub-calc-km').value=(distance/1000).toFixed(2);showCalc();}
  $('hub-calculator').scrollIntoView({block:'start'});$('hub-calculator').focus({preventScroll:true});
 }
 async function loadNews(){
  if(newsBusy)return;
  newsBusy=true;$('hub-news-refresh').disabled=true;
  if(!news)$('hub-news-status').textContent='Consultando as fontes de notícias…';
  try{
   const [live,reference]=await Promise.allSettled([online('news'),local('/data/news-reference.json')]);
   const onlineSources=live.status==='fulfilled'?live.value.sources||[]:[];
   const directPromise=newsDirect(['sptrans','ebc'].filter(id=>!onlineSources.some(s=>s.id===id&&s.state==='online')));
   const fallback=reference.status==='fulfilled'?reference.value.sources||[]:[];
   const previous=new Map((news||[]).map(x=>[x.id,x]));
   const show=(direct,refreshing=false)=>{
    news=Object.keys(labels).map(id=>{
     const current=onlineSources.find(s=>s.id===id),alternate=direct.find(s=>s.id===id);
     if(current?.state==='online')return current;
     if(alternate?.state==='online')return alternate;
     if(current?.state==='previous'||alternate?.state==='previous')return current?.state==='previous'?current:alternate;
     if(previous.has(id)&&previous.get(id).articles.length){const old=previous.get(id);return {...old,state:old.state==='reference'?'reference':'previous'};}
     const snapshot=fallback.find(s=>s.id===id);
     return snapshot?{...snapshot,state:'reference'}:{id,state:'unavailable',articles:[]};
    });
    renderNews();
    if(refreshing)$('hub-news-status').textContent+=' Verificando se há publicações mais recentes…';
   };
   show([],true);
   show(await directPromise);
   lastNews=Date.now();
  }finally{newsBusy=false;$('hub-news-refresh').disabled=false;}
 }
 function renderNews(){
  if(!news)return;
  const source=$('hub-news-source').value,topic=$('hub-news-topic').value,q=normalize($('hub-news-query').value.trim());
  $('hub-news-sources').innerHTML=news.map(s=>'<li><a href="'+links[s.id]+'" target="_blank" rel="noopener noreferrer">'+labels[s.id]+'</a><span>'+esc((s.state==='online'?'Consultada em ':s.state==='reference'?'Coleta de referência de ':s.state==='previous'?'Última consulta disponível: ':'Indisponível')+(s.checkedAt?date(s.checkedAt)+' (SP)':''))+'</span></li>').join('');
  const articles=news.flatMap(s=>s.articles).filter(a=>(!source||a.source===source)&&(!topic||a.topic===topic)&&(!q||normalize(a.title).includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
  $('hub-news-status').textContent=articles.length?articles.length+' publicação(ões) nas fontes carregadas.':'Nenhuma publicação corresponde aos filtros.';
  $('hub-news-results').innerHTML=articles.length?articles.slice(0,newsLimit).map(a=>{
   let url;try{url=new URL(a.url);if(url.protocol!=='https:'||url.host!==new URL(links[a.source]).host)return '';}catch{return '';}
   const when=a.source==='cet'?date(a.date,false):date(a.date);
   return '<article class="hub-story"><p class="hub-story-meta">'+esc(a.topic)+' · '+esc(labels[a.source])+'<time>'+esc(when)+'</time></p><h3><a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(a.title)+'</a></h3><a class="hub-story-original" href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">Ler na fonte</a></article>';
  }).join('')+(articles.length>newsLimit?'<button type="button" class="hub-button" data-hub-more-news>Ver mais publicações</button>':''):'<p class="hub-empty">Tente outro termo, tema ou fonte.</p>';
 }
 function init(options){
  ({api,routeDistance}=options);
  $('hub-air-refresh').onclick=loadAir;
  $('hub-air-query').oninput=$('hub-air-city').onchange=()=>{airLimit=9;renderAir();};
  $('hub-air-results').onclick=e=>{if(e.target.closest('[data-hub-more-air]')){airLimit+=9;renderAir();}};
  $('hub-period').onchange=loadTrips;
  $('hub-log-form').onsubmit=saveLog;
  $('hub-log-mode').onchange=()=>{const active=['foot','bike','scooter'].includes($('hub-log-mode').value);$('hub-log-replacement-row').hidden=!active;if(!active)$('hub-log-replacement').checked=false;};
  $('hub-trip-summary').onclick=e=>{if(e.target.closest('[data-hub-account]'))$('profile-button').click();if(e.target.closest('[data-hub-trip-refresh]'))loadTrips();};
  $('hub-log-recent').onclick=async(e)=>{
   const b=e.target.closest('[data-hub-remove]');if(!b||!confirm('Remover este deslocamento manual?'))return;
   b.disabled=true;
   try{await api('mobility/log/'+encodeURIComponent(b.dataset.hubRemove),'DELETE');await loadTrips();if($('hub-recent-details'))$('hub-recent-details').open=true;}
   catch{$('hub-log-status').textContent='Não foi possível remover o registro.';b.disabled=false;}
  };
  $('hub-calc-form').onsubmit=e=>{e.preventDefault();showCalc();};
  $('hub-calc-mode').onchange=()=>{$('hub-calc-factor-row').hidden=$('hub-calc-mode').value!=='transit';showCalc();};
  $('hub-copy-route').onclick=()=>goToCalculator(true);
  $('hub-news-refresh').onclick=loadNews;
  $('hub-news-query').oninput=$('hub-news-source').onchange=$('hub-news-topic').onchange=()=>{newsLimit=12;renderNews();};
  $('hub-news-results').onclick=e=>{if(e.target.closest('[data-hub-more-news]')){newsLimit+=12;renderNews();}};
  setInterval(()=>{if(document.hidden||$('news-panel').hidden)return;if(Date.now()-lastNews>=300000)loadNews();},30000);
 }
 function open(name){
  page=name;
  if(page==='news'&&(!news||Date.now()-lastNews>=300000))loadNews();
  if(page==='sustain'){
   if(!air||Date.now()-lastAir>=300000)loadAir();
   const field=$('hub-log-date');field.max=localDay.format(new Date());
   if(!field.value)field.value=field.max;
   $('hub-copy-route').hidden=!Number.isFinite(routeDistance?.());
   showCalc();loadTrips();
  }
 }
 const exports={init,open,goToCalculator,scenario,byMode};
 root.TerraHub=exports;if(typeof module!=='undefined')module.exports=exports;
})(typeof window==='undefined'?globalThis:window);
