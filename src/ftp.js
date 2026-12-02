/**
 * Plain-FTP endpoint (port 21 by default).
 * Shares the exact same credentials and the same storage directory as the web
 * UI, so a file dropped over FTP appears in the browser immediately.
 */
const FtpSrv = require("ftp-srv");
const config = require("./config");
const store = require("./store");
const audit = require("./audit");

function start(lanIp) {
  const server = new FtpSrv({
    url: `ftp://0.0.0.0:${config.FTP_PORT}`,
    greeting: "IntraShare FTP - authorized users only",
    anonymous: false,
    pasv_url: lanIp,
    pasv_min: 60000,
    pasv_max: 60100,
  });

  server.on("login", ({ connection, username, password }, resolve, reject) => {
    const user = store.authenticate(username, password);
    const ip = (connection && connection.ip) || "-";

    if (user) {
      audit.log({ action: "FTP_LOGIN", user: user.username, ip, detail: `role=${user.role}` });
      return resolve({ root: config.STORAGE_DIR, cwd: "/" });
    }

    audit.log({ action: "FTP_LOGIN_FAILED", user: username, ip, detail: "Invalid credentials" });
    reject(new Error("Invalid credentials"));
  });

  const ready = server
    .listen()
    .then(() => ({ ok: true }))
    .catch((error) => ({ ok: false, error }));

  return { server, ready };
}

module.exports = { start };
