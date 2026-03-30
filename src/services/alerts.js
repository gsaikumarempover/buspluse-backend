// src/services/alerts.js
import { createAlertRecord, getParentsForStop } from './supabase.js';
import { createLogger } from './logger.js';

const log = createLogger('alerts');
let _io = null;

export function setIo(io) { _io = io; }

export async function dispatchAlert({ tenantId, tripId, stopId, type, message }) {
  try {
    let parentIds = [];
    if (stopId) {
      const { parentIds: ids, error } = await getParentsForStop(stopId, tenantId);
      if (error) log.error({ error, stopId }, 'Failed to fetch parents for stop');
      else parentIds = ids;
    }
    const { data: alert, error: insertError } = await createAlertRecord({ tenant_id: tenantId, trip_id: tripId, stop_id: stopId || null, type, message, recipients: parentIds, is_read: false });
    if (insertError) { log.error({ error: insertError, type }, 'Alert DB insert failed'); return; }
    if (!_io) { log.warn('io not set - cannot broadcast alert'); return; }
    for (const parentId of parentIds) { _io.to(`user:${parentId}`).emit('alert', alert); }
    _io.to(`admin:${tenantId}`).emit('alert', alert);
    log.info({ type, tripId, stopId, parentCount: parentIds.length }, 'Alert dispatched');
  } catch (err) {
    log.error({ err, type, tripId }, 'Unexpected error in dispatchAlert');
  }
}
