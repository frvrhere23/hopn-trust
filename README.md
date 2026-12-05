# HOPn Data Trust — secure accounts, admin panel and a data-quality gate

A small multi-tenant MERN application. Every customer (organisation) sees only its own data, an Admin controls who can do what, and every supplier record is scored and routed by a quality gate before it is accepted.

| Part | What is in it |
|---|---|
| 1. Accounts and access | Sign-up / login (bcrypt), server-side sessions with an httpOnly JWT cookie, expiry and logout, organisations with strict data separation, roles Admin / Analyst / Viewer enforced in the API |
| 2. Admin panel | Users (create, change role, deactivate), audit log, settings page with the Pass and Quarantine minimum scores |
| 3. Data connector | CSV upload of suppliers, per-row score 0–100 with reason codes, routing to Pass / Pass with flag / Quarantine / Reject, quarantine queue with Admin approve/reject, source file and upload time on every record |
| 4. Docker and deployment | One Dockerfile per service, `docker-compose.yml`, a single-container `Dockerfile` for cloud hosting, `.env.example`, no secrets in the repository |

Only **synthetic data** is used (`sample-data/suppliers_sample.csv`, all addresses end in `.example`).

## Live system

- Live link: **<fill in after deployment>**
- Test Admin login: **<fill in>** (credentials are sent in the email, not stored in this repository)
- Demo video: **<fill in>**

## Quick start

### With Docker (one command)

```bash
cp .env.example .env
# edit .env: set MONGO_PASSWORD, JWT_SECRET (>= 32 chars) and SEED_PASSWORD (>= 10 chars)
docker compose up --build
```

Open <http://localhost:8080>. With `SEED_DEMO=true` the following users exist (password = `SEED_PASSWORD`):

By default, Compose uses its own MongoDB container and the `hopn` database. To use an Atlas database instead, set `MONGODB_URI` in the root `.env` to the Atlas URI ending in `/hopn`. The local MongoDB container still starts, but the app connects to Atlas. Keep the URI private and URL-encode special characters in its password.

| Organisation | Email | Role |
|---|---|---|
| Acme Demo | `admin@acme-demo.example` | Admin |
| Acme Demo | `analyst@acme-demo.example` | Analyst |
| Acme Demo | `viewer@acme-demo.example` | Viewer |
| Globex Demo | `admin@globex-demo.example` | Admin (has 3 suppliers named `GLOBEX ONLY …` that Acme users must never see) |

Only the nginx container publishes a port (8080). MongoDB and the API are reachable only inside the Docker network.

### Without Docker

Requirements: Node 20+ and a MongoDB (local or Atlas).

```bash
# API
cd server && cp .env.example .env     # set MONGODB_URI, JWT_SECRET
npm install && npm run dev            # http://localhost:5000

# React app (second terminal)
cd client && npm install && npm run dev   # http://localhost:5173 (proxies /api to :5000)
```

### Tests

```bash
cd server
npm test                                            # unit tests for the quality gate (integration tests are skipped)
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test # also runs the API tests; they create and drop a throw-away database
```

The API tests cover: sign-up/login/logout, CSRF header, operator-injection payloads, lockout, role enforcement for each role, cross-organisation access attempts (read, approve, change role), deactivation ending a session, the sample CSV routed end to end, threshold changes, quarantine decisions, audit entries and upload hardening.

## Deployment (free tier)

The root `Dockerfile` builds the React app and the API into **one container** serving both on one origin (so cookies stay `SameSite=Strict` and no CORS is needed).

1. **MongoDB Atlas** (free M0): create a cluster, a database user, and allow the host's IPs (Render uses changing IPs, so `0.0.0.0/0` is needed on the free tier; see "still open").
2. **Render / Railway / Fly.io**: create a web service from this repository using the root `Dockerfile` and set the environment variables below.
3. Open the live URL, log in with the seeded Admin.

| Variable | Value |
|---|---|
| `MONGODB_URI` | Atlas connection string, e.g. `mongodb+srv://user:pass@cluster.mongodb.net/hopn` |
| `JWT_SECRET` | random, at least 32 characters |
| `CLIENT_ORIGIN` | the public URL of the service, e.g. `https://hopn-trust.onrender.com` (exact match, no trailing slash) |
| `TRUST_PROXY` | `1` (the platform's proxy sets `X-Forwarded-For`; needed for correct per-IP rate limiting) |
| `NODE_ENV` | `production` (already set in the image; makes cookies `Secure`) |
| `SEED_DEMO` / `SEED_PASSWORD` | `true` / a strong password, to create the demo organisations and the test Admin |

`PORT` is provided by the platform. The health endpoint is `/api/health`.

## Architecture

```
Browser ──► nginx (client container, :8080)
              ├─ static React build
              └─ /api/*  ──►  Express API (:5000, internal)  ──►  MongoDB (internal)
```

In cloud mode the Express container serves the React build itself (same origin). Code layout:

```
server/src
  config.js            environment parsing, fails fast on missing/short secrets
  models.js            Mongoose schemas (Organisation, User, Session, Settings, Upload, Supplier, AuditLog)
  middleware/auth.js   authenticate (JWT + session row + active user), requireRole, csrfGuard
  routes/              auth, users, settings, audit, uploads, suppliers (+ quarantine)
  services/quality.js  the scoring rules (pure functions, unit-tested)
  services/audit.js    audit writer
client/src             React (Vite) pages: Suppliers, Upload, Quarantine, Users, Audit, Settings
```

### Key decisions

- **Organisation separation is structural.** The organisation id used in every query comes from the authenticated session (`req.user.orgId`), never from the request body or URL. Every lookup by id also filters by `orgId`, so another organisation's id is simply "not found" (404). Tests try this against users, quarantine records, uploads and audit.
- **Roles are checked on the server** by `requireRole(...)` per route; the role is read from the database on each request, so a role change or deactivation takes effect immediately. The UI hides buttons only for convenience.
- **Sessions:** a JWT (HS256, 60 min) in an `httpOnly`, `SameSite=Strict`, `Secure` (in production) cookie, backed by a `Session` row. Logout, deactivation and password change delete the row, which revokes access immediately, something a bare JWT cannot do.
- **Sign-up creates a new organisation** and its first Admin. Further users are created by an Admin, who receives a one-time temporary password and hands it over; the user must change it before using the app. (Assumption: no email service is available; a real product would send an invitation link.)
- **Quality gate in one pure module**, so the rules are the same in the code, the tests, the UI tooltips and this document.

## Roles

| Action | Admin | Analyst | Viewer |
|---|:-:|:-:|:-:|
| View accepted suppliers | ✔ | ✔ | ✔ |
| View quarantined / rejected rows | ✔ | ✔ | – |
| Upload a CSV | ✔ | ✔ | – |
| See the quarantine queue | ✔ | ✔ | – |
| Approve / reject quarantined rows | ✔ | – | – |
| Users, audit log, settings | ✔ | – | – |

Guard rails: an Admin cannot change their own role or deactivate themselves, and the last active Admin of an organisation cannot be demoted or deactivated.

## Data quality gate

Each row starts at **100**. Every failed check subtracts a penalty and adds a reason code (shown as chips in the UI, with a tooltip).

| Reason code | Penalty | Meaning |
|---|---:|---|
| `MISSING_NAME` | −100 | Empty name. **Always Reject** (no identity) |
| `MISSING_COUNTRY` / `INVALID_COUNTRY` | −15 / −20 | Empty, or not an ISO 3166-1 alpha-2 code or English country name (names are normalised to the code) |
| `MISSING_EMAIL` / `INVALID_EMAIL` | −20 / −30 | Empty, or not a valid address |
| `MISSING_TIER` / `INVALID_TIER` | −10 / −10 | Tier must be 1, 2 or 3 (`tier 2` and `T2` are accepted) |
| `MISSING_DATE` / `INVALID_DATE` | −10 / −15 | `last_updated` empty, or not a real ISO date (`YYYY-MM-DD`) |
| `FUTURE_DATE` | −15 | More than 1 day in the future |
| `STALE_DATE` / `VERY_STALE_DATE` | −20 / −35 | Older than 1 year / 3 years (only one applies) |
| `DUPLICATE_EXISTING` | −30 | Same name+country (legal suffixes like GmbH/Ltd ignored) or same email already stored for this organisation |
| `DUPLICATE_IN_FILE` | −30 | Same, but earlier in the same file. Only one duplicate code per row; the first occurrence stays clean |

**Routing** with the two numbers from the Settings page (defaults: Pass 80, Quarantine 50):

| Condition | Route | Stored as |
|---|---|---|
| `MISSING_NAME` | Reject | `rejected` |
| score ≥ Pass minimum, no reason codes | Pass | `accepted` |
| score ≥ Pass minimum, with reason codes | Pass with flag | `accepted` |
| Quarantine minimum ≤ score < Pass minimum | Quarantine | `quarantined` (appears in the queue) |
| score < Quarantine minimum | Reject | `rejected` |

An Admin approving a quarantined row makes it `approved` (part of the accepted data); rejecting it makes it `rejected`. A row can be decided only once. Every stored row keeps `sourceFile`, `uploadedAt` and its row number. Rejected rows are stored too (with their reasons) so the decision can be explained; they are not part of the accepted data. New thresholds apply to future uploads; stored records keep their score and route.

CSV safety: max 1 MB and 2000 rows, `.csv` only, binary content refused, control characters stripped, and text cells beginning with `= + - @` get a leading apostrophe so a later export to a spreadsheet cannot execute them (CSV injection). The file name is sanitised and used only as a label, never as a path.

The sample file (`sample-data/suppliers_sample.csv`, 24 rows) contains one example of each situation. With default thresholds it yields 8 Pass, 6 Pass with flag, 8 Quarantine and 2 Reject. Stale/future dates are relative to the upload day, so the split drifts as time passes.

## Security note

**What is protected**

- Passwords: bcrypt (cost 12), 10–72 characters; login returns the same message for unknown user, wrong password, locked or deactivated account, and compares against a dummy hash for unknown emails to even out timing. 5 failed attempts lock the account for 15 minutes; login is also rate-limited per IP (20 / 15 min), sign-up per IP (10 / hour), and the whole API (600 / 15 min).
- Sessions: httpOnly + SameSite=Strict + Secure cookie, HS256 only, 60-minute absolute expiry, server-side revocation on logout / deactivation / password change.
- Access control: server-side role checks; `orgId` always taken from the session; ids from other organisations return 404; last-Admin and self-lock-out guards.
- Input: every body and query is validated with Zod (types, lengths, enums, ObjectId format), which also blocks NoSQL operator injection (`{"$ne": ""}` is rejected); search text is regex-escaped; React escapes output.
- CSRF: SameSite=Strict, a required custom header (`X-Requested-With`) that cross-origin pages cannot send without passing CORS, and an `Origin` allow-list on state-changing requests.
- Transport and headers: Helmet (CSP, HSTS, nosniff, frame protection, no-referrer), CORS limited to configured origins, `x-powered-by` removed, request bodies limited (50 KB JSON, 1 MB upload).
- Secrets: only in environment variables; the app refuses to start without a 32+ character `JWT_SECRET`; `.env` is git-ignored; errors return generic messages (details only in server logs); audit entries never contain secrets.
- Containers: non-root users, production-only dependencies, database and API not published to the host.
- Audit log: login, failed/blocked login, logout, password change, user creation, role change, (de)activation, settings change, upload, quarantine decisions.

**What is still open**

- No email verification, password reset, invitation links or MFA; the temporary password is passed on manually.
- Sign-up is open to anyone (rate-limited); a production system would be invite-only. Sign-up on a taken email reveals that the email exists (409), and lockout lets someone deliberately lock another user out for 15 minutes.
- Fixed 60-minute sessions with no refresh or secret rotation; no "log out everywhere" button other than changing the password.
- Rate-limit counters live in process memory (reset on restart, not shared between instances); a multi-instance setup needs Redis.
- The audit log is a normal collection: whoever has database access can alter it. No hash chain, retention policy or logging of read access.
- Uploads are parsed as text with limits but not virus-scanned, and there are no per-organisation quotas. Duplicate detection loads the organisation's keys into memory, which is fine for thousands of rows, not millions.
- Atlas free tier requires broad IP allow-listing on hosts without a fixed IP; MongoDB traffic is encrypted with TLS but the network allow-list is wide. No automated backups on the free tier.
- Dependency scanning, container image scanning and a CI pipeline are not set up. Tests cover the API and the rules, not the React UI.

## Assumptions

- "Each user belongs to one organisation": a user (email) exists in exactly one organisation; the email is globally unique.
- Only `last_updated` dates in ISO format are accepted; other formats are `INVALID_DATE` rather than guessed (ambiguity between `10/11/2026` formats).
- "Old dates" means more than 1 year (flag) or 3 years (heavier penalty); the limits are constants in `server/src/services/quality.js`.
- Viewers see accepted data only.
