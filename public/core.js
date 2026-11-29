(function(root){
  const modes={bike:{name:'Bicicleta',icon:'bike',color:'#638949'},foot:{name:'Caminhada',icon:'walk',color:'#b18b46'},car:{name:'Carro',icon:'car',color:'#66839a'}};
  function parseCoordinates(value){const m=value.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);if(!m)return null;const lat=Number(m[1]),lng=Number(m[2]);return Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng,name:`${lat.toFixed(5)}, ${lng.toFixed(5)}`}:null;}
  function km(distance){return (distance/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' km';}
  function duration(seconds){const mins=Math.max(1,Math.round(seconds/60));return mins<60?{value:mins,unit:'min'}:{value:Math.floor(mins/60)+'h'+(mins%60?String(mins%60).padStart(2,'0'):''),unit:''};}
  // Scenario by volume: 70% gasoline A (2.23 kg/L) and 30% anhydrous ethanol (1.58 kg/L).
  function gasolineCo2(distance,kmPerLiter){return Number.isFinite(distance)&&distance>0&&Number.isFinite(kmPerLiter)&&kmPerLiter>=1&&kmPerLiter<=100?distance/1000/kmPerLiter*(.7*2.23+.3*1.58):null;}
  function emission(distance,factor,occupancy){if(!Number.isFinite(distance)||distance<0||!Number.isFinite(factor)||factor<0||!Number.isFinite(occupancy)||occupancy<1)throw new Error('Parâmetros inválidos');return distance/1000*factor/occupancy/1000;}
  function escapeHTML(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function haversine(a,b){const rad=x=>x*Math.PI/180;const dlat=rad(b.lat-a.lat),dlon=rad(b.lng-a.lng);const h=Math.sin(dlat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dlon/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));}
  // Transparent preference rules, not a live-traffic prediction or a safety score.
  function recommend(routes,preferences={}){
    const walkLimit=Math.max(0,Math.min(120,Number(preferences.walkMinutes??25)));
    const bikeLimit=Math.max(0,Math.min(180,Number(preferences.bikeMinutes??40)));
    const valid=routes.filter(r=>['foot','bike','transit','car','scooter'].includes(r.mode)&&Number.isFinite(r.duration)&&r.duration>0&&(r.mode==='transit'||Number.isFinite(r.distance)&&r.distance>=0));
    function tier(r){if(r.cancelled)return 3;if(r.mode==='foot'&&r.duration<=walkLimit*60)return 0;if(r.mode==='bike'&&preferences.hasBike!==false&&r.duration<=bikeLimit*60)return 1;if(r.mode==='scooter'&&preferences.hasScooter!==false&&r.duration<=40*60)return 2;if(r.mode==='transit')return 2;return 3;}
    const ranked=[...valid].sort((a,b)=>tier(a)-tier(b)||a.duration-b.duration||a.distance-b.distance||String(a.id).localeCompare(String(b.id)));
    const best=ranked.find(r=>tier(r)<3)||null;
    return {ranked,best,walkLimit,bikeLimit};
  }
  function advice(r,routes){
    const minutes=Math.max(1,Math.round(r.duration/60)),distance=km(r.distance);
    const car=routes.filter(x=>x.mode==='car'&&Number.isFinite(x.duration)&&x.duration>0).sort((a,b)=>a.duration-b.duration)[0];
    let text=r.mode==='foot'?`Que tal ir a pé? São cerca de ${minutes} min e ${distance}, dentro do tempo que você escolheu. Você inclui movimento no dia, dispensa estacionamento e faz este trajeto sem gastar com passagem ou combustível, sem emissões de escapamento.`:r.mode==='bike'?`A bicicleta combina com este caminho: cerca de ${minutes} min para percorrer ${distance}, dentro do seu limite. Com sua própria bike, você troca combustível e estacionamento por um pouco de movimento e faz o percurso sem emissões de escapamento. Vamos pedalar?`:r.mode==='scooter'?`Percurso de ${distance}, cerca de ${minutes} min em patinete. A rota é estimada pela rede ciclável; confira onde o uso é permitido e o preço de aluguel, se houver.`:`Para este percurso, o transporte público é a opção sustentável disponível dentro das suas preferências: cerca de ${minutes} min. Você pode deixar o carro em casa e aproveitar o caminho sem precisar estacionar. Confira conexões e tarifas antes de sair.`;
    if(car&&r.mode!=='car'){const delta=Math.round((r.duration-car.duration)/60);text+=delta>0?` Na estimativa atual, são ${delta} min a mais que de carro.`:delta<0?` Na estimativa atual, são ${-delta} min a menos que de carro.`:' O tempo estimado é parecido com o de carro.';text+=' A comparação não inclui congestionamentos nem busca por estacionamento.';}
    return text;
  }
  function directCosts(routes,{fuelPrice,fuelEconomy,scooterCost,bikeOwned=true}={}){
    const price=Number(fuelPrice),economy=Number(fuelEconomy),rental=scooterCost===''||scooterCost==null?NaN:Number(scooterCost);
    const list=[];
    for(const r of routes){
      if(r.cancelled)continue;
      let amount=null;
      if(r.mode==='foot'||r.mode==='bike'&&bikeOwned)amount=0;
      if(r.mode==='car'&&Number.isFinite(r.distance)&&r.distance>0&&Number.isFinite(price)&&price>0&&price<=100&&economy>=.1&&economy<=100)amount=r.distance/1000/economy*price;
      if(r.mode==='scooter'&&Number.isFinite(rental)&&rental>=0&&rental<=1000)amount=rental;
      if(r.mode==='transit'&&r.fare?.currency==='BRL'&&Number.isFinite(r.fare.amount)&&r.fare.amount>=0)amount=r.fare.amount;
      if(amount!==null)list.push({id:r.id,mode:r.mode,amount:Math.round(amount*100)/100});
    }
    return list.sort((a,b)=>a.amount-b.amount);
  }
  const api={recommend,advice,directCosts,modes,parseCoordinates,km,duration,emission,gasolineCo2,escapeHTML,haversine};root.TerraCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
