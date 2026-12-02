/**
 * IntraShare - entry point.
 *
 * Boots the HTTP UI (port 5000) and the FTP endpoint (port 21).
 * Run with:  npm start
 */
const config = require("./src/config");
const store = require("./src/store");
const audit = require("./src/audit");
const session = require("./src/session");
const web = require("./src/web");
const ftp = require("./src/ftp");

async function main() {
  config.ensureDirectories();
  const lanIp = config.detectLanIp();

  store.initUsers();
  store.loadFiles();
  audit.init();
  session.init();

  try {
    await web.start();
  } catch (error) {
    console.error(`[web] could not start on port ${config.WEB_PORT}: ${error.message}`);
    process.exit(1);
  }

  const { ready } = ftp.start(lanIp);
  const ftpResult = await ready;

  console.log("");
  console.log("  IntraShare - secure LAN file transfer");
  console.log("  -------------------------------------");
  console.log(`  Web UI   : http://${lanIp}:${config.WEB_PORT}`);
  console.log(`  Local    : http://localhost:${config.WEB_PORT}`);
  if (ftpResult.ok) {
    console.log(`  FTP      : ftp://${lanIp}:${config.FTP_PORT}`);
  } else {
    console.log(
      `  FTP      : NOT RUNNING (${ftpResult.error.message}) - run as Administrator or set FTP_PORT`
    );
  }
  console.log(`  Storage  : ${config.STORAGE_DIR}`);
  console.log(`  Audit    : ${audit.LOG_FILE}`);
  console.log("");

  audit.log({
    action: "SERVER_START",
    user: "system",
    ip: lanIp,
    detail: `web=${config.WEB_PORT} ftp=${ftpResult.ok ? config.FTP_PORT : "off"}`,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
