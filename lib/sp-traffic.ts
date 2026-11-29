import {inflateRawSync} from 'node:zlib';
const archiveLimit=4*1024*1024,kmlLimit=12*1024*1024;
export async function readTrafficArchive(res:Response,signal?:AbortSignal){
 if(Number(res.headers.get('content-length'))>archiveLimit||!res.body)throw Error('Arquivo de fluidez indisponível ou muito grande.');
 const reader=res.body.getReader(),pieces:Uint8Array[]=[];let size=0;
 const cancel=()=>{void reader.cancel().catch(()=>{});};signal?.addEventListener('abort',cancel,{once:true});
 try{for(;;){signal?.throwIfAborted();const {done,value}=await reader.read();signal?.throwIfAborted();if(done)break;size+=value.byteLength;if(size>archiveLimit){await reader.cancel();throw Error('Arquivo de fluidez muito grande.');}pieces.push(value);}}finally{signal?.removeEventListener('abort',cancel);reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const p of pieces){bytes.set(p,offset);offset+=p.length;}
 if(bytes[0]!==80||bytes[1]!==75)return new TextDecoder().decode(bytes);
 const v=new DataView(bytes.buffer);let end=-1;
 for(let i=size-22;i>=Math.max(0,size-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===size){end=i;break;}
 if(end<0)throw Error('Arquivo KMZ inválido.');
 const count=v.getUint16(end+10,true);let pos=v.getUint32(end+16,true);
 for(let n=0;n<count&&n<100;n++){
  if(pos+46>end||v.getUint32(pos,true)!==0x02014b50)throw Error('Diretório KMZ inválido.');
  const flags=v.getUint16(pos+8,true),method=v.getUint16(pos+10,true),compressed=v.getUint32(pos+20,true),length=v.getUint32(pos+24,true),nameLength=v.getUint16(pos+28,true),extra=v.getUint16(pos+30,true),comment=v.getUint16(pos+32,true),start=v.getUint32(pos+42,true);
  const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+nameLength));pos+=46+nameLength+extra+comment;
  if(!/\.kml$/i.test(name))continue;
  if(flags&1||length>kmlLimit||start+30>end||v.getUint32(start,true)!==0x04034b50)throw Error('Entrada KML inválida.');
  const data=start+30+v.getUint16(start+26,true)+v.getUint16(start+28,true);
  if(data+compressed>end||![0,8].includes(method))throw Error('Compactação KML incompatível.');
  const raw=bytes.subarray(data,data+compressed),decoded=method===0?raw:inflateRawSync(raw,{maxOutputLength:kmlLimit});
  if(decoded.length!==length||decoded.length>kmlLimit)throw Error('Tamanho KML inválido.');
  return new TextDecoder().decode(decoded);
 }
 throw Error('Nenhum KML encontrado na fonte de fluidez.');
}
const plain=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
export function trafficSegments(xml:string){
 const segments:{name:string;speed:number|null;coordinates:number[][]}[]=[];
 let seen=0,clipped=false;
 for(const [,place] of xml.matchAll(/<(?:[\w-]+:)?Placemark\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Placemark>/gi)){
  if(++seen>5000){clipped=true;break;}
  const name=plain(place.match(/<name\b[^>]*>([\s\S]*?)<\/name>/i)?.[1]||'Trecho monitorado').slice(0,140);
  const desc=plain(place.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i)?.[1]||'');
  const value=place.match(/<Data\b[^>]*name\s*=\s*["'](?:velocidade(?:_media)?|speed|vel)["'][^>]*>[\s\S]*?<value>\s*(\d+(?:[.,]\d+)?)/i)?.[1]??desc.match(/velocidade(?:\s+m[eé]dia)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*km\s*\/\s*h/i)?.[1];
  const speed=value===undefined?null:Number(value.replace(',','.'));
  for(const [,line] of place.matchAll(/<(?:[\w-]+:)?LineString\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?LineString>/gi)){
   const raw=line.match(/<(?:[\w-]+:)?coordinates\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?coordinates>/i)?.[1];if(!raw)continue;
   const coords=raw.trim().split(/\s+/).map(s=>s.split(',').slice(0,2).map(Number)).filter(c=>c.length===2&&Number.isFinite(c[0])&&Number.isFinite(c[1])&&c[0]>=-47&&c[0]<=-46&&c[1]>=-24&&c[1]<=-23);
   if(coords.length<2)continue;
   if(segments.length>=800){clipped=true;break;}
   const step=Math.ceil(coords.length/90);segments.push({name,speed:speed!==null&&speed>=0&&speed<=150?speed:null,coordinates:coords.filter((_,i)=>i%step===0||i===coords.length-1)});
  }
  if(clipped)break;
 }
 if(!segments.length)throw Error('A fonte não retornou trechos viários utilizáveis.');
 return {segments,clipped};
}
