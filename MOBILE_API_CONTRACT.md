# BusPulse Mobile API Contract

This document is the handoff contract for the Flutter team building the Driver App and Parent App.

It covers:

- authentication and token usage
- REST APIs for driver and parent apps
- Socket.IO event contract
- request and response examples
- recommended screen-by-screen integration order

## Base URL

Local default:

```text
http://localhost:4000
```

Health check:

```text
GET /health
```

## Authentication

Mobile apps should authenticate with Supabase Auth first, then use the returned access token for BusPulse backend calls.

### Login Source

- Supabase email/password login is handled on the mobile app.
- Do not call backend login endpoints for mobile auth.

### Required REST Header

```http
Authorization: Bearer <supabase_access_token>
Content-Type: application/json
```

### Required Socket Auth Payload

```json
{
  "token": "<supabase_access_token>"
}
```

### Role Requirements

- Driver app token must carry role `driver`
- Parent app token must carry role `parent`
- Token must also contain `tenant_id`

## Standard Response Envelope

All REST responses follow this structure.

### Success

```json
{
  "success": true,
  "message": "Human readable message",
  "data": {}
}
```

### Error

```json
{
  "success": false,
  "message": "Human readable error message",
  "error": {
    "details": "Optional backend detail"
  }
}
```

### Validation Error

```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "details": [
      {
        "field": "tripId",
        "message": "Must be a valid UUID"
      }
    ]
  }
}
```

## Driver App

### Main Flow

```text
Login with Supabase
→ GET /api/driver/current-trip
→ connect Socket.IO with token
→ emit join_driver
→ emit start_trip
→ emit send_location every 5-10s
→ geofence alerts happen automatically
→ emit end_trip
```

### 1. Get Driver Current Trip

```http
GET /api/driver/current-trip
```

Purpose:

- fetches the driver's scheduled or active trip

Response example:

```json
{
  "success": true,
  "message": "Current trip fetched",
  "data": {
    "trip": {
      "id": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
      "status": "scheduled",
      "direction": "morning",
      "scheduled_at": "2026-03-31T01:30:00.000Z",
      "started_at": null,
      "routes": {
        "id": "2f65f482-9c4d-4941-8836-66c6197fce73",
        "name": "Northside Morning",
        "code": "RT-001"
      },
      "buses": {
        "id": "d6405fc1-6c97-467d-bc3a-2109cd9878f1",
        "license_plate": "TS09AB1234",
        "model": "Volvo B8R"
      }
    }
  }
}
```

No trip example:

```json
{
  "success": true,
  "message": "No current trip found",
  "data": {
    "trip": null
  }
}
```

### 2. Start Trip via REST Fallback

Preferred production flow is Socket.IO `start_trip`, but this REST API exists as fallback.

```http
POST /api/driver/start-trip
```

Request body:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Response example:

```json
{
  "success": true,
  "message": "Trip started successfully",
  "data": {
    "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
    "status": "active"
  }
}
```

### 3. End Trip via REST Fallback

```http
POST /api/driver/end-trip
```

Request body:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Response example:

```json
{
  "success": true,
  "message": "Trip ended successfully",
  "data": {
    "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
    "status": "completed"
  }
}
```

### 4. Get Trip Detail

```http
GET /api/trips/:tripId
```

Use this when the driver app needs richer trip details plus current live location snapshot.

Response example:

```json
{
  "success": true,
  "message": "Trip fetched",
  "data": {
    "id": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
    "status": "active",
    "direction": "morning",
    "scheduled_at": "2026-03-31T01:30:00.000Z",
    "started_at": "2026-03-31T01:35:12.000Z",
    "completed_at": null,
    "last_lat": null,
    "last_lng": null,
    "last_seen_at": null,
    "created_at": "2026-03-30T18:00:00.000Z",
    "routes": {
      "id": "2f65f482-9c4d-4941-8836-66c6197fce73",
      "name": "Northside Morning",
      "code": "RT-001"
    },
    "buses": {
      "id": "d6405fc1-6c97-467d-bc3a-2109cd9878f1",
      "license_plate": "TS09AB1234",
      "model": "Volvo B8R",
      "capacity": 54
    },
    "users": {
      "id": "8bbd4f44-f2f1-4ab3-a77a-c8d342e78bf7",
      "full_name": "Ravi Kumar",
      "phone": "+91 9876543210"
    },
    "liveLocation": {
      "lat": 17.412345,
      "lng": 78.456789,
      "speed_kmh": 36,
      "heading": 122,
      "updatedAt": "2026-03-31T01:42:10.000Z"
    }
  }
}
```

### 5. Get ETA to a Stop

```http
GET /api/trips/:tripId/eta?stopId=<stop_uuid>
```

Use this for driver stop ETA cards or parent live ETA.

Response example:

```json
{
  "success": true,
  "message": "ETA calculated",
  "data": {
    "eta": 4,
    "distanceKm": 1.82,
    "busLat": 17.412345,
    "busLng": 78.456789,
    "busSpeed": 36,
    "stopName": "Oak Street",
    "updatedAt": "2026-03-31T01:42:10.000Z"
  }
}
```

## Driver Socket Contract

Socket transport:

- `websocket` only

### Connect

Client handshake auth:

```json
{
  "token": "<supabase_access_token>"
}
```

### Event: `join_driver`

Purpose:

- joins driver to trip room before live updates begin

Payload:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Ack event:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
  "status": "joined"
}
```

### Event: `start_trip`

Payload:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Ack event:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Server side effects:

- trip status becomes `active`
- admin room receives `trip_started`
- parents receive `trip_started` alerts

### Event: `send_location`

Payload:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
  "lat": 17.412345,
  "lng": 78.456789,
  "speed_kmh": 36,
  "heading": 122,
  "accuracy_m": 8
}
```

Recommended frequency:

- every 5 to 10 seconds

Server side effects:

- stores latest location in Redis
- writes GPS logs asynchronously
- runs geofence checks
- may create and emit alerts: `bus_approaching`, `bus_arrived`

### Event: `end_trip`

Payload:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Ack event:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Server side effects:

- trip status becomes `completed`
- trip cache is cleared
- trip room receives `trip_completed`
- admin room receives `trip_completed`
- parents receive `trip_completed` alerts

### Event: `error`

Socket validation or authorization errors are emitted like this:

```json
{
  "event": "send_location",
  "message": "Invalid payload: lat must be a number"
}
```

## Parent App

### Main Flow

```text
Login with Supabase
→ GET /api/parent/children
→ GET /api/parent/active-trip
→ connect Socket.IO with token
→ emit subscribe_trip
→ listen for location_update
→ GET /api/trips/:tripId/eta?stopId=...
→ listen for alert
```

### 1. Get Children

```http
GET /api/parent/children
```

Purpose:

- returns children plus assigned stop and route info

Response example:

```json
{
  "success": true,
  "message": "Children fetched",
  "data": {
    "children": [
      {
        "id": "565b9c94-b4f9-4022-b42b-c42f28c1d9d0",
        "full_name": "Anaya Kumar",
        "grade": "Grade 4",
        "is_active": true,
        "student_stops": [
          {
            "stop_id": "7c5ae2e0-7d1f-4f68-9b1c-bb7b16d7af59",
            "stops": {
              "id": "7c5ae2e0-7d1f-4f68-9b1c-bb7b16d7af59",
              "name": "Oak Street",
              "lat": 17.413221,
              "lng": 78.455901,
              "sequence": 2,
              "route_id": "2f65f482-9c4d-4941-8836-66c6197fce73",
              "routes": {
                "id": "2f65f482-9c4d-4941-8836-66c6197fce73",
                "name": "Northside Morning",
                "code": "RT-001"
              }
            }
          }
        ]
      }
    ]
  }
}
```

### 2. Get Active Trip For Parent

```http
GET /api/parent/active-trip
```

Purpose:

- returns the active trip for the child's assigned route

Response example:

```json
{
  "success": true,
  "message": "Active trip fetched",
  "data": {
    "trip": {
      "id": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
      "status": "active",
      "direction": "morning",
      "started_at": "2026-03-31T01:35:12.000Z",
      "routes": {
        "id": "2f65f482-9c4d-4941-8836-66c6197fce73",
        "name": "Northside Morning"
      },
      "buses": {
        "id": "d6405fc1-6c97-467d-bc3a-2109cd9878f1",
        "license_plate": "TS09AB1234"
      },
      "users": {
        "id": "8bbd4f44-f2f1-4ab3-a77a-c8d342e78bf7",
        "full_name": "Ravi Kumar",
        "phone": "+91 9876543210"
      }
    }
  }
}
```

No active trip example:

```json
{
  "success": true,
  "message": "Active trip fetched",
  "data": {
    "trip": null
  }
}
```

### 3. Get Parent Bus Location

```http
GET /api/parent/bus-location?tripId=<trip_uuid>
```

Purpose:

- fallback polling endpoint for live bus location

Response example:

```json
{
  "success": true,
  "message": "Bus location fetched",
  "data": {
    "location": {
      "lat": 17.412345,
      "lng": 78.456789,
      "speed_kmh": 36,
      "heading": 122,
      "accuracy_m": 8,
      "updatedAt": "2026-03-31T01:42:10.000Z"
    },
    "available": true
  }
}
```

No location example:

```json
{
  "success": true,
  "message": "Bus location not available",
  "data": {
    "location": null,
    "available": false
  }
}
```

### 4. Get Parent Alerts

```http
GET /api/parent/alerts
```

Purpose:

- fetches alert history for parent notifications timeline

Response example:

```json
{
  "success": true,
  "message": "Alerts fetched",
  "data": {
    "alerts": [
      {
        "id": "6d93c819-1c56-4a7c-97cb-b5fa63a5fd89",
        "type": "bus_approaching",
        "message": "Bus is approaching Oak Street (~180m away)",
        "trip_id": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
        "stop_id": "7c5ae2e0-7d1f-4f68-9b1c-bb7b16d7af59",
        "is_read": false,
        "created_at": "2026-03-31T01:44:03.000Z"
      }
    ]
  }
}
```

### 5. Get ETA To Child Stop

```http
GET /api/trips/:tripId/eta?stopId=<stop_uuid>
```

Same endpoint used by driver and parent apps.

Use it when parent is on live tracking screen.

## Parent Socket Contract

### Event: `subscribe_trip`

Purpose:

- parent joins active trip room to receive live location updates

Payload:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Ack event:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Important rule:

- backend only allows subscription if trip status is `active`

### Event: `location_update`

Broadcast cadence:

- controlled by backend broadcast loop
- currently emitted from active trip cache on interval

Payload example:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
  "lat": 17.412345,
  "lng": 78.456789,
  "speed_kmh": 36,
  "heading": 122,
  "updatedAt": "2026-03-31T01:42:10.000Z"
}
```

### Event: `alert`

Parents receive targeted alert events on their personal socket room.

Possible alert types:

- `trip_started`
- `trip_completed`
- `bus_approaching`
- `bus_arrived`

Payload example:

```json
{
  "id": "6d93c819-1c56-4a7c-97cb-b5fa63a5fd89",
  "tenant_id": "fe28fb49-7e7c-431c-bd1a-6be3761941e2",
  "trip_id": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e",
  "stop_id": "7c5ae2e0-7d1f-4f68-9b1c-bb7b16d7af59",
  "type": "bus_arrived",
  "message": "Bus has arrived at Oak Street",
  "recipients": [
    "0cd75f2b-6f27-4db5-b0cb-d99232a1d1da"
  ],
  "is_read": false,
  "created_at": "2026-03-31T01:45:10.000Z"
}
```

### Event: `trip_completed`

Payload example:

```json
{
  "tripId": "7ecb5c2e-3a2d-4f40-8e28-ec5515984a2e"
}
```

Use this to stop the live tracking experience immediately.

## Recommended Flutter Integration Order

### Driver App Screens

#### 1. Login Screen

- sign in with Supabase email/password
- extract `session.accessToken`
- store token securely

#### 2. Trip Dashboard Screen

- call `GET /api/driver/current-trip`
- if `trip == null`, show no-trip state
- if trip exists, connect Socket.IO
- emit `join_driver`
- optionally call `GET /api/trips/:tripId`

#### 3. Start Trip State

- on CTA tap, emit `start_trip`
- update UI to active state after `start_trip_ack`

#### 4. Live Driving Mode

- start GPS stream
- emit `send_location` every 5 to 10 seconds
- optionally call `GET /api/trips/:tripId/eta?stopId=...` for stop ETA
- show geofence-based alerts locally when `alert` events arrive if needed

#### 5. End Trip State

- on CTA tap, emit `end_trip`
- stop GPS updates
- clear local active trip state

### Parent App Screens

#### 1. Login Screen

- sign in with Supabase email/password
- extract `session.accessToken`
- store token securely

#### 2. Home Screen

- call `GET /api/parent/children`
- render child cards with assigned stop and route

#### 3. Live Tracking Entry

- call `GET /api/parent/active-trip`
- if `trip == null`, show not-started or no-active-trip state
- if trip exists, connect Socket.IO and emit `subscribe_trip`

#### 4. Live Tracking Screen

- listen for `location_update`
- animate bus marker smoothly on map
- call `GET /api/trips/:tripId/eta?stopId=...` every 10 to 20 seconds if ETA is shown live
- fallback to `GET /api/parent/bus-location?tripId=...` if socket reconnect is delayed

#### 5. Alerts Timeline Screen

- call `GET /api/parent/alerts`
- also listen for live `alert` socket events
- merge new alerts into timeline list

## Recommended App States

### Driver States

- no trip assigned
- scheduled trip
- joined trip room
- trip active
- trip completed
- location send failed
- socket disconnected

### Parent States

- no child assigned to route
- child assigned but trip not started
- trip active and location available
- trip active but location unavailable
- bus approaching stop
- bus arrived at stop
- trip completed

## Polling and Reconnect Recommendations

- Socket reconnection should be enabled on mobile.
- Parent app should use REST fallback for bus location and alerts if socket is temporarily unavailable.
- Driver app should buffer UI state locally if `send_location` fails, then retry on reconnect.

## Required Admin Setup Before Mobile Testing

This mobile flow only works if admin data has already been created in this order:

1. Route
2. Stops
3. Bus
4. Driver
5. Parent
6. Student
7. Student to stop assignment
8. Trip

If these links are missing:

- driver app may return `trip: null`
- parent app may return empty children stop data
- parent app may return `trip: null`
- ETA and alerts may not work

## Backend Source of Truth

Primary implementation files:

- `src/routes/driver.js`
- `src/routes/parent.js`
- `src/routes/trips.js`
- `src/sockets/handlers.js`
- `src/sockets/broadcastLoop.js`
- `src/middleware/auth.js`
- `src/utils/response.js`
