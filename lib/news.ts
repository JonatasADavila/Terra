export const newsSources=[
 {id:'sptrans',label:'SPTrans',url:'https://www.sptrans.com.br/noticias/',feed:'https://www.sptrans.com.br/noticias/'},
 {id:'cet',label:'CET São Paulo',url:'https://www.cetsp.com.br/',feed:'https://www.cetsp.com.br/'},
 {id:'ebc',label:'Agência Brasil',url:'https://agenciabrasil.ebc.com.br/meio-ambiente',feed:'https://agenciabrasil.ebc.com.br/meio-ambiente'},
] as const;
export type NewsId=(typeof newsSources)[number]['id'];
export type Article={source:NewsId,title:string,url:string,date:string,topic:string};
export const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const characters:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',rsquo:'’',ldquo:'“',rdquo:'”'};
function clean(s:string){
 return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,k)=>{
  if(k[0]!=='#')return characters[k]??m;
  const hex=k[1]?.toLowerCase()==='x',n=parseInt(k.slice(hex?2:1),hex?16:10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
 }).replace(/[\s\u200b]+/g,' ').trim();
}
const months=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function spDate(y:number,month:number,day:number,h=0,min=0){
 const t=Date.UTC(y,month-1,day,h+3,min);
 const v=new Date(t-3*3600000);return v.getUTCFullYear()===y&&v.getUTCMonth()===month-1&&v.getUTCDate()===day&&h<24&&min<60?t:NaN;
}
export function parseNews(id:NewsId,raw:string,now=Date.now()){
 const source=newsSources.find(s=>s.id===id)!;
 const out=new Map<string,Article>();let inspected=0;
 function add(label:string,link:string,date:number,topic:string){
  let u:URL;try{u=new URL(clean(link),source.feed);}catch{return;}
  const root=new URL(source.feed);
  if(u.protocol!=='https:'&&u.protocol!=='http:'||u.host!==root.host||u.username||u.password||!Number.isFinite(date)||date>now+3600000||date<now-120*86400000)return;
  const title=clean(label);if(title.length<12||title.length>230||/[<>]/.test(title))return;
  if(!(id==='ebc'?/\/noticia\/\d{4}-\d{2}\//.test(u.pathname):u.pathname.startsWith('/noticias/')&&u.pathname.length>16))return;
  u.protocol='https:';u.search='';u.hash='';inspected++;
  if(topic&&!out.has(u.href))out.set(u.href,{source:id,title,url:u.href,date:new Date(date).toISOString(),topic});
 }
 if(id==='sptrans'){
  for(const group of raw.split(/class="dia_indice_noticias"/i).slice(1,55)){
   const day=group.match(/(\d{1,2}) de ([^\d<]+?) de (\d{4})/i);
   if(!day)continue;
   for(const a of group.matchAll(/class="article"[^>]*>\s*<div\s+class="time"[^>]*>\s*(\d\d)h(\d\d)\s*<\/div>\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi))
    add(a[4],a[3],spDate(+day[3],months.indexOf(normalize(day[2]))+1,+day[1],+a[1],+a[2]),'Transporte');
  }
 }else if(id==='cet'){
  for(const a of raw.matchAll(/<span>(\d\d)\/(\d\d)\/(\d{4})<\/span>\s*<ul>\s*<li>\s*<h3>\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi))
   add(a[5],a[4],spDate(+a[3],+a[2],+a[1]),'Trânsito');
 }else{
  for(const group of raw.split(/class="ultima-noticia"/i).slice(1,45)){
   const a=group.match(/<a\s+href="([^"]+)"\s+class="titulo-noticia"[^>]*>([\s\S]*?)<\/a>/i);
   const t=group.match(/class="data"[^>]*>[^<]*?(\d\d)\/(\d\d)\/(\d{4})\s*-\s*(\d\d):(\d\d)/i);
   if(a&&t)add(a[2],a[1],spDate(+t[3],+t[2],+t[1],+t[4],+t[5]),'Meio ambiente');
  }
 }
 if(!inspected)throw Error('Formato da fonte alterado ou sem itens recentes');
 return [...out.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
}
type SourceResult={id:NewsId,checkedAt:string,articles:Article[],state:'online'|'unavailable'|'previous'};
const saved=new Map<NewsId,SourceResult>();
export async function fetchNews(only?:readonly NewsId[]){
 return Promise.all(newsSources.filter(source=>!only||only.includes(source.id)).map(async(source):Promise<SourceResult>=>{
  try{
   const response=await fetch(source.feed,{signal:AbortSignal.timeout(5200),redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'text/html'}});
   if(!response.ok||!response.body)throw Error();
   const reader=response.body.getReader(),decoder=new TextDecoder();let raw='',size=0;
   try{
    for(;;){const {done,value}=await reader.read();if(done)break; size+=value.byteLength;if(size>768000){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();
   }finally{reader.releaseLock();}
   const result:SourceResult={id:source.id,checkedAt:new Date().toISOString(),articles:parseNews(source.id,raw),state:'online'};
   saved.set(source.id,result);return result;
  }catch{
   const old=saved.get(source.id);return old?{...old,state:'previous'}:{id:source.id,checkedAt:'',articles:[],state:'unavailable'};
  }
 }));
}
