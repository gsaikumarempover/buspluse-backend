// src/routes/users.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import {
  validateBody, validateQuery,
  createDriverSchema, createParentSchema, paginationSchema,
} from '../validators/index.js';
import {
  getUsers, getUserById, createAuthUser, createPublicUser, deleteUser,
} from '../services/supabase.js';
import { ok, created, notFound, serverError, fail } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.users');

router.use(authMiddleware);
router.use(requireRole('admin'));

// ─── DRIVERS ─────────────────────────────────────────────────────────────────

// GET /api/users/drivers
router.get('/drivers', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getUsers({ tenantId: req.user.tenantId, role: 'driver', limit, offset });
  if (error) return serverError(res, 'Failed to fetch drivers', error);
  return ok(res, { drivers: data, total: count, limit, offset }, 'Drivers fetched');
});

// GET /api/users/drivers/:id
router.get('/drivers/:id', async (req, res) => {
  const { data, error } = await getUserById(req.params.id, req.user.tenantId);
  if (error || !data || data.role !== 'driver') return notFound(res, 'Driver not found');
  return ok(res, data, 'Driver fetched');
});

// POST /api/users/drivers
router.post('/drivers', strictLimiter, validateBody(createDriverSchema), async (req, res) => {
  const { email, password, full_name, phone } = req.validated;
  let authUserId = null;

  try {
    const { data: authData, error: authError } = await createAuthUser({
      email, password, fullName: full_name, phone, role: 'driver', tenantId: req.user.tenantId,
    });
    if (authError || !authData?.user?.id) return fail(res, authError?.message || 'Failed to create auth user');
    authUserId = authData.user.id;

    const { data: publicUser, error: publicError } = await createPublicUser({
      userId: authUserId, fullName: full_name, phone, role: 'driver', tenantId: req.user.tenantId,
    });
    if (publicError) throw publicError;

    log.info({ userId: authUserId, email }, 'Driver created');
    return created(res, { id: publicUser.id, email, full_name: publicUser.full_name, phone: publicUser.phone, role: 'driver', is_active: true }, 'Driver created successfully');
  } catch (err) {
    // Rollback auth user if public record failed
    if (authUserId) {
      const { deleteAuthUser } = await import('../services/supabase.js');
      await deleteAuthUser(authUserId).catch(() => {});
    }
    log.error({ err, email }, 'Driver creation failed');
    return serverError(res, 'Failed to create driver', err);
  }
});

// DELETE /api/users/drivers/:id  (soft delete)
router.delete('/drivers/:id', async (req, res) => {
  const { error } = await deleteUser(req.params.id, req.user.tenantId);
  if (error) return serverError(res, 'Failed to deactivate driver', error);
  return ok(res, null, 'Driver deactivated successfully');
});

// ─── PARENTS ──────────────────────────────────────────────────────────────────

// GET /api/users/parents
router.get('/parents', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getUsers({ tenantId: req.user.tenantId, role: 'parent', limit, offset });
  if (error) return serverError(res, 'Failed to fetch parents', error);
  return ok(res, { parents: data, total: count, limit, offset }, 'Parents fetched');
});

// GET /api/users/parents/:id
router.get('/parents/:id', async (req, res) => {
  const { data, error } = await getUserById(req.params.id, req.user.tenantId);
  if (error || !data || data.role !== 'parent') return notFound(res, 'Parent not found');
  return ok(res, data, 'Parent fetched');
});

// POST /api/users/parents
router.post('/parents', strictLimiter, validateBody(createParentSchema), async (req, res) => {
  const { email, password, full_name, phone } = req.validated;
  let authUserId = null;

  try {
    const { data: authData, error: authError } = await createAuthUser({
      email, password, fullName: full_name, phone, role: 'parent', tenantId: req.user.tenantId,
    });
    if (authError || !authData?.user?.id) return fail(res, authError?.message || 'Failed to create auth user');
    authUserId = authData.user.id;

    const { data: publicUser, error: publicError } = await createPublicUser({
      userId: authUserId, fullName: full_name, phone, role: 'parent', tenantId: req.user.tenantId,
    });
    if (publicError) throw publicError;

    log.info({ userId: authUserId, email }, 'Parent created');
    return created(res, { id: publicUser.id, email, full_name: publicUser.full_name, phone: publicUser.phone, role: 'parent', is_active: true }, 'Parent created successfully');
  } catch (err) {
    if (authUserId) {
      const { deleteAuthUser } = await import('../services/supabase.js');
      await deleteAuthUser(authUserId).catch(() => {});
    }
    log.error({ err, email }, 'Parent creation failed');
    return serverError(res, 'Failed to create parent', err);
  }
});

// DELETE /api/users/parents/:id
router.delete('/parents/:id', async (req, res) => {
  const { error } = await deleteUser(req.params.id, req.user.tenantId);
  if (error) return serverError(res, 'Failed to deactivate parent', error);
  return ok(res, null, 'Parent deactivated successfully');
});

export default router;
