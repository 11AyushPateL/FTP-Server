# IntraShare

**IntraShare** is an FTP-inspired file transfer system for a local network. It pairs a
real FTP endpoint with a password-protected web interface, so anyone on the same LAN can
upload, browse, preview, download and manage shared files from a browser.

Built with **Node.js**, **Express.js**, **Multer** and **FTP-SRV**.

![Login screen](docs/screenshots/01-login.png)

| Dashboard | Inline PDF preview |
| --- | --- |
| ![Dashboard](docs/screenshots/02-dashboard.png) | ![Preview](docs/screenshots/03-preview.png) |

![Hash-chained activity log](docs/screenshots/04-activity.png)

\---

## Features

| Area | What it does |
| --- | --- |
| **Authentication** | GUI login page. Only the seeded `admin` and `user` accounts can sign in. Passwords are stored as salted **scrypt** hashes — never plaintext. |
| **Sessions** | Signed, `HttpOnly`, `SameSite=Strict` session cookies (HMAC-SHA256, 8 h TTL). No session store required. |
| **Brute-force guard** | 5 failed logins from one IP triggers a 5-minute lockout. |
| **Upload** | Drag \& drop or browse, multiple files, live progress, 200 MB per-file cap. |
| **Browse \& search** | Grid library with live search, sorting by date / name / size. |
| **Preview** | Images, video, audio, PDF and text files render inline in the app. |
| **Manage** | Rename and delete files from the UI. |
| **Download** | Direct authenticated download with the original filename preserved. |
| **Integrity** | Every upload gets a **SHA-256** fingerprint, recorded in the metadata and audit log. |
| **Audit trail** | Append-only JSONL activity log where each record contains the hash of the previous one — a tamper-evident chain of custody. Admins can view it and verify the chain in the UI. |
| **FTP** | Real FTP server on port 21, sharing the same credentials and storage directory as the web UI. |

## Requirements

* Node.js **18+** (tested on Node 26)
* Port **5000** for the web UI
* Port **21** for FTP (run as Administrator if Windows blocks it — the web UI still works without FTP)

## Install \& run

```bash
npm install
npm start
```

On boot the console prints the LAN address, for example:

```
IntraShare - secure LAN file transfer
-------------------------------------
Web UI   : http://192.168.1.20:5000
Local    : http://localhost:5000
FTP      : ftp://192.168.1.20:21
```

Open the Web UI URL from any device on the same network.

### Default accounts

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `password123` | Administrator (can view the audit log) |
| `user` | `userpass` | Standard user |

Passwords are hashed into `data/users.json` on first boot. Delete that file to reseed.
Change the defaults before using this outside a lab.

### Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEB_PORT` | `5000` | HTTP port |
| `FTP_PORT` | `21` | FTP port |
| `MAX_UPLOAD_MB` | `200` | Per-file upload limit |

## Project structure

```
app.js               entry point (boots web + ftp)
src/config.js        paths, ports, LAN IP detection, session secret
src/session.js       signed cookie sessions
src/store.js         users (scrypt), file metadata, SHA-256
src/audit.js         hash-chained activity log
src/web.js           Express routes + security headers
src/ftp.js           FTP server
public/login.html    login screen
public/app.html      dashboard
public/css/          styles
public/js/           client logic
ftp-files/           shared storage (HTTP + FTP)
data/                generated: users.json, files.json, activity.jsonl, secret.key
```

## API

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/login` | – | Sign in, sets session cookie |
| `POST` | `/api/logout` | user | Sign out |
| `GET` | `/api/me` | user | Current session user |
| `GET` | `/api/files` | user | List files + storage stats |
| `POST` | `/api/files` | user | Upload (`multipart/form-data`, field `file`) |
| `GET` | `/api/files/:id/raw` | user | Inline bytes (used by previews) |
| `GET` | `/api/files/:id/download` | user | Download with original name |
| `PATCH` | `/api/files/:id` | user | Rename (`{ "name": "..." }`) |
| `DELETE` | `/api/files/:id` | user | Delete |
| `GET` | `/api/logs` | admin | Recent audit entries + chain verification |

## Security notes

* Storage is **not** served as a static directory — every byte goes through an
  authenticated route.
* Uploaded HTML is served as plain text, and SVG responses get a `script-src 'none'` CSP,
  so uploads cannot run script in the app's origin.
* Strict CSP, `nosniff`, `SAMEORIGIN` framing and no `X-Powered-By`.
* Sessions are signed and expire after 8 hours.

### Known limitations (lab scope)

* Traffic is HTTP/FTP without TLS. Add HTTPS and FTPS (`ftp-srv` supports TLS) before
  using this on an untrusted network.
* Accounts live in a JSON file; swap for a database for multi-instance deployments.

## Forensic use

Every login attempt, upload, download, rename and delete is appended to
`data/activity.jsonl` with timestamp, user, IP, target file and SHA-256 where relevant.
Because each entry stores the hash of its predecessor, tampering with or removing a line
breaks `verifyChain()` — visible in the admin **Activity** panel.

## License

MIT
