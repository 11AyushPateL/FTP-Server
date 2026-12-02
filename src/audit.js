/**
 * Tamper-evident activity log (append-only JSON Lines).
 *
 * Every record carries the hash of the previous record, forming a hash chain.
 * If anyone edits or removes a line by hand, verifyChain() breaks at that
 * sequence number - which is the property that makes the log usable as a
 * chain-of-custody / evidence trail.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DATA_DIR } = require("./config");

const LOG_FILE = path.join(DATA_DIR, "activity.jsonl");
const GENESIS = "0".repeat(64);

let sequence = 0;
let lastHash = GENESIS;

function computeHash(entry) {
  const body = [
    entry.seq,
    entry.ts,
    entry.action,
    entry.user,
    entry.ip,
    entry.target,
    entry.detail,
    entry.prev,
  ].join("|");
  return crypto.createHash("sha256").update(body).digest("hex");
}

/** Read the tail of the log so the chain continues after a restart. */
function init() {
  sequence = 0;
  lastHash = GENESIS;
  if (!fs.existsSync(LOG_FILE)) return;

  const lines = fs.readFileSync(LOG_FILE, "utf8").split("\n").filter(Boolean);
  if (!lines.length) return;
  const last = JSON.parse(lines[lines.length - 1]);
  sequence = last.seq || lines.length;
  lastHash = last.hash || GENESIS;
}

function log({ action, user = "anonymous", ip = "-", target = "-", detail = "" }) {
  const entry = {
    seq: sequence + 1,
    ts: new Date().toISOString(),
    action,
    user,
    ip,
    target,
    detail,
    prev: lastHash,
  };
  entry.hash = computeHash(entry);

  fs.appendFileSync(LOG_FILE, JSON.stringify(entry) + "\n");
  sequence = entry.seq;
  lastHash = entry.hash;
  return entry;
}

function readAll() {
  if (!fs.existsSync(LOG_FILE)) return [];
  return fs
    .readFileSync(LOG_FILE, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Recompute every hash and confirm the prev-link ordering. */
function verifyChain() {
  const entries = readAll();
  let prev = GENESIS;
  for (const entry of entries) {
    if (entry.prev !== prev) return { valid: false, brokenAt: entry.seq };
    if (computeHash(entry) !== entry.hash) return { valid: false, brokenAt: entry.seq };
    prev = entry.hash;
  }
  return { valid: true, entries: entries.length };
}

function recent(limit = 100) {
  return readAll().slice(-limit).reverse();
}

module.exports = { init, log, recent, verifyChain, LOG_FILE };
