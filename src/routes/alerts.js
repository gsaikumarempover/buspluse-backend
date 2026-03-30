// src/routes/alerts.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { validateQuery, paginationSchema } from '../validators/index.js';
import { getAlerts, markAlertRead } from '../services/supabase.js';
import { ok, notFound, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.alerts');

router.use(authMiddleware);
router.use(requireRole('admin'));

// GET /api/alerts
router.get('/', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getAlerts({ tenantId: req.user.tenantId, limit, offset });
  if (error) return serverError(res, 'Failed to fetch alerts', error);
  return ok(res, { alerts: data, total: count, limit, offset }, 'Alerts fetched');
});

// PATCH /api/alerts/:id/read
router.patch('/:id/read', async (req, res) => {
  const { data, error } = await markAlertRead(req.params.id, req.user.tenantId);
  if (error || !data) return notFound(res, 'Alert not found');
  log.info({ alertId: req.params.id, userId: req.user.id }, 'Alert marked read');
  return ok(res, data, 'Alert marked as read');
});

export default router;
