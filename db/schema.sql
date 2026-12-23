-- DUBSPHERE production foundation. Apply once to the configured PostgreSQL database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS trial_usage (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  remaining_seconds integer NOT NULL DEFAULT 1800 CHECK (remaining_seconds BETWEEN 0 AND 1800),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('active', 'expired', 'revoked', 'pending')),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  granted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscriptions_active_idx ON subscriptions(user_id, expires_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS playback_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'stopped', 'completed', 'stale')),
  started_at timestamptz NOT NULL DEFAULT now(),
  last_heartbeat timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_playback_per_user
  ON playback_sessions(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS playback_sessions_user_idx ON playback_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS payment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_payment_id text UNIQUE,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL CHECK (status IN ('created', 'pending', 'verified', 'failed', 'refunded')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL REFERENCES users(id),
  target_user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);


-- Media catalogue tables. These are also guarded by CREATE IF NOT EXISTS at startup.
CREATE TABLE IF NOT EXISTS media_titles (
  title VARCHAR(160) PRIMARY KEY,
  genre VARCHAR(80) NOT NULL DEFAULT '',
  description VARCHAR(700) NOT NULL DEFAULT '',
  poster_key TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS media_seasons (
  title VARCHAR(160) NOT NULL REFERENCES media_titles(title) ON DELETE CASCADE,
  season_number INTEGER NOT NULL CHECK (season_number BETWEEN 1 AND 99),
  season_name VARCHAR(100) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (title, season_number)
);

CREATE TABLE IF NOT EXISTS media_episodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL REFERENCES media_titles(title) ON DELETE CASCADE,
  season_number INTEGER NOT NULL CHECK (season_number BETWEEN 1 AND 99),
  episode_number INTEGER NOT NULL CHECK (episode_number BETWEEN 1 AND 999),
  episode_name VARCHAR(120) NOT NULL DEFAULT '',
  storage_key TEXT NOT NULL,
  content_type VARCHAR(80) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  release_at TIMESTAMPTZ,
  intro_start_seconds INTEGER,
  intro_end_seconds INTEGER,
  thumbnail_key TEXT,
  UNIQUE (storage_key)
);
CREATE INDEX IF NOT EXISTS media_episodes_catalog_idx
  ON media_episodes(title, season_number, episode_number);
