// src/utils/geo.js
import { config } from '../config/index.js';

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6_371_000;
  const toRad = (d) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1), phi2 = toRad(lat2);
  const deltaPhi = toRad(lat2 - lat1);
  const deltaLambda = toRad(lng2 - lng1);
  const a = Math.sin(deltaPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateEta(distanceKm, realtimeSpeedKmh) {
  if (distanceKm <= 0) return 0;
  const DEFAULT_SPEED = config.gps.defaultSpeedKmh;
  const MAX_PLAUSIBLE_SPEED = 120;
  const DWELL_BUFFER = 1.15;
  let speedKmh = DEFAULT_SPEED;
  if (typeof realtimeSpeedKmh === 'number' && realtimeSpeedKmh > 0 && realtimeSpeedKmh <= MAX_PLAUSIBLE_SPEED) {
    speedKmh = realtimeSpeedKmh;
  }
  return Math.ceil((distanceKm / speedKmh) * 60 * DWELL_BUFFER);
}
