export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** The closest place to a point, with its distance in metres. */
export function nearestPlace<T extends { latitude: number; longitude: number }>(places: T[], point: LatLng): { place: T; meters: number } | null {
  let best: { place: T; meters: number } | null = null;
  for (const place of places) {
    const meters = distanceMeters(point, { lat: place.latitude, lng: place.longitude });
    if (!best || meters < best.meters) best = { place, meters };
  }
  return best;
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters / 5) * 5 || 5} m` : `${(meters / 1000).toFixed(1)} km`;
}
