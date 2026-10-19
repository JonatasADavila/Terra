import type { Route } from './types';

export const incidentTypes = ['traffic', 'accident', 'construction', 'closure', 'hazard', 'flood'] as const;
export type IncidentType = typeof incidentTypes[number];
export interface Incident {
  id: string;
  type: IncidentType;
  lon: number;
  lat: number;
  note: string;
  createdAt: number;
  expiresAt: number;
  confirmations: number;
  mine: boolean;
  confirmed: boolean;
}
export const incidentLabels: Record<IncidentType, string> = {
  traffic: 'Trânsito intenso', accident: 'Acidente', construction: 'Obras',
  closure: 'Via bloqueada', hazard: 'Perigo na via', flood: 'Alagamento',
};
export const INCIDENT_TTL = 90 * 60 * 1000;

// Local metric projection is sufficient for the 150 m corridor test. Wrapping
// around the date line avoids treating a nearby point as a world away.
export function distanceToRoute(lon: number, lat: number, route: Route): number {
  const scale = Math.cos(lat * Math.PI / 180);
  const x = (value: number) => ((value - lon + 540) % 360 - 180) * 111320 * scale;
  const y = (value: number) => (value - lat) * 111320;
  let best = Infinity;
  const points = route.geometry.coordinates;
  for (let i = 1; i < points.length; i++) {
    const ax = x(points[i - 1][0]), ay = y(points[i - 1][1]);
    const bx = x(points[i][0]), by = y(points[i][1]);
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
export const nearbyIncidents = (incidents: Incident[], route: Route, now = Date.now()) => incidents.filter(r => r.expiresAt > now && distanceToRoute(r.lon, r.lat, route) <= 150);
export const clockText = (timestamp: number) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(timestamp);
export const arrivalText = (departure: number, duration: number) => clockText(departure + duration * 1000);
