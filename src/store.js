/**
 * Persistence layer.
 *  - data/users.json : scrypt password hashes (never plaintext)
 *  - data/files.json : metadata for every shared file
 *  - ftp-files/      : the actual file bytes (shared by HTTP + FTP)
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DATA_DIR, STORAGE_DIR } = require("./config");

const USERS_FILE = path.join(DATA_DIR, "users.json");
const FILES_FILE = path.join(DATA_DIR, "files.json");

/* ------------------------------------------------------------------ users */

// Seeded on first boot only. Passwords are hashed before they touch disk.
const SEED_USERS = [
  { username: "admin", password: "password123", role: "admin" },
  { username: "user", password: "userpass", role: "user" },
];

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== "string" || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

let users = {};

function initUsers() {
  if (fs.existsSync(USERS_FILE)) {
    users = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
    return users;
  }
  users = {};
  for (const seed of SEED_USERS) {
    users[seed.username] = {
      role: seed.role,
      hash: hashPassword(seed.password),
      createdAt: new Date().toISOString(),
    };
  }
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  return users;
}

function getUser(username) {
  return users[username] || null;
}

function authenticate(username, password) {
  const record = getUser(username);
  if (!record) return null;
  if (!verifyPassword(password, record.hash)) return null;
  return { username, role: record.role };
}

/* ------------------------------------------------------------------ files */

let files = {};

function loadFiles() {
  if (!fs.existsSync(FILES_FILE)) {
    files = {};
    return files;
  }
  try {
    files = JSON.parse(fs.readFileSync(FILES_FILE, "utf8"));
  } catch {
    files = {};
  }
  return files;
}

function saveFiles() {
  fs.writeFileSync(FILES_FILE, JSON.stringify(files, null, 2));
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".csv": "text/csv",
  ".zip": "application/zip",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function mimeForExt(ext) {
  return MIME_BY_EXT[String(ext || "").toLowerCase()] || "application/octet-stream";
}

function addFile(meta) {
  files[meta.id] = meta;
  saveFiles();
  return meta;
}

function getFile(id) {
  return files[id] || null;
}

function updateFile(id, patch) {
  if (!files[id]) return null;
  Object.assign(files[id], patch);
  saveFiles();
  return files[id];
}

function removeFile(id) {
  const record = files[id];
  if (!record) return null;
  delete files[id];
  saveFiles();
  return record;
}

/**
 * Files can also arrive over plain FTP, so anything found on disk that has no
 * metadata record gets adopted here. Keeps the UI and the FTP root in sync.
 */
function listFiles() {
  let onDisk = [];
  try {
    onDisk = fs
      .readdirSync(STORAGE_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
      .map((entry) => entry.name);
  } catch {
    onDisk = [];
  }

  let changed = false;
  for (const name of onDisk) {
    if (files[name]) continue;
    const stat = fs.statSync(path.join(STORAGE_DIR, name));
    const ext = path.extname(name);
    files[name] = {
      id: name,
      originalName: name,
      size: stat.size,
      ext,
      mime: mimeForExt(ext),
      sha256: null,
      uploadedBy: "ftp",
      uploadedAt: stat.birthtime ? stat.birthtime.toISOString() : new Date().toISOString(),
      downloads: 0,
    };
    changed = true;
  }

  // Forget records whose bytes were removed outside the app.
  for (const id of Object.keys(files)) {
    if (!onDisk.includes(id)) {
      delete files[id];
      changed = true;
    }
  }
  if (changed) saveFiles();

  return Object.values(files).sort(
    (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
  );
}

function stats() {
  const all = listFiles();
  return {
    count: all.length,
    totalBytes: all.reduce((sum, f) => sum + (f.size || 0), 0),
  };
}

module.exports = {
  initUsers,
  getUser,
  authenticate,
  loadFiles,
  sha256File,
  mimeForExt,
  addFile,
  getFile,
  updateFile,
  removeFile,
  listFiles,
  stats,
};
