# DUBSPHERE

A responsive Hindi fan-dub platform frontend with an initial Node.js/PostgreSQL API foundation.

## Current repository

- Premium dark red/black responsive frontend and sample catalogue placeholders
- Express API server with Google ID-token verification
- Opaque, hashed, HTTP-only server sessions
- PostgreSQL schema for users, sessions, trial usage, subscriptions, playback sessions, payments, and admin audit events
- Account-bound 30-minute trial ledger and single active playback session per account
- Admin allowlist with grant/revoke membership endpoint
- Rate limits, Helmet security headers, origin allowlist, and static-file allowlist

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in real values.
4. Apply `db/schema.sql` to the PostgreSQL database.
5. Run `npm start` and open `http://localhost:3000`.

## Required environment

- `DATABASE_URL`: PostgreSQL connection string
- `GOOGLE_CLIENT_ID`: Google OAuth web client ID (configure the authorized JavaScript origin)
- `SESSION_SECRET`: long random secret reserved for future signing/CSRF integrations
- `APP_ORIGIN`: exact comma-separated browser origin allowlist, e.g. `https://your-domain.example`
- `ADMIN_EMAILS`: comma-separated Google account emails allowed to use admin endpoints
- `NODE_ENV=production` enables secure cookies and production database TLS behavior

Never commit `.env` or expose database credentials in browser code.

## API routes

- `GET /api/health` — backend and database readiness
- `GET /api/config` — public Google client ID for frontend sign-in integration
- `POST /api/auth/google` — verifies a Google ID token and creates a server session
- `GET /api/me`, `GET /api/account`, `POST /api/auth/logout`
- `POST /api/playback/start`, `POST /api/playback/heartbeat`, `POST /api/playback/stop`
- `POST /api/admin/access` — admin-only membership grant/revoke

Playback clients must call the heartbeat endpoint about every 10 seconds while media is genuinely playing. A missed heartbeat closes the session; parallel active sessions are rejected. The trial ledger is account-bound and shared across titles.

## Not production-ready yet

This is a backend foundation, not a launched streaming service. Google sign-in UI is not wired into the frontend yet; configure OAuth origins and connect the browser GIS callback before enabling catalogue access. Payment checkout and provider-signed webhook verification are not implemented, so the app must not accept browser-side payment claims or auto-activate paid subscriptions. The adaptive HLS/DASH player, protected video origin/signed playback URLs, content/admin catalogue tools, watch history, release notifications, and automated subscription expiry processing still need implementation.

The current catalogue contains sample placeholder entries only. No playable anime episodes are included.

## Rights requirement

Before publishing any anime episodes, obtain the required streaming/distribution permissions. Permission to dub an anime does not automatically grant the right to stream or distribute it.

## Deployment

The API can run as a Node web service (for example, Render) with the environment above and the schema applied. Do not deploy publicly until the database, Google OAuth origins, admin allowlist, and cookie domain/origin settings are correct.
