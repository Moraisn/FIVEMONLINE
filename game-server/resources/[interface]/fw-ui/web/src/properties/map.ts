// Carte GTA pour Leaflet : même projection que la carte de Vision (tuiles satellite rapatriées sur notre CDN,
// `npm run cdn:map`). Coordonnées du jeu → [y, x].
import L from 'leaflet';
import { getCdnUrl2 } from '@utils/misc';

const P = { centerX: 117.3, centerY: 172.8, scaleX: 0.02072, scaleY: 0.0205 };

export const GTA_CRS = L.extend({}, L.CRS.Simple, {
  projection: L.Projection.LonLat,
  scale: (zoom: number) => 2 ** zoom,
  zoom: (sc: number) => Math.log(sc) / Math.LN2,
  distance: (a: L.LatLng, b: L.LatLng) => Math.hypot(b.lng - a.lng, b.lat - a.lat),
  transformation: new L.Transformation(P.scaleX, P.centerX, -P.scaleY, P.centerY),
  infinite: true,
});

export const MAP_BOUNDS: L.LatLngBoundsExpression = [[8425, -5655], [-4055, 6690]];
export const tileUrl = () => getCdnUrl2('assets/map/satelite/{z}/{x}/{y}.jpg');
export const toLatLng = (p: { x: number; y: number }): L.LatLngTuple => [p.y, p.x];
