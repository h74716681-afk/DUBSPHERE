require("dotenv").config();
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const multer = require("multer");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command, HeadObjectCommand, PutBucketCorsCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");
const { OAuth2Client } = require("google-auth-library");
const { isValidIsoDate } = require("./lib/validation");
const PUBLIC_STATIC_FILES = require("./lib/public-files");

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
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024 * 1024;
const primaryStorageReady = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_ENDPOINT_URL_S3 && process.env.S3_BUCKET);
const storagePools = [];
if (primaryStorageReady) {
  storagePools.push({
    id: "neon-01", name: "Neon Storage 01", endpoint: process.env.AWS_ENDPOINT_URL_S3,
    region: process.env.AWS_REGION || "ap-southeast-1", bucket: process.env.S3_BUCKET,
    client: new S3Client({ region: process.env.AWS_REGION || "ap-southeast-1", endpoint: process.env.AWS_ENDPOINT_URL_S3, forcePathStyle: true, credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } })
  });
}
let extraStorageConfig = [];
for (const envName of ["DUBSPHERE_STORAGE_POOLS", ...Array.from({length: 8}, (_, i) => `DUBSPHERE_STORAGE_POOL_${String(i + 3).padStart(2, "0")}`)]) {
  try {
    const parsed = JSON.parse(process.env[envName] || "[]");
    if (Array.isArray(parsed)) extraStorageConfig.push(...parsed);
    else if (parsed && typeof parsed === "object") extraStorageConfig.push(parsed);
  } catch { console.error(envName+" must be valid JSON"); }
}
for (const item of extraStorageConfig) {
  if (!item?.id || !item?.endpoint || !item?.bucket || !item?.accessKeyId || !item?.secretAccessKey) continue;
  storagePools.push({
    id: String(item.id), name: String(item.name || item.id), endpoint: item.endpoint,
    region: item.region || "ap-southeast-1", bucket: item.bucket,
    client: new S3Client({ region: item.region || "ap-southeast-1", endpoint: item.endpoint, forcePathStyle: true, credentials: { accessKeyId: item.accessKeyId, secretAccessKey: item.secretAccessKey } })
  });
}
const storageReady = storagePools.length > 0;
function resolveStorageKey(value) {
  const raw = String(value || ""), split = raw.indexOf("::");
  const id = split >= 0 ? raw.slice(0, split) : "neon-01";
  const target = storagePools.find(item => item.id === id) || storagePools[0];
  return { pool: target, key: split >= 0 ? raw.slice(split + 2) : raw };
}
async function storageUsage(target) {
  let usedBytes = 0, objects = 0, token;
  do {
    const page = await target.client.send(new ListObjectsV2Command({ Bucket: target.bucket, ContinuationToken: token }));
    for (const item of page.Contents || []) { usedBytes += Number(item.Size || 0); objects++; }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return { usedBytes, objects };
}
async function putStorageObject(input) {
  const usages = await Promise.all(storagePools.map(async target => ({ target, ...(await storageUsage(target)) })));
  const size = Number(input.ContentLength || 0);
  const selected = usages.filter(item => item.usedBytes + size <= STORAGE_LIMIT_BYTES).sort((a,b) => a.usedBytes - b.usedBytes)[0];
  if (!selected) { const error = new Error("All connected Neon storage locations are full. Add another storage project or remove old files."); error.status = 507; throw error; }
  await selected.target.client.send(new PutObjectCommand({ ...input, Bucket: selected.target.bucket }));
  return selected.target.id + "::" + input.Key;
}
async function deleteStorageObject(value) {
  if (!value) return;
  const { pool: target, key } = resolveStorageKey(value);
  if (target && key) await target.client.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: key }));
}

async function deleteEpisodeAssets(episodes) {
  const ids = episodes.map(episode => String(episode.id));
  if (!ids.length) return;
  const credits = await pool.query(
    "SELECT character_avatar_key FROM episode_credits WHERE episode_id = ANY($1::text[])",
    [ids]
  );
  if (storageReady) {
    const keys = [
      ...episodes.flatMap(episode => [episode.storage_key, episode.thumbnail_key]),
      ...credits.rows.map(credit => credit.character_avatar_key)
    ].filter(Boolean);
    for (const key of new Set(keys)) {
      await deleteStorageObject(key).catch(error => {
        console.warn("Episode asset cleanup failed:", error.message);
      });
    }
  }
  await pool.query("DELETE FROM episode_credits WHERE episode_id = ANY($1::text[])", [ids]);
}
async function signedStorageUrl(value, expiresIn = 3600) {
  const { pool: target, key } = resolveStorageKey(value);
  if (!target || !key) return null;
  return getSignedUrl(target.client, new GetObjectCommand({ Bucket: target.bucket, Key: key }), { expiresIn });
}
async function storageOverview() {
  const pools = await Promise.all(storagePools.map(async target => {
    const usage = await storageUsage(target);
    return { id: target.id, name: target.name, used_bytes: usage.usedBytes, object_count: usage.objects, capacity_bytes: STORAGE_LIMIT_BYTES, free_bytes: Math.max(0, STORAGE_LIMIT_BYTES - usage.usedBytes), used_percent: Math.min(100, usage.usedBytes / STORAGE_LIMIT_BYTES * 100) };
  }));
  const used = pools.reduce((sum,item)=>sum+item.used_bytes,0), capacity = pools.length * STORAGE_LIMIT_BYTES;
  return { pools, used_bytes: used, capacity_bytes: capacity, free_bytes: Math.max(0,capacity-used), used_percent: capacity ? used/capacity*100 : 0 };
}
const MAX_VIDEO_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
const upload = multer({ dest: "/tmp/dubsphere-uploads", limits: { fileSize: MAX_VIDEO_UPLOAD_BYTES }, fileFilter: (_req, file, callback) => callback(null, ["video/mp4", "video/webm", "video/quicktime"].includes(file.mimetype)) });
const posterUpload = multer({ dest: "/tmp/dubsphere-uploads", limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, callback) => callback(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) });
const episodeThumbnailUpload = multer({ dest:"/tmp/dubsphere-uploads", limits:{fileSize:5*1024*1024}, fileFilter:(_req,file,cb)=>cb(null,["image/jpeg","image/png","image/webp"].includes(file.mimetype)) });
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
      "connect-src": ["'self'", "https://accounts.google.com/gsi/", ...storagePools.map(item => new URL(item.endpoint).origin)],
      "media-src": ["'self'", "blob:", ...storagePools.map(item => new URL(item.endpoint).origin)],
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
  // Free access is episode 1 of each anime; there is no account-wide 30-minute trial.
  return { premium: false, expires_at: null, trial_seconds_remaining: 0 };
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
    const admin = isAdminEmail(req.user.email);
    const episodeAccess = await client.query(
      `SELECT e.id, e.title,
              (e.id = (
                SELECT first_episode.id FROM media_episodes first_episode
                WHERE first_episode.title = e.title AND first_episode.is_published = true
                ORDER BY first_episode.season_number, first_episode.episode_number, first_episode.id
                LIMIT 1
              )) AS is_free_episode
       FROM media_episodes e
       JOIN media_titles t ON t.title = e.title
       WHERE e.id::text = $1
         AND ($2::boolean OR (e.is_published = true AND t.is_published = true AND (e.release_at IS NULL OR e.release_at <= now())))`,
      [contentId, admin]
    );
    if (!episodeAccess.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Episode not found or not released." });
    }
    if (!entitlement.premium && !admin && !episodeAccess.rows[0].is_free_episode) {
      await client.query("ROLLBACK");
      return res.status(402).json({ error: "This episode is Premium-only. Get membership to continue." });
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
      free_episode_access: true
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
    await client.query("UPDATE playback_sessions SET last_heartbeat = now() WHERE id = $1", [sessionId]);
    await client.query("COMMIT");
    res.json({ ok: true, premium: Boolean(premium.rowCount), trial_seconds_remaining: null });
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

app.get("/api/user/library", requireUser, async(req,res,next)=>{
 try{
  const [list,progress,stats]=await Promise.all([
   pool.query("SELECT w.title,t.genre,t.poster_key,w.created_at FROM user_watchlist w LEFT JOIN media_titles t ON t.title=w.title WHERE w.user_id=$1 AND t.is_published=true ORDER BY w.created_at DESC",[req.user.id]),
   pool.query("SELECT p.episode_id,p.current_seconds,p.duration_seconds,p.completed,p.updated_at,e.title,e.season_number,e.episode_number,e.episode_name FROM user_watch_progress p JOIN media_episodes e ON e.id::text=p.episode_id WHERE p.user_id=$1 ORDER BY p.updated_at DESC LIMIT 50",[req.user.id]),
   pool.query("SELECT COUNT(*) FILTER (WHERE completed) AS completed_episodes,COUNT(*) AS episodes_started,COALESCE(SUM(total_watch_seconds),0) AS total_watch_seconds FROM user_watch_progress WHERE user_id=$1",[req.user.id])]);
  const watchlist=await Promise.all(list.rows.map(async r=>({title:r.title,genre:r.genre,poster_url:await posterUrl(r.poster_key),saved_at:r.created_at})));
  res.json({watchlist,progress:progress.rows,stats:stats.rows[0]});
 }catch(error){next(error);}
});
app.post("/api/user/watchlist", requireUser, async(req,res,next)=>{
 try{const title=String(req.body?.title||"").trim();if(!title||title.length>160)return res.status(400).json({error:"A valid anime title is required"});
  const exists=await pool.query("SELECT 1 FROM media_titles WHERE title=$1 AND is_published=true",[title]);if(!exists.rowCount)return res.status(404).json({error:"Anime not found"});
  await pool.query("INSERT INTO user_watchlist(user_id,title) VALUES($1,$2) ON CONFLICT(user_id,title) DO NOTHING",[req.user.id,title]);res.status(201).json({ok:true,title});
 }catch(error){next(error);}
});
app.delete("/api/user/watchlist/:title", requireUser, async(req,res,next)=>{
 try{await pool.query("DELETE FROM user_watchlist WHERE user_id=$1 AND title=$2",[req.user.id,req.params.title]);res.json({ok:true});}catch(error){next(error);}
});
app.put("/api/user/progress", requireUser, apiLimiter, async(req,res,next)=>{
 try{
  const episodeId=String(req.body?.episode_id||"").trim(),current=Math.max(0,Math.floor(Number(req.body?.current_seconds)||0)),duration=Math.max(0,Math.floor(Number(req.body?.duration_seconds)||0));
  if(!episodeId||episodeId.length>80)return res.status(400).json({error:"Invalid playback progress"});
  const episode=await pool.query("SELECT id FROM media_episodes WHERE id::text=$1 AND is_published=true",[episodeId]);if(!episode.rowCount)return res.status(404).json({error:"Episode not found"});
  const completed=duration>0&&current/duration>=0.95;
  const saved=await pool.query("INSERT INTO user_watch_progress(user_id,episode_id,current_seconds,duration_seconds,completed,total_watch_seconds,updated_at) VALUES($1,$2,$3,$4,$5,$6,now()) ON CONFLICT(user_id,episode_id) DO UPDATE SET total_watch_seconds=user_watch_progress.total_watch_seconds+GREATEST(0,LEAST(60,EXCLUDED.current_seconds-user_watch_progress.current_seconds)),current_seconds=EXCLUDED.current_seconds,duration_seconds=GREATEST(EXCLUDED.duration_seconds,user_watch_progress.duration_seconds),completed=EXCLUDED.completed,updated_at=now() RETURNING current_seconds,duration_seconds,completed",[req.user.id,episodeId,current,duration,completed,0]);
  res.json({ok:true,progress:saved.rows[0]});
 }catch(error){next(error);}
});
app.get("/api/releases", async(_req,res,next)=>{
 try{
  const result=await pool.query("SELECT e.id::text AS episode_id,e.title,e.season_number,e.episode_number,e.episode_name,e.release_at,t.poster_key FROM media_episodes e JOIN media_titles t ON t.title=e.title WHERE e.is_published=true AND t.is_published=true AND e.release_at IS NOT NULL AND e.release_at >= now() ORDER BY e.release_at,e.title,e.season_number,e.episode_number LIMIT 200");
  const releases=await Promise.all(result.rows.map(async r=>({...r,poster_url:await posterUrl(r.poster_key)})));res.json({releases});
 }catch(error){next(error);}
});
app.get("/api/media/titles/:title/reviews", async(req,res,next)=>{
 try{const title=String(req.params.title||"").slice(0,160);const [summary,reviews]=await Promise.all([
  pool.query("SELECT COUNT(*)::int AS review_count,ROUND(AVG(rating)::numeric,1) AS average_rating FROM media_reviews WHERE title=$1 AND is_visible=true",[title]),
  pool.query("SELECT r.id,r.rating,r.body,r.created_at,u.display_name,u.avatar_url FROM media_reviews r JOIN users u ON u.id=r.user_id WHERE r.title=$1 AND r.is_visible=true ORDER BY r.created_at DESC LIMIT 50",[title])]);res.json({summary:summary.rows[0],reviews:reviews.rows});
 }catch(error){next(error);}
});
app.post("/api/media/titles/:title/reviews", requireUser, apiLimiter, async(req,res,next)=>{
 try{const title=String(req.params.title||"").slice(0,160),rating=Number(req.body?.rating),body=String(req.body?.body||"").trim().slice(0,1200);
  if(!Number.isInteger(rating)||rating<1||rating>5||body.length<3)return res.status(400).json({error:"Choose a 1–5 star rating and write at least 3 characters."});
  const exists=await pool.query("SELECT 1 FROM media_titles WHERE title=$1 AND is_published=true",[title]);if(!exists.rowCount)return res.status(404).json({error:"Anime not found"});
  const saved=await pool.query("INSERT INTO media_reviews(user_id,title,rating,body) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,title) DO UPDATE SET rating=EXCLUDED.rating,body=EXCLUDED.body,is_visible=true,updated_at=now() RETURNING id,rating,body,created_at",[req.user.id,title,rating,body]);res.status(201).json({ok:true,review:saved.rows[0]});
 }catch(error){next(error);}
});
app.get("/api/admin/reviews", requireUser, requireAdmin, async(_req,res,next)=>{
 try{const result=await pool.query("SELECT r.id,r.title,r.rating,r.body,r.created_at,u.display_name FROM media_reviews r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 100");res.json({reviews:result.rows});}catch(error){next(error);}
});
app.delete("/api/media/reviews/:id", requireUser, async(req,res,next)=>{
 try{const removed=await pool.query("DELETE FROM media_reviews WHERE id=$1 AND (user_id=$2 OR $3::boolean) RETURNING id",[req.params.id,req.user.id,isAdminEmail(req.user.email)]);if(!removed.rowCount)return res.status(404).json({error:"Review not found"});res.json({ok:true});}
 catch(error){next(error);}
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


app.get("/api/admin/members", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim().slice(0, 100);
    const pattern = "%" + query + "%";
    const result = await pool.query(
      `SELECT u.id, u.email, u.display_name, u.avatar_url,
              (s.status = 'active' AND s.expires_at > now()) AS premium,
              s.expires_at
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       WHERE ($1 = '' OR u.email ILIKE $2 OR u.display_name ILIKE $2)
       ORDER BY CASE WHEN s.status = 'active' AND s.expires_at > now() THEN 0 ELSE 1 END,
                u.display_name ASC
       LIMIT 100`,
      [query, pattern]
    );
    res.json({ members: result.rows });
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

app.get("/api/admin/storage", requireUser, requireAdmin, async (_req,res,next) => {
  try { res.json(await storageOverview()); } catch(error) { next(error); }
});

app.post("/api/admin/media/upload-intent", requireUser, requireAdmin, async (req,res,next) => {
  try {
    if (!storageReady) return res.status(503).json({error:"Video storage is not configured"});
    const title=String(req.body?.title||"").trim(), season=Number(req.body?.season_number), episode=Number(req.body?.episode_number);
    const name=String(req.body?.episode_name||"").trim().slice(0,120), contentType=String(req.body?.file_type||""), size=Number(req.body?.file_size);
    const published=Boolean(req.body?.is_published);
    const releaseAt=String(req.body?.release_at||"").trim()||null;
    const introStart=Math.max(0,Math.floor(Number(req.body?.intro_start_seconds)||0));
    const introEnd=Math.max(0,Math.floor(Number(req.body?.intro_end_seconds)||0));
    if(releaseAt&&!isValidIsoDate(releaseAt))return res.status(400).json({error:"Release date must be a valid date"});
    if(!Number.isSafeInteger(introStart)||!Number.isSafeInteger(introEnd)||introStart>3600||introEnd>3600)return res.status(400).json({error:"Intro timing must be between 0 and 3600 seconds"});
    if(introEnd>0&&introEnd<=introStart)return res.status(400).json({error:"Intro end must be after intro start"});
    const allowed={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
    if(!title||title.length>160||!Number.isInteger(season)||season<1||season>99||!Number.isInteger(episode)||episode<1||episode>999) return res.status(400).json({error:"Choose an anime and season, then enter a valid episode number"});
    if(!allowed[contentType]) return res.status(400).json({error:"Choose an MP4, WebM, or MOV video"});
    if(!Number.isSafeInteger(size)||size<1||size>MAX_VIDEO_UPLOAD_BYTES) return res.status(413).json({error:"Video must be 2 GB or smaller"});
    const exists=await pool.query("SELECT 1 FROM media_seasons WHERE title=$1 AND season_number=$2",[title,season]);
    if(!exists.rowCount) return res.status(400).json({error:"Create this season before uploading episodes"});
    const usages=await Promise.all(storagePools.map(async target=>({target,...(await storageUsage(target))})));
    const selected=usages.filter(x=>x.usedBytes+size<=STORAGE_LIMIT_BYTES).sort((a,b)=>a.usedBytes-b.usedBytes)[0];
    if(!selected) return res.status(507).json({error:"All connected storage pools are full. Connect another storage project or remove old files."});
    const objectKey="episodes/"+crypto.randomUUID()+"."+allowed[contentType], uploadId=crypto.randomUUID();
    const url=await getSignedUrl(selected.target.client,new PutObjectCommand({Bucket:selected.target.bucket,Key:objectKey,ContentType:contentType}),{expiresIn:900});
    await pool.query("INSERT INTO media_upload_intents(id,user_id,title,season_number,episode_number,episode_name,is_published,storage_id,object_key,content_type,expected_size,release_at,intro_start_seconds,intro_end_seconds,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now()+interval '15 minutes')",[uploadId,req.user.id,title,season,episode,name,published,selected.target.id,objectKey,contentType,size,releaseAt,introStart,introEnd]);
    res.status(201).json({upload_id:uploadId,upload_url:url,headers:{"Content-Type":contentType},expires_in:900,storage_name:selected.target.name});
  } catch(error){next(error);}
});

app.post("/api/admin/media/upload-finalize", requireUser, requireAdmin, async (req,res,next) => {
  const uploadId=String(req.body?.upload_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(uploadId)) return res.status(400).json({error:"Invalid upload reference"});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const found=await client.query("SELECT * FROM media_upload_intents WHERE id=$1 AND user_id=$2 AND consumed_at IS NULL AND expires_at>now() FOR UPDATE",[uploadId,req.user.id]);
    if(!found.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Upload expired or already completed. Start the upload again."});}
    const intent=found.rows[0], target=storagePools.find(x=>x.id===intent.storage_id);
    if(!target){await client.query("ROLLBACK");return res.status(503).json({error:"The selected storage pool is not connected"});}
    const head=await target.client.send(new HeadObjectCommand({Bucket:target.bucket,Key:intent.object_key}));
    if(Number(head.ContentLength)!==Number(intent.expected_size)||String(head.ContentType||"").toLowerCase()!==String(intent.content_type).toLowerCase()){
      await client.query("ROLLBACK");return res.status(400).json({error:"Uploaded file did not match the selected file size or type"});
    }
    const storedKey=target.id+"::"+intent.object_key;
    const saved=await client.query("INSERT INTO media_episodes(title,season_number,episode_number,episode_name,storage_key,content_type,size_bytes,is_published,created_by,release_at,intro_start_seconds,intro_end_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,title,season_number,episode_number,episode_name,is_published,release_at,intro_start_seconds,intro_end_seconds",[intent.title,intent.season_number,intent.episode_number,intent.episode_name,storedKey,intent.content_type,intent.expected_size,intent.is_published,req.user.id,intent.release_at,intent.intro_start_seconds,intent.intro_end_seconds]);
    await client.query("UPDATE media_upload_intents SET consumed_at=now() WHERE id=$1",[uploadId]);
    await client.query("COMMIT");
    res.status(201).json({ok:true,episode:saved.rows[0],storage_name:target.name});
  }catch(error){await client.query("ROLLBACK").catch(()=>{});next(error);}
  finally{client.release();}
});

async function posterUrl(key) {
  if (!key || !storageReady) return null;
  return signedStorageUrl(key, 3600);
}
app.get("/api/media/catalogue", async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT title, genre, description, poster_key FROM media_titles WHERE is_published = true ORDER BY title");
    const titles = await Promise.all(result.rows.map(async row => ({ title: row.title, genre: row.genre, description: row.description, poster_url: await posterUrl(row.poster_key) })));
    res.json({ titles });
  } catch (error) { next(error); }
});
app.get("/api/admin/media/catalogue", requireUser, requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT title, genre, description, poster_key, is_published FROM media_titles ORDER BY title");
    const titles = await Promise.all(result.rows.map(async row => ({ title: row.title, genre: row.genre, description: row.description, is_published: row.is_published, poster_url: await posterUrl(row.poster_key) })));
    res.json({ titles });
  } catch (error) { next(error); }
});
app.post("/api/admin/media/titles", requireUser, requireAdmin, (req, res, next) => {
  posterUpload.single("poster")(req, res, async uploadError => {
    if (uploadError) return res.status(uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: uploadError.code === "LIMIT_FILE_SIZE" ? "Poster must be 10 MB or smaller" : "Choose JPG, PNG, or WebP poster" });
    const file = req.file;
    let newKey = null;
    try {
      const title = String(req.body.title || "").trim();
      const genre = String(req.body.genre || "").trim().slice(0, 80);
      const description = String(req.body.description || "").trim().slice(0, 700);
      const published = req.body.is_published === "true";
      if (!title || title.length > 160) return res.status(400).json({ error: "Enter an anime name (max 160 characters)" });
      if (file) {
        if (!storageReady) return res.status(503).json({ error: "Poster storage is not configured" });
        const ext = ({ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp" })[file.mimetype];
        if (!ext) return res.status(400).json({ error: "Unsupported poster format" });
        newKey = "posters/" + crypto.randomUUID() + "." + ext;
        newKey = await putStorageObject({ Key: newKey, Body: fs.createReadStream(file.path), ContentLength: file.size, ContentType: file.mimetype });
      }
      const previous = await pool.query("SELECT poster_key FROM media_titles WHERE title=$1", [title]);
      const saved = await pool.query(
        "INSERT INTO media_titles (title, genre, description, poster_key, is_published, created_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (title) DO UPDATE SET genre=EXCLUDED.genre, description=EXCLUDED.description, poster_key=COALESCE(EXCLUDED.poster_key, media_titles.poster_key), is_published=EXCLUDED.is_published RETURNING title, genre, description, poster_key, is_published",
        [title, genre, description, newKey, published, String(req.user.id)]
      );
      if (newKey && previous.rows[0]?.poster_key && previous.rows[0].poster_key !== newKey) {
        await deleteStorageObject(previous.rows[0].poster_key).catch(()=>{});
      }
      const row = saved.rows[0];
      res.status(201).json({ ok: true, title: { title: row.title, genre: row.genre, description: row.description, is_published: row.is_published, poster_url: await posterUrl(row.poster_key) } });
    } catch (error) {
      if (newKey && storageReady) await deleteStorageObject(newKey).catch(()=>{});
      next(error);
    } finally { if (file) fs.promises.unlink(file.path).catch(()=>{}); }
  });
});
app.get("/api/media/seasons", requireUser, async (req, res, next) => {
  try {
    const title = String(req.query.title || "").trim();
    const result = await pool.query("SELECT s.season_number, s.season_name FROM media_seasons s JOIN media_titles t ON t.title=s.title WHERE s.title=$1 AND t.is_published=true ORDER BY s.season_number", [title]);
    res.json({ seasons: result.rows });
  } catch (error) { next(error); }
});
app.get("/api/admin/media/seasons", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const title = String(req.query.title || "").trim();
    const result = await pool.query("SELECT season_number, season_name FROM media_seasons WHERE title=$1 ORDER BY season_number", [title]);
    res.json({ seasons: result.rows });
  } catch (error) { next(error); }
});
app.post("/api/admin/media/seasons", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const title = String(req.body.title || "").trim(), season = Number(req.body.season_number), name = String(req.body.season_name || "").trim().slice(0,100);
    if (!title || !Number.isInteger(season) || season<1 || season>99) return res.status(400).json({error:"Choose anime and a season number from 1 to 99"});
    const saved = await pool.query("INSERT INTO media_seasons (title, season_number, season_name) VALUES ($1,$2,$3) ON CONFLICT (title,season_number) DO UPDATE SET season_name=EXCLUDED.season_name RETURNING season_number, season_name", [title,season,name]);
    res.status(201).json({ok:true,season:saved.rows[0]});
  } catch(error){next(error);}
});
app.delete("/api/admin/media/seasons", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const title=String(req.body.title||"").trim(), season=Number(req.body.season_number);
    const found=await pool.query("SELECT id,storage_key,thumbnail_key FROM media_episodes WHERE title=$1 AND season_number=$2",[title,season]);
    await deleteEpisodeAssets(found.rows);
    await pool.query("DELETE FROM user_watch_progress WHERE episode_id IN (SELECT id::text FROM media_episodes WHERE title=$1 AND season_number=$2)",[title,season]);
    await pool.query("DELETE FROM media_episodes WHERE title=$1 AND season_number=$2",[title,season]);
    await pool.query("DELETE FROM media_seasons WHERE title=$1 AND season_number=$2",[title,season]);
    res.json({ok:true,deleted_episodes:found.rowCount});
  }catch(error){next(error);}
});
app.get("/api/admin/media/episodes", requireUser, requireAdmin, async(req,res,next)=>{
 try{const title=String(req.query.title||"").trim();if(!title)return res.json({episodes:[]});const result=await pool.query("SELECT id::text AS id,title,season_number,episode_number,episode_name,thumbnail_key,release_at,intro_start_seconds,intro_end_seconds FROM media_episodes WHERE title=$1 ORDER BY season_number,episode_number",[title]);const episodes=await Promise.all(result.rows.map(async e=>({...e,thumbnail_url:e.thumbnail_key?await signedStorageUrl(e.thumbnail_key,3600):null})));res.json({episodes});}catch(error){next(error);}
});
app.get("/api/media/episodes", requireUser, async (req, res, next) => {
  if (!storageReady) return res.status(503).json({ error: "Video storage is not configured" });
  try {
    const title = String(req.query.title || "").trim();
    if (!title || title.length > 160) return res.status(400).json({ error: "A valid title is required" });
    const admin = isAdminEmail(req.user.email);
    const entitlement = await getEntitlement(pool, req.user.id);
    const result = await pool.query(
      `SELECT e.id, e.title, e.season_number, e.episode_number, e.episode_name,
              e.storage_key, e.thumbnail_key, e.is_published, e.release_at, e.intro_start_seconds, e.intro_end_seconds,
              (e.id = (
                SELECT first_episode.id FROM media_episodes first_episode
                WHERE first_episode.title = e.title AND first_episode.is_published = true
                ORDER BY first_episode.season_number, first_episode.episode_number, first_episode.id
                LIMIT 1
              )) AS is_free_episode
       FROM media_episodes e
       WHERE e.title = $1
         AND ($2::boolean OR e.is_published = true)
         AND ($2::boolean OR e.release_at IS NULL OR e.release_at <= now())
       ORDER BY e.season_number, e.episode_number, e.id`,
      [title, admin]
    );
    const episodes = await Promise.all(result.rows.map(async (episode) => {
      const locked = !admin && !entitlement.premium && !episode.is_free_episode;
      return {
        id: episode.id, title: episode.title, season_number: episode.season_number,
        episode_number: episode.episode_number, episode_name: episode.episode_name, is_published: episode.is_published, release_at: episode.release_at, intro_start_seconds: episode.intro_start_seconds, intro_end_seconds: episode.intro_end_seconds,
        is_free_episode: Boolean(episode.is_free_episode), is_locked: locked,
        thumbnail_url: episode.thumbnail_key ? await signedStorageUrl(episode.thumbnail_key, 3600) : null,
        video_url: locked ? null : await signedStorageUrl(episode.storage_key, 3600)
      };
    }));
    res.json({ episodes });
  } catch (error) { next(error); }
});

app.patch("/api/admin/media/episodes/:id/settings", requireUser, requireAdmin, async(req,res,next)=>{
 try{const releaseAt=String(req.body?.release_at||"").trim()||null,start=Math.max(0,Math.floor(Number(req.body?.intro_start_seconds)||0)),end=Math.max(0,Math.floor(Number(req.body?.intro_end_seconds)||0));if(releaseAt&&!isValidIsoDate(releaseAt))return res.status(400).json({error:"Release date must be a valid date"});if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>3600||end>3600)return res.status(400).json({error:"Intro timing must be between 0 and 3600 seconds"});if(end>0&&end<=start)return res.status(400).json({error:"Intro end must be after intro start"});const saved=await pool.query("UPDATE media_episodes SET release_at=$2,intro_start_seconds=$3,intro_end_seconds=$4 WHERE id::text=$1 RETURNING id,release_at,intro_start_seconds,intro_end_seconds",[req.params.id,releaseAt,start,end||null]);if(!saved.rowCount)return res.status(404).json({error:"Episode not found"});res.json({ok:true,episode:saved.rows[0]});}catch(error){next(error);}
});

app.delete("/api/admin/media/episodes/:id", requireUser, requireAdmin, async (req, res, next) => {


  try {
    const found = await pool.query("SELECT id, storage_key, thumbnail_key FROM media_episodes WHERE id = $1", [req.params.id]);
    if (!found.rowCount) return res.status(404).json({ error: "Episode not found" });
    await deleteEpisodeAssets(found.rows);
    await pool.query("DELETE FROM user_watch_progress WHERE episode_id=$1",[String(found.rows[0].id)]);
    await pool.query("DELETE FROM media_episodes WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.delete("/api/admin/media/titles", requireUser, requireAdmin, async (req, res, next) => {
  try {
    const title = String(req.body?.title || "").trim();
    if (!title || title.length > 160) return res.status(400).json({ error: "A valid anime title is required" });
    const found = await pool.query("SELECT id, storage_key, thumbnail_key FROM media_episodes WHERE title = $1", [title]);
    const anime = await pool.query("SELECT poster_key FROM media_titles WHERE title=$1", [title]);
    if (!found.rowCount && !anime.rowCount) return res.status(404).json({ error: "Anime not found" });
    await deleteEpisodeAssets(found.rows);
    if (storageReady && anime.rows[0]?.poster_key) {
      await deleteStorageObject(anime.rows[0].poster_key).catch(error => console.warn("Anime poster cleanup failed:", error.message));
    }
    await pool.query("DELETE FROM user_watch_progress WHERE episode_id IN (SELECT id::text FROM media_episodes WHERE title=$1)",[title]);
    await pool.query("DELETE FROM media_episodes WHERE title = $1", [title]);
    await pool.query("DELETE FROM media_titles WHERE title=$1", [title]);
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
      const season = Number(req.body.season_number);
      const episode = Number(req.body.episode_number);
      const name = String(req.body.episode_name || "").trim().slice(0, 120);
      const published = req.body.is_published === "true";
      if (!title || title.length > 160 || !Number.isInteger(season) || season < 1 || season > 99 || !Number.isInteger(episode) || episode < 1 || episode > 999) {
        return res.status(400).json({ error: "Choose an anime and season, then enter an episode number" });
      }
      const exists = await pool.query("SELECT 1 FROM media_seasons WHERE title=$1 AND season_number=$2", [title, season]);
      if (!exists.rowCount) return res.status(400).json({ error: "Create this season before uploading episodes" });
      const ext = ({ "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" })[file.mimetype];
      if (!ext) return res.status(400).json({ error: "Unsupported video format" });
      let key = "episodes/" + crypto.randomUUID() + "." + ext;
      key = await putStorageObject({ Key: key, Body: fs.createReadStream(file.path), ContentLength: file.size, ContentType: file.mimetype });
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


async function teamAvatarUrl(key) { return posterUrl(key); }
app.get("/api/team", async (_req,res,next) => {
  try {
    const result = await pool.query("SELECT id, display_name, role, roles, bio, avatar_key, joined_at FROM team_members WHERE is_visible=true ORDER BY CASE WHEN 'Owner'=ANY(roles) THEN 1 WHEN 'Admin'=ANY(roles) THEN 2 WHEN 'Manager'=ANY(roles) THEN 3 WHEN 'Editor'=ANY(roles) THEN 4 ELSE 5 END, display_name");
    const members = await Promise.all(result.rows.map(async m => ({...m, avatar_url: await teamAvatarUrl(m.avatar_key)})));
    res.json({members});
  } catch(error){next(error);}
});
app.get("/api/admin/team", requireUser, requireAdmin, async (_req,res,next) => {
  try {
    const result = await pool.query("SELECT id, display_name, role, roles, bio, email, avatar_key, joined_at, is_visible FROM team_members ORDER BY created_at DESC");
    const members = await Promise.all(result.rows.map(async m => ({...m, avatar_url: await teamAvatarUrl(m.avatar_key)})));
    res.json({members});
  } catch(error){next(error);}
});
const teamAvatarUpload = multer({dest:"/tmp/dubsphere-uploads", limits:{fileSize:5*1024*1024}, fileFilter:(_req,file,cb)=>cb(null,["image/jpeg","image/png","image/webp"].includes(file.mimetype))});
app.post("/api/admin/team", requireUser, requireAdmin, (req,res,next) => {
 teamAvatarUpload.single("avatar")(req,res,async uploadError=>{
  if(uploadError) return res.status(uploadError.code==="LIMIT_FILE_SIZE"?413:400).json({error:uploadError.code==="LIMIT_FILE_SIZE"?"Profile photo must be 5 MB or smaller":"Choose JPG, PNG, or WebP"});
  const file=req.file; let key=null;
  try{
   const id=String(req.body.id||"").trim();
   const name=String(req.body.display_name||"").trim().slice(0,100);
   const allowedRoles=["Owner","Admin","Manager","Editor","Dubber","Student","Sound Designer","Writer"];
   const submittedRoles=Array.isArray(req.body.roles)?req.body.roles:(req.body.roles?[req.body.roles]:[]);
   const selectedRoles=[...new Set(submittedRoles.map(x=>String(x).trim()).filter(x=>allowedRoles.includes(x)))];
   const role=selectedRoles[0]||"Student";
   const bio=String(req.body.bio||"").trim().slice(0,500);
   const email=String(req.body.email||"").trim().toLowerCase().slice(0,254)||null;
   const visible=req.body.is_visible!=="false";
   if(!name||!selectedRoles.length||selectedRoles.length!==submittedRoles.length) return res.status(400).json({error:"Enter a name and choose at least one valid role"});
   if(file){
    if(!storageReady)return res.status(503).json({error:"Profile photo storage is not configured"});
    const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.mimetype];
    key="team/"+crypto.randomUUID()+"."+ext;
    key=await putStorageObject({Key:key,Body:fs.createReadStream(file.path),ContentLength:file.size,ContentType:file.mimetype});
   }
   let saved;
   if(id){
    const old=await pool.query("SELECT avatar_key FROM team_members WHERE id=$1",[id]);
    if(!old.rowCount)return res.status(404).json({error:"Team member not found"});
    saved=await pool.query("UPDATE team_members SET display_name=$2,role=$3,roles=$4,bio=$5,email=$6,avatar_key=COALESCE($7,avatar_key),is_visible=$8,updated_at=now() WHERE id=$1 RETURNING id,display_name,role,roles,bio,email,avatar_key,joined_at,is_visible",[id,name,role,selectedRoles,bio,email,key,visible]);
    if(key&&old.rows[0].avatar_key)await deleteStorageObject(old.rows[0].avatar_key).catch(()=>{});
   }else{
    saved=await pool.query("INSERT INTO team_members(display_name,role,roles,bio,email,avatar_key,is_visible) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,display_name,role,roles,bio,email,avatar_key,joined_at,is_visible",[name,role,selectedRoles,bio,email,key,visible]);
   }
   const m=saved.rows[0];res.status(201).json({ok:true,member:{...m,avatar_url:await teamAvatarUrl(m.avatar_key)}});
  }catch(error){if(key&&storageReady)await deleteStorageObject(key).catch(()=>{});next(error);}
  finally{if(file)fs.promises.unlink(file.path).catch(()=>{});}
 });
});
app.delete("/api/admin/team/:id", requireUser, requireAdmin, async(req,res,next)=>{
 try{
  const found=await pool.query("SELECT avatar_key FROM team_members WHERE id=$1",[req.params.id]);
  if(!found.rowCount)return res.status(404).json({error:"Team member not found"});
  await pool.query("DELETE FROM team_members WHERE id=$1",[req.params.id]);
  if(storageReady&&found.rows[0].avatar_key)await deleteStorageObject(found.rows[0].avatar_key).catch(()=>{});
  res.json({ok:true});
 }catch(error){next(error);}
});
app.get("/api/media/episodes/:id/credits", requireUser, async(req,res,next)=>{
 try{
  const result=await pool.query("SELECT c.id,c.character_name,c.character_avatar_key,c.credit_role,c.sort_order,m.id AS member_id,m.display_name,m.role,m.avatar_key FROM episode_credits c LEFT JOIN team_members m ON m.id=c.member_id JOIN media_episodes e ON e.id::text=c.episode_id WHERE c.episode_id=$1 AND (e.is_published=true OR $2::boolean) AND ($2::boolean OR e.release_at IS NULL OR e.release_at <= now()) ORDER BY c.sort_order,c.id",[req.params.id,isAdminEmail(req.user.email)]);
  const credits=await Promise.all(result.rows.map(async c=>({...c,avatar_url:await teamAvatarUrl(c.avatar_key),character_avatar_url:await teamAvatarUrl(c.character_avatar_key)})));
  res.json({credits});
 }catch(error){next(error);}
});

const characterPhotoUpload = multer({dest:"/tmp/dubsphere-uploads",limits:{fileSize:5*1024*1024},fileFilter:(_req,file,cb)=>cb(null,["image/jpeg","image/png","image/webp"].includes(file.mimetype))});
app.post("/api/admin/media/episodes/:id/character-photo", requireUser, requireAdmin, (req,res,next)=>{
 characterPhotoUpload.single("photo")(req,res,async uploadError=>{
  if(uploadError)return res.status(uploadError.code==="LIMIT_FILE_SIZE"?413:400).json({error:uploadError.code==="LIMIT_FILE_SIZE"?"Character photo must be 5 MB or smaller":"Choose JPG, PNG, or WebP"});
  const file=req.file;let key=null;
  try{
   if(!file)return res.status(400).json({error:"Select a character photo"});
   if(!storageReady)return res.status(503).json({error:"Photo storage is not configured"});
   const ep=await pool.query("SELECT id FROM media_episodes WHERE id=$1",[req.params.id]);
   if(!ep.rowCount)return res.status(404).json({error:"Episode not found"});
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.mimetype];
   key="characters/"+crypto.randomUUID()+"."+ext;
   key=await putStorageObject({Key:key,Body:fs.createReadStream(file.path),ContentLength:file.size,ContentType:file.mimetype});
   res.status(201).json({key});
  }catch(error){if(key)await deleteStorageObject(key).catch(()=>{});next(error);}
  finally{if(file)fs.promises.unlink(file.path).catch(()=>{});}
 });
});

app.post("/api/admin/media/episodes/:id/thumbnail", requireUser, requireAdmin, (req,res,next)=>{
 episodeThumbnailUpload.single("photo")(req,res,async uploadError=>{
  if(uploadError)return res.status(uploadError.code==="LIMIT_FILE_SIZE"?413:400).json({error:uploadError.code==="LIMIT_FILE_SIZE"?"Episode thumbnail must be 5 MB or smaller":"Choose JPG, PNG, or WebP"});
  const file=req.file;let key=null;
  try{
   if(!file)return res.status(400).json({error:"Select an episode thumbnail"});
   if(!storageReady)return res.status(503).json({error:"Photo storage is not configured"});
   const ep=await pool.query("SELECT thumbnail_key FROM media_episodes WHERE id=$1",[req.params.id]);
   if(!ep.rowCount)return res.status(404).json({error:"Episode not found"});
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.mimetype];
   key="episode-thumbnails/"+crypto.randomUUID()+"."+ext;
   const storedKey=await putStorageObject({Key:key,Body:fs.createReadStream(file.path),ContentLength:file.size,ContentType:file.mimetype});
   await pool.query("UPDATE media_episodes SET thumbnail_key=$1 WHERE id=$2",[storedKey,req.params.id]);
   if(ep.rows[0].thumbnail_key)await deleteStorageObject(ep.rows[0].thumbnail_key).catch(error=>console.warn("Old episode thumbnail cleanup failed:",error.message));
   res.status(201).json({ok:true,thumbnail_url:await signedStorageUrl(storedKey,3600)});
  }catch(error){if(key)await deleteStorageObject(key).catch(()=>{});next(error);}
  finally{if(file)fs.promises.unlink(file.path).catch(()=>{});}
 });
});

app.put("/api/admin/media/episodes/:id/credits", requireUser, requireAdmin, async(req,res,next)=>{
 try{
  const episode=await pool.query("SELECT id FROM media_episodes WHERE id=$1",[req.params.id]);
  if(!episode.rowCount)return res.status(404).json({error:"Episode not found"});
  const credits=Array.isArray(req.body?.credits)?req.body.credits:[];
  if(credits.length>40)return res.status(400).json({error:"Maximum 40 credits per episode"});
  const oldCredits=await pool.query("SELECT character_avatar_key FROM episode_credits WHERE episode_id=$1",[req.params.id]);
  const retainedPhotoKeys=new Set(credits.map(item=>String(item?.character_avatar_key||"")).filter(Boolean));
  const client=await pool.connect();
  try{
   await client.query("BEGIN");
   await client.query("DELETE FROM episode_credits WHERE episode_id=$1",[req.params.id]);
   for(let i=0;i<credits.length;i++){
    const item=credits[i]||{}, character=String(item.character_name||"").trim().slice(0,100), role=String(item.credit_role||"Voice"), characterPhoto=String(item.character_avatar_key||"").slice(0,500)||null;
    const memberId=item.member_id||null;
    if(!character||!["Voice","Editor","Director","Sound Design","Script","Mixing","Other"].includes(role))throw new Error("Each credit needs a character/task name and valid role");
    if(memberId){const m=await client.query("SELECT id FROM team_members WHERE id=$1",[memberId]);if(!m.rowCount)throw new Error("Selected team member was not found");}
    await client.query("INSERT INTO episode_credits(episode_id,character_name,character_avatar_key,member_id,credit_role,sort_order) VALUES($1,$2,$3,$4,$5,$6)",[req.params.id,character,characterPhoto,memberId,role,i]);
   }
   await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  if(storageReady){
   for(const row of oldCredits.rows){
    const key=row.character_avatar_key;
    if(key&&!retainedPhotoKeys.has(key))await deleteStorageObject(key).catch(error=>console.warn("Old character photo cleanup failed:",error.message));
   }
  }
  res.json({ok:true,count:credits.length});
 }catch(error){if(error.message.includes("credit")||error.message.includes("team member"))return res.status(400).json({error:error.message});next(error);}
});

// Dedicated page routes: keep product areas separate instead of stacking every tool in one page.
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/explore", (_req, res) => res.sendFile(path.join(__dirname, "explore.html")));
app.get("/anime/:title", (_req, res) => res.sendFile(path.join(__dirname, "anime.html")));
app.get("/watch", (_req, res) => res.sendFile(path.join(__dirname, "watch.html")));
app.get("/account", (_req, res) => res.sendFile(path.join(__dirname, "account.html")));
app.get("/schedule", (_req, res) => res.sendFile(path.join(__dirname, "schedule.html")));
app.get("/studio", (_req, res) => res.sendFile(path.join(__dirname, "studio.html")));
app.get("/team", (_req, res) => res.sendFile(path.join(__dirname, "team.html")));
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  let relativePath;
  try { relativePath = decodeURIComponent(req.path).slice(1); }
  catch { return res.status(400).end(); }
  if (!PUBLIC_STATIC_FILES.has(relativePath)) return next();
  return res.sendFile(path.join(__dirname, relativePath), { dotfiles: "deny" }, error => {
    if (error) next(error);
  });
});
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(__dirname, "index.html"));
});
app.use((error, _req, res, _next) => {
  console.error("API error:", error.message);
  res.status(500).json({ error: "Internal server error" });
});

async function initializeMediaLibrary(){
 await pool.query("CREATE TABLE IF NOT EXISTS media_upload_intents (id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,title VARCHAR(160) NOT NULL,season_number INTEGER NOT NULL,episode_number INTEGER NOT NULL,episode_name VARCHAR(120) NOT NULL DEFAULT '',is_published BOOLEAN NOT NULL DEFAULT TRUE,storage_id VARCHAR(40) NOT NULL,object_key TEXT NOT NULL,content_type VARCHAR(80) NOT NULL,expected_size BIGINT NOT NULL,expires_at TIMESTAMPTZ NOT NULL,consumed_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now())");
 await pool.query("CREATE INDEX IF NOT EXISTS media_upload_intents_expiry_idx ON media_upload_intents(expires_at)");


 await pool.query(`CREATE TABLE IF NOT EXISTS media_titles (
  title VARCHAR(160) PRIMARY KEY,
  genre VARCHAR(80) NOT NULL DEFAULT '',
  description VARCHAR(700) NOT NULL DEFAULT '',
  poster_key TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
 )`);
 await pool.query(`CREATE TABLE IF NOT EXISTS media_seasons (
  title VARCHAR(160) NOT NULL REFERENCES media_titles(title) ON DELETE CASCADE,
  season_number INTEGER NOT NULL CHECK (season_number BETWEEN 1 AND 99),
  season_name VARCHAR(100) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (title, season_number)
 )`);
 await pool.query(`CREATE TABLE IF NOT EXISTS media_episodes (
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
  UNIQUE (storage_key)
 )`);
 await pool.query("CREATE INDEX IF NOT EXISTS media_episodes_catalog_idx ON media_episodes(title, season_number, episode_number)");

 await pool.query("ALTER TABLE media_upload_intents ADD COLUMN IF NOT EXISTS release_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS intro_start_seconds INTEGER, ADD COLUMN IF NOT EXISTS intro_end_seconds INTEGER");
 await pool.query("ALTER TABLE media_episodes ADD COLUMN IF NOT EXISTS release_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS intro_start_seconds INTEGER, ADD COLUMN IF NOT EXISTS intro_end_seconds INTEGER");
 await pool.query("ALTER TABLE media_episodes ADD COLUMN IF NOT EXISTS thumbnail_key TEXT");
 await pool.query("CREATE TABLE IF NOT EXISTS user_watchlist(user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,title VARCHAR(160) NOT NULL REFERENCES media_titles(title) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(user_id,title))");
 await pool.query("CREATE TABLE IF NOT EXISTS user_watch_progress(user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,episode_id TEXT NOT NULL,current_seconds INTEGER NOT NULL DEFAULT 0,duration_seconds INTEGER NOT NULL DEFAULT 0,completed BOOLEAN NOT NULL DEFAULT false,total_watch_seconds BIGINT NOT NULL DEFAULT 0,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(user_id,episode_id))");
 await pool.query("CREATE INDEX IF NOT EXISTS user_watch_progress_recent_idx ON user_watch_progress(user_id,updated_at DESC)");
 await pool.query("CREATE TABLE IF NOT EXISTS media_reviews(id BIGSERIAL PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,title VARCHAR(160) NOT NULL REFERENCES media_titles(title) ON DELETE CASCADE,rating SMALLINT NOT NULL CHECK(rating BETWEEN 1 AND 5),body VARCHAR(1200) NOT NULL,is_visible BOOLEAN NOT NULL DEFAULT true,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(user_id,title))");
 await pool.query("CREATE INDEX IF NOT EXISTS media_reviews_title_idx ON media_reviews(title,created_at DESC)");
 await pool.query(`CREATE TABLE IF NOT EXISTS team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name VARCHAR(100) NOT NULL,
  role VARCHAR(40) NOT NULL DEFAULT 'Student',
  roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  bio VARCHAR(500) NOT NULL DEFAULT '',
  email VARCHAR(254),
  avatar_key TEXT,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
 )`);
 await pool.query(`CREATE TABLE IF NOT EXISTS episode_credits (
  id BIGSERIAL PRIMARY KEY,
  episode_id TEXT NOT NULL,
  character_name VARCHAR(100) NOT NULL,
  character_avatar_key TEXT,
  member_id UUID REFERENCES team_members(id) ON DELETE SET NULL,
  credit_role VARCHAR(30) NOT NULL DEFAULT 'Voice',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
 )`);
 await pool.query(`ALTER TABLE team_members ADD COLUMN IF NOT EXISTS roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`);
 await pool.query(`UPDATE team_members SET roles=ARRAY[role] WHERE cardinality(roles)=0`);
 await pool.query(`ALTER TABLE episode_credits ADD COLUMN IF NOT EXISTS character_avatar_key TEXT`);
 await pool.query(`INSERT INTO media_titles (title) SELECT DISTINCT title FROM media_episodes ON CONFLICT (title) DO NOTHING`);
 await pool.query(`INSERT INTO media_seasons (title, season_number) SELECT DISTINCT title, season_number FROM media_episodes ON CONFLICT (title, season_number) DO NOTHING`);
}
if (missing.length) console.warn("DUBSPHERE backend missing environment:", missing.join(", "));
initializeMediaLibrary().then(async () => {
  const origins=(process.env.APP_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);
  for(const target of storagePools){
    try{await target.client.send(new PutBucketCorsCommand({Bucket:target.bucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:origins,AllowedMethods:["GET","HEAD","PUT"],AllowedHeaders:["*"],ExposeHeaders:["ETag"],MaxAgeSeconds:3600}]}}));console.log("Storage CORS ready:",target.id);}
    catch(error){console.error("Storage CORS setup failed for",target.id,error.message);}
  }
  app.listen(PORT, () => console.log("DUBSPHERE API listening on port "+PORT));
}).catch(error => { console.error("Media library initialization failed:", error.message); process.exit(1); });
