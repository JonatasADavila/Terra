import type { Place } from './types';
export const distanceText = (meters: number) => meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
export const minutesText = (seconds: number) => {
  const m = Math.max(1, Math.ceil(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
export const escapeHTML = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function readPlaces(key: string): Place[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(values) ? values.filter((p): p is Place => !!p && typeof p.name === 'string' && typeof p.label === 'string' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180).slice(0, 30) : [];
  } catch { return []; }
}
export function writePlaces(key: string, places: Place[]): boolean {
  try { localStorage.setItem(key, JSON.stringify(places.slice(0, 30))); return true; } catch { return false; }
}
export function samePlace(a: Place, b: Place) { return a.lat === b.lat && a.lon === b.lon; }
