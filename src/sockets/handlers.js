// src/sockets/handlers.js
import { enqueueGps } from '../services/gpsQueue.js';
import { setTripLocation, addActiveTrip, removeActiveTrip, clearTripCache } from '../services/redis.js';
import { updateTrip, getTripById, getDriverStartableTrip } from '../services/supabase.js';
import { dispatchAlert } from '../services/alerts.js';
import { checkGeofence } from '../services/geofence.js';
import { registerTenant } from './broadcastLoop.js';
import {
  validateWsPayload, joinDriverSchema, startTripSchema, endTripSchema,
  subscribeTripSchema, sendLocationSchema,
} from '../validators/index.js';
import { createLogger } from '../services/logger.js';

const log = createLogger('sockets');

function emitError(socket, event, message) {
  log.warn({ event, message, userId: socket.user?.id }, 'Socket event error');
  socket.emit('error', { event, message });
}

export function registerSocketHandlers(socket, io) {
  const { id: userId, role, tenantId } = socket.user;

  socket.join(`user:${userId}`);
  log.info({ socketId: socket.id, userId, role, tenantId }, 'Socket connected');

  // ── join_driver ────────────────────────────────────────────────────────────
  socket.on('join_driver', (payload) => {
    if (role !== 'driver') return emitError(socket, 'join_driver', 'Unauthorized: driver role required');
    const { success, data, error } = validateWsPayload(joinDriverSchema, payload);
    if (!success) return emitError(socket, 'join_driver', error);
    socket.tripId = data.tripId;
    socket.join(`trip:${data.tripId}`);
    socket.join(`admin:${tenantId}`);
    registerTenant(tenantId);
    log.info({ userId, tripId: data.tripId, tenantId }, 'Driver joined trip room');
    socket.emit('join_driver_ack', { tripId: data.tripId, status: 'joined' });
  });

  // ── start_trip ─────────────────────────────────────────────────────────────
  socket.on('start_trip', async (payload) => {
    if (role !== 'driver') return emitError(socket, 'start_trip', 'Unauthorized');
    const { success, data, error } = validateWsPayload(startTripSchema, payload);
    if (!success) return emitError(socket, 'start_trip', error);
    const { tripId } = data;
    try {
      const { data: trip, error: tripError } = await getDriverStartableTrip(tripId, userId, tenantId);
      if (tripError) return emitError(socket, 'start_trip', 'Trip validation failed: ' + tripError.message);
      if (!trip) return emitError(socket, 'start_trip', 'Trip is not assigned to this driver or is no longer eligible to start');
      if (trip.status === 'active') {
        socket.emit('start_trip_ack', { tripId, status: 'active' });
        return;
      }

      const { error: dbError } = await updateTrip(tripId, tenantId, { status: 'active', started_at: new Date().toISOString() });
      if (dbError) return emitError(socket, 'start_trip', 'DB error: ' + dbError.message);
      await addActiveTrip(tenantId, tripId);
      registerTenant(tenantId);
      io.to(`admin:${tenantId}`).emit('trip_started', { tripId, driverId: userId });
      socket.emit('start_trip_ack', { tripId });
      log.info({ userId, tripId, tenantId }, 'Trip started');
      await dispatchAlert({ tenantId, tripId, stopId: null, type: 'trip_started', message: "Your child's bus has started its route" });
    } catch (err) {
      log.error({ err, tripId }, 'start_trip handler error');
      emitError(socket, 'start_trip', 'Internal error');
    }
  });

  // ── send_location ──────────────────────────────────────────────────────────
  socket.on('send_location', async (payload) => {
    if (role !== 'driver') return emitError(socket, 'send_location', 'Unauthorized');
    const { success, data, error } = validateWsPayload(sendLocationSchema, payload);
    if (!success) return emitError(socket, 'send_location', error);
    const { tripId, lat, lng, speed_kmh, heading, accuracy_m } = data;
    const now = new Date().toISOString();
    try {
      await setTripLocation(tripId, { lat, lng, speed_kmh, heading, accuracy_m, updatedAt: now });
      enqueueGps({ tenant_id: tenantId, trip_id: tripId, lat, lng, speed_kmh: speed_kmh ?? null, heading: heading ?? null, accuracy_m: accuracy_m ?? null, recorded_at: now });
      getTripById(tripId, tenantId).then(({ data: trip }) => {
        if (trip?.route_id) return checkGeofence({ tripId, routeId: trip.route_id, tenantId, lat, lng });
      }).catch((err) => log.error({ err, tripId }, 'Geofence check failed'));
    } catch (err) {
      log.error({ err, tripId }, 'send_location handler error');
    }
  });

  // ── subscribe_trip ─────────────────────────────────────────────────────────
  socket.on('subscribe_trip', async (payload) => {
    const { success, data, error } = validateWsPayload(subscribeTripSchema, payload);
    if (!success) return emitError(socket, 'subscribe_trip', error);
    const { tripId } = data;
    try {
      const { data: trip, error: dbError } = await getTripById(tripId, tenantId);
      if (dbError || !trip) return emitError(socket, 'subscribe_trip', 'Trip not found');
      if (trip.status !== 'active') return emitError(socket, 'subscribe_trip', 'Trip is not active');
      socket.join(`trip:${tripId}`);
      socket.emit('subscribe_trip_ack', { tripId });
      const { getTripLocation } = await import('../services/redis.js');
      const loc = await getTripLocation(tripId);
      if (loc) socket.emit('location_update', { tripId, ...loc });
      log.info({ userId, role, tripId }, 'Subscribed to trip');
    } catch (err) {
      log.error({ err, tripId }, 'subscribe_trip handler error');
      emitError(socket, 'subscribe_trip', 'Internal error');
    }
  });

  // ── join_admin ─────────────────────────────────────────────────────────────
  socket.on('join_admin', () => {
    if (role !== 'admin') return emitError(socket, 'join_admin', 'Unauthorized: admin role required');
    socket.join(`admin:${tenantId}`);
    socket.emit('join_admin_ack', { tenantId });
    log.info({ userId, tenantId }, 'Admin joined fleet room');
  });

  // ── end_trip ───────────────────────────────────────────────────────────────
  socket.on('end_trip', async (payload) => {
    if (role !== 'driver') return emitError(socket, 'end_trip', 'Unauthorized');
    const { success, data, error } = validateWsPayload(endTripSchema, payload);
    if (!success) return emitError(socket, 'end_trip', error);
    const { tripId } = data;
    try {
      const { error: dbError } = await updateTrip(tripId, tenantId, { status: 'completed', completed_at: new Date().toISOString() });
      if (dbError) return emitError(socket, 'end_trip', 'DB error: ' + dbError.message);
      await removeActiveTrip(tenantId, tripId);
      await clearTripCache(tripId);
      io.to(`trip:${tripId}`).emit('trip_completed', { tripId });
      io.to(`admin:${tenantId}`).emit('trip_completed', { tripId });
      socket.emit('end_trip_ack', { tripId });
      log.info({ userId, tripId, tenantId }, 'Trip completed');
      await dispatchAlert({ tenantId, tripId, stopId: null, type: 'trip_completed', message: "Your child's bus has completed its route" });
    } catch (err) {
      log.error({ err, tripId }, 'end_trip handler error');
      emitError(socket, 'end_trip', 'Internal error');
    }
  });

  socket.on('disconnect', (reason) => log.info({ userId, role, tenantId, reason }, 'Socket disconnected'));
  socket.on('error', (err) => log.error({ err, userId, role }, 'Socket error event'));
}
