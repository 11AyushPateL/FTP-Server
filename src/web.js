/**
 * HTTP side of IntraShare.
 *  - serves the login + dashboard UI
 *  - JSON API for auth, upload, browse, preview, rename, delete
 *  - everything except /api/login requires a valid signed session cookie
 */
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const config = require("./config");
const store = require("./store");
const audit = require("./audit");
const session = require("./session");

const app = express();

/* --------------------------------------------------------------- hardening */

app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self'",
      "style-src 'self'",
      "script-src 'self'",
      "frame-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join("; ")
  );
  next();
});

app.use(express.json({ limit: "100kb" }));

/* ------------------------------------------------------------- middleware */

function clientIp(req) {
  const raw = req.socket.remoteAddress || "";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function requireAuth(req, res, next) {
  const user = session.readSession(req);
  if (!user) return res.status(401).json({ error: "Authentication required" });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Administrator access required" });
  }
  next();
}

// Simple per-IP brute-force lockout: 5 failures -> 5 minute cool-down.
const MAX_FAILURES = 5;
const LOCKOUT_MS = 5 * 60 * 1000;
const attempts = new Map();

function lockStatus(ip) {
  const record = attempts.get(ip);
  if (!record) return { locked: false };
  if (record.until && record.until > Date.now()) {
    return { locked: true, retryAfter: Math.ceil((record.until - Date.now()) / 1000) };
  }
  return { locked: false };
}

function registerFailure(ip) {
  const record = attempts.get(ip) || { count: 0, until: 0 };
  record.count += 1;
  if (record.count >= MAX_FAILURES) {
    record.until = Date.now() + LOCKOUT_MS;
    record.count = 0;
  }
  attempts.set(ip, record);
}

/* ------------------------------------------------------------ page routes */

function sendPage(res, file) {
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(config.PUBLIC_DIR, file));
}

app.get("/", (req, res) => {
  const user = session.readSession(req);
  sendPage(res, user ? "app.html" : "login.html");
});

app.get("/login", (req, res) => sendPage(res, "login.html"));
app.get("/dashboard", (req, res) => {
  if (!session.readSession(req)) return res.redirect("/login");
  sendPage(res, "app.html");
});

/* ------------------------------------------------------------- auth routes */

app.post("/api/login", (req, res) => {
  const ip = clientIp(req);
  const lock = lockStatus(ip);
  if (lock.locked) {
    res.setHeader("Retry-After", String(lock.retryAfter));
    return res
      .status(429)
      .json({ error: `Too many failed attempts. Try again in ${lock.retryAfter}s.` });
  }

  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    return res.status(400).json({ error: "Username and password are required." });
  }

  const user = store.authenticate(username.trim(), password);
  if (!user) {
    registerFailure(ip);
    audit.log({
      action: "LOGIN_FAILED",
      user: username.trim().slice(0, 40),
      ip,
      detail: "Invalid credentials",
    });
    return res.status(401).json({ error: "Invalid username or password." });
  }

  attempts.delete(ip);
  const token = session.createToken(user);
  res.setHeader("Set-Cookie", session.cookieHeader(token));
  audit.log({ action: "LOGIN_SUCCESS", user: user.username, ip, detail: `role=${user.role}` });
  res.json({ user: { username: user.username, role: user.role } });
});

app.post("/api/logout", (req, res) => {
  const user = session.readSession(req);
  if (user) audit.log({ action: "LOGOUT", user: user.username, ip: clientIp(req) });
  res.setHeader("Set-Cookie", session.clearCookieHeader());
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  const user = session.readSession(req);
  if (!user) return res.status(401).json({ error: "Authentication required" });
  res.json({ user });
});

/* ------------------------------------------------------------ file routes */

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, config.STORAGE_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || "").slice(0, 12).toLowerCase();
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: config.MAX_UPLOAD_BYTES },
});

function decodeOriginalName(name) {
  // Multer gives us latin1-decoded headers; repair UTF-8 file names.
  try {
    return Buffer.from(name, "latin1").toString("utf8");
  } catch {
    return name;
  }
}

function cleanDisplayName(input) {
  return String(input || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "-")
    .trim()
    .slice(0, 120);
}

function publicFile(record) {
  return {
    id: record.id,
    name: record.originalName,
    size: record.size,
    mime: record.mime,
    ext: record.ext,
    sha256: record.sha256,
    uploadedBy: record.uploadedBy,
    uploadedAt: record.uploadedAt,
    downloads: record.downloads || 0,
  };
}

function canPreview(mime) {
  return (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    mime === "application/pdf" ||
    mime.startsWith("text/")
  );
}

app.get("/api/files", requireAuth, (req, res) => {
  const files = store.listFiles().map((record) => ({
    ...publicFile(record),
    previewable: canPreview(record.mime),
  }));
  res.json({ files, stats: store.stats() });
});

app.post("/api/files", requireAuth, (req, res, next) => {
  upload.single("file")(req, res, async (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res
          .status(413)
          .json({ error: `File is larger than the ${config.MAX_UPLOAD_MB} MB limit.` });
      }
      return res.status(400).json({ error: "Upload failed." });
    }
    if (!req.file) return res.status(400).json({ error: "No file received." });

    try {
      const storedPath = req.file.path;
      const originalName =
        cleanDisplayName(decodeOriginalName(req.file.originalname || "file")) || "file";
      const ext = path.extname(originalName).toLowerCase();
      const mime = store.mimeForExt(ext);
      const sha256 = await store.sha256File(storedPath);

      const record = store.addFile({
        id: req.file.filename,
        originalName,
        size: req.file.size,
        ext,
        mime,
        sha256,
        uploadedBy: req.user.username,
        uploadedAt: new Date().toISOString(),
        ip: clientIp(req),
        downloads: 0,
      });

      audit.log({
        action: "UPLOAD",
        user: req.user.username,
        ip: clientIp(req),
        target: originalName,
        detail: `bytes=${req.file.size} sha256=${sha256}`,
      });

      res.status(201).json({ file: publicFile(record) });
    } catch (error) {
      next(error);
    }
  });
});

/**
 * Raw bytes. Cookies are sent automatically by <img>, <video> and <iframe>,
 * which is why previews work without exposing the storage directory.
 */
app.get("/api/files/:id/raw", requireAuth, (req, res) => {
  const record = store.getFile(req.params.id);
  if (!record) return res.status(404).json({ error: "File not found." });

  const absolute = path.join(config.STORAGE_DIR, record.id);
  if (!fs.existsSync(absolute)) return res.status(404).json({ error: "File is missing on disk." });

  let mime = record.mime || "application/octet-stream";
  let disposition = "inline";

  // Uploaded HTML must never execute in this origin.
  if (mime.startsWith("text/html")) {
    mime = "text/plain; charset=utf-8";
  }
  if (mime === "image/svg+xml") {
    res.setHeader("Content-Security-Policy", "script-src 'none'; object-src 'none'");
  }

  const filename = encodeURIComponent(record.originalName);
  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${filename}`);
  res.setHeader("Cache-Control", "private, max-age=60");

  res.sendFile(absolute);
});

app.get("/api/files/:id/download", requireAuth, (req, res) => {
  const record = store.getFile(req.params.id);
  if (!record) return res.status(404).json({ error: "File not found." });

  const absolute = path.join(config.STORAGE_DIR, record.id);
  if (!fs.existsSync(absolute)) return res.status(404).json({ error: "File is missing on disk." });

  store.updateFile(record.id, { downloads: (record.downloads || 0) + 1 });
  audit.log({
    action: "DOWNLOAD",
    user: req.user.username,
    ip: clientIp(req),
    target: record.originalName,
    detail: `bytes=${record.size} sha256=${record.sha256 || "unknown"}`,
  });

  const filename = encodeURIComponent(record.originalName);
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${filename}`);
  res.sendFile(absolute);
});

app.patch("/api/files/:id", requireAuth, (req, res) => {
  const record = store.getFile(req.params.id);
  if (!record) return res.status(404).json({ error: "File not found." });

  const name = cleanDisplayName((req.body || {}).name);
  if (!name) return res.status(400).json({ error: "A file name is required." });

  const ext = path.extname(name).toLowerCase();
  const updated = store.updateFile(record.id, {
    originalName: name,
    ext,
    mime: store.mimeForExt(ext),
  });

  audit.log({
    action: "RENAME",
    user: req.user.username,
    ip: clientIp(req),
    target: record.originalName,
    detail: `newName=${name}`,
  });

  res.json({ file: publicFile(updated) });
});

app.delete("/api/files/:id", requireAuth, (req, res) => {
  const record = store.getFile(req.params.id);
  if (!record) return res.status(404).json({ error: "File not found." });

  const absolute = path.join(config.STORAGE_DIR, record.id);
  try {
    if (fs.existsSync(absolute)) fs.unlinkSync(absolute);
  } catch {
    return res.status(500).json({ error: "Could not remove the file from disk." });
  }

  store.removeFile(record.id);
  audit.log({
    action: "DELETE",
    user: req.user.username,
    ip: clientIp(req),
    target: record.originalName,
    detail: `bytes=${record.size} sha256=${record.sha256 || "unknown"}`,
  });

  res.json({ ok: true });
});

/* ------------------------------------------------------------- audit API */

app.get("/api/logs", requireAuth, requireAdmin, (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  res.json({ entries: audit.recent(limit), chain: audit.verifyChain() });
});

app.get("/api/health", (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

/* ----------------------------------------------------------------- static */

app.use(
  express.static(config.PUBLIC_DIR, {
    index: false,
    setHeaders: (res) => res.setHeader("Cache-Control", "no-cache"),
  })
);

app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "Not found." });
  res.status(404).send("Not found");
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error("[web] unhandled error:", err);
  res.status(500).json({ error: "Internal server error." });
});

function start() {
  return new Promise((resolve, reject) => {
    const server = app.listen(config.WEB_PORT, "0.0.0.0", () => resolve(server));
    server.on("error", reject);
  });
}

module.exports = { app, start };
