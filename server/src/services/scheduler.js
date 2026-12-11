const cron = require('node-cron');
const db = require('../lib/prisma');

/**
 * Weekly report scheduler.
 * Runs every Monday at 09:00 Asia/Kolkata and emails the report for the
 * previous Monday–Sunday period. A SystemSettings marker prevents duplicate
 * sends for the same period. Works independently of any open browser.
 */

function getISTDateRange() {
  // Compute previous Monday 00:00 to Sunday 23:59 in Asia/Kolkata.
  // Use Intl to get "now" in IST, then build UTC instants for those IST wall times.
  const istNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = istNow.getDay(); // 0=Sun
  const daysSinceMonday = (day + 6) % 7;
  const thisMonday = new Date(istNow);
  thisMonday.setDate(istNow.getDate() - daysSinceMonday);
  thisMonday.setHours(0, 0, 0, 0);
  const periodStart = new Date(thisMonday);
  periodStart.setDate(thisMonday.getDate() - 7); // previous Monday
  const periodEnd = new Date(thisMonday);
  periodEnd.setDate(thisMonday.getDate() - 1);   // previous Sunday
  periodEnd.setHours(23, 59, 59, 999);

  // Convert IST wall-clock fields to absolute UTC instants.
  const istToUtc = (d) => {
    const istStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    // Find UTC instant whose IST wall time equals istStr: UTC = IST - 5:30
    return new Date(istStr + '+05:30');
  };
  return { periodStart: istToUtc(periodStart), periodEnd: istToUtc(periodEnd) };
}

async function runWeeklyReport({ sendEmail = true } = {}) {
  const { periodStart, periodEnd } = getISTDateRange();
  const periodKey = `${periodStart.toISOString().slice(0, 10)}_${periodEnd.toISOString().slice(0, 10)}`;

  // Deduplication: one report per period
  const existing = await db.weeklyReport.findFirst({
    where: { reportType: 'WEEKLY', periodStart, periodEnd },
  });
  if (existing) {
    console.log(`[scheduler] Weekly report for ${periodKey} already exists (${existing.reportCode}).`);
    return existing;
  }

  const { generateReport } = require('./reportService');
  console.log(`[scheduler] Generating weekly report for ${periodKey}...`);
  const report = await generateReport({
    periodStart,
    periodEnd,
    reportType: 'WEEKLY',
    sendEmail,
  });
  console.log(`[scheduler] Weekly report ${report.reportCode} generated (status=${report.status}).`);
  return report;
}

function startScheduler() {
  // Every Monday 09:00 Asia/Kolkata (node-cron supports IANA timezones)
  const enabled = process.env.REPORT_SCHEDULE_ENABLED !== 'false';
  if (!enabled) {
    console.log('[scheduler] Weekly report scheduler disabled via REPORT_SCHEDULE_ENABLED=false');
    return;
  }
  cron.schedule('0 9 * * 1', async () => {
    try { await runWeeklyReport(); }
    catch (e) { console.error('[scheduler] weekly report failed:', e); }
  }, { timezone: 'Asia/Kolkata' });
  console.log('[scheduler] Weekly report scheduled: Monday 09:00 Asia/Kolkata');
}

module.exports = { startScheduler, runWeeklyReport, getISTDateRange };
