import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { Community, communityRequest, validateReport } from '../server/community';
import { arrivalText, INCIDENT_TTL, nearbyIncidents, type Incident } from '../src/incidents';
import type { Route } from '../src/types';

const ALICE = 'a'.repeat(64), BOB = 'b'.repeat(64);
let storage: Map<string, unknown>;
let state: { storage: { get: (key: string) => Promise<unknown>; put: (key: string, value: unknown) => Promise<void>; setAlarm: ReturnType<typeof vi.fn> }; blockConcurrencyWhile: (fn: () => unknown) => unknown };
let community: Community;
const input = { type: 'hazard', lon: -46.57, lat: -23.55, note: 'Buraco na faixa da direita', consent: true };
const direct = (path = '', method = 'GET', actor = ALICE, data?: unknown) => community.fetch(new Request(`https://terra.test/api/reports${path}`, { method, headers: { 'X-Terra-Actor': actor, 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) }));
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
  storage = new Map();
  state = { storage: { get: async key => structuredClone(storage.get(key)), put: async (key, value) => { storage.set(key, structuredClone(value)); }, setAlarm: vi.fn(async () => {}) }, blockConcurrencyWhile: fn => fn() };
  community = new Community(state as never);
});
afterEach(() => vi.useRealTimers());
const create = async (actor = ALICE, data = input) => (await (await direct('', 'POST', actor, data)).json()).report as Incident;

describe('shared community reports', () => {
  it('requires valid coordinates, categories, bounded text and explicit consent', () => {
    for (const data of [{ ...input, consent: false }, { ...input, lat: null }, { ...input, lat: 91 }, { ...input, lon: '0' }, { ...input, type: 'police' }, { ...input, note: 'x'.repeat(161) }]) expect(() => validateReport(data)).toThrow();
    expect(validateReport(input)).toEqual({ type: 'hazard', lon: -46.57, lat: -23.55, note: input.note });
  });
  it('shares persistent reports between actors without exposing ownership tokens', async () => {
    const created = await create();
    community = new Community(state as never); // New instance, same persisted storage.
    const data = await (await direct('', 'GET', BOB)).json();
    expect(data.reports).toHaveLength(1);
    expect(data.reports[0]).toMatchObject({ id: created.id, mine: false, confirmations: 0 });
    expect(JSON.stringify(data)).not.toContain(ALICE);
    expect(JSON.stringify(data)).not.toContain('owner');
    expect(state.storage.setAlarm).toHaveBeenCalledWith(Date.now() + INCIDENT_TTL);
  });
  it('deduplicates confirmations and rejects self-confirmation', async () => {
    const report = await create();
    expect((await direct(`/${report.id}/confirm`, 'POST', ALICE, {})).status).toBe(409);
    await direct(`/${report.id}/confirm`, 'POST', BOB, {});
    await direct(`/${report.id}/confirm`, 'POST', BOB, {});
    const data = await (await direct('', 'GET', BOB)).json();
    expect(data.reports[0]).toMatchObject({ confirmations: 1, confirmed: true });
  });
  it('only allows the author to end a report', async () => {
    const report = await create();
    expect((await direct(`/${report.id}`, 'DELETE', BOB)).status).toBe(403);
    expect((await direct(`/${report.id}`, 'DELETE', ALICE)).status).toBe(200);
    expect((await (await direct()).json()).reports).toHaveLength(0);
  });
  it('expires reports after 90 minutes without extending expiry when confirmed', async () => {
    const report = await create();
    await direct(`/${report.id}/confirm`, 'POST', BOB, {});
    vi.advanceTimersByTime(INCIDENT_TTL + 1);
    await community.alarm();
    expect((await (await direct()).json()).reports).toEqual([]);
    expect(storage.get('reports')).toEqual([]);
    expect((await direct(`/${report.id}/confirm`, 'POST', BOB, {})).status).toBe(404);
  });
  it('rejects duplicates and rate-limits submissions', async () => {
    await create();
    expect((await direct('', 'POST', BOB, { ...input, lon: -46.57001 })).status).toBe(409);
    for (let i = 1; i < 5; i++) await create(ALICE, { ...input, lon: input.lon + i * .01 });
    expect((await direct('', 'POST', ALICE, { ...input, lon: -46.4 })).status).toBe(429);
  });
  it('erases an actor’s reports and votes while preserving other authors', async () => {
    const a = await create();
    const b = await create(BOB, { ...input, lon: -46.58 });
    await direct(`/${b.id}/confirm`, 'POST', ALICE, {});
    await direct('?mine=true', 'DELETE', ALICE);
    const reports = (await (await direct('', 'GET', BOB)).json()).reports;
    expect(reports.map((r: Incident) => r.id)).toEqual([b.id]);
    expect(reports[0].confirmations).toBe(0);
    expect(reports[0].id).not.toBe(a.id);
  });
  it('filters bounds and rejects malformed bounding boxes', async () => {
    await create();
    expect((await (await direct('?bbox=-47,-24,-46,-23')).json()).reports).toHaveLength(1);
    expect((await (await direct('?bbox=0,0,1,1')).json()).reports).toHaveLength(0);
    expect((await direct('?bbox=-47,,-46,-23')).status).toBe(400);
  });
  it('rejects an oversized feed before attempting a storage write', async () => {
    const reports = Array.from({ length: 300 }, (_, i) => ({ ...input, id: String(i), note: 'x'.repeat(160), owner: BOB, votes: [], createdAt: Date.now(), expiresAt: Date.now() + INCIDENT_TTL }));
    expect(new TextEncoder().encode(JSON.stringify(reports)).byteLength).toBeGreaterThan(100000);
    storage.set('reports', reports);
    const response = await direct('', 'POST', ALICE, { ...input, lon: -46.4 });
    expect(response.status).toBe(429);
    expect(storage.get('reports')).toEqual(reports);
  });
});

describe('session boundary and request protection', () => {
  const namespace = () => ({ idFromName: () => 'shared', get: () => ({ fetch: (request: Request) => community.fetch(request) }) });
  it('issues an HttpOnly cookie and derives private ownership on the server', async () => {
    const first = await communityRequest(new Request('https://terra.test/api/reports'), namespace() as never);
    const cookie = first.headers.get('Set-Cookie')!;
    expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('SameSite=Strict'); expect(cookie).toContain('Secure');
    const created = await communityRequest(new Request('https://terra.test/api/reports', { method: 'POST', headers: { Origin: 'https://terra.test', Cookie: cookie.split(';')[0], 'Content-Type': 'application/json', 'X-Terra-Actor': BOB }, body: JSON.stringify(input) }), namespace() as never);
    expect(created.status).toBe(201);
    expect((await created.json()).report.mine).toBe(true);
    expect((storage.get('reports') as { owner: string }[])[0].owner).not.toBe(BOB);
  });
  it('rejects cross-origin writes, missing sessions and oversized streams', async () => {
    const make = (origin: string, cookie?: string, body = JSON.stringify(input)) => new Request('https://terra.test/api/reports', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body });
    expect((await communityRequest(make('https://evil.test', `terra_community=${ALICE}`), namespace() as never)).status).toBe(403);
    expect((await communityRequest(make('https://terra.test'), namespace() as never)).status).toBe(401);
    expect((await communityRequest(make('https://terra.test', `terra_community=${ALICE}`, 'x'.repeat(2050)), namespace() as never)).status).toBe(413);
    expect(storage.has('reports')).toBe(false);
  });
});

describe('unified route context', () => {
  const route = { geometry: { type: 'LineString', coordinates: [[-46.58, -23.55], [-46.56, -23.55]] } } as Route;
  it('finds reports near the middle of a street segment and excludes distant or expired ones', () => {
    const report = { lon: -46.57, lat: -23.5505, expiresAt: Date.now() + 10000 } as Incident;
    expect(nearbyIncidents([report, { ...report, lat: -23.56 }, { ...report, expiresAt: 0 }], route)).toEqual([report]);
  });
  it('computes arrival in São Paulo including a midnight crossing', () => {
    expect(arrivalText(Date.parse('2026-10-19T02:55:00Z'), 600)).toBe('00:05');
  });
});
