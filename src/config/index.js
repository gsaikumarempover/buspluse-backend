// src/config/index.js
import dotenv from 'dotenv';
dotenv.config();

function required(key) {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

function optional(key, defaultValue) {
  return process.env[key] ?? defaultValue;
}

export const config = {
  port: parseInt(optional('PORT', '4000'), 10),
  nodeEnv: optional('NODE_ENV', 'development'),
  isDev: optional('NODE_ENV', 'development') === 'development',
  bootstrap: {
    secret: optional('ADMIN_BOOTSTRAP_SECRET', ''),
  },
  supabase: {
    url: required('SUPABASE_URL'),
    serviceKey: required('SUPABASE_SERVICE_KEY'),
    jwtSecret: required('SUPABASE_JWT_SECRET'),
  },
  redis: {
    url: required('REDIS_URL'),
  },
  cors: {
    origins: optional('ALLOWED_ORIGINS', 'http://localhost:5173,https://buspluse-frontend.vercel.app')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  },
  rateLimiting: {
    windowMs: parseInt(optional('RATE_LIMIT_WINDOW_MS', '60000'), 10),
    max: parseInt(optional('RATE_LIMIT_MAX', '100'), 10),
    gpsMax: parseInt(optional('RATE_LIMIT_GPS_MAX', '30'), 10),
  },
  gps: {
    bufferMax: parseInt(optional('GPS_BUFFER_MAX', '5000'), 10),
    bufferFlushMs: parseInt(optional('GPS_BUFFER_FLUSH_MS', '30000'), 10),
    broadcastIntervalMs: parseInt(optional('BROADCAST_INTERVAL_MS', '10000'), 10),
    defaultSpeedKmh: 20,
    approachingRadiusMeters: 200,
  },
};
