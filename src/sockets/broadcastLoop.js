// src/sockets/broadcastLoop.js
import { getActiveTrips, getTripLocation } from '../services/redis.js';
import { config } from '../config/index.js';
import { createLogger } from '../services/logger.js';

const log = createLogger('broadcastLoop');
const activeTenants = new Set();
let broadcastTimer = null;
let _io = null;

export function setBroadcastIo(io) { _io = io; }
export function registerTenant(tenantId) { activeTenants.add(tenantId); }

export function startBroadcastLoop() {
  if (broadcastTimer) return;
  broadcastTimer = setInterval(broadcastAll, config.gps.broadcastIntervalMs);
  if (broadcastTimer.unref) broadcastTimer.unref();
  log.info({ intervalMs: config.gps.broadcastIntervalMs }, 'Broadcast loop started');
}

export function stopBroadcastLoop() {
  if (broadcastTimer) { clearInterval(broadcastTimer); broadcastTimer = null; }
}

async function broadcastAll() {
  if (!_io || activeTenants.size === 0) return;
  for (const tenantId of [...activeTenants]) {
    try {
      const tripIds = await getActiveTrips(tenantId);
      for (const tripId of tripIds) {
        const location = await getTripLocation(tripId);
        if (!location) continue;
        _io.to(`trip:${tripId}`).emit('location_update', {
          tripId, lat: location.lat, lng: location.lng,
          speed_kmh: location.speed_kmh ?? null, heading: location.heading ?? null,
          updatedAt: location.updatedAt,
        });
      }
    } catch (err) {
      log.error({ err, tenantId }, 'Broadcast loop error for tenant');
    }
  }
}
