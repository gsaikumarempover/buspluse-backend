// src/server.js
import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server as IOServer } from 'socket.io';
import cors from 'cors';

import { config } from './config/index.js';
import { createLogger } from './services/logger.js';
import { getRedisClient } from './services/redis.js';
import { getSupabaseClient } from './services/supabase.js';
import { startFlushLoop, stopFlushLoop, getBufferSize } from './services/gpsQueue.js';
import { setIo } from './services/alerts.js';
import { socketAuthMiddleware } from './middleware/auth.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import { registerSocketHandlers } from './sockets/handlers.js';
import { setBroadcastIo, startBroadcastLoop, stopBroadcastLoop } from './sockets/broadcastLoop.js';

// ── Route imports ────────────────────────────────────────────────────────────
import adminRouter     from './routes/admin.js';
import dashboardRouter from './routes/dashboard.js';
import busesRouter     from './routes/buses.js';
import routesRouter    from './routes/routes.js';
import usersRouter     from './routes/users.js';
import studentsRouter  from './routes/students.js';
import tripsRouter     from './routes/trips.js';
import alertsRouter    from './routes/alerts.js';
import parentRouter    from './routes/parent.js';
import driverRouter    from './routes/driver.js';

const log = createLogger('server');

// ── Express app ──────────────────────────────────────────────────────────────
const app = express();
app.set('trust proxy', 1);

function isOriginAllowed(origin) {
  const normalizedOrigin = origin.replace(/\/+$/, '');

  if (config.cors.origins.includes(normalizedOrigin)) return true;
  return config.cors.originPatterns.some((pattern) => pattern.test(normalizedOrigin));
}

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (isOriginAllowed(origin)) return callback(null, true);
    log.warn({ origin }, 'CORS rejected');
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-bootstrap-secret'],
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '64kb' }));
app.use('/api', generalLimiter);

// ── REST routes ───────────────────────────────────────────────────────────────
app.use('/api/admin',      adminRouter);
app.use('/api/dashboard',  dashboardRouter);
app.use('/api/buses',      busesRouter);
app.use('/api/routes',     routesRouter);
app.use('/api/users',      usersRouter);
app.use('/api/students',   studentsRouter);
app.use('/api/trips',      tripsRouter);
app.use('/api/alerts',     alertsRouter);
app.use('/api/parent',     parentRouter);
app.use('/api/driver',     driverRouter);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', async (_req, res) => {
  const redis = getRedisClient();
  let redisStatus = 'unknown';
  try { await redis.ping(); redisStatus = 'ok'; } catch { redisStatus = 'error'; }
  res.json({ status: 'ok', uptime: Math.floor(process.uptime()), gpsBufferSize: getBufferSize(), redis: redisStatus, env: config.nodeEnv });
});

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ success: false, message: 'Route not found' }));

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  if (err.message?.startsWith('CORS:')) return res.status(403).json({ success: false, message: err.message });
  log.error({ err }, 'Unhandled Express error');
  res.status(500).json({ success: false, message: 'Internal server error' });
});

// ── HTTP + Socket.IO ──────────────────────────────────────────────────────────
const httpServer = http.createServer(app);

const io = new IOServer(httpServer, {
  cors: { origin: config.cors.origins, methods: ['GET', 'POST'], credentials: true },
  pingTimeout: 20_000,
  pingInterval: 25_000,
  transports: ['websocket'],
  maxHttpBufferSize: 1e5,
});

io.use(socketAuthMiddleware);
io.on('connection', (socket) => registerSocketHandlers(socket, io));
setIo(io);
setBroadcastIo(io);

// ── Boot ──────────────────────────────────────────────────────────────────────
async function start() {
  try {
    await getRedisClient().ping();
    log.info('Redis: ping OK');
  } catch (err) {
    log.fatal({ err }, 'Redis connection failed');
    process.exit(1);
  }
  try {
    const { error } = await getSupabaseClient().from('tenants').select('id').limit(1);
    if (error) throw error;
    log.info('Supabase: connectivity OK');
  } catch (err) {
    log.fatal({ err }, 'Supabase connection failed');
    process.exit(1);
  }
  startFlushLoop();
  startBroadcastLoop();
  httpServer.listen(config.port, () => {
    log.info({ port: config.port, env: config.nodeEnv, origins: config.cors.origins }, 'BusPulse backend is live');
  });
}

async function shutdown(signal) {
  log.warn({ signal }, 'Shutting down gracefully...');
  httpServer.close();
  stopBroadcastLoop();
  await stopFlushLoop();
  await getRedisClient().quit();
  log.info('Shutdown complete');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (err) => { log.fatal({ err }, 'Uncaught exception'); process.exit(1); });
process.on('unhandledRejection', (reason) => { log.fatal({ reason }, 'Unhandled rejection'); process.exit(1); });

start();
