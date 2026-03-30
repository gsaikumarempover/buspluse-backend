// src/services/gpsQueue.js
import { config } from '../config/index.js';
import { insertGpsLogs } from './supabase.js';
import { createLogger } from './logger.js';

const log = createLogger('gpsQueue');
const GPS_BUFFER_MAX = config.gps.bufferMax;
const FLUSH_INTERVAL = config.gps.bufferFlushMs;
const MAX_RETRIES = 3;

let buffer = [];
let flushTimer = null;
let isStarted = false;

export function enqueueGps(record) {
  if (buffer.length >= GPS_BUFFER_MAX) {
    const trimCount = Math.floor(GPS_BUFFER_MAX / 2);
    buffer = buffer.slice(trimCount);
    log.warn({ bufferMax: GPS_BUFFER_MAX, trimCount }, 'GPS buffer overflow - oldest records trimmed');
  }
  buffer.push(record);
}

export function getBufferSize() { return buffer.length; }

export function startFlushLoop() {
  if (isStarted) return;
  isStarted = true;
  flushTimer = setInterval(flushBuffer, FLUSH_INTERVAL);
  if (flushTimer.unref) flushTimer.unref();
  log.info({ flushIntervalMs: FLUSH_INTERVAL }, 'GPS flush loop started');
}

export async function stopFlushLoop() {
  if (flushTimer) clearInterval(flushTimer);
  isStarted = false;
  await flushBuffer();
}

async function flushBuffer() {
  if (buffer.length === 0) return;
  const batch = buffer.splice(0, buffer.length);
  let attempt = 0;
  while (attempt < MAX_RETRIES) {
    attempt++;
    const { error } = await insertGpsLogs(batch);
    if (!error) { log.info({ count: batch.length, attempt }, 'GPS flush: success'); return; }
    log.warn({ err: error, count: batch.length, attempt }, 'GPS flush: DB write failed - retrying');
    if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 1000 * 2 ** (attempt - 1)));
  }
  log.error({ count: batch.length }, 'GPS flush: CRITICAL - max retries exceeded, batch dropped');
}
