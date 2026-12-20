const db = require('../lib/prisma');

/**
 * Google Sheets synchronization service.
 *
 * Uses a service-account JSON key (GOOGLE_SERVICE_ACCOUNT_JSON env var) OR
 * an Apps Script web-app endpoint (GOOGLE_APPS_SCRIPT_URL) as fallback.
 * If neither is configured, sync attempts are logged as FAILED with a clear
 * message and PostgreSQL remains the source of truth.
 */

let sheetsClient = null;
let authReady = false;

async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;
  const keyJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  if (!keyJson || !spreadsheetId) return null;

  try {
    const { google } = require('googleapis');
    const key = JSON.parse(keyJson);
    const auth = new google.auth.GoogleAuth({
      credentials: key,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    sheetsClient = google.sheets({ version: 'v4', auth });
    authReady = true;
    return { client: sheetsClient, spreadsheetId };
  } catch (e) {
    console.error('[sheets] failed to init Google auth:', e.message);
    return null;
  }
}

function getGoogleAuthStatus() {
  return {
    configured: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.GOOGLE_SHEET_ID),
    appsScriptFallback: Boolean(process.env.GOOGLE_APPS_SCRIPT_URL),
    sheetId: process.env.GOOGLE_SHEET_ID ? '(set)' : '(not set)',
  };
}

const { deltaTemp, alertStatus } = require('../lib/utils');

const MASTER_SHEET = 'Master';
const HEADERS = [
  'S.No.', 'Inspection ID', 'Reading ID', 'Inspection Date', 'Rake Number', 'Team',
  'Point ID', 'Max Temp (°C)', 'Ambient Temp (°C)', 'Delta T (°C)', 'Alert Status',
  'Technician Name', 'Entry Time', 'Submission Time',
  'Submission Status', 'Supervisor Name', 'Approval Status', 'Approval Time', 'Supervisor Remarks', 'Entry Remark',
];

async function ensureSheet(dbClient) {
  const ctx = await getSheetsClient();
  if (!ctx) return null;
  try {
    const lastCol = String.fromCharCode(64 + HEADERS.length);
    await ctx.client.spreadsheets.values.update({
      spreadsheetId: ctx.spreadsheetId,
      range: `${MASTER_SHEET}!A1:${lastCol}1`,
      valueInputOption: 'RAW',
      requestBody: { values: [HEADERS] },
    });
    return ctx;
  } catch (e) {
    console.error('[sheets] ensureSheet failed:', e.message);
    return null;
  }
}

function readingToRow(index, r) {
  return [
    index,
    r.session.sessionCode,
    r.readingCode,
    r.session.inspectionDate.toISOString().slice(0, 10),
    r.session.rake.rakeNumber,
    r.session.team.name,
    r.point.pointCode,
    r.temperature,
    r.ambientTemperature ?? '',
    deltaTemp(r) ?? '',
    alertStatus(r) ?? '',
    r.technician.name,
    r.entryTimestamp.toISOString(),
    r.session.submittedAt ? r.session.submittedAt.toISOString() : '',
    r.session.status,
    r.approvedBy ? r.approvedBy.name : '',
    r.status,
    r.approvedAt ? r.approvedAt.toISOString() : '',
    r.supervisorRemark || '',
    r.entryRemark || '',
  ];
}

function sheetsApiConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.GOOGLE_SHEET_ID);
}

async function syncViaAppsScript(reading) {
  const url = process.env.GOOGLE_APPS_SCRIPT_URL;
  if (!url) return { ok: false, reason: 'no-webhook' };
  // Send without the S.No. (col A) — the script assigns row numbers itself.
  const row = readingToRow(0, reading).slice(1);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ readingCode: reading.readingCode, headers: HEADERS.slice(1), row, secret: process.env.REPORT_EMAIL_SECRET || '' }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Apps Script webhook HTTP ${res.status}: ${text.slice(0, 200)}`);
  let parsed = {};
  try { parsed = JSON.parse(text); } catch { /* google returns text */ }
  // Apps Script may wrap JSON in <pre>...</pre>
  const m = text.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (m) { try { parsed = JSON.parse(m[1]); } catch { /* ignore */ } }
  if (parsed && parsed.ok === false) throw new Error(parsed.error || 'Apps Script reported failure');
  return { ok: true };
}

async function syncReading(readingId) {
  const reading = await db.temperatureReading.findUnique({
    where: { id: readingId },
    include: {
      session: { include: { rake: true, team: true } },
      point: true,
      technician: true,
      approvedBy: true,
    },
  });
  if (!reading) return { ok: false, reason: 'reading-not-found' };

  const useAppsScript = !sheetsApiConfigured() && Boolean(process.env.GOOGLE_APPS_SCRIPT_URL);
  const ctx = useAppsScript ? null : await ensureSheet(db);
  if (!ctx && !useAppsScript) {
    await db.googleSheetSyncLog.create({
      data: { readingId, status: 'FAILED', message: 'Google Sheets not configured (missing credentials or sheet ID).' },
    });
    return { ok: false, reason: 'not-configured' };
  }

  try {
    if (useAppsScript) {
      await syncViaAppsScript(reading);
    } else {
      // Find existing row by Reading ID to prevent duplicates
      const res = await ctx.client.spreadsheets.values.get({
        spreadsheetId: ctx.spreadsheetId,
        range: `${MASTER_SHEET}!B:C`,
      });
      const rows = res.data.values || [];
      let rowIndex = -1;
      for (let i = 1; i < rows.length; i++) {
        if (rows[i] && rows[i][1] === reading.readingCode) { rowIndex = i + 1; break; }
      }
      const row = readingToRow(rowIndex > 0 ? rows[rowIndex - 1][0] : rows.length, reading);
      const range = rowIndex > 0 ? `${MASTER_SHEET}!A${rowIndex}:P${rowIndex}` : `${MASTER_SHEET}!A${rows.length + 1}:P${rows.length + 1}`;
      await ctx.client.spreadsheets.values.update({
        spreadsheetId: ctx.spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: { values: [row] },
      });
    }
    await db.googleSheetSyncLog.create({
      data: { readingId, sessionId: reading.sessionId, status: 'SYNCED', syncedAt: new Date(), message: useAppsScript ? 'Synced via Apps Script webhook.' : 'Synced to Master sheet.' },
    });
    return { ok: true };
  } catch (e) {
    const attempts = await db.googleSheetSyncLog.count({ where: { readingId, status: 'FAILED' } }) + 1;
    await db.googleSheetSyncLog.create({
      data: { readingId, sessionId: reading.sessionId, status: 'FAILED', attempts, message: e.message },
    });
    return { ok: false, reason: e.message };
  }
}

async function syncSession(sessionId) {
  const readings = await db.temperatureReading.findMany({
    where: { sessionId },
    select: { id: true },
  });
  const results = [];
  for (const r of readings) results.push(await syncReading(r.id));
  return results;
}

const queue = new Set();
let workerRunning = false;

function queueSyncForSession(sessionId) {
  queue.add(sessionId);
  setImmediate(processQueue);
}

async function processQueue() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    for (const sessionId of queue) {
      queue.delete(sessionId);
      try { await syncSession(sessionId); } catch (e) { console.error('[sheets] sync error', e.message); }
    }
  } finally {
    workerRunning = false;
  }
}

async function syncAllPending() {
  const failed = await db.googleSheetSyncLog.findMany({
    where: { status: 'FAILED' },
    select: { readingId: true },
    distinct: ['readingId'],
  });
  let ok = 0, failedCount = 0;
  for (const f of failed) {
    if (!f.readingId) continue;
    const r = await syncReading(f.readingId);
    if (r.ok) ok++; else failedCount++;
  }
  return { retried: failed.length, synced: ok, stillFailed: failedCount };
}

function startSyncWorker() {
  // Retry failed syncs every 15 minutes
  setInterval(async () => {
    try { await syncAllPending(); } catch (e) { console.error('[sheets] worker error', e.message); }
  }, 15 * 60 * 1000);
}

module.exports = { queueSyncForSession, syncSession, syncReading, syncAllPending, startSyncWorker, getGoogleAuthStatus };
