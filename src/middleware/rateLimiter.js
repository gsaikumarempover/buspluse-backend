// src/middleware/rateLimiter.js
import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { createLogger } from '../services/logger.js';

const log = createLogger('rateLimiter');
const { windowMs, max, gpsMax } = config.rateLimiting;

function onLimitReached(req) {
  log.warn({ ip: req.ip, path: req.path, method: req.method, userId: req.user?.id }, 'Rate limit exceeded');
}

export const generalLimiter = rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.', retryAfter: Math.ceil(windowMs / 1000) },
  handler(req, res, next, options) { onLimitReached(req); res.status(429).json(options.message); },
});

export const strictLimiter = rateLimit({
  windowMs, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many write requests. Please wait before retrying.', retryAfter: Math.ceil(windowMs / 1000) },
  handler(req, res, next, options) { onLimitReached(req); res.status(429).json(options.message); },
});

export const gpsLimiter = rateLimit({
  windowMs, max: gpsMax, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'GPS endpoint rate limit exceeded.', retryAfter: Math.ceil(windowMs / 1000) },
  handler(req, res, next, options) { onLimitReached(req); res.status(429).json(options.message); },
});
