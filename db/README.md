# Database setup

1. Create or select a PostgreSQL database.
2. Apply `schema.sql` once using the database owner.
3. Set `DATABASE_URL` in the backend environment.
4. Keep database credentials out of Git and browser code.

The schema stores Google-linked users, hashed server sessions, trial usage, subscriptions, playback sessions, payment records, and admin audit events.

Do not insert a paid subscription because a browser says payment succeeded. Only a verified provider webhook (with signature verification and idempotency) should create a verified payment and activate membership.
