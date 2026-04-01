// src/routes/driver.js
// Mobile-safe driver REST API — Socket.IO remains primary for GPS/trip lifecycle
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import { getDriverCurrentTrip, getDriverStartableTrip, updateTrip } from '../services/supabase.js';
import { addActiveTrip, removeActiveTrip, clearTripCache } from '../services/redis.js';
import { dispatchAlert } from '../services/alerts.js';
import { ok, notFound, serverError, fail } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.driver');

router.use(authMiddleware);
router.use(requireRole('driver'));

// GET /api/driver/current-trip
// Returns the driver's currently scheduled or active trip
router.get('/current-trip', async (req, res) => {
  try {
    const { data, error } = await getDriverCurrentTrip(req.user.id, req.user.tenantId);
    if (error || !data) return ok(res, { trip: null }, 'No current trip found');
    return ok(res, { trip: data }, 'Current trip fetched');
  } catch (err) {
    log.error({ err, userId: req.user.id }, 'Failed to fetch driver current trip');
    return serverError(res, 'Failed to fetch current trip', err);
  }
});

// POST /api/driver/start-trip
// REST alternative to socket start_trip event
router.post('/start-trip', strictLimiter, async (req, res) => {
  const { tripId } = req.body;
  if (!tripId) return fail(res, 'tripId is required');

  const { data: trip, error: tripError } = await getDriverStartableTrip(
    tripId,
    req.user.id,
    req.user.tenantId,
  );
  if (tripError) return serverError(res, 'Failed to validate trip', tripError);
  if (!trip) {
    return notFound(res, 'Trip is not assigned to this driver or is no longer eligible to start');
  }
  if (trip.status === 'active') {
    return ok(res, { tripId, status: 'active' }, 'Trip is already active');
  }

  const { error: dbError } = await updateTrip(tripId, req.user.tenantId, {
    status: 'active',
    started_at: new Date().toISOString(),
  });
  if (dbError) return serverError(res, 'Failed to start trip', dbError);

  await addActiveTrip(req.user.tenantId, tripId);
  await dispatchAlert({
    tenantId: req.user.tenantId, tripId, stopId: null,
    type: 'trip_started', message: "Your child's bus has started its route",
  });

  log.info({ tripId, driverId: req.user.id }, 'Trip started via REST');
  return ok(res, { tripId, status: 'active' }, 'Trip started successfully');
});

// POST /api/driver/end-trip
// REST alternative to socket end_trip event
router.post('/end-trip', strictLimiter, async (req, res) => {
  const { tripId } = req.body;
  if (!tripId) return fail(res, 'tripId is required');

  const { error: dbError } = await updateTrip(tripId, req.user.tenantId, {
    status: 'completed',
    completed_at: new Date().toISOString(),
  });
  if (dbError) return serverError(res, 'Failed to end trip', dbError);

  await removeActiveTrip(req.user.tenantId, tripId);
  await clearTripCache(tripId);
  await dispatchAlert({
    tenantId: req.user.tenantId, tripId, stopId: null,
    type: 'trip_completed', message: "Your child's bus has completed its route",
  });

  log.info({ tripId, driverId: req.user.id }, 'Trip ended via REST');
  return ok(res, { tripId, status: 'completed' }, 'Trip ended successfully');
});

export default router;
