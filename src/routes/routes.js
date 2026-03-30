// src/routes/routes.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import {
  validateBody, validateQuery,
  createRouteSchema, createStopSchema, paginationSchema,
} from '../validators/index.js';
import {
  getRoutes, getRouteById, createRoute, updateRoute,
  getStopsForRoute, createStop, updateStop,
} from '../services/supabase.js';
import { ok, created, notFound, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.routes');

router.use(authMiddleware);
router.use(requireRole('admin'));

// GET /api/routes
router.get('/', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getRoutes({ tenantId: req.user.tenantId, limit, offset });
  if (error) return serverError(res, 'Failed to fetch routes', error);
  return ok(res, { routes: data, total: count, limit, offset }, 'Routes fetched');
});

// GET /api/routes/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await getRouteById(req.params.id, req.user.tenantId);
  if (error || !data) return notFound(res, 'Route not found');
  return ok(res, data, 'Route fetched');
});

// POST /api/routes
router.post('/', strictLimiter, validateBody(createRouteSchema), async (req, res) => {
  const { data, error } = await createRoute({ tenantId: req.user.tenantId, ...req.validated });
  if (error) return serverError(res, 'Failed to create route', error);
  log.info({ routeId: data.id, userId: req.user.id }, 'Route created');
  return created(res, data, 'Route created successfully');
});

// PUT /api/routes/:id
router.put('/:id', validateBody(createRouteSchema.partial()), async (req, res) => {
  const { data, error } = await updateRoute(req.params.id, req.user.tenantId, req.validated);
  if (error || !data) return notFound(res, 'Route not found or update failed');
  log.info({ routeId: req.params.id, userId: req.user.id }, 'Route updated');
  return ok(res, data, 'Route updated successfully');
});

// GET /api/routes/:id/stops
router.get('/:id/stops', async (req, res) => {
  const { data, error } = await getStopsForRoute(req.params.id, req.user.tenantId);
  if (error) return serverError(res, 'Failed to fetch stops', error);
  return ok(res, { stops: data, total: data?.length ?? 0 }, 'Stops fetched');
});

// POST /api/routes/:id/stops
router.post('/:id/stops', strictLimiter, validateBody(createStopSchema), async (req, res) => {
  const { data, error } = await createStop({
    tenantId: req.user.tenantId,
    routeId: req.params.id,
    ...req.validated,
  });
  if (error) return serverError(res, 'Failed to create stop', error);
  log.info({ stopId: data.id, routeId: req.params.id, userId: req.user.id }, 'Stop created');
  return created(res, data, 'Stop created successfully');
});

// PUT /api/routes/:routeId/stops/:stopId
router.put('/:routeId/stops/:stopId', validateBody(createStopSchema.partial()), async (req, res) => {
  const { data, error } = await updateStop(req.params.stopId, req.user.tenantId, req.validated);
  if (error || !data) return notFound(res, 'Stop not found or update failed');
  log.info({ stopId: req.params.stopId, routeId: req.params.routeId, userId: req.user.id }, 'Stop updated');
  return ok(res, data, 'Stop updated successfully');
});

export default router;
