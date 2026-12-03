require("dotenv").config();
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const multer = require("multer");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");
const { OAuth2Client } = require("google-auth-library");

const required = ["DATABASE_URL", "GOOGLE_CLIENT_ID", "SESSION_SECRET", "APP_ORIGIN"];
const missing = required.filter((key) => !process.env[key]);
const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const storageReady = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_ENDPOINT_URL_S3 && process.env.S3_BUCKET);
const s3 = storageReady ? new S3Client({ region: process.env.AWS_REGION || "ap-southeast-1", endpoint: process.env.AWS_ENDPOINT_URL_S3, forcePathStyle: true, credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } }) : null;
const upload = multer({ dest: "/tmp/dubsphere-uploads", limits: { fileSize: 500 * 1024 * 1024 }, fileFilter: (_req, file, callback) => callback(null, ["video/mp4", "video/webm", "video/quicktime"].includes(file.mimetype)) });
const PORT = Number(process.env.PORT || 3000);
const COOKIE_NAME = "dubsphere_session";
const SESSION_DAYS = 14;
const HEARTBEAT_INTERVAL_SECONDS = 10;
const MAX_HEARTBEAT_GAP_SECONDS = 25;
const allowedOrigins = new Set(
  (process.env.APP_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean)
);

app.disable("x-powered-by");
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: {
    directives: {
      "script-src": ["'self'", "https://accounts.google.com/gsi/client"],
      "frame-src": ["'self'", "https://accounts.google.com/gsi/"],
      "connect-src": ["'self'", "https://accounts.google.com/gsi/"],
      "style-src": ["'self'", "'unsafe-inline'", "https://accounts.google.com/gsi/style"],
      "img-src": ["'self'", "data:", "https:"]
    }
  }
}));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    const origin = req.get("origin");
    if (origin && !allowedOrigins.has(origin)) {
      return res.status(403).json({ error: "Origin not allowed" });
    }
  }
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  credentials: true
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false });

function hash(value) {
  return crypto.createHmac("sha256", process.env.SESSION_SECRET).update(value).digest("hex");
}
function newToken() {
  return crypto.randomBytes(32).toString("base64url");
}
function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000
  });
}
function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
}
async function requireUser(req, res, next) {
  try {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: "Sign in required" });
    const result = await pool.query(
      `SELECT u.id, u.email, u.display_name, u.avatar_url
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash(token)]
    );
    if (!result.rowCount) return res.status(401).json({ error: "Session expired" });
    req.user = result.rows[0];
    next();
  } catch (error) {
    next(error);
  }
}
function isAdminEmail(email) {
  const admins = (process.env.ADMIN_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return admins.includes(String(email || "").toLowerCase());
}
function requireAdmin(req, res, next) {
  if (!isAdminEmail(req.user.email)) return res.status(403).json({ error: "Admin access required" });
  next();
}
async function getEntitlement(client, userId) {
  const sub = await client.query(
    "SELECT expires_at FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()",
    [userId]
  );
  if (sub.rowCount) return { premium: true, expires_at: sub.rows[0].expires_at, trial_seconds_remaining: 0 };
  const trial = await client.query("SELECT remaining_seconds FROM trial_usage WHERE user_id = $1", [userId]);
  return { premium: false, expires_at: null, trial_seconds_remaining: trial.rowCount ? trial.rows[0].remaining_seconds : 1800 };
}

app.get("/api/config", (_req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null }));

app.get("/api/health", async (_req, res) => {
  if (missing.length) return res.status(503).json({ ok: false, missing_environment: missing });
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, service: "DUBSPHERE API" });
  } catch {
    res.status(503).json({ ok: false, error: "Database unavailable" });
  }
});

app.post("/api/auth/google", authLimiter, async (req, res, next) => {
  try {
    if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ error: "Google sign-in is not configured" });
    const credential = req.body && req.body.credential;
    if (typeof credential !== "string" || credential.length > 10000) return res.status(400).json({ error: "Missing Google credential" });
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
      return res.status(401).json({ error: "Google account could not be verified" });
    }
    const userResult = await pool.query(
      `INSERT INTO users (google_sub, email, display_name, avatar_url)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (google_sub) DO UPDATE SET
         email = EXCLUDED.email,
         display_name = EXCLUDED.display_name,
         avatar_url = EXCLUDED.avatar_url,
         updated_at = now()
       RETURNING id, email, display_name, avatar_url`,
      [payload.sub, payload.email.toLowerCase(), payload.name || "DUBSPHERE member", payload.picture || null]
    );
    const user = userResult.rows[0];
    const token = newToken();
    await pool.query(
      "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '14 days')",
      [user.id, hash(token)]
    );
    setSessionCookie(res, token);
    const entitlement = await getEntitlement(pool, user.id);
    res.json({ user, entitlement });
  } catch (error) {
    if (error.message && /Token used too late|Invalid token|Wrong number of segments/i.test(error.message)) {
      return res.status(401).json({ error: "Google credential is invalid or expired" });
    }
    next(error);
  }
});

app.get("/api/me", requireUser, async (req, res, next) => {
  try {
    const entitlement = await getEntitlement(pool, req.user.id);
    res.json({ user: req.user, entitlement });
  } catch (error) { next(error); }
});

app.post("/api/auth/logout", requireUser, async (req, res, next) => {
  try {
    const token = req.cookies[COOKIE_NAME];
    await pool.query("DELETE FROM auth_sessions WHERE token_hash = $1", [hash(token)]);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.post("/api/playback/start", apiLimiter, requireUser, async (req, res, next) => {
  const contentId = String(req.body?.contentId || "").trim();
  if (!contentId || contentId.length > 160) return res.status(400).json({ error: "A valid contentId is required" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [req.user.id]);
    const entitlement = await getEntitlement(client, req.user.id);
    if (!entitlement.premium && entitlement.trial_seconds_remaining <= 0) {
      await client.query("COMMIT");
      return res.status(402).json({ error: "Trial finished. Membership required.", entitlement });
    }
    const active = await client.query(
      "SELECT id, last_heartbeat FROM playback_sessions WHERE user_id = $1 AND status = 'active' FOR UPDATE",
      [req.user.id]
    );
    if (active.rowCount) {
      const age = (Date.now() - new Date(active.rows[0].last_heartbeat).getTime()) / 1000;
      if (age <= MAX_HEARTBEAT_GAP_SECONDS) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Another playback session is already active on this account." });
      }
      await client.query("UPDATE playback_sessions SET status = 'stale', ended_at = now() WHERE id = $1", [active.rows[0].id]);
    }
    if (!entitlement.premium) {
      await client.query(
        "INSERT INTO trial_usage (user_id, remaining_seconds) VALUES ($1, 1800) ON CONFLICT (user_id) DO NOTHING",
        [req.user.id]
      );
    }
    const created = await client.query(
      "INSERT INTO playback_sessions (user_id, content_id, status) VALUES ($1, $2, 'active') RETURNING id, started_at",
      [req.user.id, contentId]
    );
    await client.query("COMMIT");
    res.status(201).json({
      session_id: created.rows[0].id,
      started_at: created.rows[0].started_at,
      heartbeat_every_seconds: HEARTBEAT_INTERVAL_SECONDS,
      premium: entitlement.premium,
      trial_seconds_remaining: entitlement.trial_seconds_remaining
    });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally { client.release(); }
});

app.post("/api/playback/heartbeat", apiLimiter, requireUser, async (req, res, next) => {
  const sessionId = req.body?.sessionId;
  if (typeof sessionId !== "string") return res.status(400).json({ error: "Missing playback session" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const session = await client.query(
      "SELECT id, last_heartbeat FROM playback_sessions WHERE id = $1 AND user_id = $2 AND status = 'active' FOR UPDATE",
      [sessionId, req.user.id]
    );
    if (!session.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Playback session is no longer active" });
    }
    const elapsed = Math.max(0, Math.floor((Date.now() - new Date(session.rows[0].last_heartbeat).getTime()) / 1000));
    if (elapsed > MAX_HEARTBEAT_GAP_SECONDS) {
      await client.query("UPDATE playback_sessions SET status = 'stale', ended_at = now() WHERE id = $1", [sessionId]);
      await client.query("COMMIT");
      return res.status(409).json({ error: "Playback heartbeat missed. Start playback again." });
    }
    const premium = await client.query(
      "SELECT 1 FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()",
      [req.user.id]
    );
    let remaining = null;
    if (!premium.rowCount) {
      const trial = await client.query("SELECT remaining_seconds FROM trial_usage WHERE user_id = $1 FOR UPDATE", [req.user.id]);
      remaining = Math.max(0, (trial.rows[0]?.remaining_seconds ?? 1800) - elapsed);
      await client.query(
        "INSERT INTO trial_usage (user_id, remaining_seconds) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET remaining_seconds = EXCLUDED.remaining_seconds, updated_at = now()",
        [req.user.id, remaining]
      );
    }
    await client.query(
      "UPDATE playback_sessions SET last_heartbeat = now(), status = CASE WHEN $2::int = 0 THEN 'completed' ELSE status END, ended_at = CASE WHEN $2::int = 0 THEN now() ELSE ended_at END WHERE id = $1",
      [sessionId, remaining === null ? -1 : remaining]
    );
    await client.query("COMMIT");
    res.json({ ok: true, premium: Boolean(premium.rowCount), trial_seconds_remaining: remaining });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally { client.release(); }
});

app.post("/api/playback/stop", requireUser, async (req, res, next) => {
  const sessionId = req.body?.sessionId;
  if (typeof sessionId !== "string") return res.status(400).json({ error: "Missing playback session" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const session = await client.query(
      "SELECT id, last_heartbeat FROM playback_sessions WHERE id = $1 AND user_id = $2 AND status = 'active' FOR UPDATE",
      [sessionId, req.user.id]
    );
    if (!session.rowCount) {
      await client.query("ROLLBACK");
      return res.json({ ok: true });
    }
    const elapsed = Math.min(MAX_HEARTBEAT_GAP_SECONDS, Math.max(0,
      Math.floor((Date.now() - new Date(session.rows[0].last_heartbeat).getTime()) / 1000)
    ));
    const premium = await client.query(
      "SELECT 1 FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()",
      [req.user.id]
    );
    let remaining = null;
    if (!premium.rowCount) {
      const trial = await client.query("SELECT remaining_seconds FROM trial_usage WHERE user_id = $1 FOR UPDATE", [req.user.id]);
      remaining = Math.max(0, (trial.rows[0]?.remaining_seconds ?? 1800) - elapsed);
      await client.query(
        "INSERT INTO trial_usage (user_id, remaining_seconds) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET remaining_seconds = EXCLUDED.remaining_seconds, updated_at = now()",
        [req.user.id, remaining]
      );
    }
    await client.query(
      "UPDATE playback_sessions SET status = 'stopped', last_heartbeat = now(), ended_at = now() WHERE id = $1",
      [sessionId]
    );
    await client.query("COMMIT");
    res.json({ ok: true, trial_seconds_remaining: remaining });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally { client.release(); }
});

app.get("/api/account", requireUser, async (req, res, next) => {
  try {
    const entitlement = await getEntitlement(pool, req.user.id);
    const payments = await pool.query(
      "SELECT amount_paise, currency, status, created_at FROM payment_records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20",
      [req.user.id]
    );
    res.json({ user: req.user, entitlement, payments: payments.rows });
  } catch (error) { next(error); }
});

app.post("/api/admin/access", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const action = req.body?.action;
    const days = Number(req.body?.days || 30);
    if (!email || !["grant", "revoke"].includes(action)) return res.status(400).json({ error: "Provide email and grant/revoke action" });
    if (action === "grant" && (!Number.isInteger(days) || days < 1 || days > 365)) return res.status(400).json({ error: "days must be between 1 and 365" });
    const user = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (!user.rowCount) return res.status(404).json({ error: "User not found" });
    if (action === "grant") {
      await pool.query(
        `INSERT INTO subscriptions (user_id, status, starts_at, expires_at, granted_by)
         VALUES ($1, 'active', now(), now() + ($2::text || ' days')::interval, $3)
         ON CONFLICT (user_id) DO UPDATE SET status = 'active', starts_at = now(),
           expires_at = now() + ($2::text || ' days')::interval, granted_by = $3, updated_at = now()`,
        [user.rows[0].id, days, req.user.id]
      );
    } else {
      await pool.query("UPDATE subscriptions SET status = 'revoked', updated_at = now() WHERE user_id = $1", [user.rows[0].id]);
    }
    await pool.query(
      "INSERT INTO admin_events (admin_user_id, target_user_id, action, details) VALUES ($1, $2, $3, $4)",
      [req.user.id, user.rows[0].id, action, JSON.stringify({ days: action === "grant" ? days : null })]
    );
    res.json({ ok: true, action, email });
  } catch (error) { next(error); }
});


app.get("/api/admin/status", requireUser, (req, res) => {
  const admins = (process.env.ADMIN_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  res.json({ is_admin: admins.includes(req.user.email.toLowerCase()) });
});

app.get("/api/media/catalogue", async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT DISTINCT title FROM media_episodes WHERE is_published = true ORDER BY title");
    res.json({ titles: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/admin/media/catalogue", requireUser, requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT DISTINCT title FROM media_episodes ORDER BY title");
    res.json({ titles: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/media/episodes", requireUser, async (req, res, next) => {
  if (!storageReady) return res.status(503).json({ error: "Video storage is not configured" });
  try {
    const title = String(req.query.title || "").trim();
    if (!title || title.length > 160) return res.status(400).json({ error: "A valid title is required" });
    const result = await pool.query(
      "SELECT id, title, season_number, episode_number, episode_name, storage_key, is_published FROM media_episodes WHERE title = $1 AND ($2::boolean OR is_published = true) ORDER BY season_number, episode_number",
      [title, isAdminEmail(req.user.email)]
    );
    const episodes = await Promise.all(result.rows.map(async (episode) => ({
      id: episode.id, title: episode.title, season_number: episode.season_number,
      episode_number: episode.episode_number, episode_name: episode.episode_name, is_published: episode.is_published,
      video_url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: episode.storage_key }), { expiresIn: 3600 })
    })));
    res.json({ episodes });
  } catch (error) { next(error); }
});

app.delete("/api/admin/media/episodes/:id", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const found = await pool.query("SELECT id, storage_key FROM media_episodes WHERE id = $1", [req.params.id]);
    if (!found.rowCount) return res.status(404).json({ error: "Episode not found" });
    if (storageReady && found.rows[0].storage_key) {
      await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: found.rows[0].storage_key }));
    }
    await pool.query("DELETE FROM media_episodes WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.delete("/api/admin/media/titles", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    if (!title || title.length > 160) return res.status(400).json({ error: "A valid anime title is required" });
    const found = await pool.query("SELECT id, storage_key FROM media_episodes WHERE title = $1", [title]);
    if (!found.rowCount) return res.status(404).json({ error: "Anime not found" });
    if (storageReady) {
      for (const episode of found.rows) {
        if (episode.storage_key) await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: episode.storage_key }));
      }
    }
    await pool.query("DELETE FROM media_episodes WHERE title = $1", [title]);
    res.json({ ok: true, deleted_episodes: found.rowCount });
  } catch (error) { next(error); }
});

app.post("/api/admin/media/upload", requireUser, requireAdmin, (req, res, next) => {
  if (!storageReady) return res.status(503).json({ error: "Video storage is not configured" });
  upload.single("video")(req, res, async (uploadError) => {
    if (uploadError) {
      const status = uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadError.code === "LIMIT_FILE_SIZE" ? "Video must be 500 MB or smaller" : "Choose an MP4, WebM, or MOV video file" });
    }
    const file = req.file;
    try {
      if (!file) return res.status(400).json({ error: "Select a video file" });
      const title = String(req.body.title || "").trim();
      const season = Number(req.body.season_number || 1);
      const episode = Number(req.body.episode_number);
      const name = String(req.body.episode_name || "").trim().slice(0, 120);
      const published = req.body.is_published === "true";
      if (!title || title.length > 160 || !Number.isInteger(season) || season < 1 || season > 99 || !Number.isInteger(episode) || episode < 1 || episode > 999) {
        return res.status(400).json({ error: "Enter a title, valid season, and episode number" });
      }
      const ext = ({ "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" })[file.mimetype];
      if (!ext) return res.status(400).json({ error: "Unsupported video format" });
      const key = "episodes/" + crypto.randomUUID() + "." + ext;
      await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: fs.createReadStream(file.path), ContentLength: file.size, ContentType: file.mimetype }));
      const saved = await pool.query(
        "INSERT INTO media_episodes (title, season_number, episode_number, episode_name, storage_key, content_type, size_bytes, is_published, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,title,season_number,episode_number,episode_name,is_published",
        [title, season, episode, name, key, file.mimetype, file.size, published, req.user.id]
      );
      res.status(201).json({ ok: true, episode: saved.rows[0] });
    } catch (error) {
      next(error);
    } finally {
      if (file) fs.promises.unlink(file.path).catch(() => {});
    }
  });
});

app.use(express.static(path.join(__dirname)));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(__dirname, "index.html"));
});
app.use((error, _req, res, _next) => {
  console.error("API error:", error.message);
  res.status(500).json({ error: "Internal server error" });
});

if (missing.length) console.warn("DUBSPHERE backend missing environment:", missing.join(", "));
app.listen(PORT, () => console.log(`DUBSPHERE API listening on port ${PORT}`));
