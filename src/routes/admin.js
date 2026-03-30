// src/routes/admin.js
import { Router } from 'express';
import { config } from '../config/index.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import { validateBody, bootstrapAdminSchema } from '../validators/index.js';
import {
  createAuthAdminUser, createPublicAdminUser, createTenant,
  deleteAuthUser, deleteTenant, getBootstrapState,
} from '../services/supabase.js';
import { ok, created, fail, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.admin');

function verifyBootstrapSecret(req, res, next) {
  if (!config.bootstrap.secret) {
    return res.status(503).json({ success: false, message: 'Admin bootstrap is disabled on this server' });
  }
  const providedSecret = req.headers['x-bootstrap-secret'];
  if (typeof providedSecret !== 'string' || providedSecret !== config.bootstrap.secret) {
    log.warn({ ip: req.ip }, 'Bootstrap rejected - invalid secret');
    return res.status(403).json({ success: false, message: 'Invalid bootstrap secret' });
  }
  next();
}

// POST /api/admin/bootstrap
router.post('/bootstrap', strictLimiter, verifyBootstrapSecret, validateBody(bootstrapAdminSchema), async (req, res) => {
  const { email, password, full_name, tenant_name, phone } = req.validated;

  const { data: bootstrapState, error: stateError } = await getBootstrapState();
  if (stateError) return serverError(res, 'Failed to inspect bootstrap state', stateError);
  if (bootstrapState.publicUserCount > 0 || bootstrapState.tenantCount > 0 || bootstrapState.authUserCount > 0) {
    return res.status(409).json({ success: false, message: 'Bootstrap is only allowed on a brand-new system', error: { details: bootstrapState } });
  }

  let tenantId = null;
  let authUserId = null;

  try {
    const { data: tenant, error: tenantError } = await createTenant(tenant_name);
    if (tenantError) return fail(res, tenantError.message);
    tenantId = tenant.id;

    const { data: authData, error: authError } = await createAuthAdminUser({ email, password, fullName: full_name, phone, tenantId });
    if (authError || !authData?.user?.id) {
      await deleteTenant(tenantId);
      return fail(res, authError?.message || 'Failed to create auth user');
    }
    authUserId = authData.user.id;

    const { data: publicUser, error: publicUserError } = await createPublicAdminUser({ userId: authUserId, fullName: full_name, phone, tenantId });
    if (publicUserError) throw publicUserError;

    log.info({ authUserId, tenantId, email }, 'Bootstrap completed');
    return created(res, {
      tenant, admin: { id: publicUser.id, email, full_name: publicUser.full_name, phone: publicUser.phone, role: 'admin', tenant_id: tenantId, is_active: true },
    }, 'Initial admin created successfully');
  } catch (err) {
    if (authUserId) await deleteAuthUser(authUserId).catch(() => {});
    if (tenantId) await deleteTenant(tenantId).catch(() => {});
    log.error({ err, tenantId, authUserId }, 'Bootstrap failure');
    return serverError(res, 'Failed to bootstrap initial admin', err);
  }
});

export default router;
