export const logModes=['foot','bike','scooter','transit','car'] as const;
export const dayZone='America/Sao_Paulo';
export const localDay=(ms:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:dayZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
export function manualEntry(body:any,now=Date.now()){
 const {id,mode,date,km,replacedCar}=body;
 if(typeof id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||!logModes.includes(mode)||typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||typeof km!=='number'||!Number.isFinite(km)||km<.1||km>1000||typeof replacedCar!=='boolean')return null;
 const noon=Date.parse(date+'T12:00:00-03:00');
 if(!Number.isFinite(noon)||localDay(noon)!==date||date>localDay(now)||now-noon>366*86400000)return null;
 if(replacedCar&&!['foot','bike','scooter'].includes(mode))return null;
 return {id,mode,traveledAt:Date.parse(date+'T00:00:00-03:00'),meters:Math.round(km*1000),replacedCar:replacedCar?1:0};
}
