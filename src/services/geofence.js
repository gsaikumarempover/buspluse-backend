// src/services/geofence.js
import { getStopsForRoute } from './supabase.js';
import { getCachedStops, setCachedStops, getStopState, setStopState } from './redis.js';
import { haversineMeters } from '../utils/geo.js';
import { dispatchAlert } from './alerts.js';
import { config } from '../config/index.js';
import { createLogger } from './logger.js';

const log = createLogger('geofence');
const APPROACHING_RADIUS = config.gps.approachingRadiusMeters;

export async function checkGeofence({ tripId, routeId, tenantId, lat, lng }) {
  try {
    let stops = await getCachedStops(tripId);
    if (!stops) {
      const { data, error } = await getStopsForRoute(routeId, tenantId);
      if (error) { log.error({ error, routeId }, 'Failed to fetch stops for geofence'); return; }
      stops = data;
      await setCachedStops(tripId, stops);
    }
    if (!stops.length) return;

    const [arrivedIds, approachingIds] = await Promise.all([getStopState(tripId, 'arrived'), getStopState(tripId, 'approaching')]);
    const newArrivedIds = [...arrivedIds];
    const newApproachingIds = [...approachingIds];
    let stateChanged = false;

    for (const stop of stops) {
      const dist = haversineMeters(lat, lng, stop.lat, stop.lng);
      const stopRadius = stop.radius_meters || 50;
      if (dist <= stopRadius && !arrivedIds.includes(stop.id)) {
        newArrivedIds.push(stop.id);
        stateChanged = true;
        dispatchAlert({ tenantId, tripId, stopId: stop.id, type: 'bus_arrived', message: `Bus has arrived at ${stop.name}` }).catch((err) => log.error({ err }, 'dispatchAlert failed'));
      }
      if (dist <= APPROACHING_RADIUS && dist > stopRadius && !approachingIds.includes(stop.id) && !arrivedIds.includes(stop.id)) {
        newApproachingIds.push(stop.id);
        stateChanged = true;
        dispatchAlert({ tenantId, tripId, stopId: stop.id, type: 'bus_approaching', message: `Bus is approaching ${stop.name} (~${Math.round(dist)}m away)` }).catch((err) => log.error({ err }, 'dispatchAlert failed'));
      }
    }
    if (stateChanged) {
      await Promise.all([setStopState(tripId, 'arrived', newArrivedIds), setStopState(tripId, 'approaching', newApproachingIds)]);
    }
  } catch (err) {
    log.error({ err, tripId }, 'Geofence check failed unexpectedly');
  }
}
