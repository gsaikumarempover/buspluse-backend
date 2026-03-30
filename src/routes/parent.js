// src/routes/parent.js
// Mobile-safe parent API — NO direct Supabase access from mobile app
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { gpsLimiter } from '../middleware/rateLimiter.js';
import { getParentChildren, getActiveTripForParent, getParentAlerts } from '../services/supabase.js';
import { getTripLocation } from '../services/redis.js';
import { ok, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.parent');

router.use(authMiddleware);
router.use(requireRole('parent'));

// GET /api/parent/children
// Returns the parent's children with their assigned stop and route
router.get('/children', async (req, res) => {
  const { data, error } = await getParentChildren(req.user.id, req.user.tenantId);
  if (error) return serverError(res, 'Failed to fetch children', error);
  return ok(res, { children: data || [] }, 'Children fetched');
});

// GET /api/parent/active-trip
// Returns the currently active trip on any route where this parent's child has a stop
router.get('/active-trip', async (req, res) => {
  try {
    const { data, error } = await getActiveTripForParent(req.user.id, req.user.tenantId);
    if (error) return ok(res, { trip: null }, 'No active trip found');
    return ok(res, { trip: data || null }, 'Active trip fetched');
  } catch (err) {
    log.error({ err, userId: req.user.id }, 'Failed to fetch active trip for parent');
    return serverError(res, 'Failed to fetch active trip', err);
  }
});

// GET /api/parent/bus-location?tripId=uuid
// Returns live bus location from Redis for a specific trip
router.get('/bus-location', gpsLimiter, async (req, res) => {
  const { tripId } = req.query;
  if (!tripId) return ok(res, { location: null }, 'tripId query param is required');
  const location = await getTripLocation(tripId);
  return ok(
    res,
    { location: location || null, available: !!location },
    location ? 'Bus location fetched' : 'Bus location not available',
  );
});

// GET /api/parent/alerts
// Returns alerts targeted to this parent (bus_arrived, bus_approaching, trip_started, trip_completed)
router.get('/alerts', async (req, res) => {
  const { data, error } = await getParentAlerts(req.user.id, req.user.tenantId, 30);
  if (error) return serverError(res, 'Failed to fetch alerts', error);
  return ok(res, { alerts: data || [] }, 'Alerts fetched');
});

export default router;
