/**
 * IntraShare - central configuration.
 * Everything path/port related is resolved here so the rest of the
 * application never hardcodes a machine-specific value.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const STORAGE_DIR = path.join(ROOT, "ftp-files");

const WEB_PORT = Number(process.env.WEB_PORT || 5000);
const FTP_PORT = Number(process.env.FTP_PORT || 21);
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 200);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const SESSION_COOKIE = "intrashare_session";

function ensureDirectories() {
  for (const dir of [DATA_DIR, STORAGE_DIR, PUBLIC_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Pick a sensible LAN address instead of a hardcoded one.
 * Prefers private IPv4 ranges (192.168 / 10. / 172.16-31.).
 */
function detectLanIp() {
  const candidates = [];
  const ifaces = os.networkInterfaces();

  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (net.family !== "IPv4" || net.internal) continue;
      let score = 1;
      if (net.address.startsWith("192.168.")) score = 4;
      else if (net.address.startsWith("10.")) score = 3;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(net.address)) score = 2;
      candidates.push({ address: net.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? candidates[0].address : "127.0.0.1";
}

/**
 * Persisted secret used to sign session cookies.
 * Generated once on first boot and kept out of version control.
 */
function loadSessionSecret() {
  const file = path.join(DATA_DIR, "secret.key");
  if (fs.existsSync(file)) {
    const value = fs.readFileSync(file, "utf8").trim();
    if (value.length >= 32) return value;
  }
  const secret = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

module.exports = {
  ROOT,
  PUBLIC_DIR,
  DATA_DIR,
  STORAGE_DIR,
  WEB_PORT,
  FTP_PORT,
  MAX_UPLOAD_MB,
  MAX_UPLOAD_BYTES,
  SESSION_TTL_MS,
  SESSION_COOKIE,
  ensureDirectories,
  detectLanIp,
  loadSessionSecret,
};
