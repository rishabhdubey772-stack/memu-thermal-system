const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const reports = await db.weeklyReport.findMany({
    include: { emailLogs: true, generatedBy: { select: { name: true } } },
    orderBy: { generatedAt: 'desc' },
    take: 100,
  });
  res.json(reports);
}));

// Generate report (weekly default; custom range supported)
router.post('/generate', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const { periodStart, periodEnd, type = 'CUSTOM' } = req.body || {};
  let start, end;
  if (periodStart && periodEnd) {
    start = new Date(periodStart);
    end = new Date(periodEnd);
    end.setHours(23, 59, 59, 999);
  } else {
    // Default: previous Monday–Sunday in Asia/Kolkata
    const { getISTDateRange } = require('../services/scheduler');
    const range = getISTDateRange();
    start = range.periodStart;
    end = range.periodEnd;
  }
  if (isNaN(start) || isNaN(end) || start > end) throw new HttpError(400, 'Invalid reporting period.');

  const { generateReport } = require('../services/reportService');
  const report = await generateReport({
    periodStart: start,
    periodEnd: end,
    reportType: type,
    generatedById: req.user.id,
    sendEmail: req.body.sendEmail !== false,
  });
  await writeAudit(req.user.id, 'REPORT_GENERATED', 'WeeklyReport', report.id, { periodStart: start, periodEnd: end }, req);
  res.status(201).json(report);
}));

// Download report file (protected)
router.get('/:id/download/:kind', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const report = await db.weeklyReport.findUnique({ where: { id: req.params.id } });
  if (!report) throw new HttpError(404, 'Report not found.');
  // Prefer DB-stored bytes (survives redeploys); fall back to disk for old reports
  const data = req.params.kind === 'pdf' ? report.pdfData : req.params.kind === 'excel' ? report.excelData : null;
  if (data && data.length) {
    const mime = req.params.kind === 'pdf'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const ext = req.params.kind === 'pdf' ? 'pdf' : 'xlsx';
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportCode}.${ext}"`);
    return res.send(Buffer.from(data));
  }
  const filePath = req.params.kind === 'pdf' ? report.pdfPath : req.params.kind === 'excel' ? report.excelPath : null;
  if (!filePath) throw new HttpError(404, 'File not available for this report.');
  const fs = require('fs');
  const path = require('path');
  const abs = path.resolve(__dirname, '..', '..', filePath);
  const reportsDir = path.resolve(__dirname, '..', '..', 'reports');
  if (!abs.startsWith(reportsDir) || !fs.existsSync(abs)) throw new HttpError(404, 'File not found.');
  res.download(abs, path.basename(abs));
}));

// Resend report email (authorized supervisors/admins)
router.post('/:id/resend', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const report = await db.weeklyReport.findUnique({ where: { id: req.params.id } });
  if (!report) throw new HttpError(404, 'Report not found.');
  const { sendReportEmail } = require('../services/mailer');
  const result = await sendReportEmail(report.id);
  await writeAudit(req.user.id, 'REPORT_RESENT', 'WeeklyReport', report.id, result, req);
  res.json(result);
}));

module.exports = router;
