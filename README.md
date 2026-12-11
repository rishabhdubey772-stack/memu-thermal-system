# MEMU Thermal Scanning Management System

Production-oriented full-stack industrial inspection platform:

- **Frontend** (`client/`): React 18 + Vite + Tailwind CSS + Recharts — mobile-first, role-based UI for Technicians, Supervisors and Admins.
- **Backend** (`server/`): Node.js + Express REST API + Prisma ORM.
- **Database**: PostgreSQL (primary source of truth).
- **Integrations**: Google Sheets sync (service account), Gmail delivery (OAuth2 or SMTP), automated Monday 09:00 IST weekly reports with PDF + Excel attachments, node-cron scheduler, full audit trail.

## Repository layout

```
├── client/                  React frontend (Vite)
│   └── src/pages/           technician | supervisor | admin
├── server/                  Express backend
│   ├── prisma/schema.prisma Full relational schema (19 models)
│   ├── prisma/migrations/   Initial migration (0001_init)
│   ├── prisma/seed.js       Seed: teams, users, rakes, points
│   └── src/
│       ├── routes/          REST endpoints (auth, users, teams, rakes, points,
│       │                    inspections, dashboard, reports, recipients,
│       │                    notifications, audit, settings, sync)
│       └── services/        sheetsSync, mailer, reportService (PDF/Excel),
│                            scheduler (node-cron), notify
└── reports/                 Generated PDF/XLSX output (git-ignored)
```

## Quick start (Windows 11)

### 1. Prerequisites

Install (all free):

- **Node.js 20+ (LTS)** — https://nodejs.org (includes npm)
- **PostgreSQL 16** — https://www.postgresql.org/download/windows/
  - During install, set the `postgres` superuser password and keep port `5432`.
- **Git** — https://git-scm.com
- **Visual Studio Code** — https://code.visualstudio.com (optional editor)

### 2. Create the database

Open *pgAdmin* or *SQL Shell` and run:

```sql
CREATE DATABASE memu_thermal;
```

### 3. Backend setup

```powershell
cd server
npm install
copy .env.example .env
```

Edit `server/.env`:

```env
DATABASE_URL="postgresql://postgres:YOUR_DB_PASSWORD@localhost:5432/memu_thermal?schema=public"
JWT_SECRET=generate-a-long-random-string
```

Generate a JWT secret (PowerShell):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Apply the schema and seed demo data:

```powershell
npx prisma migrate deploy     # applies prisma/migrations/0001_init
npm run seed                  # creates teams, users, rakes, points
npm run dev                   # starts API on http://localhost:5000
```

Default dev logins (change via env before seeding in production):

| Role       | Email                     | Password         |
|------------|---------------------------|------------------|
| Admin      | admin@memu.local          | Admin@123        |
| Supervisor | supervisor@memu.local     | Supervisor@123   |
| Technician | ravi.ug@memu.local        | Tech@123         |

(also `suresh.ug@`, `amit.eg@`, `vikram.eg@`, `deepak.dmc@`, `manoj.dmc@memu.local`)

### 4. Frontend setup

```powershell
cd client
npm install
npm run dev                   # http://localhost:5173 (proxies /api → :5000)
```

For production build: `npm run build` → serve `client/dist` statically.

## Google Sheets integration

Target spreadsheet: **MEMU THERMAL SCANNING MASTER DATABASE**, sheet `Master` with the 16 specified columns.

1. Create a Google Cloud project → enable **Google Sheets API**.
2. Create a **Service Account**, download its JSON key, share the spreadsheet with the service-account email as *Editor*.
3. Put the JSON (single line) in `server/.env`:

```env
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
GOOGLE_SHEET_ID=the-spreadsheet-id-from-the-url
```

Sync runs automatically on submit/review/final-approve, retries failures every 15 min, and can be triggered manually from **Admin → Sheet Sync**. If unconfigured, syncs are logged as FAILED and PostgreSQL continues unaffected.

## Gmail delivery

Pick **one** method in `server/.env`:

**A. Gmail API OAuth2** (recommended): create OAuth2 credentials in Google Cloud, authorize once to obtain a refresh token, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_SENDER`.

**B. SMTP** (simplest): for Gmail use an [App Password](https://myaccount.google.com/apppasswords):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=supervisor@gmail.com
SMTP_PASS=xxxx-xxxx-xxxx-xxxx
SMTP_FROM=MEMU Thermal System <supervisor@gmail.com>
```

Add recipients under **Admin → Report Recipients**. Delivery is logged in `EmailDeliveryLog` with retries; reports are never marked SENT until the provider accepts.

## Weekly automated report

- `node-cron` job runs **every Monday 09:00 Asia/Kolkata**, covering the previous Mon–Sun.
- Generates `Weekly_Report.pdf` (summary, team tables, 5 native vector charts, pending/correction lists, observations) and `Weekly_Data.xlsx` (7 formatted sheets with filters).
- Emails both attachments to all active recipients; dedupes per period.
- Disable with `REPORT_SCHEDULE_ENABLED=false`; trigger manually via **Supervisor → Weekly Reports → Send Weekly Report Now** or custom date range.
- Zero-inspection weeks still produce and send a report with zeros and a no-data notice.

## Workflow implemented

Technician creates draft → submits → Supervisor approves / rejects / requests correction (per-reading, with remarks) → technician edits & resubmits → supervisor final-approves → readings lock. Only Admin can reopen, with a mandatory reason; everything is written to `AuditLog`, `SubmissionHistory`, `ReadingRevision`, `CorrectionRequest` and `SupervisorApproval`.

## Production deployment

- **Backend**: any Node host (Railway, Render, VPS, or a Windows service via `nssm`). Must run 24/7 for the scheduler. Set `NODE_ENV=production`, strong `JWT_SECRET`, real `DATABASE_URL`, and Postgres backups (`pg_dump` cron / WAL archiving).
- **Frontend**: `npm run build`, host `dist/` on any static host or serve via the Express app; set `CLIENT_URL` to the deployed origin.
- **Database backups**: schedule `pg_dump memu_thermal > backup_%DATE%.sql` daily; test restores.
- Never commit `.env` or service-account JSON.

## Testing checklist

1. `npm run seed`, log in as technician → create inspection with multiple points → save draft → edit → submit.
2. Log in as supervisor → review → request correction on one reading → technician sees notification, edits, resubmits → approve → final approve → verify locked.
3. Admin → reopen with reason → verify audit entries.
4. Configure Sheets + SMTP → submit inspection → check Master sheet row; run "Send Weekly Report Now" → check inbox for PDF/XLSX.
5. `REPORT_SCHEDULE_ENABLED` job fires Mondays 09:00 IST even with browsers closed.
