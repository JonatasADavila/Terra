export type Mode = 'driving' | 'cycling' | 'walking' | 'transit';
export interface Place { name: string; label: string; lat: number; lon: number }
export interface Step { instruction: string; distance: number; location: [number, number] }
export interface Route {
  id: string;
  name: string;
  distance: number;
  duration: number;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  steps: Step[];
}
export interface RouteResponse { routes: Route[]; provider: string; traffic: false }
export interface Capabilities { cycling: boolean; walking: boolean; transit: false; traffic: false }
