import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { Geocoder } from '../server/index';
import { instruction, normalizeOSRM, parseCoordinate } from '../server/routing';

const osrm = {
  code: 'Ok',
  routes: [{ distance: 4500, duration: 810, geometry: { type: 'LineString', coordinates: [[-46.575, -23.540], [-46.568, -23.574]] }, legs: [{ summary: 'Rua Tuiuti', steps: [{ distance: 200, name: 'Rua Tuiuti', maneuver: { type: 'turn', modifier: 'right', location: [-46.575, -23.540] } }] }] }],
};
const routeURL = '/api/routes?from=-46.575,-23.540&to=-46.568,-23.574&mode=driving';
const providerFetch = vi.fn();
const env = { ASSETS: { fetch: vi.fn() }, GEOCODER: { idFromName: vi.fn(() => 'global'), get: vi.fn(() => ({ fetch: providerFetch })) } };
const pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } };
const request = (path: string, init?: RequestInit, overrides = {}) => worker.fetch(new Request(`https://terra.test${path}`, init), { ...env, ...overrides } as never, ctx as never);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('caches', { default: { match: vi.fn(async () => undefined), put: vi.fn(async () => undefined) } });
  providerFetch.mockImplementation(async () => Response.json(osrm));
});
afterEach(async () => { await Promise.all(pending.splice(0)); vi.unstubAllGlobals(); });

describe('validation and upstream error handling', () => {
  it.each(['0,91', '181,0', 'NaN,0', '0,0;1,1', '', null])('rejects invalid coordinates %s before calling a provider', async input => {
    expect(() => parseCoordinate(input)).toThrow();
    const response = await request(`/api/routes?from=${encodeURIComponent(input ?? '')}&to=0,0`);
    expect(response.status).toBe(400);
    expect(providerFetch).not.toHaveBeenCalled();
  });
  it('keeps longitude and latitude in the correct order', () => { expect(parseCoordinate('-46.575,-23.540')).toEqual([-46.575, -23.54]); });
  it('returns real route geometry and Portuguese instructions without claiming live traffic', async () => {
    const response = await request(routeURL);
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data).toMatchObject({ provider: 'OSRM · OpenStreetMap', traffic: false, routes: [{ distance: 4500, duration: 810, steps: [{ instruction: 'Siga à direita em Rua Tuiuti' }] }] });
    expect(data.routes[0].geometry).toEqual(osrm.routes[0].geometry);
  });
  it('does not turn an upstream failure into a successful route', async () => {
    providerFetch.mockResolvedValue(Response.json({ error: 'Limite de consultas' }, { status: 429 }));
    const response = await request(routeURL);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'Limite de consultas' });
  });
  it('distinguishes a missing route from an invalid provider response', () => {
    expect(() => normalizeOSRM({ code: 'NoRoute' })).toThrow('Não foi encontrada');
    expect(() => normalizeOSRM({ code: 'bad' })).toThrow('resposta inválida');
  });
  it('does not route bicycles over the driving profile', async () => {
    const response = await request(routeURL.replace('mode=driving', 'mode=cycling'));
    expect(response.status).toBe(503); expect(providerFetch).not.toHaveBeenCalled();
  });
  it('does not fabricate transit schedules', async () => {
    const response = await request(routeURL.replace('mode=driving', 'mode=transit'));
    expect(response.status).toBe(501); expect(providerFetch).not.toHaveBeenCalled();
  });
  it('rejects unsupported methods and transport modes', async () => {
    expect((await request(routeURL, { method: 'POST' })).status).toBe(405);
    expect((await request(routeURL.replace('driving', 'airplane'))).status).toBe(400);
  });
  it('returns search results as structured places', async () => {
    providerFetch.mockResolvedValue(Response.json([{ name: 'CERET', display_name: 'CERET, São Paulo, Brasil', lat: '-23.57', lon: '-46.56' }]));
    const response = await request('/api/search?q=Parque%20CERET');
    expect(await response.json()).toMatchObject({ places: [{ name: 'CERET', label: 'CERET, São Paulo, Brasil', lat: -23.57, lon: -46.56 }] });
    expect((await request('/api/search?q=ab')).status).toBe(400);
  });
  it('uses the walking provider profile and keeps credentials out of responses', async () => {
    const fetcher = vi.fn(async () => Response.json({ features: [{ geometry: osrm.routes[0].geometry, properties: { summary: { distance: 4100, duration: 3600 }, segments: [{ steps: [{ instruction: 'Siga a pé', distance: 400, way_points: [0, 1] }] }] } }] }));
    vi.stubGlobal('fetch', fetcher);
    const response = await request(routeURL.replace('driving', 'walking'), undefined, { ORS_API_KEY: 'test-only-not-a-real-key' });
    expect(fetcher).toHaveBeenCalledWith('https://api.openrouteservice.org/v2/directions/foot-walking/geojson', expect.objectContaining({ method: 'POST' }));
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain('test-only');
  });
  it('applies the public-provider global rate limit across requests', async () => {
    const storage = new Map<string, unknown>();
    const state = { storage: { get: async (key: string) => storage.get(key), put: async (key: string, value: unknown) => storage.set(key, value) }, blockConcurrencyWhile: (fn: () => unknown) => fn() };
    const fetcher = vi.fn(async () => Response.json(osrm)); vi.stubGlobal('fetch', fetcher);
    const gate = new Geocoder(state as never);
    const req = new Request('https://internal/route?from=0,0&to=1,1');
    expect((await gate.fetch(req)).status).toBe(200);
    expect((await gate.fetch(req)).status).toBe(429);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('marks arrival clearly', () => { expect(instruction('arrive')).toBe('Você chegou ao destino'); });
});
