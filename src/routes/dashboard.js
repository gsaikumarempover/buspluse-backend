// src/routes/dashboard.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { getDashboardStats, getActiveTripsForAdmin } from '../services/supabase.js';
import { getTripLocation } from '../services/redis.js';
import { ok, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.dashboard');

router.use(authMiddleware);
router.use(requireRole('admin'));

// GET /api/dashboard/stats
router.get('/stats', async (req, res) => {
  try {
    const stats = await getDashboardStats(req.user.tenantId);
    return ok(res, stats, 'Dashboard stats fetched');
  } catch (err) {
    log.error({ err }, 'Failed to fetch dashboard stats');
    return serverError(res, 'Failed to fetch dashboard stats', err);
  }
});

// GET /api/dashboard/active-trips
// Returns active trips with last known location merged from Redis
router.get('/active-trips', async (req, res) => {
  try {
    const { data, error } = await getActiveTripsForAdmin(req.user.tenantId);
    if (error) return serverError(res, 'Failed to fetch active trips', error);

    // Merge Redis live location into each trip
    const enriched = await Promise.all(
      (data || []).map(async (trip) => {
        const loc = await getTripLocation(trip.id);
        return { ...trip, liveLocation: loc || null };
      }),
    );

    return ok(res, enriched, 'Active trips fetched');
  } catch (err) {
    log.error({ err }, 'Failed to fetch active trips');
    return serverError(res, 'Failed to fetch active trips', err);
  }
});

export default router;
