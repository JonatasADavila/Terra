import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './style.css';
import './community.css';
import { icon, type IconName } from './icons';
import { TerraMap } from './map';
import { distanceText, escapeHTML as h, minutesText, readPlaces, samePlace, writePlaces } from './utils';
import type { Capabilities, Mode, Place, Route, RouteResponse } from './types';
import { CommunityUI } from './community-ui';
import { arrivalText, clockText } from './incidents';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const modes: { id: Mode; name: string; icon: IconName }[] = [
  { id: 'driving', name: 'Carro', icon: 'CarFront' }, { id: 'transit', name: 'Transporte', icon: 'TrainFront' },
  { id: 'walking', name: 'A pé', icon: 'Footprints' }, { id: 'cycling', name: 'Bicicleta', icon: 'Bike' },
];
const defaults: Place[] = [
  { name: 'Shopping Metrô Tatuapé', label: 'Shopping Metrô Tatuapé, Tatuapé, São Paulo', lat: -23.54075, lon: -46.57525 },
  { name: 'Parque CERET', label: 'Centro Esportivo, Recreativo e Educativo do Trabalhador, São Paulo', lat: -23.5585218, lon: -46.5556924 },
];
let from: Place | null = defaults[0], to: Place | null = defaults[1];
let mode: Mode = 'driving';
let routes: Route[] = [], selected = 0, provider = '';
let capabilities: Capabilities = { cycling: false, walking: false, transit: false, traffic: false };
let activeView = 'route';
let abortRoute: AbortController | undefined;
let abortSearch: AbortController | undefined;
let generation = 0;
let searchGeneration = 0;
let watchId: number | undefined;
let toastTimer: ReturnType<typeof setTimeout>;
let modalReturnFocus: HTMLElement | null = null;
let departureAt = Date.now();

$('#app').innerHTML = `
  <aside class="rail" aria-label="Navegação principal">
    <a href="/" class="brand-symbol" aria-label="Terra Mob, início"><img src="/favicon.svg" alt="" /></a>
    <div class="rail-main">
      <button class="rail-item active" data-view="route" aria-current="page">${icon('Navigation')}<span>Explorar</span></button>
      <button class="rail-item" data-view="saved">${icon('Bookmark')}<span>Salvos</span></button>
      <button class="rail-item" data-view="recent">${icon('Clock3')}<span>Recentes</span></button>
      <button class="rail-item" data-view="community">${icon('Users')}<span>Comunidade</span></button>
    </div>
    <div class="rail-bottom"><button class="rail-item" id="about">${icon('Info')}<span>Sobre</span></button><span class="avatar" title="Projeto acadêmico Terra Mob">TM</span></div>
  </aside>
  <main>
    <div class="map-shell"><div id="map" aria-label="Mapa interativo de São Paulo"></div></div>
    <div class="map-topbar">
      <div class="city-label">${icon('MapPin', 16)} São Paulo <span>SP</span></div>
      <div class="categories" aria-label="Explorar lugares próximos">
        <button data-category="parques">${icon('Trees', 17)} Parques</button><button data-category="restaurantes">${icon('Utensils', 17)} Restaurantes</button><button data-category="cafés">${icon('Coffee', 17)} Cafés</button>
      </div>
      <button class="community-toggle enabled" id="community-toggle" aria-pressed="true" aria-label="Mostrar ocorrências da comunidade">${icon('Users', 17)}<span>Ocorrências</span><b id="community-count">0</b></button>
      <button class="icon-button top-info" id="map-about" aria-label="Informações sobre os dados">${icon('Info')}</button>
    </div>
    <section class="panel" aria-label="Planejador de trajetos">
      <header class="panel-header"><a class="wordmark" href="/">terra<span>mob</span><span class="wordmark-dot"></span></a><span class="project-badge">Rotas + comunidade</span><button class="icon-button mobile-collapse" id="collapse" aria-label="Recolher painel">${icon('ChevronDown')}</button></header>
      <div id="route-view">
        <div class="planner">
          <div class="eyebrow">UM SÓ MAPA. MAIS POSSIBILIDADES.</div><h1>Seu caminho.<br>Uma cidade conectada<span>.</span></h1>
          <div class="mode-tabs" role="group" aria-label="Modo de transporte">${modes.map(m => `<button class="mode-tab ${m.id === mode ? 'selected' : ''}" data-mode="${m.id}" aria-pressed="${m.id === mode}">${icon(m.icon, 22)}<span>${m.name}</span></button>`).join('')}</div>
          <form id="route-form">
            <div class="locations">
              <div class="location-symbols"><span class="origin-dot"></span><span class="dotted-line"></span>${icon('MapPin', 20)}</div>
              <div class="location-fields">
                <div class="input-wrap"><label class="sr-only" for="from">Origem</label><input id="from" autocomplete="off" maxlength="200" placeholder="Escolha seu ponto de partida" value="${h(from.name)}"/><button type="button" class="field-search" data-search="from" aria-label="Pesquisar origem">${icon('Search', 16)}</button></div>
                <div class="input-wrap"><label class="sr-only" for="to">Destino</label><input id="to" autocomplete="off" maxlength="200" placeholder="Para onde vamos?" value="${h(to.name)}"/><button type="button" class="field-search" data-search="to" aria-label="Pesquisar destino">${icon('Search', 16)}</button></div>
              </div>
              <button type="button" class="icon-button swap" id="swap" aria-label="Inverter origem e destino">${icon('ArrowDownUp', 19)}</button>
            </div>
            <div id="search-results" role="region" aria-label="Resultados da busca" hidden></div>
            <div class="trip-settings"><span>${icon('Clock3', 15)} Partida agora · tempo estimado</span><button type="button" class="text-button" id="options">${icon('SlidersHorizontal', 15)} Opções</button></div>
            <button class="primary-button calculate" id="calculate" type="submit">${icon('Navigation', 17)} <span>Encontrar caminhos</span>${icon('ArrowRight', 17)}</button>
          </form>
        </div>
        <div id="route-content" aria-live="polite"></div>
        <section class="nearby-section"><div class="section-heading"><h2>Uma pausa pelo caminho</h2><span>Explore a cidade</span></div><div class="nearby-grid">
          <button data-category="parques"><span class="nearby-icon park">${icon('Trees', 22)}</span>Parques</button><button data-category="cafés"><span class="nearby-icon cafe">${icon('Coffee', 22)}</span>Cafés</button><button data-category="restaurantes"><span class="nearby-icon food">${icon('Utensils', 22)}</span>Restaurantes</button><button id="more-places"><span class="nearby-icon more">${icon('Search', 22)}</span>Outros lugares</button>
        </div></section>
        <footer class="panel-footer">${icon('Leaf', 15)} Pequenas escolhas. Cidades melhores.</footer>
      </div>
      <div id="collection-view" hidden></div>
      <div id="community-view" hidden></div>
    </section>
    <button class="panel-reopen" id="reopen" hidden>${icon('Navigation', 18)} Planejar trajeto</button>
    <div class="map-error" id="map-error" hidden>${icon('Info', 17)}<span>O mapa não carregou. Verifique sua conexão e o acesso a tile.openstreetmap.org.</span><button id="retry-map" aria-label="Recarregar mapa">${icon('ArrowRight', 17)}</button></div>
    <div class="map-bottom-left"><button class="layers-button" id="layers">${icon('Layers2', 21)}<span>Camadas</span></button><div class="map-caption"><span class="live-dot"></span><span id="community-status">Conectando à comunidade…</span></div></div>
    <button class="report-fab" id="report" aria-label="Relatar ocorrência">${icon('Megaphone', 23)}<span>Relatar</span></button>
    <div class="pick-point-prompt" id="pick-point-prompt" role="status" hidden>${icon('MapPin', 18)} Toque no mapa onde aconteceu.<button id="cancel-pick">Cancelar</button></div>
    <div class="map-controls"><button id="location" aria-label="Usar minha localização">${icon('LocateFixed', 20)}</button><div class="zoom-controls"><button id="zoom-in" aria-label="Aumentar zoom">${icon('Plus', 20)}</button><button id="zoom-out" aria-label="Diminuir zoom"><span class="minus"></span></button></div><button id="fit" aria-label="Enquadrar trajeto">${icon('Navigation', 20)}</button></div>
    <div class="map-brand">terra<span>mob</span> <span class="map-brand-leaf">${icon('Leaf', 16)}</span></div>
  </main>
  <div id="toast" role="status" hidden></div>
  <dialog id="dialog" aria-labelledby="dialog-title"><div class="dialog-top"><span class="eyebrow">TERRA MOB</span><button class="icon-button" id="close-dialog" aria-label="Fechar janela">${icon('X')}</button></div><div id="dialog-body"></div></dialog>
`;

const map = new TerraMap(index => selectRoute(index), () => { $('#map-error').hidden = false; });
map.setPlaces(from, to);
const community = new CommunityUI(map, { toast, modal: showModal, changed: updateCommunityContext });

function updateCommunityContext() {
  document.querySelectorAll<HTMLElement>('[data-route-incidents]').forEach(element => {
    const route = routes[Number(element.dataset.routeIncidents)];
    if (route) { const count = community.count(route); element.textContent = `${count} ${count === 1 ? 'relato próximo' : 'relatos próximos'}`; element.classList.toggle('has-incidents', count > 0); }
  });
  const context = document.querySelector('#route-alerts');
  if (context && routes[selected]) context.innerHTML = community.routeMarkup(routes[selected]);
}

function toast(message: string) {
  $('#toast').textContent = message; $('#toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 5000);
}
async function api<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try { response = await fetch(path, { signal }); } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('Sem conexão com o servidor. Verifique sua conexão e tente novamente.');
  }
  const data = await response.json().catch(() => null) as T & { error?: string } | null;
  if (!response.ok || !data) throw new Error(data?.error ?? 'O servidor está indisponível. Tente novamente.');
  return data;
}
function resetRoute() {
  generation++; abortRoute?.abort(); routes = []; selected = 0; provider = '';
  $('#calculate').removeAttribute('disabled');
  $('#calculate span').textContent = 'Encontrar caminhos';
  map.setRoutes([], 0); stopTracking(); renderRoutes();
}
function renderRoutes(error?: string) {
  const content = $('#route-content');
  $('.panel').classList.toggle('has-route', routes.length > 0);
  if (error) {
    content.innerHTML = `<div class="state-card error-state">${icon('Info', 24)}<div><h2>Não conseguimos traçar este caminho</h2><p>${h(error)}</p><button class="text-button" id="retry-route">Tentar novamente ${icon('ArrowRight', 15)}</button></div></div>`;
    $('#retry-route').onclick = calculate; return;
  }
  if (mode === 'transit' || ((mode === 'cycling' || mode === 'walking') && !capabilities[mode])) {
    const transit = mode === 'transit';
    content.innerHTML = `<div class="state-card integration-state">${icon(transit ? 'TrainFront' : 'Leaf', 25)}<div><span class="tag">INTEGRAÇÃO PENDENTE</span><h2>${transit ? 'O transporte público vem a seguir' : 'Mais caminhos sustentáveis'}</h2><p>${transit ? 'Rotas e horários de ônibus e metrô de São Paulo ainda não estão conectados. Não exibimos previsões sem uma fonte de dados.' : 'O modo ' + (mode === 'cycling' ? 'bicicleta' : 'a pé') + ' usa rotas próprias do OpenRouteService. Ative essa integração para calcular trajetos adequados.'}</p><button class="text-button" id="integration-info">Entender a integração ${icon('ArrowUpRight', 15)}</button></div></div>`;
    $('#integration-info').onclick = showSources; return;
  }
  if (!routes.length) {
    content.innerHTML = `<div class="fusion-note"><div class="fusion-symbols"><span>${icon('Search', 18)}</span><span>${icon('Navigation', 18)}</span><span>${icon('Users', 18)}</span></div><h2>Descubra. Compare. Compartilhe.</h2><p>Encontre lugares, planeje seu caminho e veja o que a comunidade informa sobre a cidade.</p></div><div class="empty-route"><div class="empty-route-icon">${icon('Navigation', 24)}</div><h2>Para onde vamos hoje?</h2><p>Pesquise um endereço ou experimente o trajeto<br>entre o Tatuapé e o Parque CERET.</p><span class="source-note">Rotas reais · Dados OpenStreetMap</span><button class="text-button" id="open-community">${icon('Users', 15)} Ver a comunidade no mapa ${icon('ArrowRight', 15)}</button></div>`;
    $('#open-community').onclick = () => collection('community');
    return;
  }
  const current = routes[selected];
  content.innerHTML = `
    <div class="result-header"><h2>${routes.length > 1 ? 'Seus caminhos' : 'Seu caminho'}</h2><span>${modes.find(m => m.id === mode)!.name} · ${routes.length} ${routes.length === 1 ? 'opção' : 'opções'}</span></div>
    <div class="routes-list">${routes.map((r, i) => `<button class="route-card ${i === selected ? 'is-selected' : ''}" data-route="${i}" aria-pressed="${i === selected}">
      <span class="route-mode"><span class="route-number">${i + 1}</span>${icon(modes.find(m => m.id === mode)!.icon, 18)}</span><span class="route-description">${i === 0 ? '<span class="recommended">RECOMENDADO</span>' : `<span class="alternative-label">${r.duration - routes[0].duration >= 60 ? `+${Math.ceil((r.duration - routes[0].duration) / 60)} MIN` : 'TEMPO SEMELHANTE'}</span>`}<strong>${h(r.name)}</strong><span data-route-incidents="${i}" class="route-incident-count ${community.count(r) ? 'has-incidents' : ''}">${community.count(r)} ${community.count(r) === 1 ? 'relato próximo' : 'relatos próximos'}</span></span><span class="route-metrics"><strong>${minutesText(r.duration)}</strong><span class="arrival-time">Chega às ${arrivalText(departureAt, r.duration)}</span><span>${distanceText(r.distance)}</span></span>${i === selected ? '<span class="selection-bar"></span>' : ''}</button>`).join('')}</div>
    <div class="route-actions"><button class="text-button" id="details">Ver passo a passo ${icon('ChevronRight', 16)}</button><button class="icon-button" id="save-place" aria-label="Salvar destino">${icon('Bookmark', 18)}</button><button class="icon-button" id="share" aria-label="Copiar link do trajeto">${icon('Copy', 18)}</button></div>
    <div class="route-source">${icon('Info', 13)} Estimativa sem trânsito ao vivo · ${h(provider)}</div>
    <div class="departure-note">Partida calculada às ${clockText(departureAt)} · horário de São Paulo</div>
    <section class="route-alerts" id="route-alerts" aria-label="Ocorrências próximas do trajeto">${community.routeMarkup(current)}</section>
    <div class="destination-context"><span class="destination-pin">${icon('MapPin', 19)}</span><div><span>SEU DESTINO</span><strong>${h(to?.name ?? 'Ponto no mapa')}</strong><small>${h(to?.label ?? '')}</small></div></div>
    ${mode !== 'driving' ? `<div class="eco-note small">${icon('Leaf', 22)}<div><h2>Bom para você. Melhor para a cidade.</h2><p>Esse trajeto dispensa emissões diretas de um carro.</p></div></div>` : `<div class="eco-note small">${icon('Leaf', 22)}<div><h2>Que tal experimentar outro ritmo?</h2><p>Quando disponíveis, compare caminhos a pé ou de bicicleta.</p></div></div>`}
    <button class="start-button" id="start-navigation">${icon('Navigation', 17)} Acompanhar trajeto <span>${minutesText(current.duration)}</span></button>`;
  content.querySelectorAll<HTMLButtonElement>('[data-route]').forEach(b => { b.onclick = () => selectRoute(Number(b.dataset.route)); });
  $('#details').onclick = showDetails;
  $('#save-place').onclick = saveDestination;
  $('#share').onclick = share;
  $('#start-navigation').onclick = startTracking;
}
function selectRoute(index: number) {
  if (!routes[index]) return;
  selected = index; map.setRoutes(routes, selected, true); renderRoutes();
}
async function calculate() {
  if (!from) { await search('from'); return; }
  if (!to) { await search('to'); return; }
  if (samePlace(from, to)) { toast('Escolha um destino diferente do ponto de partida.'); return; }
  resetRoute();
  if (mode === 'transit' || ((mode === 'walking' || mode === 'cycling') && !capabilities[mode])) return;
  const requestGeneration = generation;
  const controller = new AbortController(); abortRoute = controller;
  $('#calculate').setAttribute('disabled', ''); $('#calculate span').textContent = 'Calculando caminho…';
  $('#route-content').innerHTML = `<div class="loading-state"><span class="spinner"></span><div><strong>Encontrando seu caminho</strong><p>Consultando ruas e trajetos reais…</p></div></div>`;
  try {
    const params = new URLSearchParams({ from: `${from.lon},${from.lat}`, to: `${to.lon},${to.lat}`, mode });
    const data = await api<RouteResponse>(`/api/routes?${params}`, controller.signal);
    if (requestGeneration !== generation) return;
    if (!data.routes.length) throw new Error('Nenhum trajeto foi encontrado. Experimente outro destino.');
    routes = [...data.routes].sort((a, b) => a.duration - b.duration); provider = data.provider; departureAt = Date.now();
    map.setPlaces(from, to); map.setRoutes(routes, 0, true); renderRoutes();
    const recents = readPlaces('terra-recents');
    writePlaces('terra-recents', [to, ...recents.filter(p => !samePlace(p, to!))]);
  } catch (error) {
    if (requestGeneration !== generation || controller.signal.aborted) return;
    renderRoutes(error instanceof Error ? error.message : 'Tente novamente.');
  } finally {
    if (requestGeneration === generation) { $('#calculate').removeAttribute('disabled'); $('#calculate span').textContent = 'Encontrar caminhos'; }
  }
}
async function search(field: 'from' | 'to', query?: string) {
  const input = $<HTMLInputElement>(`#${field}`);
  const q = (query ?? input.value).trim();
  if (q.length < 3) { toast('Digite pelo menos 3 caracteres e pressione Enter para pesquisar.'); input.focus(); return; }
  abortSearch?.abort(); const controller = new AbortController(); abortSearch = controller;
  const current = ++searchGeneration;
  const results = $('#search-results'); results.hidden = false;
  results.innerHTML = '<p class="search-status">Pesquisando endereços…</p>';
  try {
    const data = await api<{ places: Place[] }>(`/api/search?q=${encodeURIComponent(q)}`, controller.signal);
    if (current !== searchGeneration) return;
    results.innerHTML = `<div class="search-heading"><span>${data.places.length ? 'Selecione um lugar' : 'Nenhum lugar encontrado'}</span><button type="button" class="icon-button" id="dismiss-search" aria-label="Fechar resultados">${icon('X', 16)}</button></div>${data.places.map((p, i) => `<button type="button" class="search-result" data-place="${i}">${icon('MapPin', 18)}<span><strong>${h(p.name)}</strong><small>${h(p.label)}</small></span>${icon('ArrowUpRight', 16)}</button>`).join('')}<small class="search-attribution">Busca por Nominatim · © OpenStreetMap</small>`;
    $('#dismiss-search').onclick = closeSearch;
    results.querySelectorAll<HTMLButtonElement>('[data-place]').forEach(b => { b.onclick = () => {
      const p = data.places[Number(b.dataset.place)]; input.value = p.name;
      if (field === 'from') from = p; else to = p;
      resetRoute(); map.setPlaces(from, to); map.focus(p); closeSearch();
      $('#calculate').focus();
    }; });
  } catch (error) {
    if (controller.signal.aborted || current !== searchGeneration) return;
    results.innerHTML = `<p class="search-status search-error">${h(error instanceof Error ? error.message : 'Falha na busca.')}</p><button type="button" class="text-button" id="dismiss-search">Fechar</button>`;
    $('#dismiss-search').onclick = closeSearch;
  }
}
function closeSearch() { searchGeneration++; abortSearch?.abort(); $('#search-results').hidden = true; }

function showModal(title: string, body: string) {
  const dialog = $<HTMLDialogElement>('#dialog');
  modalReturnFocus = document.activeElement as HTMLElement | null;
  $('#dialog-body').innerHTML = `<h2 id="dialog-title">${title}</h2>${body}`;
  if (!dialog.open) dialog.showModal();
}
function showSources() {
  showModal('De onde vêm os nossos caminhos?', `<p>O Terra Mob usa fontes independentes. Os dados e as estimativas podem ser diferentes de outros aplicativos.</p><div class="source-list">
    <div>${icon('Layers2')}<span><strong>Mapa · OpenStreetMap</strong><p>Mapa aberto com atribuição. Os servidores públicos têm políticas de uso; para escalar, contrate ou hospede os tiles.</p></span></div>
    <div>${icon('Search')}<span><strong>Busca · Nominatim</strong><p>Pesquisa ao pressionar Enter ou a lupa, com cache e limite global de consultas. Sem busca automática a cada tecla. Não envie informações pessoais ou confidenciais. Uso moderado sujeito à <a href="https://operations.osmfoundation.org/policies/nominatim/" target="_blank" rel="noopener">política do serviço</a>.</p></span></div>
    <div>${icon('CarFront')}<span><strong>Carro · OSRM</strong><p>Serviço público de demonstração, sem garantia de disponibilidade e sem trânsito em tempo real. Tempos são estimativas.</p></span></div>
    <div>${icon('Bike')}<span><strong>A pé e bicicleta · OpenRouteService</strong><p>${capabilities.cycling ? 'Integração configurada.' : 'Integração pendente: configure ORS_API_KEY no servidor.'} Limites e custos dependem do plano do provedor.</p></span></div>
    <div>${icon('Users')}<span><strong>Ocorrências · Comunidade Terra Mob</strong><p>Relatos públicos enviados pelos próprios usuários. Expiram em 90 minutos e podem ser confirmados por outros navegadores. Não são dados do Waze nem medições oficiais de trânsito. Proximidade da rota não implica impacto confirmado no tempo de viagem.</p></span></div>
    <div>${icon('TrainFront')}<span><strong>Transporte público e trânsito medido</strong><p>Ainda não conectados. O Olho Vivo da SPTrans exige acesso autorizado e fornece dados de ônibus, mas não substitui uma rede de horários e um planejador multimodal.</p></span></div></div><p class="dialog-footnote">Não usamos dados privados nem copiamos serviços internos de Google Maps, Moovit ou Waze. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Licença dos dados ${icon('ExternalLink', 12)}</a></p>`);
}
function showDetails() {
  const r = routes[selected]; if (!r) return;
  showModal('Seu caminho, passo a passo', `<div class="details-summary"><strong>${minutesText(r.duration)}</strong><span>${distanceText(r.distance)} · ${h(r.name)}</span></div><p class="subtle">Estimativa sem trânsito em tempo real. Observe sempre as condições e a sinalização das vias.</p><ol class="steps">${r.steps.map(s => `<li>${icon('ArrowUpRight', 18)}<span>${h(s.instruction)}<small>${distanceText(s.distance)}</small></span></li>`).join('')}</ol>`);
}
function saveDestination() {
  if (!to) { toast('Escolha um destino para salvar.'); return; }
  const places = readPlaces('terra-favorites');
  if (places.some(p => samePlace(p, to!))) { toast('Este lugar já está nos seus salvos.'); return; }
  toast(writePlaces('terra-favorites', [to, ...places]) ? 'Destino salvo neste dispositivo.' : 'O navegador não permitiu salvar este lugar.');
}
async function share() {
  if (!from || !to) return;
  const url = new URL(window.location.origin);
  url.searchParams.set('from', `${from.lon},${from.lat}`); url.searchParams.set('to', `${to.lon},${to.lat}`); url.searchParams.set('mode', mode);
  try { await navigator.clipboard.writeText(url.toString()); toast('Link do trajeto copiado. O link contém as coordenadas de origem e destino.'); }
  catch { showModal('Compartilhar trajeto', `<p>O link contém as coordenadas de origem e destino. Copie para compartilhar:</p><input class="share-input" aria-label="Link do trajeto" readonly value="${h(url.toString())}"/>`); }
}
function collection(view: string) {
  activeView = view;
  $('#route-view').hidden = view !== 'route'; $('#collection-view').hidden = view === 'route';
  $('#collection-view').hidden = !['saved', 'recent'].includes(view);
  $('#community-view').hidden = view !== 'community';
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => { b.classList.toggle('active', b.dataset.view === view); if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (view === 'route') return;
  if (view === 'community') { community.render(); return; }
  const saved = view === 'saved', key = saved ? 'terra-favorites' : 'terra-recents';
  const places = readPlaces(key);
  $('#collection-view').innerHTML = `<div class="collection-header"><span class="eyebrow">SEU TERRA MOB</span><h1>${saved ? 'Seus lugares favoritos' : 'Seus últimos destinos'}</h1><p>Guardados apenas neste navegador, sem criar uma conta.</p></div><div class="collection-list">${places.length ? places.map((p, i) => `<div class="collection-item"><button data-collection="${i}">${icon(saved ? 'Bookmark' : 'Clock3', 20)}<span><strong>${h(p.name)}</strong><small>${h(p.label)}</small></span>${icon('ArrowUpRight', 17)}</button><button class="icon-button" data-delete="${i}" aria-label="Remover ${h(p.name)}">${icon('Trash2', 16)}</button></div>`).join('') : `<div class="collection-empty">${icon(saved ? 'Bookmark' : 'Clock3', 35)}<h2>${saved ? 'Guarde os lugares que importam' : 'Seu próximo caminho começa aqui'}</h2><p>${saved ? 'Calcule um trajeto e use o marcador para salvar o destino.' : 'Seus destinos aparecem aqui depois de calcular um trajeto.'}</p></div>`}</div><div class="collection-privacy">${icon('ShieldCheck', 18)} Você controla seus dados. <button class="text-button" id="privacy">Gerenciar</button></div>`;
  document.querySelectorAll<HTMLButtonElement>('[data-collection]').forEach(b => { b.onclick = () => { to = places[Number(b.dataset.collection)]; $('#to').setAttribute('value', to.name); $<HTMLInputElement>('#to').value = to.name; resetRoute(); map.setPlaces(from, to); collection('route'); calculate(); }; });
  document.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach(b => { b.onclick = () => { if (!writePlaces(key, places.filter((_, i) => i !== Number(b.dataset.delete)))) toast('Não foi possível remover o lugar.'); collection(view); }; });
  $('#privacy').onclick = showPrivacy;
}
function showPrivacy() {
  showModal('Suas escolhas. Seus dados.', `<p>Favoritos e destinos recentes ficam neste navegador. Os relatos da comunidade, seus pontos e descrições são publicados no servidor por até 90 minutos, somente quando você concorda em enviar.</p><p>Um cookie próprio, HttpOnly, válido por 30 dias permite encerrar seus relatos e evitar confirmações repetidas. O servidor guarda um identificador derivado desse cookie, sem conta ou identidade verificada. Apagar o cookie faz você perder o controle dos relatos até eles expirarem.</p><p>Ao pesquisar ou calcular, os endereços e coordenadas são enviados ao Terra Mob e aos provedores indicados. Consultas podem ficar no cache por até 24 horas. O mapa recebe a região visualizada.</p><p>O GPS só é ativado com sua autorização. Publicar um relato ou compartilhar um trajeto expõe as coordenadas escolhidas. Não envie dados pessoais ou confidenciais.</p><div class="privacy-actions"><button class="secondary-button" id="export-data">Exportar meus dados</button><button class="danger-button" id="delete-data">Apagar meus dados</button></div>`);
  $('#export-data').onclick = async () => {
    let reports;
    try { reports = await community.exportMine(); } catch { toast('A comunidade não respondeu. Tente exportar novamente para incluir seus relatos.'); return; }
    const blob = new Blob([JSON.stringify({ favoritos: readPlaces('terra-favorites'), recentes: readPlaces('terra-recents'), relatos: reports }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'terra-mob-meus-lugares.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#delete-data').onclick = () => {
    showModal('Apagar seus dados?', '<p>Isso remove favoritos, destinos recentes, seus relatos ativos e suas confirmações da comunidade. A ação não pode ser desfeita.</p><p id="privacy-error" role="alert" class="form-error"></p><button class="danger-button" id="confirm-delete">Sim, apagar meus dados</button>');
    $('#confirm-delete').onclick = async () => {
      try { localStorage.removeItem('terra-favorites'); localStorage.removeItem('terra-recents'); }
      catch { toast('O navegador não permitiu apagar os dados locais.'); return; }
      try { await community.eraseMine(); $<HTMLDialogElement>('#dialog').close(); if (activeView !== 'route') collection(activeView); toast('Dados locais, relatos ativos e confirmações apagados.'); }
      catch { const error = document.querySelector('#privacy-error'); if (error) error.textContent = 'Lugares locais apagados. O servidor não confirmou a exclusão dos relatos e confirmações; tente novamente.'; }
    };
  };
}

function locate() {
  if (!navigator.geolocation) { toast('Este navegador não oferece geolocalização.'); return; }
  toast('Aguardando sua autorização para usar a localização…');
  navigator.geolocation.getCurrentPosition(position => {
    const p: Place = { name: 'Minha localização', label: 'Localização atual do dispositivo', lat: position.coords.latitude, lon: position.coords.longitude };
    from = p; $<HTMLInputElement>('#from').value = p.name; resetRoute(); map.setPlaces(from, to); map.locate(p.lon, p.lat); toast('Sua localização foi definida como ponto de partida.');
  }, () => toast('Não foi possível obter sua localização. Confira a permissão de GPS no navegador.'), { enableHighAccuracy: true, timeout: 15000 });
}
function stopTracking() { if (watchId !== undefined) navigator.geolocation.clearWatch(watchId); watchId = undefined; window.speechSynthesis?.cancel(); }
function startTracking() {
  if (!routes[selected] || !navigator.geolocation) { toast('Acompanhamento GPS indisponível neste navegador.'); return; }
  showModal('Acompanhe seu caminho', `<p>O GPS acompanha sua posição no mapa. Você pode ouvir o passo a passo enquanto mantém o aplicativo aberto.</p><p class="subtle">Esta versão não faz recálculo automático nem anuncia manobras por proximidade. Siga a sinalização e use o aplicativo apenas com segurança.</p><div class="privacy-actions"><button class="primary-button" id="confirm-gps">${icon('LocateFixed', 17)} Ativar GPS</button><button class="secondary-button" id="speak">${icon('Volume2', 17)} Ouvir instruções</button><button class="text-button" id="stop-gps">Parar acompanhamento e voz</button></div>`);
  $('#confirm-gps').onclick = () => {
    stopTracking(); watchId = navigator.geolocation.watchPosition(p => { map.locate(p.coords.longitude, p.coords.latitude); }, () => { stopTracking(); toast('GPS indisponível. Verifique a permissão de localização.'); }, { enableHighAccuracy: true, timeout: 15000 });
    $<HTMLDialogElement>('#dialog').close(); toast('Acompanhamento GPS ativado. Para parar, abra Acompanhar trajeto.');
  };
  $('#speak').onclick = () => {
    if (!('speechSynthesis' in window)) { toast('Leitura por voz indisponível neste navegador.'); return; }
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(routes[selected].steps.map(s => `${s.instruction}. ${s.distance ? `Continue por ${distanceText(s.distance)}.` : ''}`).join(' ')); speech.lang = 'pt-BR'; speech.rate = 0.95; speechSynthesis.speak(speech);
    toast('Leitura das instruções iniciada.');
  };
  $('#stop-gps').onclick = () => { stopTracking(); toast('Acompanhamento e voz encerrados.'); };
}

$('#route-form').onsubmit = e => { e.preventDefault(); calculate(); };
(['from', 'to'] as const).forEach(field => {
  const input = $<HTMLInputElement>(`#${field}`);
  input.oninput = () => { if (field === 'from') from = null; else to = null; closeSearch(); resetRoute(); map.setPlaces(from, to); };
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search(field); } if (e.key === 'Escape') closeSearch(); };
});
document.querySelectorAll<HTMLButtonElement>('[data-search]').forEach(b => { b.onclick = () => search(b.dataset.search as 'from' | 'to'); });
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => { b.onclick = () => {
  mode = b.dataset.mode as Mode; resetRoute();
  document.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => { const isSelected = el.dataset.mode === mode; el.classList.toggle('selected', isSelected); el.setAttribute('aria-pressed', String(isSelected)); });
}; });
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b => { b.onclick = () => collection(b.dataset.view!); });
document.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(b => { b.onclick = () => { collection('route'); search('to', `${b.dataset.category} em São Paulo`); }; });
$('#more-places').onclick = () => { $<HTMLInputElement>('#to').focus(); toast('Digite um lugar ou categoria e pressione Enter para pesquisar.'); };
$('#swap').onclick = () => { [from, to] = [to, from]; const a = $<HTMLInputElement>('#from'), b = $<HTMLInputElement>('#to'); [a.value, b.value] = [b.value, a.value]; closeSearch(); resetRoute(); map.setPlaces(from, to); };
$('#options').onclick = () => showModal('Sobre as estimativas', '<p>Os tempos são calculados a partir da rede de ruas e do perfil de transporte. Não incluem trânsito ao vivo.</p><p>Preferências como evitar pedágios, partidas futuras e acessibilidade ainda não são aplicadas nesta versão. Sempre confirme as condições do caminho antes de sair.</p>');
$('#about').onclick = $('#map-about').onclick = showSources;
$('#location').onclick = locate;
$('#zoom-in').onclick = () => map.map.zoomIn(); $('#zoom-out').onclick = () => map.map.zoomOut(); $('#fit').onclick = () => map.fitRoute();
$('#retry-map').onclick = () => window.location.reload();
$('#layers').onclick = () => {
  showModal('Seu jeito de ver a cidade', `<div class="layer-options"><button class="layer-option" id="layer-soft"><div class="layer-sample soft"></div><strong>Suave</strong><span>Menos distrações</span></button><button class="layer-option" id="layer-contrast"><div class="layer-sample contrast"></div><strong>Contraste</strong><span>Mais destaque nas vias</span></button></div><p class="subtle">Use o botão Ocorrências no mapa para mostrar ou ocultar os relatos da comunidade. A base é OpenStreetMap. Trânsito medido e satélite ainda não estão integrados.</p>`);
  $('#layer-soft').onclick = () => { map.contrast(false); $<HTMLDialogElement>('#dialog').close(); };
  $('#layer-contrast').onclick = () => { map.contrast(true); $<HTMLDialogElement>('#dialog').close(); };
};
$('#close-dialog').onclick = () => $<HTMLDialogElement>('#dialog').close();
$<HTMLDialogElement>('#dialog').addEventListener('close', () => { modalReturnFocus?.focus(); });
$<HTMLDialogElement>('#dialog').addEventListener('click', e => { if (e.target === $('#dialog')) { const bounds = $('#dialog').getBoundingClientRect(); if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) $<HTMLDialogElement>('#dialog').close(); } });
$('#collapse').onclick = () => { $('.panel').classList.add('collapsed'); $('main').classList.add('map-expanded'); $('#reopen').hidden = false; setTimeout(() => { map.map.resize(); map.fitRoute(); }, 300); };
$('#reopen').onclick = () => { $('.panel').classList.remove('collapsed'); $('main').classList.remove('map-expanded'); $('#reopen').hidden = true; setTimeout(() => { map.map.resize(); map.fitRoute(); }, 300); };
let resizeTimer: ReturnType<typeof setTimeout>;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { map.map.resize(); if (routes.length) map.fitRoute(); }, 150); });
window.addEventListener('pagehide', stopTracking);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopTracking(); });

function loadSharedRoute() {
  const params = new URLSearchParams(location.search);
  function point(key: string): Place | null {
    const value = params.get(key); if (!value || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(value)) return null;
    const [lon, lat] = value.split(',').map(Number); if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
    return { lon, lat, name: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, label: 'Ponto compartilhado' };
  }
  const origin = point('from'), destination = point('to');
  if (origin && destination) {
    from = origin; to = destination; $<HTMLInputElement>('#from').value = from.name; $<HTMLInputElement>('#to').value = to.name;
    if (modes.some(m => m.id === params.get('mode'))) { mode = params.get('mode') as Mode; document.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => { const s = el.dataset.mode === mode; el.classList.toggle('selected', s); el.setAttribute('aria-pressed', String(s)); }); }
    map.setPlaces(from, to);
  }
}
loadSharedRoute(); renderRoutes();
api<Capabilities>('/api/config').then(data => {
  capabilities = data;
  // A late capability response must not erase a route error or loading state.
  if (mode !== 'driving' && !routes.length && !$('#calculate').hasAttribute('disabled')) renderRoutes();
}).catch(() => { /* The next requested operation reports any server error. */ });
