# DUBSPHERE

DUBSPHERE is a multi-page Hindi fan-dub catalogue and membership platform built with Node.js, Express, PostgreSQL, and Neon Object Storage.

## Current application

- Separate Home, Explore, Anime details, Watch, Account, Studio, Team, and Release Schedule pages.
- Google Identity Services sign-in with server-verified ID tokens and opaque, hashed HTTP-only sessions.
- Public catalogue browsing; sign-in is required for account-specific actions and playback.
- User watchlist, playback progress, community reviews, and account membership status.
- Admin-only Studio for anime, seasons, episodes, posters, thumbnails, episode credits, team profiles, member search, membership grants/revocations, and storage usage.
- Episode 1 of each published anime is free. Later episodes require an active membership; admin accounts can preview unreleased content.
- Membership is manually verified and granted by an administrator. There is no online checkout or payment webhook.
- Episode video objects are stored in configured S3-compatible Neon Object Storage pools. Playback currently uses signed object URLs and the browser's native video element.

## Important limitations

- The current player is direct-file playback, not adaptive HLS/DASH. It does not promise a particular concurrent-viewer capacity.
- Payment collection and automated subscription expiry notifications are not implemented.
- The application does not include anime content. Publish only content for which the necessary streaming/distribution rights have been obtained.
- The legacy `trial_usage` table may remain in existing databases for compatibility; it is no longer used to limit free episode playback.
- Storage capacity is enforced per configured pool by the application. Verify actual provider quotas separately.

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in real values.
4. Apply `db/schema.sql` to PostgreSQL.
5. Configure the Neon Object Storage credentials and bucket settings in the environment.
6. Set the exact browser origin in `APP_ORIGIN` and configure the same origin in Google OAuth.
7. Run `npm start` and open `http://localhost:3000`.

## Required environment

- `DATABASE_URL`: PostgreSQL connection string.
- `GOOGLE_CLIENT_ID`: Google OAuth web client ID.
- `SESSION_SECRET`: long random secret used to hash session tokens.
- `APP_ORIGIN`: comma-separated exact browser origin allowlist.
- `ADMIN_EMAILS`: comma-separated Google account emails allowed to use admin endpoints.
- `NODE_ENV=production`: enables secure cookies and production database TLS behavior.

## Optional object-storage environment

The primary storage pool uses `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, and `S3_BUCKET`. Additional pools can be configured with `DUBSPHERE_STORAGE_POOLS` as a JSON array. Keep credentials only in the hosting provider's secret environment settings; never commit them.

## Security and deployment notes

- Static delivery is restricted to an explicit allowlist of public HTML assets, stylesheets, and browser scripts. Server source, database schema, tests, and package metadata are not public assets.
- Admin endpoints require a verified Google session and an email in `ADMIN_EMAILS`.
- Video uploads use short-lived signed upload URLs and a server-side finalize check for expected size and content type.
- The server applies Helmet headers, an origin allowlist, rate limits, and parameterized database queries.
- Apply schema changes only after taking a database backup. Do not delete or migrate existing storage pools as part of a routine deploy.

## Tests

Run `npm test` for the Node.js test suite. GitHub Actions runs tests and syntax checks for relevant pull requests and pushes to `main`.

## Rights

Permission to dub an anime does not automatically grant the right to stream or distribute it. Obtain the required rights before publishing episodes.
