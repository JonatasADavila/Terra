import { icon, type IconName } from './icons';
import { incidentTypes, incidentLabels, nearbyIncidents, clockText, type Incident, type IncidentType } from './incidents';
import type { TerraMap } from './map';
import type { Route } from './types';
import { escapeHTML as h } from './utils';

const symbols: Record<IncidentType, IconName> = { traffic: 'CarFront', accident: 'CircleAlert', construction: 'Construction', closure: 'Ban', hazard: 'TriangleAlert', flood: 'Waves' };
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
interface Feed { reports: Incident[]; updatedAt: number }
interface UI { toast: (message: string) => void; modal: (title: string, body: string) => void; changed: () => void }

export class CommunityUI {
  reports: Incident[] = [];
  visible = true;
  private status = 'Conectando à comunidade…';
  private filter: IncidentType | 'all' = 'all';
  private refreshId = 0;
  private controller?: AbortController;
  private pending = false;
  private draft: { type: IncidentType; lon?: number; lat?: number; note: string } = { type: 'hazard', note: '' };

  constructor(private map: TerraMap, private ui: UI) {
    $('#report').onclick = () => this.newReport();
    $('#community-toggle').onclick = () => { this.visible = !this.visible; this.paintMap(); this.updateStatus(); };
    $('#route-content').addEventListener('click', event => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-incident]');
      const report = this.reports.find(r => r.id === target?.dataset.incident);
      if (report) this.showReport(report);
    });
    let timer: ReturnType<typeof setTimeout>;
    this.map.map.on('moveend', () => { clearTimeout(timer); timer = setTimeout(() => this.refresh(), 650); });
    setInterval(() => {
      // Expiry is local as well as server-side: stale markers are never kept on screen.
      this.reports = this.reports.filter(r => r.expiresAt > Date.now());
      this.paintMap(); this.render(); this.ui.changed();
      if (!document.hidden) this.refresh();
    }, 45000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); });
    this.render(); this.refresh();
  }

  private async request<T>(path = '', init: RequestInit = {}): Promise<T> {
    const response = await fetch(`/api/reports${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });
    const data = await response.json().catch(() => null) as T & { error?: string } | null;
    if (!response.ok || !data) throw new Error(data?.error ?? 'A comunidade está indisponível. Tente atualizar.');
    return data;
  }
  async refresh() {
    const generation = ++this.refreshId;
    this.controller?.abort(); const controller = new AbortController(); this.controller = controller;
    try {
      const bounds = this.map.map.getBounds();
      const west = Math.max(-180, bounds.getWest()), east = Math.min(180, bounds.getEast());
      const south = Math.max(-85, bounds.getSouth()), north = Math.min(85, bounds.getNorth());
      const data = await this.request<Feed>(`?bbox=${[west, south, east, north].join(',')}`, { signal: controller.signal });
      if (generation !== this.refreshId) return;
      this.reports = data.reports.filter(r => r.expiresAt > Date.now());
      this.status = `Atualizado às ${clockText(data.updatedAt)} · São Paulo`;
    } catch (error) {
      if (controller.signal.aborted || generation !== this.refreshId) return;
      this.reports = this.reports.filter(r => r.expiresAt > Date.now());
      this.status = 'Sem atualização. ' + (error instanceof Error ? error.message : 'Tente novamente.');
    }
    this.paintMap(); this.render(); this.ui.changed();
  }
  private paintMap() { this.map.setIncidents(this.visible ? this.reports.filter(r => r.expiresAt > Date.now()) : [], report => this.showReport(report)); }
  private updateStatus() {
    $('#community-toggle').setAttribute('aria-pressed', String(this.visible));
    $('#community-count').textContent = String(this.reports.length);
    $('#community-toggle').classList.toggle('enabled', this.visible);
    $('#community-status').textContent = this.status;
  }
  count(route: Route) { return nearbyIncidents(this.reports, route).length; }
  routeMarkup(route: Route): string {
    const incidents = nearbyIncidents(this.reports, route);
    return `<div class="route-community-header"><span>${icon('Users', 16)} Comunidade no caminho</span><span>${incidents.length} ${incidents.length === 1 ? 'relato' : 'relatos'}</span></div>${incidents.slice(0, 3).map(r => `<button class="route-incident" data-incident="${r.id}"><span class="incident-mini incident-${r.type}">${icon(symbols[r.type], 15)}</span><strong>${incidentLabels[r.type]}</strong><span>${clockText(r.createdAt)}</span>${icon('ChevronRight', 14)}</button>`).join('')}<p class="route-community-note">${incidents.length ? 'Relatos até 150 m do trajeto, ainda sujeitos a confirmação. Não alteram o tempo estimado nem recalculam a rota.' : 'Nenhum relato ativo até 150 m deste trajeto na região consultada. Isso não indica trânsito livre.'}</p>`;
  }
  render() {
    this.updateStatus();
    const visible = this.reports.filter(r => this.filter === 'all' || r.type === this.filter);
    $('#community-view').innerHTML = `
      <div class="community-hero"><span class="eyebrow">QUEM SE MOVE, CUIDA</span><h1>Uma cidade melhor<br>se faz junto<span>.</span></h1><p>O que você vê pelo caminho pode ajudar quem vem depois.</p><button class="primary-button" id="community-new">${icon('Plus', 17)} Relatar uma ocorrência</button></div>
      <div class="community-toolbar"><h2>Na região do mapa <span>${this.reports.length}</span></h2><button class="icon-button" id="community-refresh" aria-label="Atualizar ocorrências">${icon('RefreshCw', 17)}</button></div>
      <div class="community-filters" role="group" aria-label="Filtrar ocorrências"><button data-filter="all" aria-pressed="${this.filter === 'all'}">Todas</button>${incidentTypes.map(type => `<button data-filter="${type}" aria-pressed="${this.filter === type}">${icon(symbols[type], 14)} ${incidentLabels[type]}</button>`).join('')}</div>
      <div class="community-list">${visible.length ? visible.map(r => `<button class="community-card" data-report="${r.id}"><span class="incident-card-icon incident-${r.type}">${icon(symbols[r.type], 22)}</span><span><strong>${incidentLabels[r.type]}</strong><small>${r.note ? h(r.note) : 'Ocorrência informada por uma pessoa da comunidade.'}</small><span class="incident-meta">${clockText(r.createdAt)} · ${r.mine ? 'Seu relato' : `${r.confirmations} confirmações`}</span></span>${icon('ChevronRight', 16)}</button>`).join('') : `<div class="community-empty">${icon('ShieldCheck', 34)}<h2>${this.filter === 'all' ? 'Nenhum relato ativo por aqui' : 'Nenhum relato desse tipo'}</h2><p>Explore outra região ou compartilhe algo que você presenciou. A ausência de relatos não garante uma via livre.</p></div>`}</div>
      <div class="community-disclaimer">${icon('Info', 16)}<p>Informações da comunidade, sem verificação oficial. Expiram em 90 minutos. Atualização a cada 45 segundos enquanto o app está aberto.</p></div>`;
    $('#community-new').onclick = () => this.newReport();
    $('#community-refresh').onclick = () => this.refresh();
    document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(button => { button.onclick = () => { this.filter = button.dataset.filter as IncidentType | 'all'; this.render(); }; });
    document.querySelectorAll<HTMLButtonElement>('[data-report]').forEach(button => { button.onclick = () => { const report = this.reports.find(r => r.id === button.dataset.report); if (report) this.showReport(report); }; });
  }
  showReport(report: Incident) {
    if (report.expiresAt <= Date.now()) { this.ui.toast('Este relato expirou. Atualize a comunidade.'); this.refresh(); return; }
    this.ui.modal(incidentLabels[report.type], `<div class="report-detail-badge incident-${report.type}">${icon(symbols[report.type], 28)}<span>COMUNIDADE TERRA MOB</span></div><p>${report.note ? h(report.note) : 'Ocorrência informada pela comunidade, sem descrição adicional.'}</p><dl class="report-facts"><div><dt>Informado às</dt><dd>${clockText(report.createdAt)} · horário de São Paulo</dd></div><div><dt>Expira às</dt><dd>${clockText(report.expiresAt)}</dd></div><div><dt>Confirmações</dt><dd>${report.confirmations}</dd></div><div><dt>Ponto</dt><dd>${report.lat.toFixed(5)}, ${report.lon.toFixed(5)}</dd></div></dl><p class="subtle">Relato de usuário, sem validação oficial. Confirmações são por navegador, não por identidade verificada. Confirme apenas se presenciou a ocorrência e estiver em segurança.</p><p id="report-error" class="form-error" role="alert"></p><div class="privacy-actions"><button class="secondary-button" id="focus-report">${icon('MapPin', 16)} Ver no mapa</button>${report.mine ? '<button class="danger-button" id="resolve-report">Encerrar meu relato</button>' : `<button class="primary-button" id="confirm-report" ${report.confirmed ? 'disabled' : ''}>${icon(report.confirmed ? 'Check' : 'ThumbsUp', 16)} ${report.confirmed ? 'Você já confirmou' : 'Também vi isso'}</button>`}</div>`);
    $('#focus-report').onclick = () => {
      $<HTMLDialogElement>('#dialog').close(); this.map.focus({ name: incidentLabels[report.type], label: '', lat: report.lat, lon: report.lon });
    };
    if (report.mine) $('#resolve-report').onclick = () => {
      this.ui.modal('Encerrar seu relato?', '<p>A ocorrência será removida do mapa compartilhado. Encerre se ela já foi resolvida ou se foi publicada por engano.</p><p id="report-error" class="form-error" role="alert"></p><button class="danger-button" id="confirm-resolve">Sim, encerrar relato</button>');
      $('#confirm-resolve').onclick = () => this.mutate(`/${report.id}`, 'DELETE', '#confirm-resolve', 'Relato encerrado. Obrigado por manter o mapa atualizado.');
    };
    else if (!report.confirmed) $('#confirm-report').onclick = () => this.mutate(`/${report.id}/confirm`, 'POST', '#confirm-report', 'Confirmação registrada. Obrigado por colaborar.');
  }
  private async mutate(path: string, method: string, button: string, message: string) {
    const element = $<HTMLButtonElement>(button); element.disabled = true;
    try { await this.request(path, { method, body: method === 'POST' ? '{}' : undefined }); if (element.isConnected) $<HTMLDialogElement>('#dialog').close(); this.ui.toast(message); await this.refresh(); }
      catch (error) { const message = error instanceof Error ? error.message : 'Tente novamente.'; const target = document.querySelector('#report-error'); if (target && element.isConnected) target.textContent = message; else this.ui.toast(message); element.disabled = false; }
  }
  newReport() {
    this.map.cancelPick(); $('#pick-point-prompt').hidden = true;
    this.draft = { type: 'hazard', note: '' };
    this.form();
  }
  private form() {
    this.ui.modal('O que está acontecendo?', `<p>Compartilhe apenas o que você presenciou. Faça isso quando estiver parado e em segurança.</p><form id="incident-form"><fieldset class="incident-type-grid"><legend>Tipo de ocorrência</legend>${incidentTypes.map(type => `<label class="report-type incident-${type}"><input type="radio" name="type" value="${type}" ${type === this.draft.type ? 'checked' : ''}/><span>${icon(symbols[type], 23)}<strong>${incidentLabels[type]}</strong></span></label>`).join('')}</fieldset><label class="form-label">Onde aconteceu?</label><div class="coordinate-fields"><label>Latitude<input name="lat" type="number" step="any" min="-85" max="85" required value="${this.draft.lat ?? ''}" placeholder="-23.55000"/></label><label>Longitude<input name="lon" type="number" step="any" min="-180" max="180" required value="${this.draft.lon ?? ''}" placeholder="-46.63000"/></label></div><div class="point-actions"><button type="button" class="secondary-button" id="pick-report-point">${icon('MapPin', 15)} Escolher no mapa</button><button type="button" class="text-button" id="report-center">Usar centro do mapa</button></div><label class="form-label" for="incident-note">Conte um pouco mais <span>opcional</span></label><textarea id="incident-note" name="note" maxlength="160" rows="2" placeholder="Ex.: obras ocupando a faixa da direita. Não inclua dados pessoais.">${h(this.draft.note)}</textarea><label class="report-consent"><input type="checkbox" name="consent" required/><span>Concordo em publicar este ponto e a descrição para outras pessoas por até 90 minutos. Não incluí dados pessoais ou confidenciais.</span></label><p id="report-error" class="form-error" role="alert"></p><button class="primary-button publish-report" type="submit">${icon('Megaphone', 17)} Publicar relato</button></form>`);
    const form = $<HTMLFormElement>('#incident-form');
    const remember = () => { const data = new FormData(form); this.draft = { type: data.get('type') as IncidentType, note: String(data.get('note') ?? ''), lat: data.get('lat') ? Number(data.get('lat')) : undefined, lon: data.get('lon') ? Number(data.get('lon')) : undefined }; };
    $('#report-center').onclick = () => {
      const center = this.map.map.getCenter();
      (form.elements.namedItem('lat') as HTMLInputElement).value = center.lat.toFixed(6);
      (form.elements.namedItem('lon') as HTMLInputElement).value = center.lng.toFixed(6);
    };
    $('#pick-report-point').onclick = () => {
      remember(); $<HTMLDialogElement>('#dialog').close();
      $('#pick-point-prompt').hidden = false;
      this.map.pickPoint(point => { this.draft = { ...this.draft, ...point }; $('#pick-point-prompt').hidden = true; this.form(); });
    };
    $('#cancel-pick').onclick = () => { this.map.cancelPick(); $('#pick-point-prompt').hidden = true; this.form(); };
    form.onsubmit = async event => {
      event.preventDefault(); if (this.pending) return; remember();
      const data = new FormData(form);
      const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
      this.pending = true; submit.disabled = true;
      try {
        // Establish a server-issued, HttpOnly author session if initialization failed.
        await this.request<Feed>('?mine=true');
        await this.request('', { method: 'POST', body: JSON.stringify({ ...this.draft, consent: data.get('consent') === 'on' }) });
        if (form.isConnected) $<HTMLDialogElement>('#dialog').close(); this.ui.toast('Relato publicado para a comunidade. Ele expira em 90 minutos.'); await this.refresh();
      } catch (error) { const message = error instanceof Error ? error.message : 'Não foi possível publicar. Tente novamente.'; if (form.isConnected) $('#report-error').textContent = message; else this.ui.toast(message); }
      finally { this.pending = false; submit.disabled = false; }
    };
  }
  async exportMine() { return (await this.request<Feed>('?mine=true')).reports; }
  async eraseMine() { await this.request<Feed>('?mine=true'); await this.request('?mine=true', { method: 'DELETE' }); await this.refresh(); }
}
