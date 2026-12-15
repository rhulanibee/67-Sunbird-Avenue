# 67 Sunbird Avenue — Tenant & Property Management

A full-stack, role-based property management system for a small residential portfolio. Tenants get a transparent account
view with printable statements and a maintenance help desk; the owner gets an executive dashboard with arrears tracking,
ledger actions, an overdue-rent email centre and a maintenance triage board.

Built with **Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · Prisma 6 · SQLite (libSQL) · JWT sessions (`jose`) · Nodemailer**.

---

## Quick start

```bash
npm install            # installs deps and generates the Prisma client
npm run db:setup       # applies the migration (prisma/dev.db) and seeds demo data
npm run dev            # http://localhost:3000
```

Then open **http://localhost:3000** and sign in at `/login`.

> The repo ships with a pre-seeded `prisma/dev.db` (schema applied + demo data) so `npm run dev` works immediately after
> `npm install`. To start from scratch at any time: `npm run db:reset`.

### Production build

```bash
npm run build          # prisma generate && next build
npm run start          # serves the production build on :3000
```

### Useful scripts

| Script               | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `npm run dev`        | Start the dev server                                            |
| `npm run build`      | Generate Prisma client + production build                       |
| `npm run start`      | Serve the production build                                      |
| `npm run typecheck`  | `tsc --noEmit`                                                  |
| `npm test`           | Ledger/time unit tests (`tsx --test`)                           |
| `npm run db:setup`   | `prisma migrate deploy` + seed                                  |
| `npm run db:reset`   | Delete `dev.db`, re-apply migrations, re-seed                   |
| `npm run db:seed`    | Re-run the seed only                                            |
| `npm run db:deploy`  | Apply pending migrations                                        |

---

## Demo credentials

All demo accounts use the password **`Password123!`**.

| Role   | Email                           | Name             | Unit | Account state                                       |
| ------ | ------------------------------- | ---------------- | ---- | --------------------------------------------------- |
| Owner  | `owner@example.com`             | Naledi Khumalo   | —    | Executive dashboard, billing, reminders, tickets    |
| Tenant | `thandiwe.mokoena@example.com`  | Thandiwe Mokoena | 1A   | **Overdue** — 3 rent periods behind (multi-month ledger) |
| Tenant | `sipho.dlamini@example.com`     | Sipho Dlamini    | 2B   | **Overdue** — 2 rent periods behind (multi-month ledger) |
| Tenant | `lerato.nkosi@example.com`      | Lerato Nkosi     | 3C   | **Balance Due** — partly paid, current charge not yet due |
| Tenant | `kagiso.motaung@example.com`    | Kagiso Motaung   | 4D   | **Paid Up** — 7 months of on-time payments          |

Seeded data: 5 units (4 occupied, **1 vacant → 80 % occupancy**), 4 leases with 48 ledger entries, 4 tickets
(2 repairs + 2 complaints across **Open / In Progress / Resolved**) and 1 simulated reminder in the email log.
All dates are relative to the day you run the seed, so the demo always looks current.

---

## Feature tour

### Authentication & routing
- Single login page `/login`; the API issues an HttpOnly JWT cookie, returns the same signed token in the response body,
  and returns the role-specific home (`/owner/dashboard` or `/tenant/dashboard`).
- The browser may reject the cookie in embedded preview iframes (third-party cookie blocking), and preview proxies may
  also strip `Authorization` headers. The client therefore probes three transports after login — **cookie**,
  **request headers** (`Authorization: Bearer` + `x-session-token`), then **`?__st=` query parameter** — remembers the
  first one the server accepts, and applies it to every same-origin `fetch` (our API calls, Next.js client-side/RSC
  navigations and link prefetches). Middleware, server guards and API routes accept any of them, with explicit
  credentials taking priority over a stale cookie.
- `src/middleware.ts` guards every `/owner/*` and `/tenant/*` route. API routes re-verify the session against the database
  on every request (`requireUser("OWNER" | "TENANT")`), so tenants can only ever read/write their own data.
- Cross-role visits redirect to the visitor's own portal; unauthenticated visits redirect to `/login?next=…`. If a
  session token is held client-side after a reload, `/login` resumes the session automatically.
- If a locked-down frame blocks all three transports, the login form offers an “Open the app in its own tab” button, a
  one-click **Copy link** (with a selectable URL for iframes that block both popups and the clipboard), and the link
  itself carries `?__st=` so the new tab lands signed in; the token is stripped from the address bar on load.

### Tenant Portal (`/tenant/*`)
- **Dashboard** — hero balance card with a **Paid Up / Balance Due / Overdue** badge, four summary cards (Total Rent Owed,
  Monthly Rent, Next Due Date, Open Tickets), recent activity feed, latest tickets with owner responses, and quick actions
  (**View & Print Statement**, **Request Repair / Log Complaint**).
- **Statements** — filter by *Last 3 Months, Last 6 Months, Year to Date, Last 12 Months, All Time* or a custom date range.
  The formal statement document shows owner/property header, tenant & unit details, `Date · Reference · Description ·
  Charges · Payments · Running Balance`, totals and a **Final Amount Due** panel. **Print Statement** calls `window.print()`;
  dedicated `@media print` CSS hides the sidebar, top bar, filters and buttons (`.no-print`) and swaps in a print-only
  footer with payment instructions. Choose “Save as PDF” in the print dialog.
- **Repairs & Complaints** — pick *Repair Request* or *Complaint*, category, priority, title, description and an optional
  photo (JPG/PNG/WEBP/GIF ≤ 5 MB, stored in `public/uploads` after MIME + magic-byte validation). Tickets show their
  status and any owner response.

### Owner Portal (`/owner/*`)
- **Executive dashboard** — KPI cards for **Total Rent Arrears**, **Rent Collected (This Month)** (with last-month delta and
  % of rent roll), **Occupancy Rate** and **Open Repairs & Complaints**; the **Action Required — Tenants Owing Rent** table
  (tenant, unit, amount owed, last payment date, **Send Reminder Email** per tenant or “Remind all”); recent ledger activity
  and a portfolio-health panel.
- **Tenants, Units & Billing** (`/owner/tenants`) — three tabs:
  - *Tenants & Leases*: add tenants (with optional instant unit/lease assignment), edit tenants or reset passwords, end
    leases, edit lease terms/rent, view a statement, post a late fee/adjustment, record a payment, delete a tenant account.
  - *Units*: create/edit/delete units, see occupancy, tenant, rent and live balance per unit.
  - *Ledger Actions*: per-tenant **Post rent / Record payment / Fee or adjustment**, plus **Post Rent for All Active
    Leases** (idempotent per lease + month — already-posted periods are skipped).
- **Overdue Rent Email Centre** (`/owner/reminders`) — multi-select list of tenants with `balance > 0` (with select-all),
  individual **Send** and **Send Bulk Reminders to Selected**, an editable subject + message template supporting
  `{{tenant_name}}`, `{{unit_number}}`, `{{amount_owed}}`, `{{date}}` (click-to-insert chips), live per-tenant preview, and
  a **Sent Email History** table with status (`Sent` / `Simulated` / `Failed`) and a message viewer.
- **Maintenance & Complaints Manager** (`/owner/tickets`) — filter by type, status, priority, unit or free-text search;
  select a ticket to read the full description & photo, move it through **Open → In Progress → Resolved**, and write a
  response note the tenant sees immediately.

### Ledger rules
- **Current Rent Owed = Σ `LedgerTransaction.amount`** on the active lease — charges are positive (rent, late fees, debit
  adjustments), payments/credits are negative.
- Rent charges carry a period in their reference (`RENT-YYYY-MM`); the due date is the lease's billing day (1–28) in that
  month, so statements stay chronologically sensible even if rent is posted late.
- Account status: **Paid Up** (balance ≤ 0) · **Overdue** (balance > 0 and at least one unpaid rent charge is past its due
  date) · **Balance Due** (owing, but nothing past due yet). Payments are allocated FIFO to the oldest charges.

---

## Email delivery (SMTP)

Configure SMTP in `.env` (or `.env.local`) to send real reminders:

```env
SMTP_HOST="smtp.example.com"
SMTP_PORT="587"
SMTP_SECURE="false"          # "true" for implicit TLS (port 465)
SMTP_USER="apikey-or-username"
SMTP_PASS="your-smtp-password"
SMTP_FROM="Sunbird Property Management <owner@example.com>"
```

If any of `SMTP_HOST`, `SMTP_USER` or `SMTP_PASS` is missing the app runs in **simulation mode**: reminders are written to
`EmailLog` with status `SIMULATED`, the UI shows a clear toast/banner, and nothing crashes. With SMTP configured, failures
(e.g. bad credentials) are logged with status `FAILED` and surfaced in the toast — never a 500.

---

## Configuration (`.env`)

| Variable                       | Default                              | Purpose                                          |
| ------------------------------ | ------------------------------------ | ------------------------------------------------ |
| `DATABASE_URL`                 | `file:./dev.db`                      | SQLite file (relative to `prisma/`) or Postgres URL |
| `AUTH_SECRET`                  | demo value                           | JWT signing secret — **change for production**   |
| `CURRENCY_SYMBOL` / `NEXT_PUBLIC_CURRENCY_SYMBOL` | `R`              | Currency prefix, e.g. `R 8,500.00`               |
| `NEXT_PUBLIC_APP_TIMEZONE`     | `Africa/Johannesburg`                | Timezone for billing days, “today” and date labels |
| `OWNER_NAME`, `OWNER_CONTACT_NAME`, `OWNER_EMAIL`, `OWNER_PHONE`, `PROPERTY_ADDRESS` | demo values | Shown on statements and reminder emails |
| `SMTP_*`                       | empty                                | Real email delivery (see above)                  |
| `ALLOWED_DEV_ORIGINS`          | empty                                | Extra comma-separated origins allowed by `next dev` |

`.env` holds local, non-secret demo defaults so the project runs out of the box; put real secrets in `.env.local` (ignored
by git) or your host's environment settings. See `.env.example`.

---

## Architecture

```
prisma/
  schema.prisma          User · Unit · Lease · LedgerTransaction · Ticket · EmailLog
  migrations/            SQL migration applied with `prisma migrate deploy`
  seed.ts                Realistic, date-relative demo data
prisma.config.ts         Prisma CLI config (WASM schema engine + libSQL adapter)
src/
  middleware.ts          Route guard (JWT role check)
  app/
    login/               Single sign-in page with demo quick-fill
    tenant/              dashboard · statements · tickets
    owner/               dashboard · tenants · reminders · tickets
    api/                 auth · tenant/* · owner/* (all role-checked)
  components/
    layout/shell.tsx     Sidebar + top bar portal shell (mobile drawer)
    ui/                  primitives, modal/confirm, toast, status badges
  lib/
    ledger.ts            Balance, FIFO allocation, status, statement & template engine
    queries.ts           Server data layer (dashboards, statements, reminders)
    time.ts / format.ts  Timezone-safe dates & currency formatting
    auth.ts / guards.ts  JWT session (cookie or Bearer), server guards
    session-client.ts    Client token store + fetch interceptor for cookie-blocked browsers
    session-header.ts    Bearer header parser (shared by middleware and server auth)
    mailer.ts            Nodemailer + EmailLog (SENT / FAILED / SIMULATED)
    uploads.ts           Image validation (MIME + magic bytes) → public/uploads
    validation.ts        Zod schemas shared by API and forms
tests/ledger.test.ts     Unit tests for the ledger/time engine
tests/session.test.ts    Unit tests for the Bearer header parser
```

### Why the libSQL adapter?
Prisma's native engine binaries are downloaded from `binaries.prisma.sh` at install time, which is blocked in some
sandboxed/offline environments. This project therefore uses Prisma's WASM query compiler (`engineType = "client"`) with
the **`@prisma/adapter-libsql`** driver adapter, which installs purely from npm. `prisma.config.ts` points the CLI at
Prisma's built-in WASM schema engine (`engine: "js"`) so `migrate deploy`, `db push` and `migrate diff` all work offline.
`src/lib/prisma.ts` reads `DATABASE_URL`; if it starts with `postgres://`, it swaps in `@prisma/adapter-pg` automatically.

### Swapping to PostgreSQL / Supabase
1. Change `provider = "sqlite"` to `"postgresql"` in `prisma/schema.prisma`.
2. Set `DATABASE_URL` to your Postgres connection string (e.g. Supabase's connection pooler URL).
3. Regenerate the migration for Postgres: `npx prisma migrate dev --name init_pg` (the CLI uses `DATABASE_URL` from `.env`).
4. Run `npm run db:seed`.

### Deploying (e.g. Vercel)
- Set the env vars from `.env.example` (use a Postgres/Supabase `DATABASE_URL` and a strong `AUTH_SECRET`).
- Build command: `npm run build`; output: Next.js default.
- **Uploads note:** attachment images are written to `public/uploads`, which works on a long-lived Node server but not on
  read-only/serverless filesystems (Vercel). For serverless deploys, swap `saveUploadedImage()` in `src/lib/uploads.ts`
  for object storage (e.g. Supabase Storage) — the route, validation and ticket API stay unchanged.

### Security notes
- Passwords hashed with bcrypt (cost 10).
- Sessions are signed HS256 JWTs (7-day expiry); `/api/auth/me` re-validates against the DB. Over HTTPS (including
  the `*.e2b.app` preview domain inside an embedded frame) the cookie is `Secure; SameSite=None; Partitioned` (CHIPS) so it
  is sent both top-level and cross-site; plain-HTTP localhost uses `SameSite=Lax`.
- **Cookie-blocked fallback:** if the browser refuses to store the cookie (common inside cross-site preview iframes),
  the login response's `token` is kept by the client (`src/lib/session-client.ts`, localStorage with in-memory fallback)
  and carried via whichever transport works: request headers (`Authorization: Bearer` / `x-session-token`) or, when a
  proxy strips headers too, the `?__st=` query parameter. Middleware also forwards the token to server components and
  route handlers via `x-sunbird-session`, and every candidate is tried so a stale cookie never shadows a valid token.
  Logout clears the cookie and the stored token. After login the form confirms `/api/auth/me` resolves the expected
  user; only if every transport fails does it show the “open in its own tab” panel (popup button + copyable link that
  carries the token).
- Every owner/tenant API route enforces the role server-side; query params are validated with Zod; uploads are restricted
  by declared type, extension whitelist and magic-byte sniffing.
