// src/routes/students.js
import { Router } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import {
  validateBody, validateQuery,
  createStudentSchema, assignStudentStopSchema, paginationSchema,
} from '../validators/index.js';
import {
  getStudents, getStudentById, createStudent, updateStudentStop,
} from '../services/supabase.js';
import { ok, created, notFound, serverError } from '../utils/response.js';
import { createLogger } from '../services/logger.js';

const router = Router();
const log = createLogger('routes.students');

router.use(authMiddleware);
router.use(requireRole('admin'));

// GET /api/students
router.get('/', validateQuery(paginationSchema), async (req, res) => {
  const { limit, offset } = req.validated;
  const { data, error, count } = await getStudents({ tenantId: req.user.tenantId, limit, offset });
  if (error) return serverError(res, 'Failed to fetch students', error);
  return ok(res, { students: data, total: count, limit, offset }, 'Students fetched');
});

// GET /api/students/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await getStudentById(req.params.id, req.user.tenantId);
  if (error || !data) return notFound(res, 'Student not found');
  return ok(res, data, 'Student fetched');
});

// POST /api/students
router.post('/', strictLimiter, validateBody(createStudentSchema), async (req, res) => {
  const { parent_id, full_name, grade } = req.validated;
  const { data, error } = await createStudent({
    tenantId: req.user.tenantId,
    parentId: parent_id,
    full_name,
    grade,
  });
  if (error) return serverError(res, 'Failed to create student', error);
  log.info({ studentId: data.id, userId: req.user.id }, 'Student created');
  return created(res, data, 'Student created successfully');
});

// PUT /api/students/:id/stops  — assign student to a stop
router.put('/:id/stops', validateBody(assignStudentStopSchema), async (req, res) => {
  const { data, error } = await updateStudentStop({
    tenantId: req.user.tenantId,
    studentId: req.params.id,
    stopId: req.validated.stop_id,
  });
  if (error) return serverError(res, 'Failed to assign student to stop', error);
  log.info({ studentId: req.params.id, stopId: req.validated.stop_id, userId: req.user.id }, 'Student stop assigned');
  return ok(res, data, 'Student stop assigned successfully');
});

export default router;
