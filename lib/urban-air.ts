const base='https://arcgis.cetesb.sp.gov.br/server/rest/services/QUALAR/CETESB_QUALAR/MapServer/6/query';
export const airUrl=base+'?where=1%3D1&outFields=Nome%2CMunicipio%2CDATA%2CIndice%2CQualidade%2CPOLUENTE&outSR=4326&f=geojson';
export const airBackupUrl=airUrl.replace('https://arcgis.cetesb.sp.gov.br/server/','https://servicos.cetesb.sp.gov.br/arcgis/');
export function airStations(data:any,now=Date.now()){
 if(!Array.isArray(data?.features)||data.exceededTransferLimit)throw Error('Resposta inválida da CETESB');
 return data.features.slice(0,150).flatMap((f:any)=>{
  const p=f?.properties, c=f?.geometry?.coordinates;
  if(f?.geometry?.type!=='Point'||!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1])||c[0]<-54||c[0]>-43||c[1]<-26||c[1]>-19||typeof p?.Nome!=='string')return [];
  const raw=p.DATA, stamp=typeof raw==='string'&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{3})?$/.test(raw)?Date.parse(raw.replace(' ','T')+'-03:00'):NaN;
  const match=typeof p.Qualidade==='string'?/^N([1-5])\s*-/.exec(p.Qualidade):null;
  const index=Number.isInteger(p.Indice)&&p.Indice>=0?p.Indice:null;
  const recent=Number.isFinite(stamp)&&stamp<=now+1800000&&now-stamp<=6*3600000&&match&&index!==null;
  return [{lng:c[0],lat:c[1],name:p.Nome.slice(0,100),municipality:String(p.Municipio??'').slice(0,80),observedAt:Number.isFinite(stamp)?new Date(stamp).toISOString():null,index:recent?index:null,level:recent?Number(match[1]):null,pollutant:recent&&typeof p.POLUENTE==='string'?p.POLUENTE.slice(0,20):null}];
 });
}
