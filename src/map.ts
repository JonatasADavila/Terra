import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Place, Route } from './types';
import { icon } from './icons';
import { incidentLabels, type Incident } from './incidents';

maplibregl.setWorkerUrl(workerUrl);

export class TerraMap {
  map: maplibregl.Map;
  private markers: maplibregl.Marker[] = [];
  private routes: Route[] = [];
  private selected = 0;
  private points: (Place | null)[] = [];
  private pendingFit = false;
  private userMarker?: maplibregl.Marker;
  private incidentMarkers: maplibregl.Marker[] = [];
  private pickHandler?: (event: maplibregl.MapMouseEvent) => void;
  constructor(onRouteSelect: (index: number) => void, onError: () => void) {
    this.map = new maplibregl.Map({
      container: 'map', center: [-46.572, -23.553], zoom: 13.5, minZoom: 3, maxZoom: 19,
      attributionControl: { compact: false },
      style: {
        version: 8,
        sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' } },
        layers: [{ id: 'base', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.45, 'raster-contrast': -0.08, 'raster-opacity': 0.94 } }],
      },
    });
    this.map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-right');
    this.map.on('load', () => {
      this.map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      this.map.addLayer({ id: 'route-outline', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['get', 'selected'], '#fff', '#8e93d0'], 'line-width': ['case', ['get', 'selected'], 11, 8] } });
      this.map.addLayer({ id: 'route-line', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['get', 'selected'], '#6353cf', '#c1b9f1'], 'line-width': ['case', ['get', 'selected'], 7, 5] } });
      this.paintRoutes();
      if (this.pendingFit) this.fitRoute();
      this.map.on('click', 'route-line', e => { const i = e.features?.[0]?.properties?.index; if (typeof i === 'number') onRouteSelect(i); });
      this.map.on('mouseenter', 'route-line', () => { this.map.getCanvas().style.cursor = 'pointer'; });
      this.map.on('mouseleave', 'route-line', () => { this.map.getCanvas().style.cursor = ''; });
    });
    this.map.on('error', onError);
  }
  setPlaces(from: Place | null, to: Place | null) {
    this.points = [from, to];
    this.markers.forEach(m => m.remove());
    this.markers = [];
    [from, to].forEach((p, i) => {
      if (!p) return;
      const el = document.createElement('div');
      el.className = `place-marker ${i ? 'destination' : 'origin'}`;
      el.innerHTML = i ? icon('MapPin', 21) : '<span></span>';
      el.setAttribute('aria-label', `${i ? 'Destino' : 'Origem'}: ${p.name}`);
      this.markers.push(new maplibregl.Marker({ element: el, anchor: i ? 'bottom' : 'center' }).setLngLat([p.lon, p.lat]).addTo(this.map));
    });
  }
  setRoutes(routes: Route[], selected: number, fit = false) {
    this.routes = routes;
    this.selected = selected;
    this.paintRoutes();
    if (fit) this.fitRoute();
  }
  private paintRoutes() {
    const source = this.map.getSource('routes') as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: 'FeatureCollection', features: this.routes.map((r, index) => ({ type: 'Feature' as const, properties: { index, selected: index === this.selected }, geometry: r.geometry })).sort((a, b) => Number(a.properties.selected) - Number(b.properties.selected)) });
  }
  fitRoute() {
    // setData temporarily makes map.loaded() false even after initial load.
    // Camera fitting only needs the initialized style, not completed tile loads.
    if (!this.map.getSource('routes')) { this.pendingFit = true; return; }
    this.pendingFit = false;
    // A car route can snap to a nearby accessible street rather than the
    // requested park/building centroid. Keep the requested pins visible too.
    const coordinates = [
      ...(this.routes[this.selected]?.geometry.coordinates ?? []),
      ...this.points.filter((p): p is Place => !!p).map(p => [p.lon, p.lat] as [number, number]),
    ];
    if (!coordinates.length) return;
    const bounds = coordinates.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coordinates[0], coordinates[0]));
    this.map.fitBounds(bounds, { padding: window.innerWidth < 720 ? 55 : 100, maxZoom: 15, duration: 650 });
  }
  focus(place: Place) { this.map.flyTo({ center: [place.lon, place.lat], zoom: 15 }); }
  locate(lon: number, lat: number) {
    if (!this.userMarker) {
      const element = document.createElement('div'); element.className = 'user-marker';
      this.userMarker = new maplibregl.Marker({ element }).setLngLat([lon, lat]).addTo(this.map);
    }
    this.userMarker.setLngLat([lon, lat]);
    this.map.flyTo({ center: [lon, lat], zoom: 16 });
  }
  contrast(enabled: boolean) {
    if (!this.map.getLayer('base')) return;
    this.map.setPaintProperty('base', 'raster-saturation', enabled ? 0 : -0.45);
    this.map.setPaintProperty('base', 'raster-contrast', enabled ? 0.15 : -0.08);
  }
  setIncidents(incidents: Incident[], onSelect: (report: Incident) => void) {
    this.incidentMarkers.forEach(marker => marker.remove());
    this.incidentMarkers = incidents.map(report => {
      const element = document.createElement('button');
      element.type = 'button'; element.className = `incident-marker incident-${report.type}`;
      element.setAttribute('aria-label', `${incidentLabels[report.type]} · relato da comunidade`);
      element.title = `${incidentLabels[report.type]} · Comunidade Terra Mob`;
      const symbols = { traffic: 'CarFront', accident: 'CircleAlert', construction: 'Construction', closure: 'Ban', hazard: 'TriangleAlert', flood: 'Waves' } as const;
      element.innerHTML = icon(symbols[report.type], 19);
      element.onclick = event => { event.stopPropagation(); onSelect(report); };
      return new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat([report.lon, report.lat]).addTo(this.map);
    });
  }
  pickPoint(callback: (point: { lon: number; lat: number }) => void) {
    this.cancelPick(); this.map.getCanvas().style.cursor = 'crosshair';
    this.pickHandler = event => { const p = event.lngLat; this.cancelPick(); callback({ lon: p.lng, lat: p.lat }); };
    this.map.on('click', this.pickHandler);
  }
  cancelPick() {
    if (this.pickHandler) this.map.off('click', this.pickHandler);
    this.pickHandler = undefined; this.map.getCanvas().style.cursor = '';
  }
}
