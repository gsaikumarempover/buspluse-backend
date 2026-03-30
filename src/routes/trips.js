// src/routes/trips.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter, gpsLimiter } from '../middleware/rateLimiter.js';
import {
  validateBody, validateQuery,
  createTripSchema, patchTripSchema, etaQuerySchema, paginationSchema,
} from '../validators/index.js';
import { getTrips, getTripById, createTrip, updateTrip } from '../services/supabase.js';
import { getTripLocation } from '../services/redis.js';
import { haversineMeters, calculateEta } from '../utils/geo.js';
import { getStopById } from '../services/supabase.js';
import { ok, created, notFound, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.trips');

router.use(authMiddleware);

// GET /api/trips  — admin + driver
router.get(
  '/',
  requireRole('admin', 'driver'),
  validateQuery(paginationSchema),
  async (req, res) => {
    const { limit, offset, status } = req.validated;
    const tenantId = req.user.tenantId;
    const { data, error, count } = await getTrips({ tenantId, status, limit, offset });
    if (error) return serverError(res, 'Failed to fetch trips', error);
    return ok(res, { trips: data, total: count, limit, offset }, 'Trips fetched');
  },
);

// GET /api/trips/active  — admin only
router.get('/active', requireRole('admin'), async (req, res) => {
  const { data, error } = await getTrips({ tenantId: req.user.tenantId, status: 'active', limit: 100, offset: 0 });
  if (error) return serverError(res, 'Failed to fetch active trips', error);
  return ok(res, data, 'Active trips fetched');
});

// POST /api/trips  — admin only
router.post('/', requireRole('admin'), strictLimiter, validateBody(createTripSchema), async (req, res) => {
  const { route_id, bus_id, driver_id, direction, scheduled_at } = req.validated;
  const { data, error } = await createTrip({
    tenant_id: req.user.tenantId, route_id, bus_id, driver_id, direction,
    scheduled_at: scheduled_at || null, status: 'scheduled',
  });
  if (error) return serverError(res, 'Failed to create trip', error);
  log.info({ tripId: data.id, userId: req.user.id }, 'Trip created');
  return created(res, data, 'Trip created successfully');
});

// GET /api/trips/:id  — admin + driver
router.get('/:id', requireRole('admin', 'driver'), async (req, res) => {
  const { data, error } = await getTripById(req.params.id, req.user.tenantId);
  if (error || !data) return notFound(res, 'Trip not found');
  // Merge live location from Redis
  const loc = await getTripLocation(req.params.id);
  return ok(res, { ...data, liveLocation: loc || null }, 'Trip fetched');
});

// PATCH /api/trips/:id  — admin only
router.patch('/:id', requireRole('admin'), validateBody(patchTripSchema), async (req, res) => {
  const { error } = await updateTrip(req.params.id, req.user.tenantId, req.validated);
  if (error) return serverError(res, 'Failed to update trip', error);
  const { data } = await getTripById(req.params.id, req.user.tenantId);
  log.info({ tripId: req.params.id, userId: req.user.id }, 'Trip patched');
  return ok(res, data, 'Trip updated successfully');
});

// DELETE /api/trips/:id  — admin only (cancel)
router.delete('/:id', requireRole('admin'), async (req, res) => {
  const { error } = await updateTrip(req.params.id, req.user.tenantId, { status: 'cancelled' });
  if (error) return serverError(res, 'Failed to cancel trip', error);
  log.info({ tripId: req.params.id, userId: req.user.id }, 'Trip cancelled');
  return ok(res, null, 'Trip cancelled successfully');
});

// GET /api/trips/:id/eta?stopId=uuid  — admin + driver + parent
router.get('/:tripId/eta', gpsLimiter, validateQuery(etaQuerySchema), async (req, res) => {
  const { tripId } = req.params;
  const { stopId } = req.validated;
  const location = await getTripLocation(tripId);
  if (!location) {
    return ok(res, { eta: null, message: 'Bus location not available — trip may not be active' }, 'ETA unavailable');
  }
  const { data: stop, error } = await getStopById(stopId, req.user.tenantId);
  if (error || !stop) return notFound(res, 'Stop not found');
  const distanceM = haversineMeters(location.lat, location.lng, stop.lat, stop.lng);
  const distanceKm = distanceM / 1000;
  const etaMinutes = calculateEta(distanceKm, location.speed_kmh);
  return ok(res, {
    eta: etaMinutes,
    distanceKm: parseFloat(distanceKm.toFixed(2)),
    busLat: location.lat,
    busLng: location.lng,
    busSpeed: location.speed_kmh ?? null,
    stopName: stop.name,
    updatedAt: location.updatedAt,
  }, 'ETA calculated');
});

export default router;
