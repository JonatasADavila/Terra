import { ApiError } from './routing';
import { INCIDENT_TTL, incidentTypes, type Incident, type IncidentType } from '../src/incidents';

interface StoredIncident extends Omit<Incident, 'confirmations' | 'mine' | 'confirmed'> {
  owner: string;
  votes: string[];
}
const response = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export function validateReport(input: unknown): { type: IncidentType; lon: number; lat: number; note: string } {
  if (!input || typeof input !== 'object') throw new ApiError(400, 'Relato inválido.');
  const p = input as Record<string, unknown>;
  if (!incidentTypes.includes(p.type as IncidentType)) throw new ApiError(400, 'Escolha um tipo de ocorrência válido.');
  if (typeof p.lon !== 'number' || typeof p.lat !== 'number' || !Number.isFinite(p.lon) || !Number.isFinite(p.lat) || Math.abs(p.lon) > 180 || Math.abs(p.lat) > 85) throw new ApiError(400, 'Selecione um ponto válido no mapa.');
  if (p.note !== undefined && typeof p.note !== 'string') throw new ApiError(400, 'Descrição inválida.');
  const note = ((p.note as string | undefined) ?? '').trim();
  if (note.length > 160) throw new ApiError(400, 'A descrição deve ter até 160 caracteres.');
  if (p.consent !== true) throw new ApiError(400, 'Confirme o compartilhamento público do relato.');
  return { type: p.type as IncidentType, lon: p.lon, lat: p.lat, note };
}
function parseBounds(value: string | null): number[] | null {
  if (!value) return null;
  const parts = value.split(',');
  const b = parts.map(Number);
  if (parts.length !== 4 || parts.some(p => p.trim() === '') || !b.every(Number.isFinite) || b[0] < -180 || b[2] > 180 || b[1] < -90 || b[3] > 90 || b[0] >= b[2] || b[1] >= b[3]) throw new ApiError(400, 'Região do mapa inválida.');
  return b;
}

// This academic deployment shares a bounded, expiring feed through a single
// Durable Object. Anonymous ownership is a capability, not a verified identity.
export class Community {
  constructor(private state: DurableObjectState) {}
  private async persist(reports: StoredIncident[]) {
    // Keep the entire bounded academic feed below the Durable Object KV value
    // limit, including private confirmation hashes, rather than just counting rows.
    if (new TextEncoder().encode(JSON.stringify(reports)).byteLength > 100000) throw new ApiError(429, 'O feed atingiu sua capacidade temporária. Aguarde os relatos expirarem.');
    await this.state.storage.put('reports', reports);
  }
  async fetch(request: Request): Promise<Response> {
    return this.state.blockConcurrencyWhile(async () => {
      try {
        const actor = request.headers.get('X-Terra-Actor');
        if (!actor || !/^[a-f0-9]{64}$/.test(actor)) throw new ApiError(401, 'Sessão da comunidade inválida.');
        const now = Date.now();
        const url = new URL(request.url);
        const saved = await this.state.storage.get<StoredIncident[]>('reports') ?? [];
        const reports = saved.filter(r => r.expiresAt > now);
        if (reports.length !== saved.length) await this.persist(reports);
        const publicReport = (r: StoredIncident): Incident => ({ id: r.id, type: r.type, lon: r.lon, lat: r.lat, note: r.note, createdAt: r.createdAt, expiresAt: r.expiresAt, confirmations: r.votes.length, mine: r.owner === actor, confirmed: r.votes.includes(actor) });
        if (request.method === 'GET') {
          const bounds = parseBounds(url.searchParams.get('bbox'));
          const mine = url.searchParams.get('mine') === 'true';
          return response({ reports: reports.filter(r => (!mine || r.owner === actor) && (!bounds || (r.lon >= bounds[0] && r.lon <= bounds[2] && r.lat >= bounds[1] && r.lat <= bounds[3]))).sort((a, b) => b.createdAt - a.createdAt).map(publicReport), updatedAt: now, source: 'Comunidade Terra Mob' });
        }
        const parts = url.pathname.split('/').filter(Boolean);
        const id = parts[2];
        if (request.method === 'POST' && parts.length === 2) {
          const report = validateReport(await request.json().catch(() => null));
          if (reports.filter(r => r.owner === actor && now - r.createdAt < 10 * 60000).length >= 5) throw new ApiError(429, 'Você já enviou 5 relatos nos últimos 10 minutos. Aguarde antes de enviar outro.');
          if (reports.length >= 500) throw new ApiError(429, 'A comunidade atingiu o limite temporário de relatos. Tente mais tarde.');
          if (reports.some(r => r.type === report.type && now - r.createdAt < 10 * 60000 && Math.hypot((r.lon - report.lon) * Math.cos(report.lat * Math.PI / 180), r.lat - report.lat) * 111320 < 40)) throw new ApiError(409, 'Já existe um relato recente desse tipo neste ponto. Confirme a ocorrência existente.');
          const created: StoredIncident = { ...report, id: crypto.randomUUID(), owner: actor, votes: [], createdAt: now, expiresAt: now + INCIDENT_TTL };
          reports.push(created);
          await this.persist(reports);
          await this.state.storage.setAlarm(Math.min(...reports.map(r => r.expiresAt)));
          return response({ report: publicReport(created) }, 201);
        }
        if (request.method === 'DELETE' && parts.length === 2 && url.searchParams.get('mine') === 'true') {
          // Erase this actor's reports and confirmations, preserving other authors.
          await this.persist(reports.filter(r => r.owner !== actor).map(r => ({ ...r, votes: r.votes.filter(v => v !== actor) })));
          return response({ deleted: true });
        }
        const report = reports.find(r => r.id === id);
        if (!report) throw new ApiError(404, 'Este relato expirou ou foi removido. Atualize a comunidade.');
        if (request.method === 'POST' && parts.length === 4 && parts[3] === 'confirm') {
          if (report.owner === actor) throw new ApiError(409, 'Você não pode confirmar o próprio relato.');
          if (!report.votes.includes(actor)) {
            if (report.votes.length >= 2000) throw new ApiError(429, 'Este relato atingiu o limite de confirmações.');
            report.votes.push(actor);
            await this.persist(reports);
          }
          return response({ report: publicReport(report) });
        }
        if (request.method === 'DELETE' && parts.length === 3) {
          if (report.owner !== actor) throw new ApiError(403, 'Só o autor pode encerrar este relato.');
          await this.persist(reports.filter(r => r.id !== id));
          return response({ deleted: true });
        }
        throw new ApiError(405, 'Método não permitido.');
      } catch (error) {
        return response({ error: error instanceof ApiError ? error.message : 'Não foi possível atualizar a comunidade.' }, error instanceof ApiError ? error.status : 500);
      }
    });
  }
  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const reports = await this.state.storage.get<StoredIncident[]>('reports') ?? [];
      const active = reports.filter(r => r.expiresAt > Date.now());
      await this.persist(active);
      if (active.length) await this.state.storage.setAlarm(Math.min(...active.map(r => r.expiresAt)));
    });
  }
}

export async function communityRequest(request: Request, namespace: DurableObjectNamespace): Promise<Response> {
  const url = new URL(request.url);
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) return response({ error: 'Método não permitido.' }, 405);
  if (request.method !== 'GET') {
    if (request.headers.get('Origin') !== url.origin) return response({ error: 'Origem da solicitação não permitida.' }, 403);
    if (request.method === 'POST' && !request.headers.get('Content-Type')?.startsWith('application/json')) return response({ error: 'Envie o relato em JSON.' }, 415);
    if (Number(request.headers.get('Content-Length') ?? 0) > 2048) return response({ error: 'Relato muito grande.' }, 413);
  }
  const cookie = request.headers.get('Cookie')?.match(/(?:^|;\s*)terra_community=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!cookie && request.method !== 'GET') return response({ error: 'Abra a comunidade antes de publicar. Permita os cookies deste site.' }, 401);
  const token = cookie ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const actor = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  const headers = new Headers({ 'X-Terra-Actor': actor });
  let body: string | undefined;
  if (request.method === 'POST') {
    // Bound the stream even when a client omits Content-Length.
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 2048) { await reader.cancel(); return response({ error: 'Relato muito grande.' }, 413); }
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = new TextDecoder().decode(bytes);
    headers.set('Content-Type', 'application/json');
  }
  const stub = namespace.get(namespace.idFromName('terra-community-v1'));
  const result = await stub.fetch(new Request(request.url, { method: request.method, headers, body }));
  const output = new Response(result.body, result);
  if (!cookie) output.headers.set('Set-Cookie', `terra_community=${token}; Path=/api/reports; HttpOnly; SameSite=Strict; Max-Age=2592000${url.protocol === 'https:' ? '; Secure' : ''}`);
  return output;
}
