# BusPulse Backend

Express and Socket.IO backend for the BusPulse school transport platform. It exposes REST APIs for admin, fleet, routes, users, students, trips, alerts, parent, and driver workflows, and it maintains live updates over WebSockets.

## Stack

- Node.js 20+
- Express
- Socket.IO
- Supabase
- Redis
- Zod
- Pino

## Prerequisites

- Node.js 20 or newer
- A Supabase project with the required tables and auth configuration
- A Redis instance reachable from this app

## Environment Variables

Create a `.env` file in this folder.

```dotenv
PORT=4000
NODE_ENV=development

SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key
SUPABASE_JWT_SECRET=your-jwt-secret
ADMIN_BOOTSTRAP_SECRET=your-random-bootstrap-secret

REDIS_URL=rediss://default:password@your-redis-host:6379

ALLOWED_ORIGINS=http://localhost:5173,http://localhost:5174,https://buspluse-frontend.vercel.app
ALLOWED_ORIGIN_PATTERNS=https://*.vercel.app

RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100
RATE_LIMIT_GPS_MAX=30

GPS_BUFFER_MAX=5000
GPS_BUFFER_FLUSH_MS=30000
BROADCAST_INTERVAL_MS=10000
```

Required values are enforced in [src/config/index.js](src/config/index.js).

## Install

```bash
npm install
```

## Run

Development mode:

```bash
npm run dev
```

Production mode:

```bash
npm start
```

Lint:

```bash
npm run lint
```

## Health Check

The server exposes a health endpoint at `GET /health`.

Example:

```bash
curl http://localhost:4000/health
```

## Initial Admin Bootstrap

On a brand-new system, create the first tenant and admin account through `POST /api/admin/bootstrap`.

The request must include the `x-bootstrap-secret` header matching `ADMIN_BOOTSTRAP_SECRET`.

Example:

```bash
curl -X POST http://localhost:4000/api/admin/bootstrap \
  -H "Content-Type: application/json" \
  -H "x-bootstrap-secret: your-random-bootstrap-secret" \
  -d '{
    "email": "admin@test.com,
    "password": "Admin@123456",
    "full_name": "Admin User",
    "tenant_name": "Lincoln School District"
  }'
```

Bootstrap is only allowed while the system has no tenants or users yet. The route implementation is in [src/routes/admin.js](src/routes/admin.js).

## API Surface

Mounted route groups:

- `/api/admin`
- `/api/dashboard`
- `/api/buses`
- `/api/routes`
- `/api/users`
- `/api/students`
- `/api/trips`
- `/api/alerts`
- `/api/parent`
- `/api/driver`

The HTTP and socket server boot flow lives in [src/server.js](src/server.js).

## Project Layout

```text
src/
  config/
  controllers/
  middleware/
  routes/
  services/
  sockets/
  utils/
  validators/
  server.js
```

## Notes

- CORS is controlled by `ALLOWED_ORIGINS`.
- Use `ALLOWED_ORIGIN_PATTERNS` if you need wildcard support such as `https://*.vercel.app`.
- All `/api` routes pass through the general rate limiter.
- Socket connections use auth middleware before handlers are registered.