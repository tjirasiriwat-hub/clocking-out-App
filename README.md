# ระบบลงเวลาพนักงาน / Employee Time Attendance

A mobile-first web application for recording retail staff attendance. An employee
signs in, takes a **live selfie with the storefront visible**, and the **server**
records the official timestamp for a check in or check out.

The interface is bilingual — **ไทย (default) and English** — switchable from every
screen.

---

## Table of contents

- [Key guarantees](#key-guarantees)
- [Requirements](#requirements)
- [Installation](#installation)
- [Environment configuration](#environment-configuration)
- [Database initialisation and seeding](#database-initialisation-and-seeding)
- [Running the server](#running-the-server)
- [Roles](#roles)
- [Using the app](#using-the-app)
- [How the time rule works](#how-the-time-rule-works)
- [How GPS verification works](#how-gps-verification-works)
- [How temporary photo handling works](#how-temporary-photo-handling-works)
- [Connecting an AI Vision service later](#connecting-an-ai-vision-service-later)
- [Adding employees and stores](#adding-employees-and-stores)
- [Bilingual UI](#bilingual-ui)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Security notes](#security-notes)
- [Production deployment](#production-deployment)
- [Choosing a database driver](#choosing-a-database-driver)
- [Troubleshooting](#troubleshooting)

---

## Key guarantees

| Guarantee | How it is enforced |
|---|---|
| The attendance time comes from the server | `src/utils/time.js` `now()` is the only source; the client never sends a timestamp |
| An employee sees only their own records | Every query is scoped by the session's employee id; no endpoint accepts an employee id |
| Employees cannot reach admin APIs | `requireAdmin` runs on the whole `/api/admin/*` router |
| Selfies are never stored | Held in memory only, zero-filled after verification (`photoVerificationService.js`) |
| Unverified photos are never claimed as verified | With no Vision provider the status is `manual_unverified` |
| Attendance corrections are never silent | Every change writes an `attendance_audit` row with a mandatory reason |

---

## Requirements

- **Node.js 20 or newer** (22 LTS recommended)
- npm 10+
- **HTTPS in production** — browsers only expose the camera and geolocation in a
  secure context. `http://localhost` is treated as secure for development.

---

## Installation

```bash
git clone <your-repo-url>
cd clocking-out-App
npm install
```

## Environment configuration

```bash
cp .env.example .env
```

Then generate real secrets:

```bash
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('CSRF_SECRET='   + require('crypto').randomBytes(48).toString('hex'))"
```

Paste both into `.env`. In production the server **refuses to start** while these
still hold their development defaults.

Every variable is documented inline in `.env.example`.

## Database initialisation and seeding

```bash
npm run db:migrate   # create the schema (idempotent)
npm run db:seed      # create the first store, owner, admin and employee
```

`db:seed` generates **cryptographically random passwords** and prints them **once**:

```
=====================================================
 SEED COMPLETE — credentials shown once, store safely
=====================================================
 Owner    username: owner         password: ....
 Admin    username: admin         password: ....
 Employee username: employee001   password: ....
=====================================================
```

Copy them somewhere safe. Nothing is hardcoded, and no password is written to a
file. To choose your own during development:

```bash
SEED_OWNER_PASSWORD='...' SEED_ADMIN_PASSWORD='...' SEED_EMPLOYEE_PASSWORD='...' npm run db:seed
```

Re-running the seed on an existing install resets those accounts' passwords
rather than creating duplicates. The store `STORE001` is left untouched if it
already exists.

> The seeded store points at central Bangkok. **Change its coordinates to your
> real storefront** in Admin → สาขา / Stores, otherwise nobody will pass the
> geofence.

## Running the server

```bash
npm start     # production mode
npm run dev   # auto-reload on file changes
```

Open <http://localhost:3000>.

`server.js` runs migrations on boot, so a fresh container needs no extra step.

---

## Roles

| Role | Can do |
|---|---|
| **employee** | Sign in, check in/out with a selfie, view **their own** profile, today's status, and their own history |
| **admin** | Everything above, plus manage employees and stores, view/filter **all** attendance, correct records (audited), export CSV |
| **owner** | Everything an admin can do, **and** is protected: only another owner may edit, deactivate, reset, or create an owner |

The owner exists so one person can always see every employee's attendance and
cannot be locked out by an admin. An admin who tries to modify the owner, or to
grant the owner role, receives `OWNER_PROTECTED` / `OWNER_ONLY`.

Both `admin` and `owner` land in the admin console at `/admin/index.html`;
employees land on `/dashboard.html`.

---

## Using the app

### Employee

1. Sign in.
2. The dashboard shows name, employee ID, store, date, a **live server clock**,
   and a large status indicator: `ยังไม่ได้ลงเวลาเข้างาน` / `NOT CHECKED IN`,
   `CHECKED IN`, or `CHECKED OUT`.
3. Tap **ลงเวลาเข้างาน / Check In**.
4. The camera opens (front-facing). Frame yourself **with the storefront behind you**.
5. **ถ่ายรูป / Capture** → review → **ถ่ายใหม่ / Retake** or **ยืนยัน / Confirm**.
6. On confirm the browser requests your location (if the store requires it) and
   uploads the photo. The server stamps the official time and returns a
   confirmation screen. The photo is already gone.
7. Later, **ลงเวลาออกงาน / Check Out** the same way. Working hours are computed
   automatically (`9h 04m`).

### Admin / Owner

- **ภาพรวม / Dashboard** — today's totals and live attendance table.
- **พนักงาน / Employees** — create, edit, activate/deactivate, reset passwords,
  assign a store.
- **สาขา / Stores** — store code, name, coordinates, allowed radius, GPS on/off.
- **การลงเวลา / Attendance** — filter by employee, store, date or month; correct a
  record (a reason is required) and read its audit trail.
- **รายงาน / Reports** — per-employee totals and CSV export.

---

## How the time rule works

Browser time, device clocks, and EXIF timestamps are all treated as untrusted.

1. The employee presses Confirm; the browser uploads **only** the image and
   (optionally) coordinates.
2. The server validates the attendance rules.
3. `time.now()` on the server produces the official instant.
4. It is stored as ISO 8601 UTC and displayed as `DD/MM/YYYY HH:mm:ss` in
   `Asia/Bangkok` — e.g. `24/08/2026 08:42:17`.
5. `attendance_date` is the **Bangkok** calendar date, so a shift is grouped by
   local day no matter what timezone the server runs in.

The dashboard clock is anchored to `GET /api/time` and re-synced every five
minutes, so even the displayed clock does not trust the device.

Change the zone with `APP_TIMEZONE`.

---

## How GPS verification works

Each store has `latitude`, `longitude`, `allowed_radius_meters` and a
`gps_required` flag.

1. On confirm, the browser calls `navigator.geolocation.getCurrentPosition()`.
2. Coordinates are sent with the attendance request.
3. The server computes the **Haversine** great-circle distance to the store.
4. Within the radius → recorded. Outside → **blocked** with
   `OUTSIDE_ALLOWED_AREA` and the actual distance.

If permission is denied the submission is **refused, never silently accepted** —
the employee sees an explanation.

To disable the requirement for a location, untick **บังคับใช้ GPS / Require GPS**
on that store. `GPS_ENFORCE_BY_DEFAULT` sets the global default.

---

## How temporary photo handling works

The privacy contract is implemented in `src/services/photoVerificationService.js`
and enforced end to end:

- Uploads use **`multer.memoryStorage()`** — the image never touches the disk.
- Verification runs on the in-memory `Buffer`.
- In a `finally` block the buffer is **zero-filled**, so it cannot survive even if
  a provider throws.
- Only a small JSON verdict (`personDetected`, `storefrontDetected`,
  `verificationStatus`) leaves the module.
- The route additionally drops its reference to the upload.
- **No image is written to the database**, no Base64 is stored, no file is
  written, and image bytes never appear in logs.
- The browser holds one `Blob` plus one object URL, both released immediately
  after submission. Nothing is put in `localStorage` or `sessionStorage`.

Tests assert this directly: `tests/units.test.js` checks the buffer is zeroed,
and `tests/attendance.test.js` scans stored rows and the data directory for image
bytes or stray files.

---

## Connecting an AI Vision service later

Verification is deliberately modular. Today `PHOTO_VERIFICATION_PROVIDER=none`,
and the result is honestly labelled **`manual_unverified`** — the app never
pretends an unchecked photo passed.

A provider is a single async function:

```js
async function myVisionProvider(imageBuffer, context) {
  // context = { action, storeCode, employeeCode }  — no personal data beyond this
  return {
    personDetected: true,
    storefrontDetected: true,
    confidence: 0.94,
    reason: 'optional explanation',
  };
}
```

To connect one:

1. Implement it inside `src/services/photoVerificationService.js` (keeping every
   integration in one file is what makes the privacy review tractable).
2. Register it in `PROVIDERS`:
   ```js
   const PROVIDERS = { none: noneProvider, claude: myVisionProvider };
   ```
3. Set `PHOTO_VERIFICATION_PROVIDER=claude` and `PHOTO_VERIFICATION_API_KEY=...`.

The status becomes `passed` only when **both** `personDetected` and
`storefrontDetected` are true; otherwise `failed` (attendance is rejected with
`PHOTO_VERIFICATION_FAILED`). A provider that throws yields `error`, never a pass.

The same shape fits Claude Vision, OpenAI Vision, Google Vision, or AWS
Rekognition.

> **Privacy review point:** sending an image to a third party is a meaningful
> change. It is isolated to this one module precisely so that decision can be
> reviewed on its own.

---

## Adding employees and stores

### Through the admin UI (recommended)

**Employees** → **เพิ่มพนักงาน / Add Employee**: employee code (e.g. `EMP002`,
unique), name, username, an initial password, store, and role.

**Stores** → **เพิ่มสาขา / Add Store**: store code (e.g. `STORE002`, unique), name,
coordinates, allowed radius, GPS flag.

To find a storefront's coordinates: open Google Maps, right-click the shop, and
copy the `latitude, longitude` pair.

### Through the API

```bash
curl -X POST http://localhost:3000/api/admin/employees \
  -H 'Content-Type: application/json' -H "X-CSRF-Token: $TOKEN" -b cookies.txt \
  -d '{"employeeCode":"EMP002","firstName":"Somchai","lastName":"Jaidee",
       "username":"employee002","password":"...","storeId":1,"role":"employee"}'
```

---

## Bilingual UI

Every string lives in `public/js/i18n.js` under a `th` and an `en` dictionary.
Markup carries `data-i18n="key"` rather than literal text, so **adding a third
language means adding one dictionary object** — no template changes.

- Thai is the default (`DEFAULT_LOCALE`).
- The toggle in the header switches instantly, with no page reload.
- The choice is remembered in `localStorage` (a display preference only — never
  credentials or attendance data).
- **API errors are translated by code, not by server text**: the server returns a
  stable `error.code`, and the client looks it up in `errors.*`. So error messages
  are localised too.

---

## API reference

All responses are JSON. Errors are `{ "error": { "code", "message", "details" } }`.
State-changing requests require the `X-CSRF-Token` header (fetch one from
`GET /api/csrf-token`; re-fetch after login, which rotates the session).

### Public
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/time` | Official server time |
| GET | `/api/csrf-token` | Issue a CSRF token |

### Auth
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/me` | Current profile |
| POST | `/api/auth/change-password` | Change own password |

### Employee attendance (session-scoped)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/attendance/today` | Today's status |
| POST | `/api/attendance/check-in` | `multipart/form-data`: `photo`, `latitude`, `longitude` |
| POST | `/api/attendance/check-out` | Same shape |
| GET | `/api/attendance/history` | Own history (`?month=YYYY-MM`, `?from=`, `?to=`) |
| GET | `/api/employees/me` | Own profile |
| GET | `/api/stores/mine` | Own assigned store |

### Admin (`admin` or `owner` only)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/dashboard` | Today's totals |
| GET/POST | `/api/admin/employees` | List / create |
| GET/PUT | `/api/admin/employees/:id` | Read / update |
| POST | `/api/admin/employees/:id/reset-password` | Reset a password |
| POST | `/api/admin/employees/:id/activate` \| `/deactivate` | Toggle active |
| GET/POST | `/api/admin/stores` | List / create |
| PUT | `/api/admin/stores/:id` | Update |
| GET | `/api/admin/attendance` | Filter by `employeeId`, `employeeCode`, `storeId`, `date`, `month`, `from`, `to` |
| PUT | `/api/admin/attendance/:id` | Correct a record (**`reason` required**) |
| GET | `/api/admin/attendance/:id/audit` | Audit trail |
| GET | `/api/admin/reports/export` | CSV (same filters) |

### Error codes

`INVALID_CREDENTIALS`, `ACCOUNT_INACTIVE`, `NOT_AUTHENTICATED`, `FORBIDDEN`,
`ALREADY_CHECKED_IN`, `NOT_CHECKED_IN`, `ALREADY_CHECKED_OUT`,
`NO_STORE_ASSIGNED`, `STORE_INACTIVE`, `LOCATION_REQUIRED`,
`OUTSIDE_ALLOWED_AREA`, `STORE_LOCATION_NOT_SET`, `PHOTO_REQUIRED`,
`PHOTO_VERIFICATION_FAILED`, `PHOTO_TOO_LARGE`, `VALIDATION_ERROR`, `NOT_FOUND`,
`DUPLICATE_EMPLOYEE_CODE`, `DUPLICATE_USERNAME`, `DUPLICATE_STORE_CODE`,
`REASON_REQUIRED`, `OWNER_ONLY`, `OWNER_PROTECTED`, `RATE_LIMITED`,
`INVALID_CSRF`, `INTERNAL_ERROR`.

---

## Project structure

```
clocking-out-App/
├── server.js                  # entry point: secret check, migrate, listen
├── Dockerfile / docker-compose.yml
├── .env.example
├── src/
│   ├── app.js                 # express wiring: helmet, session, CSRF, routes
│   ├── config/                # env-driven configuration
│   ├── db/
│   │   ├── connection.js      # the ONLY storage seam (swap for postgres here)
│   │   ├── schema.sql
│   │   ├── migrate.js
│   │   ├── seed.js
│   │   ├── schema.postgres.sql
│   │   └── sessionStore.js
│   ├── models/                # all SQL, parameterised
│   ├── services/
│   │   ├── attendanceService.js       # the attendance rules
│   │   ├── photoVerificationService.js# pluggable vision + image disposal
│   │   ├── locationService.js         # Haversine geofence
│   │   └── authService.js
│   ├── middleware/            # auth, adminAuth, validation, rateLimit, csrf, upload
│   ├── routes/                # auth, attendance, employee, store, admin
│   └── utils/                 # time (Asia/Bangkok), AppError
├── public/
│   ├── index.html             # login
│   ├── dashboard.html
│   ├── camera.html            # capture → review → confirm
│   ├── history.html
│   ├── css/style.css          # mobile-first
│   ├── js/                    # i18n, api, login, dashboard, camera, history
│   └── admin/                 # dashboard, employees, stores, attendance, reports
└── tests/                     # 61 tests
```

---

## Testing

```bash
npm test
```

61 tests over four files, run against a real HTTP server and a throwaway
database, covering:

- **auth** — valid/invalid login, account enumeration resistance, inactive
  accounts, CSRF enforcement, session fixation, logout
- **attendance** — check in, duplicate check in, check out, check out before
  check in, duplicate check out, GPS accepted/rejected/absent, missing photo,
  inactive employee, mid-session deactivation, **server-generated timestamps**,
  **forged client timestamps and employee ids ignored**, **photo never persisted**
- **authorization** — employee sees only their own data, forged query parameters
  ignored, employees blocked from every admin route, audit trail on corrections,
  reason required, owner privileges and owner protection
- **units** — Haversine against known distances, geofence decisions, Bangkok
  formatting and date rollover, working-hours arithmetic, **image buffer zeroed
  after verification**, provider pass/fail/error handling

### Running the suite against PostgreSQL

`npm test` uses SQLite by default. The same 61 tests also run against a real
PostgreSQL server, which is how the hosted deployment is verified:

```bash
TEST_DB_DRIVER=postgres \
TEST_PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres \
npm test
```

Each test file creates its own throwaway database (node's test runner runs
files in parallel), so the run leaves nothing behind but the empty databases.
`TEST_PG_ADMIN_URL` needs rights to `CREATE DATABASE` and defaults to a local
server on port 5432.

---

## Security notes

- **Passwords**: bcrypt, 12 rounds by default. Plaintext is never stored or logged.
- **Login**: identical error for unknown user and wrong password, plus a dummy
  hash comparison so timing does not reveal which accounts exist.
- **Sessions**: server-side store; the browser holds only a signed, `HttpOnly`,
  `SameSite=Lax` cookie (`Secure` in production). The id is regenerated on login.
- **Authorization**: re-read from the database on every request, so a
  deactivation or role change takes effect immediately.
- **CSRF**: double-submit tokens bound to the session id.
- **Headers**: Helmet with a strict CSP — no inline scripts or styles anywhere.
- **SQL**: every query is parameterised.
- **Validation**: express-validator on all input.
- **Rate limiting**: on login (per IP + username), on attendance writes, and
  globally.
- **CSV**: values starting with `= + - @` are prefixed to defuse spreadsheet
  formula injection.
- **Errors**: only `AppError`s reach the client; database and stack details never do.
- **Production guard**: the server exits rather than start with default secrets.

---

## Production deployment

### Checklist

1. `NODE_ENV=production`
2. Strong random `SESSION_SECRET` and `CSRF_SECRET`
3. `SESSION_SECURE_COOKIES=true`
4. **Serve over HTTPS** — the camera and geolocation will not work otherwise
5. Put the SQLite file on a **persistent volume**
6. Change every seeded password
7. Set your real store coordinates

### Docker

```bash
docker build -t attendance-app .
docker run -d -p 3000:3000 \
  -e SESSION_SECRET="$(openssl rand -hex 48)" \
  -e CSRF_SECRET="$(openssl rand -hex 48)" \
  -e SESSION_SECURE_COOKIES=true \
  -v attendance-data:/data \
  attendance-app
```

Or `docker compose up -d` (set the secrets in `.env` first).

### Render (blueprint included)

`render.yaml` describes the web service **and** a managed PostgreSQL database,
so there is nothing to configure by hand and no secret to paste:

1. Render Dashboard → **New** → **Blueprint**.
2. Pick this repository. Render reads `render.yaml`.
3. **Apply**. The database is created, `DATABASE_URL` is wired into the web
   service, and `SESSION_SECRET` / `CSRF_SECRET` are generated automatically.
4. Open the deploy log and copy the seeded passwords (printed once).
5. Sign in, change those passwords, then set `SEED_ON_START=false`.

Both the web service and the database are on **free** plans. Attendance is
stored in PostgreSQL rather than a file, so nothing is lost when the instance
restarts or redeploys and no persistent disk is required.

Two things to know about Render's free tier: the web service sleeps after
inactivity, so the first request after a quiet period takes a few seconds, and
a free database expires after 30 days — upgrade it before then if this is
handling real attendance.

### Railway

`railway.json` builds from the `Dockerfile` and wires the health check.

1. **New Project** → **Deploy from GitHub repo**.
2. **+ New** → **Database** → **Add PostgreSQL**.
3. Set variables on the web service: `DB_DRIVER=postgres`,
   `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `SESSION_SECRET`, `CSRF_SECRET`
   (long random values), `SESSION_SECURE_COOKIES=true`,
   `APP_TIMEZONE=Asia/Bangkok`, `SEED_ON_START=true`.
4. Deploy, read the seeded passwords from the log, then set
   `SEED_ON_START=false`.

### First-run seeding

A freshly deployed instance has a migrated but **empty** database, so nobody
could sign in. `SEED_ON_START=true` creates the initial store, owner, admin and
employee on first boot.

It only acts when the database has **zero accounts**, so a restart or redeploy
never resets a live password — the log then reads `skipping seed`. Set
`SEED_OWNER_PASSWORD` / `SEED_ADMIN_PASSWORD` / `SEED_EMPLOYEE_PASSWORD` to
choose the passwords yourself and keep them out of the log entirely.

TLS is terminated by both platforms, and `trust proxy` is already configured.

### VPS

Run behind nginx or Caddy with TLS, and keep the process under systemd or PM2.
With `DB_DRIVER=sqlite`, back up the `.db` file (stop the process or use
`sqlite3 .backup` for a consistent copy); with `DB_DRIVER=postgres`, use
`pg_dump`.

---

## Choosing a database driver

The app runs on either engine with no code change — pick with `DB_DRIVER`:

| | `sqlite` (default) | `postgres` |
|---|---|---|
| Storage | one file (`DB_FILE`) | managed server (`DATABASE_URL`) |
| Setup | none | a database must exist |
| Best for | local dev, single box, VPS with a real disk | hosted platforms with an ephemeral filesystem |
| Survives a redeploy | only on a persistent disk | always |

Both are covered by the same test suite (see [Testing](#testing)).

### Switching an existing install to PostgreSQL

1. Create the database and set `DB_DRIVER=postgres` and `DATABASE_URL`.
2. Start the app once — `migrate()` creates the schema automatically.
3. Seed it (`npm run db:seed`, or `SEED_ON_START=true` on the first boot).

To carry existing records across, export each table from SQLite and import it
into PostgreSQL; the column names and value formats are identical by design
(booleans are `INTEGER` 0/1 and timestamps are ISO-8601 `TEXT` on both), so a
straight CSV copy works:

```bash
sqlite3 -header -csv data/attendance.db "SELECT * FROM stores;"   > stores.csv
sqlite3 -header -csv data/attendance.db "SELECT * FROM employees;" > employees.csv
sqlite3 -header -csv data/attendance.db "SELECT * FROM attendance;" > attendance.csv

psql "$DATABASE_URL" -c "\copy stores     FROM 'stores.csv'     CSV HEADER"
psql "$DATABASE_URL" -c "\copy employees  FROM 'employees.csv'  CSV HEADER"
psql "$DATABASE_URL" -c "\copy attendance FROM 'attendance.csv' CSV HEADER"
```

Afterwards, reset the identity sequences so new inserts do not collide with
imported ids:

```bash
psql "$DATABASE_URL" -c "SELECT setval(pg_get_serial_sequence('employees','id'),  (SELECT MAX(id) FROM employees));"
psql "$DATABASE_URL" -c "SELECT setval(pg_get_serial_sequence('stores','id'),     (SELECT MAX(id) FROM stores));"
psql "$DATABASE_URL" -c "SELECT setval(pg_get_serial_sequence('attendance','id'), (SELECT MAX(id) FROM attendance));"
```

**Nothing in `routes/`, `services/`, or `public/` differs between the two
engines** — all SQL is confined to `src/models/`, and `src/db/connection.js`
rewrites `?` placeholders to `$1, $2, …` for PostgreSQL.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Camera does not open | Not a secure context. Use HTTPS (or `localhost`), and allow the camera permission. |
| "คุณอยู่นอกพื้นที่ที่อนุญาต" | The store's coordinates are wrong, or the radius is too small. Fix them in Admin → Stores. |
| Location times out indoors | GPS is weak inside buildings. Move near a window, or raise the radius, or disable GPS for that store. |
| Photo shows "รอตรวจสอบโดยผู้ดูแล" | Expected: no Vision provider is configured. See [Connecting an AI Vision service](#connecting-an-ai-vision-service-later). |
| Server exits on start in production | Default `SESSION_SECRET`/`CSRF_SECRET`. Set real ones. |
| "เซสชันหมดอายุ" on submit | Stale CSRF token; the client retries automatically. If it persists, sign in again. |
| Data lost after redeploy | No persistent volume. Point `DB_FILE` at mounted storage. |
| Wrong times displayed | Check `APP_TIMEZONE`. Times are always rendered in that zone, not the device's. |
