import assert from 'node:assert/strict';
import {parseNews} from '../lib/news.ts';
import {manualEntry} from '../lib/mobility-log.ts';
await import('../public/core.js');
await import('../public/hub.js');
const {scenario,byMode}=globalThis.TerraHub;
const now=Date.parse('2026-11-21T15:00:00Z');
const valid={id:'ae120c2f-12ee-48d8-a8e0-4fe1fad2ea7b',mode:'bike',date:'2026-11-21',km:7,replacedCar:true};
assert.equal(manualEntry(valid,now).traveledAt,Date.parse('2026-11-21T03:00:00Z'));
for(const v of [{...valid,date:'2026-11-22'},{...valid,date:'2026-02-31'},{...valid,mode:'transit'},{...valid,km:0}])assert.equal(manualEntry(v,now),null);
assert.equal(manualEntry({...valid,mode:'transit',replacedCar:false},now).mode,'transit');
assert.equal(manualEntry(valid,Date.parse('2026-11-21T02:59:59Z')),null);
assert.equal(byMode([{mode:'bike',trips:1,meters:3000}],[{mode:'bike',trips:2,meters:5000,replaced_meters:2000}])[1].trips,3);
assert.equal(byMode([{mode:'bike',trips:1,meters:3000}],[])[1].replaced,0);
assert.equal(scenario(5,10,2,0).car,2.035);
assert.equal(scenario(5,10,2,null).difference,null);
assert.ok(scenario(5,10,2,300).difference<0);
assert.equal(scenario(5,0,2,0),null);
const page='<div class="dia_indice_noticias"><div class="time">21 de novembro de 2026</div>'+
 '<div class="article"><div class="time">08h10</div><a href="/noticias/operacao-na-zona-sul/"><span>&#212;nibus na Zona Sul</span></a></div>'+
 '<div class="article"><div class="time">09h00</div><a href="https://malicioso.example/noticias/indevida/">Link fora do domínio</a></div>'+
 '<div class="article"><div class="time">10h30</div><a href="/noticias/operacao-na-zona-sul/?p=1">Duplicata do anúncio</a></div>';
const [story]=parseNews('sptrans',page,now);
assert.equal(story.title,'Ônibus na Zona Sul');assert.equal(story.date,'2026-11-21T11:10:00.000Z');
assert.equal(parseNews('sptrans',page,now).length,1);
const cet='<span>21/11/2026</span><ul><li><h3><a href="/noticias/2026/11/21/alteracoes-no-transito.aspx">Alterações no trânsito da capital</a></h3>';
assert.equal(parseNews('cet',cet,now)[0].topic,'Trânsito');
const ebc='<div class="ultima-noticia"><a href="/meio-ambiente/noticia/2026-11/novos-dados-do-ar" class="titulo-noticia">Novos dados ambientais</a><span class="data">sáb, 21/11/2026 - 09:05</span></div>';
assert.equal(parseNews('ebc',ebc,now)[0].topic,'Meio ambiente');
assert.throws(()=>parseNews('cet','indisponível',now));
console.log('Impacto: períodos, emissões, dados manuais e leitura segura das três fontes verificadas.');
