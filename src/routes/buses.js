// src/routes/buses.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import { validateBody, validateQuery, createBusSchema, updateBusSchema, paginationSchema } from '../validators/index.js';
import { getBuses, getBusById, createBus, updateBus, deleteBus } from '../services/supabase.js';
import { ok, created, notFound, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.buses');

router.use(authMiddleware);
router.use(requireRole('admin'));

// GET /api/buses
router.get('/', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getBuses({ tenantId: req.user.tenantId, limit, offset });
  if (error) return serverError(res, 'Failed to fetch buses', error);
  return ok(res, { buses: data, total: count, limit, offset }, 'Buses fetched');
});

// GET /api/buses/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await getBusById(req.params.id, req.user.tenantId);
  if (error || !data) return notFound(res, 'Bus not found');
  return ok(res, data, 'Bus fetched');
});

// POST /api/buses
router.post('/', strictLimiter, validateBody(createBusSchema), async (req, res) => {
  const { data, error } = await createBus({ tenantId: req.user.tenantId, ...req.validated });
  if (error) return serverError(res, 'Failed to create bus', error);
  log.info({ busId: data.id, userId: req.user.id }, 'Bus created');
  return created(res, data, 'Bus created successfully');
});

// PUT /api/buses/:id
router.put('/:id', validateBody(updateBusSchema), async (req, res) => {
  const { data, error } = await updateBus(req.params.id, req.user.tenantId, req.validated);
  if (error || !data) return notFound(res, 'Bus not found or update failed');
  log.info({ busId: req.params.id, userId: req.user.id }, 'Bus updated');
  return ok(res, data, 'Bus updated successfully');
});

// DELETE /api/buses/:id  (soft delete — sets is_active = false)
router.delete('/:id', async (req, res) => {
  const { error } = await deleteBus(req.params.id, req.user.tenantId);
  if (error) return serverError(res, 'Failed to delete bus', error);
  log.info({ busId: req.params.id, userId: req.user.id }, 'Bus deactivated');
  return ok(res, null, 'Bus deactivated successfully');
});

export default router;
