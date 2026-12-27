# DropOnce
Share privately. Disappear automatically. Temporary messages and files with expiry and access limits.
It is designed for local execution and has **not been deployed**.

**Problem:** messages and files sent by chat or email stay around indefinitely.

**Features:** messages, files (PDF, TXT, PNG, JPG, DOCX, ZIP up to 10 MB), 1 min to 24 h expiry, 1/3/5/unlimited accesses, QR codes, per-browser history.

**Stack:** HTML, CSS, JavaScript, Node.js 20+, Express, SQLite (better-sqlite3).

## Run (Windows PowerShell)
```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run db:init
npm.cmd start
Start-Process http://localhost:3000
npm.cmd test
```

## Architecture
```mermaid
flowchart LR
 Browser --> Express --> Services --> SQLite
 Services --> storage
```
`backend/` holds `server.js` (routes), `database/`, `services/` and `tests/`; `frontend/` is the single-page UI; uploads go to `storage/`; the database is `data/droponce.db`.

## Database
`shares`: hashed token and owner key, content, file metadata, times, limits, status. `share_access_logs`: share id, time, result (never content).
The schema is versioned with `PRAGMA user_version` (version 1).

## API
| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Health check |
| POST | /api/shares/message | JSON: message, expiresIn (60, 600, 3600, 86400), maxViews (1, 3, 5, "unlimited") |
| POST | /api/shares/file | Multipart: expiresIn, maxViews, file |
| GET | /api/shares/:token/info | Status, no content |
| POST | /api/shares/:token/retrieve | Read message (counts one access) |
| GET | /api/shares/:token/download | Download file (counts one access) |
| GET | /api/shares/:token/qr | QR code PNG |
| GET | /api/local/shares | History; needs `x-owner-key`, loopback and non-production |

Errors are `{"error": "..."}` with 400, 403, 404, 405, 410, 413, 429 or 500.

## Security
Random 256-bit tokens stored as SHA-256 hashes, atomic access counting, parameterized SQL, file signature checks, random file names, Helmet, rate limiting, plain-text rendering, cleanup at startup and every 30 s.

## Limitations
- Not end-to-end encrypted. Recipients can copy, save or screenshot content.
- A file access counts when the download starts, even if the client disconnects.
- File checks are basic signatures, not malware scanning.
- The server listens on 127.0.0.1 only, so links and QR codes open on this computer, not on a phone.
- Deletion is not forensic erasure.
- Request logs from a proxy would contain tokens in API paths.

## Screenshots
Not captured yet; add them to `docs/screenshots/`.
