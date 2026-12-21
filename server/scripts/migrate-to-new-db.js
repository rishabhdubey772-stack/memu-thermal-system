/**
 * Copies all data from the OLD database to the NEW database.
 *
 * Usage:
 *   OLD_DATABASE_URL="postgresql://...old..." \
 *   NEW_DATABASE_URL="postgresql://...new..." \
 *   node scripts/migrate-to-new-db.js
 *
 * The NEW database must already have the schema (run `prisma migrate deploy`
 * or `prisma db push` against it first). Ids are preserved, so foreign keys
 * stay intact. Safe to re-run: existing rows are skipped via upsert on id.
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

const OLD_URL = process.env.OLD_DATABASE_URL || process.env.DATABASE_URL;
const NEW_URL = process.env.NEW_DATABASE_URL;
if (!OLD_URL || !NEW_URL) {
  console.error('Set OLD_DATABASE_URL and NEW_DATABASE_URL');
  process.exit(1);
}
if (OLD_URL === NEW_URL) {
  console.error('OLD and NEW database URLs are identical — refusing to run.');
  process.exit(1);
}

const oldDb = new PrismaClient({ datasources: { db: { url: OLD_URL } } });
const newDb = new PrismaClient({ datasources: { db: { url: NEW_URL } } });

// Dependency order — parents before children.
const TABLES = [
  ['team', 'Team'],
  ['user', 'User'],
  ['rake', 'Rake'],
  ['inspectionPoint', 'InspectionPoint'],
  ['inspectionSession', 'InspectionSession'],
  ['temperatureReading', 'TemperatureReading'],
  ['readingRevision', 'ReadingRevision'],
  ['correctionRequest', 'CorrectionRequest'],
  ['supervisorApproval', 'SupervisorApproval'],
  ['submissionHistory', 'SubmissionHistory'],
  ['auditLog', 'AuditLog'],
  ['notification', 'Notification'],
  ['googleSheetSyncLog', 'GoogleSheetSyncLog'],
  ['weeklyReport', 'WeeklyReport'],
  ['emailDeliveryLog', 'EmailDeliveryLog'],
  ['reportRecipient', 'ReportRecipient'],
  ['systemSettings', 'SystemSettings'],
];

async function copyModel(model, label) {
  const rows = await oldDb[model].findMany();
  if (!rows.length) { console.log(`${label}: 0 rows — skipped`); return 0; }
  let copied = 0;
  for (const row of rows) {
    const data = { ...row };
    // Strip Prisma-internal undefineds; ids preserved so FKs line up.
    try {
      await newDb[model].upsert({ where: { id: data.id }, create: data, update: {} });
      copied++;
    } catch (e) {
      console.error(`${label}: failed on id ${data.id}: ${e.message}`);
    }
  }
  console.log(`${label}: ${copied}/${rows.length} rows copied`);
  return copied;
}

(async () => {
  console.log('Source :', OLD_URL.replace(/:[^:@/]+@/, ':****@'));
  console.log('Target :', NEW_URL.replace(/:[^:@/]+@/, ':****@'));
  const total = {};
  for (const [model, label] of TABLES) {
    total[label] = await copyModel(model, label);
  }
  console.log('\nDone. Row counts:', total);
  await oldDb.$disconnect();
  await newDb.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
