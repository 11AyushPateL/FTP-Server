/**
 * Stateless, signed session cookies.
 *
 * A cookie holds  base64url(payload) + "." + base64url(HMAC-SHA256(payload)).
 * No session store is needed and the client cannot forge or edit the payload,
 * because it does not know the server secret.
 */
const crypto = require("crypto");
const { SESSION_TTL_MS, SESSION_COOKIE, loadSessionSecret } = require("./config");

let secret = null;

function sign(payload) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      u: user.username,
      r: user.role,
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [payload, signature] = token.split(".");
  if (!safeEqual(signature, sign(payload))) return null;

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!data || typeof data.exp !== "number" || Date.now() > data.exp) return null;
  return { username: data.u, role: data.r };
}

function parseCookies(header = "") {
  const out = {};
  for (const part of String(header).split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

function readSession(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  return verifyToken(cookies[SESSION_COOKIE]);
}

function cookieHeader(token, maxAgeMs = SESSION_TTL_MS) {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ].join("; ");
}

function clearCookieHeader() {
  return [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=0"].join("; ");
}

function init() {
  secret = loadSessionSecret();
}

module.exports = {
  init,
  createToken,
  verifyToken,
  readSession,
  cookieHeader,
  clearCookieHeader,
};
