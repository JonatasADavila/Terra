import { ApiError, normalizeOSRM, parseCoordinate } from './routing';
import type { Route } from '../src/types';
import { communityRequest } from './community';
export { Community } from './community';

interface Env {
  ASSETS: Fetcher;
  GEOCODER: DurableObjectNamespace;
  COMMUNITY?: DurableObjectNamespace;
  ORS_API_KEY?: string;
  NOMINATIM_BASE_URL?: string;
  OSRM_BASE_URL?: string;
}
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

// One global object enforces the public Nominatim / OSRM demonstration service rate.
// Queries are cached before reaching it. No autocomplete, bulk lookup or tracking.
export class Geocoder {
  constructor(private state: DurableObjectState, private env?: Env) {}
  async fetch(request: Request): Promise<Response> {
    return this.state.blockConcurrencyWhile(async () => {
      const url = new URL(request.url);
      const kind = url.pathname === '/search' ? 'search' : 'route';
      const last = await this.state.storage.get<number>(kind) ?? 0;
      if (Date.now() - last < 1100) return json({ error: 'Aguarde um instante antes de fazer outra consulta.' }, 429, { 'Retry-After': '2' });
      await this.state.storage.put(kind, Date.now());
      let target: string;
      if (kind === 'search') {
        const q = url.searchParams.get('q') ?? '';
        const params = new URLSearchParams({ q, format: 'jsonv2', limit: '5', 'accept-language': 'pt-BR' });
        target = `${this.env?.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org'}/search?${params}`;
      } else {
        const from = parseCoordinate(url.searchParams.get('from'));
        const to = parseCoordinate(url.searchParams.get('to'));
        target = `${this.env?.OSRM_BASE_URL ?? 'https://router.project-osrm.org'}/route/v1/driving/${from.join(',')};${to.join(',')}?alternatives=true&steps=true&overview=full&geometries=geojson`;
      }
      try {
        if (!target.startsWith('https://')) return json({ error: 'O provedor deve usar HTTPS.' }, 503);
        const upstream = await fetch(target, {
          headers: { 'User-Agent': 'TerraMob/0.1 (academic mobility project; github.com/JonatasADavila/Terra)', Accept: 'application/json' },
          signal: AbortSignal.timeout(12000),
        });
        if (!upstream.ok) return json({ error: upstream.status === 429 ? 'O provedor atingiu o limite de consultas. Tente novamente mais tarde.' : 'O provedor está indisponível. Tente novamente.' }, upstream.status === 429 ? 429 : 502);
        return json(await upstream.json());
      } catch { return json({ error: 'Não foi possível acessar o provedor. Verifique a conexão e as permissões de rede.' }, 502); }
    });
  }
}

async function cachedProvider(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const cacheKey = new Request(request.url);
  const cache = (caches as CacheStorage & { default: Cache }).default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  const url = new URL(request.url);
  url.pathname = url.pathname.endsWith('search') ? '/search' : '/route';
  const stub = env.GEOCODER.get(env.GEOCODER.idFromName('public-providers-global'));
  const response = await stub.fetch(url.toString());
  if (!response.ok) return response;
  const result = new Response(response.body, response);
  result.headers.set('Cache-Control', `public, max-age=${url.pathname === '/search' ? 86400 : 60}`);
  ctx.waitUntil(cache.put(cacheKey, result.clone()));
  return result;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname === '/api/reports' || /^\/api\/reports\/[a-f0-9-]{36}(?:\/confirm)?$/.test(url.pathname)) {
      if (!env.COMMUNITY) return json({ error: 'A comunidade ainda não está configurada no servidor.' }, 503);
      try { return await communityRequest(request, env.COMMUNITY); }
      catch { return json({ error: 'Não foi possível acessar a comunidade. Tente atualizar.' }, 503); }
    }
    if (request.method !== 'GET') return json({ error: 'Método não permitido.' }, 405, { Allow: 'GET' });
    try {
      if (url.pathname === '/api/health') return json({ status: 'ok', service: 'terra-mob' });
      if (url.pathname === '/api/config') return json({ cycling: Boolean(env.ORS_API_KEY), walking: Boolean(env.ORS_API_KEY), transit: false, traffic: false });
      if (url.pathname === '/api/search') {
        const q = (url.searchParams.get('q') ?? '').trim();
        if (q.length < 3 || q.length > 200) throw new ApiError(400, 'Digite entre 3 e 200 caracteres para pesquisar.');
        const canonical = new URL('/api/search', url.origin);
        canonical.searchParams.set('q', q);
        const response = await cachedProvider(new Request(canonical), env, ctx);
        if (!response.ok) return response;
        const data = await response.json() as { name?: string; display_name: string; lat: string; lon: string }[];
        if (!Array.isArray(data)) throw new ApiError(502, 'O serviço de busca retornou uma resposta inválida.');
        return json({ places: data.map(p => ({ name: p.name || p.display_name.split(',')[0], label: p.display_name, lat: Number(p.lat), lon: Number(p.lon) })), attribution: '© OpenStreetMap contributors · Nominatim' });
      }
      if (url.pathname === '/api/routes') {
        const from = parseCoordinate(url.searchParams.get('from'));
        const to = parseCoordinate(url.searchParams.get('to'));
        const mode = url.searchParams.get('mode') ?? 'driving';
        if (!['driving', 'cycling', 'walking', 'transit'].includes(mode)) throw new ApiError(400, 'Modo de transporte inválido.');
        if (mode === 'transit') throw new ApiError(501, 'O planejamento de transporte público em São Paulo ainda não está conectado.');
        if (mode !== 'driving') {
          if (!env.ORS_API_KEY) throw new ApiError(503, 'Rotas a pé e de bicicleta precisam da integração com o OpenRouteService.');
          const profile = mode === 'walking' ? 'foot-walking' : 'cycling-regular';
          const upstream = await fetch(`https://api.openrouteservice.org/v2/directions/${profile}/geojson`, {
            method: 'POST', headers: { Authorization: env.ORS_API_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ coordinates: [from, to], instructions: true, language: 'pt' }), signal: AbortSignal.timeout(15000),
          });
          if (!upstream.ok) throw new ApiError(502, 'O OpenRouteService não conseguiu calcular esse trajeto. Verifique a cobertura e a configuração do provedor.');
          const data = await upstream.json() as { features: { geometry: Route['geometry']; properties: { summary: { distance: number; duration: number }; segments: { steps: { instruction: string; distance: number; way_points: number[] }[] }[] } }[] };
          if (!data.features?.length) throw new ApiError(404, 'Não foi encontrada uma rota para esse modo de transporte.');
          const routes: Route[] = data.features.map((f, i) => ({ id: String(i), name: mode === 'walking' ? 'Caminho a pé' : 'Trajeto de bicicleta', ...f.properties.summary, geometry: f.geometry, steps: f.properties.segments.flatMap(s => s.steps.map(step => ({ instruction: step.instruction, distance: step.distance, location: f.geometry.coordinates[step.way_points[0]] }))) }));
          return json({ routes, provider: 'OpenRouteService · OpenStreetMap', traffic: false });
        }
        const canonical = new URL('/api/routes', url.origin);
        canonical.searchParams.set('from', from.join(','));
        canonical.searchParams.set('to', to.join(','));
        const response = await cachedProvider(new Request(canonical), env, ctx);
        if (!response.ok) return response;
        return json({ routes: normalizeOSRM(await response.json()), provider: 'OSRM · OpenStreetMap', traffic: false });
      }
      return json({ error: 'Recurso não encontrado.' }, 404);
    } catch (error) {
      return json({ error: error instanceof ApiError ? error.message : 'Não foi possível concluir a consulta. Tente novamente.' }, error instanceof ApiError ? error.status : 502);
    }
  },
};
