export const rankingPeriods=['day','week','month','year'] as const;
export type RankingPeriod=(typeof rankingPeriods)[number];
export const rewardModes=['foot','bike','scooter'];
export const maxRewardSpeed:Record<string,number>={foot:4.5,bike:15,scooter:7.5};
export const dayPointLimit=100;
export const ranks=[{name:'Iniciante',points:0},{name:'Explorador',points:100},{name:'Navegador',points:350},{name:'Especialista',points:750},{name:'Mestre',points:1500},{name:'Lenda Terra',points:3000}];
const zone='America/Sao_Paulo';
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'});
const clockFormat=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'});
function parts(format:Intl.DateTimeFormat,value:number){return Object.fromEntries(format.formatToParts(value).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));}
function midnight(localDate:number){const offsetAt=(sample:number)=>{const p=parts(clockFormat,sample);return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-sample;};return localDate-offsetAt(localDate-offsetAt(localDate));}
export function rankingWindow(period:RankingPeriod,now=Date.now()){
 const p=parts(dateFormat,now),month=p.month-1,today=new Date(Date.UTC(p.year,month,p.day));
 const monday=p.day-((today.getUTCDay()+6)%7);
 const [lower,upper]=period==='day'?[Date.UTC(p.year,month,p.day),Date.UTC(p.year,month,p.day+1)]:period==='week'?[Date.UTC(p.year,month,monday),Date.UTC(p.year,month,monday+7)]:period==='month'?[Date.UTC(p.year,month,1),Date.UTC(p.year,month+1,1)]:[Date.UTC(p.year,0,1),Date.UTC(p.year+1,0,1)];
 return {start:midnight(lower),end:midnight(upper),timezone:zone};
}
export function earnedPoints(meters:number,activeSeconds:number){return Math.min(dayPointLimit,Math.floor(meters/100)+Math.floor(activeSeconds/300));}
export function progress(points:number){const index=ranks.findLastIndex(r=>points>=r.points),rank=ranks[Math.max(0,index)],next=ranks[Math.max(0,index)+1]||null;return {rank,next};}
