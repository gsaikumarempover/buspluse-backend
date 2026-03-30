// src/validators/index.js
import { z } from 'zod';
import { createLogger } from '../services/logger.js';
import { validationError } from '../utils/response.js';

const log = createLogger('validation');
const uuidSchema = z.string().uuid('Must be a valid UUID');
const latSchema = z.number({ required_error: 'lat is required', invalid_type_error: 'lat must be a number' }).min(-90).max(90);
const lngSchema = z.number({ required_error: 'lng is required', invalid_type_error: 'lng must be a number' }).min(-180).max(180);

export const bootstrapAdminSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(12).max(128),
  full_name: z.string().trim().min(2).max(120),
  tenant_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(32).optional().transform(v => v || undefined),
});

export const createBusSchema = z.object({
  license_plate: z.string().trim().min(2).max(20),
  model: z.string().trim().min(1).max(100),
  capacity: z.number().int().min(1).max(200),
  fuel_type: z.string().trim().max(50).optional(),
  gps_installed: z.boolean().optional(),
  last_inspection: z.string().datetime({ offset: true }).optional(),
});

export const updateBusSchema = createBusSchema.partial();

export const createRouteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(1).max(30),
  direction: z.enum(['morning', 'afternoon']),
  school: z.string().trim().max(120).optional(),
  district: z.string().trim().max(120).optional(),
  message: z.string().trim().max(1000).nullable().optional(),
});

export const createStopSchema = z.object({
  name: z.string().trim().min(1).max(120),
  lat: latSchema,
  lng: lngSchema,
  radius_meters: z.number().int().min(10).max(500).optional(),
  sequence: z.number().int().min(0),
});

export const createDriverSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(32).optional(),
});

export const createParentSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(32).optional(),
});

export const createStudentSchema = z.object({
  parent_id: uuidSchema,
  full_name: z.string().trim().min(2).max(120),
  grade: z.string().trim().max(20).optional(),
});

export const assignStudentStopSchema = z.object({
  stop_id: uuidSchema,
});

export const createTripSchema = z.object({
  route_id: uuidSchema,
  bus_id: uuidSchema,
  driver_id: uuidSchema,
  direction: z.enum(['morning', 'afternoon']),
  scheduled_at: z.string().datetime({ message: 'scheduled_at must be an ISO 8601 datetime' }).optional(),
});

export const patchTripSchema = z.object({
  status: z.enum(['scheduled', 'active', 'completed', 'cancelled']).optional(),
  scheduled_at: z.string().datetime().optional(),
});

export const etaQuerySchema = z.object({ stopId: uuidSchema });

export const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

// WebSocket schemas
export const joinDriverSchema = z.object({ tripId: uuidSchema });
export const startTripSchema = z.object({ tripId: uuidSchema });
export const endTripSchema = z.object({ tripId: uuidSchema });
export const subscribeTripSchema = z.object({ tripId: uuidSchema });
export const sendLocationSchema = z.object({
  tripId: uuidSchema,
  lat: latSchema,
  lng: lngSchema,
  speed_kmh: z.number().min(0).max(200).nullable().optional(),
  heading: z.number().min(0).max(360).nullable().optional(),
  accuracy_m: z.number().min(0).nullable().optional(),
});

// Middleware factories
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.errors.map((e) => ({ field: e.path.join('.'), message: e.message }));
      log.warn({ details, path: req.path }, 'Body validation failed');
      return validationError(res, details);
    }
    req.validated = result.data;
    next();
  };
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const details = result.error.errors.map((e) => ({ field: e.path.join('.'), message: e.message }));
      return validationError(res, details);
    }
    req.validated = result.data;
    next();
  };
}

export function validateWsPayload(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const message = result.error.errors.map((e) => e.message).join('; ');
    return { success: false, error: `Invalid payload: ${message}` };
  }
  return { success: true, data: result.data };
}
