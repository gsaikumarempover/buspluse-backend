// src/middleware/auth.js
import { getSupabaseClient } from '../services/supabase.js';
import { createLogger } from '../services/logger.js';

const log = createLogger('auth');

function extractClaims(user) {
  const metadataRole = user.app_metadata?.role || user.user_metadata?.role;
  const metadataTenantId = user.app_metadata?.tenant_id || user.user_metadata?.tenant_id;

  return {
    userId: user.id,
    role: metadataRole,
    tenantId: metadataTenantId,
  };
}

export async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Missing or malformed Authorization header' });
    }

    const token = authHeader.slice(7);
    const { data, error } = await getSupabaseClient().auth.getUser(token);
    if (error || !data?.user) {
      log.warn({ err: error?.message }, 'Supabase token validation failed');
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }

    const claims = extractClaims(data.user);
    if (!claims.tenantId) return res.status(401).json({ success: false, message: 'Token missing tenant_id claim' });
    if (!claims.role) return res.status(401).json({ success: false, message: 'Token missing role claim' });
    req.user = { id: claims.userId, role: claims.role, tenantId: claims.tenantId };
    next();
  } catch (err) {
    log.warn({ err: err.message }, 'Auth middleware failed');
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      log.warn({ userId: req.user?.id, role: req.user?.role, required: roles }, 'Forbidden - insufficient role');
      return res.status(403).json({ success: false, message: `Forbidden. Required role: ${roles.join(' or ')}` });
    }
    next();
  };
}

export async function socketAuthMiddleware(socket, next) {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('SOCKET_NO_TOKEN: Authentication token is required'));

    const { data, error } = await getSupabaseClient().auth.getUser(token);
    if (error || !data?.user) return next(new Error('SOCKET_AUTH_FAILED: Invalid token'));

    const claims = extractClaims(data.user);
    if (!claims.tenantId || !claims.role) return next(new Error('SOCKET_INVALID_CLAIMS: Token missing required claims'));
    socket.user = { id: claims.userId, role: claims.role, tenantId: claims.tenantId };
    next();
  } catch (err) {
    next(new Error('SOCKET_AUTH_FAILED: Invalid token'));
  }
}
