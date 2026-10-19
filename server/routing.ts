import type { Route, Step } from '../src/types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function parseCoordinate(input: string | null): [number, number] {
  if (!input || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(input)) throw new ApiError(400, 'Selecione uma origem e um destino válidos.');
  const [lon, lat] = input.split(',').map(Number);
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) throw new ApiError(400, 'Coordenadas fora dos limites.');
  return [lon, lat];
}

const modifiers: Record<string, string> = { left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita', 'sharp left': 'acentuadamente à esquerda', 'sharp right': 'acentuadamente à direita', straight: 'em frente', uturn: 'e faça o retorno' };
export function instruction(type: string, modifier?: string, name?: string): string {
  const road = name ? ` em ${name}` : '';
  if (type === 'arrive') return 'Você chegou ao destino';
  if (type === 'depart') return `Siga${road}`;
  if (type === 'roundabout' || type === 'rotary') return `Entre na rotatória${road}`;
  if (type === 'merge') return `Entre na via${road}`;
  if (type === 'new name' || type === 'continue') return `Continue ${modifiers[modifier ?? 'straight'] ?? 'em frente'}${road}`;
  return `Siga ${modifiers[modifier ?? 'straight'] ?? 'em frente'}${road}`;
}

interface OsrmStep { distance: number; name?: string; maneuver: { type: string; modifier?: string; location: [number, number] } }
interface OsrmRoute { distance: number; duration: number; geometry: Route['geometry']; legs: { summary: string; steps: OsrmStep[] }[] }
export function normalizeOSRM(data: { code: string; routes?: OsrmRoute[] }): Route[] {
  if (data.code === 'NoRoute') throw new ApiError(404, 'Não foi encontrada uma rota entre esses pontos.');
  if (data.code !== 'Ok' || !Array.isArray(data.routes)) throw new ApiError(502, 'O serviço de rotas retornou uma resposta inválida.');
  return data.routes.slice(0, 3).map((r, i) => ({
    id: String(i), name: r.legs.map(l => l.summary).filter(Boolean).join(' · ') || 'Trajeto calculado',
    distance: r.distance, duration: r.duration, geometry: r.geometry,
    steps: r.legs.flatMap(l => l.steps.map((s): Step => ({ distance: s.distance, location: s.maneuver.location, instruction: instruction(s.maneuver.type, s.maneuver.modifier, s.name) }))),
  }));
}
