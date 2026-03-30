// src/services/redis.js
import Redis from 'ioredis';
import { config } from '../config/index.js';
import { createLogger } from './logger.js';

const log = createLogger('redis');
let _client = null;

export function getRedisClient() {
  if (_client) return _client;
  _client = new Redis(config.redis.url, {
    tls: config.redis.url.startsWith('rediss://') ? {} : undefined,
    retryStrategy(times) {
      if (times > 10) { log.error({ times }, 'Redis: max reconnect attempts reached'); return null; }
      const delay = Math.min(times * 200, 3000);
      log.warn({ times, delay }, 'Redis: reconnecting');
      return delay;
    },
    lazyConnect: false,
    enableReadyCheck: true,
    maxRetriesPerRequest: 3,
  });
  _client.on('connect', () => log.info('Redis: connected'));
  _client.on('ready', () => log.info('Redis: ready'));
  _client.on('error', (err) => log.error({ err }, 'Redis: client error'));
  return _client;
}

const TTL = { LOCATION: 300, STOPS: 3600, ARRIVED: 3600, APPROACHING: 3600 };

export async function setTripLocation(tripId, loc) {
  const redis = getRedisClient();
  await redis.set(`trip:${tripId}:location`, JSON.stringify(loc), 'EX', TTL.LOCATION);
}

export async function getTripLocation(tripId) {
  const redis = getRedisClient();
  const raw = await redis.get(`trip:${tripId}:location`);
  return raw ? JSON.parse(raw) : null;
}

export async function clearTripCache(tripId) {
  const redis = getRedisClient();
  await redis.del(`trip:${tripId}:location`, `trip:${tripId}:stops`, `trip:${tripId}:arrived`, `trip:${tripId}:approaching`);
}

const activeTripKey = (tenantId) => `active_trips:${tenantId}`;

export async function addActiveTrip(tenantId, tripId) {
  const redis = getRedisClient();
  await redis.sadd(activeTripKey(tenantId), tripId);
}

export async function removeActiveTrip(tenantId, tripId) {
  const redis = getRedisClient();
  await redis.srem(activeTripKey(tenantId), tripId);
}

export async function getActiveTrips(tenantId) {
  const redis = getRedisClient();
  return redis.smembers(activeTripKey(tenantId));
}

export async function getAllActiveTrips(tenantIds) {
  if (!tenantIds.length) return [];
  const redis = getRedisClient();
  const pipeline = redis.pipeline();
  tenantIds.forEach((tid) => pipeline.smembers(activeTripKey(tid)));
  const results = await pipeline.exec();
  const flat = [];
  results.forEach(([err, tripIds], i) => {
    if (err) { log.error({ err, tenantId: tenantIds[i] }, 'Redis: failed to fetch active trips'); return; }
    tripIds.forEach((tripId) => flat.push({ tenantId: tenantIds[i], tripId }));
  });
  return flat;
}

export async function getStopState(tripId, key) {
  const redis = getRedisClient();
  const raw = await redis.get(`trip:${tripId}:${key}`);
  return raw ? JSON.parse(raw) : [];
}

export async function setStopState(tripId, key, ids) {
  const redis = getRedisClient();
  await redis.set(`trip:${tripId}:${key}`, JSON.stringify(ids), 'EX', TTL.APPROACHING);
}

export async function getCachedStops(tripId) {
  const redis = getRedisClient();
  const raw = await redis.get(`trip:${tripId}:stops`);
  return raw ? JSON.parse(raw) : null;
}

export async function setCachedStops(tripId, stops) {
  const redis = getRedisClient();
  await redis.set(`trip:${tripId}:stops`, JSON.stringify(stops), 'EX', TTL.STOPS);
}
