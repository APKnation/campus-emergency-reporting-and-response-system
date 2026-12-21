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

export interface Fix extends LatLng {
  /** Radius in metres within which the real position probably lies. */
  accuracy: number;
}

/** Places ordered by distance, closest first. */
export function nearestPlaces<T extends { latitude: number; longitude: number }>(places: T[], point: LatLng, count = 3): { place: T; meters: number }[] {
  return places
    .map((place) => ({ place, meters: distanceMeters(point, { lat: place.latitude, lng: place.longitude }) }))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, count);
}

/**
 * The most accurate GPS fix available. The first reading is often a rough Wi-Fi or mobile-network guess,
 * so this keeps listening and settles on the best reading, stopping early once it is precise enough.
 */
export function bestPosition(timeoutMs = 15000, goodEnoughMeters = 20, onUpdate?: (fix: Fix) => void): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('unsupported'));
    let best: Fix | null = null;
    let lastError: GeolocationPositionError | null = null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(lastError ?? new Error('timeout'));
    };
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        if (!best || fix.accuracy < best.accuracy) {
          best = fix;
          onUpdate?.(fix);
        }
        if (best.accuracy <= goodEnoughMeters) finish();
      },
      (err) => {
        lastError = err;
        if (err.code === err.PERMISSION_DENIED) finish();
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
    const timer = setTimeout(finish, timeoutMs);
  });
}

export const accuracyText = (m: number): string => `±${Math.round(m)} m`;
