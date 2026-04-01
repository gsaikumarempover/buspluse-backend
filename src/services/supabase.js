// src/services/supabase.js
import { createClient } from '@supabase/supabase-js';
import { config } from '../config/index.js';
import { createLogger } from './logger.js';

const log = createLogger('supabase');
let _client = null;

function createSlug(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

export function getSupabaseClient() {
  if (_client) return _client;
  _client = createClient(config.supabase.url, config.supabase.serviceKey, { auth: { persistSession: false } });
  log.info('Supabase: client initialised');
  return _client;
}

// ─── TENANT ──────────────────────────────────────────────────────────────────
export async function createTenant(name) {
  const db = getSupabaseClient();
  const slug = createSlug(name);
  const { data, error } = await db.from('tenants').insert({ name, slug: slug || `tenant-${Date.now()}`, is_active: true }).select('id, name, slug, is_active').single();
  return { data, error };
}

export async function deleteTenant(tenantId) {
  const db = getSupabaseClient();
  const { error } = await db.from('tenants').delete().eq('id', tenantId);
  return { error };
}

export async function getBootstrapState() {
  const db = getSupabaseClient();
  const [userCountResult, adminCountResult, tenantCountResult, authUsersResult] = await Promise.all([
    db.from('users').select('id', { count: 'exact', head: true }),
    db.from('users').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
    db.from('tenants').select('id', { count: 'exact', head: true }),
    db.auth.admin.listUsers({ page: 1, perPage: 1 }),
  ]);
  const firstError = userCountResult.error || adminCountResult.error || tenantCountResult.error || authUsersResult.error || null;
  return {
    data: firstError ? null : {
      publicUserCount: userCountResult.count ?? 0,
      publicAdminCount: adminCountResult.count ?? 0,
      tenantCount: tenantCountResult.count ?? 0,
      authUserCount: authUsersResult.data?.users?.length ?? 0,
    },
    error: firstError,
  };
}

// ─── AUTH USERS ───────────────────────────────────────────────────────────────
export async function createAuthAdminUser({ email, password, fullName, phone, tenantId }) {
  const db = getSupabaseClient();
  return db.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { role: 'admin', tenant_id: tenantId },
    user_metadata: { full_name: fullName, phone: phone || null, role: 'admin', tenant_id: tenantId },
  });
}

export async function createAuthUser({ email, password, fullName, phone, role, tenantId }) {
  const db = getSupabaseClient();
  return db.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { role, tenant_id: tenantId },
    user_metadata: { full_name: fullName, phone: phone || null, role, tenant_id: tenantId },
  });
}

export async function deleteAuthUser(userId) {
  const db = getSupabaseClient();
  return db.auth.admin.deleteUser(userId);
}

// ─── PUBLIC USERS ─────────────────────────────────────────────────────────────
export async function createPublicUser({ userId, fullName, phone, role, tenantId }) {
  const db = getSupabaseClient();
  return db.from('users').upsert(
    { id: userId, full_name: fullName, phone: phone || null, role, tenant_id: tenantId, is_active: true },
    { onConflict: 'id' }
  ).select('id, full_name, phone, role, tenant_id, is_active').single();
}

export async function createPublicAdminUser({ userId, fullName, phone, tenantId }) {
  return createPublicUser({ userId, fullName, phone, role: 'admin', tenantId });
}

export async function getUsers({ tenantId, role, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  let q = db.from('users').select('id, full_name, phone, role, is_active, created_at', { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (role) q = q.eq('role', role);
  return q;
}

export async function getUserById(userId, tenantId) {
  const db = getSupabaseClient();
  return db.from('users').select('id, full_name, phone, role, is_active, created_at').eq('id', userId).eq('tenant_id', tenantId).single();
}

export async function updateUser(userId, tenantId, updates) {
  const db = getSupabaseClient();
  return db.from('users').update(updates).eq('id', userId).eq('tenant_id', tenantId).select().single();
}

export async function deleteUser(userId, tenantId) {
  const db = getSupabaseClient();
  // Soft delete — set is_active = false
  return db.from('users').update({ is_active: false }).eq('id', userId).eq('tenant_id', tenantId);
}

// ─── BUSES ────────────────────────────────────────────────────────────────────
export async function getBuses({ tenantId, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  return db.from('buses')
    .select('id, license_plate, model, capacity, fuel_type, gps_installed, last_inspection, is_active, created_at', { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
}

export async function getBusById(busId, tenantId) {
  const db = getSupabaseClient();
  return db.from('buses').select('*').eq('id', busId).eq('tenant_id', tenantId).single();
}

export async function createBus({ tenantId, license_plate, model, capacity, fuel_type, gps_installed, last_inspection }) {
  const db = getSupabaseClient();
  return db.from('buses').insert({ tenant_id: tenantId, license_plate, model, capacity, fuel_type, gps_installed: gps_installed ?? false, last_inspection: last_inspection || null, is_active: true }).select().single();
}

export async function updateBus(busId, tenantId, updates) {
  const db = getSupabaseClient();
  return db.from('buses').update(updates).eq('id', busId).eq('tenant_id', tenantId).select().single();
}

export async function deleteBus(busId, tenantId) {
  const db = getSupabaseClient();
  return db.from('buses').update({ is_active: false }).eq('id', busId).eq('tenant_id', tenantId);
}

// ─── ROUTES ───────────────────────────────────────────────────────────────────
export async function getRoutes({ tenantId, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  return db.from('routes')
    .select('id, name, code, direction, school, district, is_active, created_at', { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
}

export async function getRouteById(routeId, tenantId) {
  const db = getSupabaseClient();
  return db.from('routes').select('*').eq('id', routeId).eq('tenant_id', tenantId).single();
}

export async function createRoute({ tenantId, name, code, direction, school, district }) {
  const db = getSupabaseClient();
  return db.from('routes').insert({ tenant_id: tenantId, name, code, direction, school, district, is_active: true }).select().single();
}

export async function updateRoute(routeId, tenantId, updates) {
  const db = getSupabaseClient();
  return db.from('routes').update(updates).eq('id', routeId).eq('tenant_id', tenantId).select().single();
}

// ─── STOPS ────────────────────────────────────────────────────────────────────
export async function getStopsForRoute(routeId, tenantId) {
  const db = getSupabaseClient();
  return db.from('stops').select('id, name, lat, lng, radius_meters, sequence').eq('route_id', routeId).eq('tenant_id', tenantId).order('sequence', { ascending: true });
}

export async function getStopById(stopId, tenantId) {
  const db = getSupabaseClient();
  return db.from('stops').select('lat, lng, name').eq('id', stopId).eq('tenant_id', tenantId).single();
}

export async function createStop({ tenantId, routeId, name, lat, lng, radius_meters, sequence }) {
  const db = getSupabaseClient();
  return db.from('stops').insert({ tenant_id: tenantId, route_id: routeId, name, lat, lng, radius_meters: radius_meters || 50, sequence }).select().single();
}

export async function updateStop(stopId, tenantId, updates) {
  const db = getSupabaseClient();
  return db.from('stops').update(updates).eq('id', stopId).eq('tenant_id', tenantId).select().single();
}

// ─── TRIPS ────────────────────────────────────────────────────────────────────
export async function getTrips({ tenantId, status, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  let q = db.from('trips')
    .select(`id, status, direction, scheduled_at, started_at, completed_at, created_at,
      routes(id, name, code), buses(id, license_plate, model, capacity), users!driver_id(id, full_name, phone)`, { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (status) q = q.eq('status', status);
  return q;
}

export async function getTripById(tripId, tenantId) {
  const db = getSupabaseClient();
  return db.from('trips')
    .select(`id, status, direction, scheduled_at, started_at, completed_at, last_lat, last_lng, last_seen_at, created_at,
      routes(id, name, code), buses(id, license_plate, model, capacity), users!driver_id(id, full_name, phone)`)
    .eq('id', tripId).eq('tenant_id', tenantId).single();
}

export async function createTrip(fields) {
  const db = getSupabaseClient();
  return db.from('trips').insert(fields).select().single();
}

export async function updateTrip(tripId, tenantId, updates) {
  const db = getSupabaseClient();
  return db.from('trips').update(updates).eq('id', tripId).eq('tenant_id', tenantId);
}

export async function getActiveTripsForAdmin(tenantId) {
  const db = getSupabaseClient();
  return db.from('trips')
    .select(`id, status, started_at, last_lat, last_lng, last_seen_at, routes(name), buses(license_plate), users!driver_id(full_name)`)
    .eq('tenant_id', tenantId).eq('status', 'active');
}

export async function getActiveTripsFromDB(tenantId) {
  const db = getSupabaseClient();
  return db.from('trips').select('id').eq('tenant_id', tenantId).eq('status', 'active');
}

// ─── STUDENTS ─────────────────────────────────────────────────────────────────
export async function getStudents({ tenantId, parentId, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  let q = db.from('students')
    .select(`id, full_name, grade, is_active, created_at,
      users!parent_id(id, full_name, phone),
      student_stops(stop_id, stops(id, name, lat, lng, sequence, routes(id, name)))`, { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (parentId) q = q.eq('parent_id', parentId);
  return q;
}

export async function getStudentById(studentId, tenantId) {
  const db = getSupabaseClient();
  return db.from('students').select(`id, full_name, grade, is_active, created_at, users!parent_id(id, full_name, phone), student_stops(stop_id, stops(id, name, lat, lng, routes(id, name)))`).eq('id', studentId).eq('tenant_id', tenantId).single();
}

export async function createStudent({ tenantId, parentId, full_name, grade }) {
  const db = getSupabaseClient();
  return db.from('students').insert({ tenant_id: tenantId, parent_id: parentId, full_name, grade, is_active: true }).select().single();
}

export async function updateStudentStop({ tenantId, studentId, stopId }) {
  const db = getSupabaseClient();
  // Upsert student_stops record
  const { error: delErr } = await db.from('student_stops').delete().eq('student_id', studentId).eq('tenant_id', tenantId);
  if (delErr) return { error: delErr };
  return db.from('student_stops').insert({ tenant_id: tenantId, student_id: studentId, stop_id: stopId }).select().single();
}

// ─── ALERTS ───────────────────────────────────────────────────────────────────
export async function getAlerts({ tenantId, limit = 50, offset = 0 }) {
  const db = getSupabaseClient();
  return db.from('alerts')
    .select('id, type, message, trip_id, stop_id, recipients, is_read, created_at', { count: 'exact' })
    .eq('tenant_id', tenantId).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
}

export async function markAlertRead(alertId, tenantId) {
  const db = getSupabaseClient();
  return db.from('alerts').update({ is_read: true }).eq('id', alertId).eq('tenant_id', tenantId).select().single();
}

export async function createAlertRecord(alert) {
  const db = getSupabaseClient();
  return db.from('alerts').insert(alert).select().single();
}

export async function getParentsForStop(stopId, tenantId) {
  const db = getSupabaseClient();
  const { data, error } = await db.from('student_stops').select('students(parent_id)').eq('stop_id', stopId).eq('tenant_id', tenantId);
  const parentIds = [...new Set((data || []).map((ss) => ss.students?.parent_id).filter(Boolean))];
  return { parentIds, error };
}

// ─── DASHBOARD STATS ──────────────────────────────────────────────────────────
export async function getDashboardStats(tenantId) {
  const db = getSupabaseClient();
  const [activeTrips, totalBuses, totalDrivers, totalStudents, recentAlerts] = await Promise.all([
    db.from('trips').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'active'),
    db.from('buses').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_active', true),
    db.from('users').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('role', 'driver').eq('is_active', true),
    db.from('students').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_active', true),
    db.from('alerts').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('is_read', false),
  ]);
  return {
    activeTrips: activeTrips.count ?? 0,
    totalBuses: totalBuses.count ?? 0,
    totalDrivers: totalDrivers.count ?? 0,
    totalStudents: totalStudents.count ?? 0,
    unreadAlerts: recentAlerts.count ?? 0,
  };
}

// ─── PARENT-SPECIFIC ─────────────────────────────────────────────────────────
export async function getParentChildren(parentId, tenantId) {
  const db = getSupabaseClient();
  return db.from('students')
    .select(`id, full_name, grade, is_active, student_stops(stop_id, stops(id, name, lat, lng, sequence, route_id, routes(id, name, code)))`)
    .eq('parent_id', parentId).eq('tenant_id', tenantId).eq('is_active', true);
}

export async function getActiveTripForParent(parentId, tenantId) {
  // Find any active trip on a route where this parent's child has a stop
  const db = getSupabaseClient();
  const { data: studentStops } = await db
    .from('student_stops')
    .select('stops(route_id)')
    .eq('tenant_id', tenantId)
    .in('student_id', db.from('students').select('id').eq('parent_id', parentId).eq('tenant_id', tenantId));

  const routeIds = [...new Set((studentStops || []).map(ss => ss.stops?.route_id).filter(Boolean))];
  if (!routeIds.length) return { data: null, error: null };

  return db.from('trips')
    .select(`id, status, direction, started_at, routes(id, name), buses(id, license_plate), users!driver_id(id, full_name, phone)`)
    .eq('tenant_id', tenantId).eq('status', 'active').in('route_id', routeIds).limit(1).single();
}

export async function getParentAlerts(parentId, tenantId, limit = 20) {
  const db = getSupabaseClient();
  return db.from('alerts')
    .select('id, type, message, trip_id, stop_id, is_read, created_at')
    .eq('tenant_id', tenantId)
    .contains('recipients', [parentId])
    .order('created_at', { ascending: false })
    .limit(limit);
}

// ─── DRIVER-SPECIFIC ─────────────────────────────────────────────────────────
const DRIVER_TRIP_SELECT = 'id, status, direction, scheduled_at, started_at, routes(id, name, code), buses(id, license_plate, model)';

function buildDriverTripBaseQuery(db, driverId, tenantId) {
  return db.from('trips')
    .select(DRIVER_TRIP_SELECT)
    .eq('tenant_id', tenantId)
    .eq('driver_id', driverId);
}

function buildDriverTripByIdQuery(db, tripId, driverId, tenantId) {
  return buildDriverTripBaseQuery(db, driverId, tenantId).eq('id', tripId);
}

export async function getDriverCurrentTrip(driverId, tenantId) {
  const db = getSupabaseClient();
  const now = new Date();
  const scheduleLookbackHours = 18;
  const scheduleLookaheadHours = 24;
  const scheduledAfter = new Date(now.getTime() - (scheduleLookbackHours * 60 * 60 * 1000)).toISOString();
  const scheduledBefore = new Date(now.getTime() + (scheduleLookaheadHours * 60 * 60 * 1000)).toISOString();

  const activeResult = await buildDriverTripBaseQuery(db, driverId, tenantId)
    .eq('status', 'active')
    .order('started_at', { ascending: false, nullsFirst: false })
    .order('scheduled_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (activeResult.error || activeResult.data) {
    return activeResult;
  }

  return buildDriverTripBaseQuery(db, driverId, tenantId)
    .eq('status', 'scheduled')
    .gte('scheduled_at', scheduledAfter)
    .lte('scheduled_at', scheduledBefore)
    .order('scheduled_at', { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();
}

export async function getDriverStartableTrip(tripId, driverId, tenantId) {
  const db = getSupabaseClient();
  const now = new Date();
  const scheduleLookbackHours = 18;
  const scheduleLookaheadHours = 24;
  const scheduledAfter = new Date(now.getTime() - (scheduleLookbackHours * 60 * 60 * 1000)).toISOString();
  const scheduledBefore = new Date(now.getTime() + (scheduleLookaheadHours * 60 * 60 * 1000)).toISOString();

  const activeResult = await buildDriverTripByIdQuery(db, tripId, driverId, tenantId)
    .eq('status', 'active')
    .maybeSingle();
  if (activeResult.error || activeResult.data) {
    return activeResult;
  }

  return buildDriverTripByIdQuery(db, tripId, driverId, tenantId)
    .eq('status', 'scheduled')
    .gte('scheduled_at', scheduledAfter)
    .lte('scheduled_at', scheduledBefore)
    .maybeSingle();
}

// ─── GPS LOGS ────────────────────────────────────────────────────────────────
export async function insertGpsLogs(records) {
  const db = getSupabaseClient();
  const { error } = await db.from('gps_logs').insert(records);
  if (error) log.error({ error, count: records.length }, 'Supabase: gps_logs insert failed');
  return { error };
}
