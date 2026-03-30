// src/utils/response.js
// Enforces the standard API response envelope:
// Success: { success: true,  data: {},    message: "" }
// Error:   { success: false, message: "", error: {}  }

export function ok(res, data = null, message = 'Success', status = 200) {
  return res.status(status).json({ success: true, message, data });
}

export function created(res, data = null, message = 'Created') {
  return ok(res, data, message, 201);
}

export function fail(res, message = 'An error occurred', status = 400, error = null) {
  const body = { success: false, message };
  if (error) body.error = error;
  return res.status(status).json(body);
}

export function notFound(res, message = 'Not found') {
  return fail(res, message, 404);
}

export function unauthorized(res, message = 'Unauthorized') {
  return fail(res, message, 401);
}

export function forbidden(res, message = 'Forbidden') {
  return fail(res, message, 403);
}

export function serverError(res, message = 'Internal server error', err = null) {
  return fail(res, message, 500, err ? { details: err.message } : null);
}

export function validationError(res, details) {
  return res.status(422).json({
    success: false,
    message: 'Validation failed',
    error: { details },
  });
}
