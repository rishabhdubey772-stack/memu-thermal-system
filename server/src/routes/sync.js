const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { queueSyncForSession, syncAllPending, getGoogleAuthStatus } = require('../services/sheetsSync');

const router = express.Router();
router.use(authenticate);

router.get('/status', requireRole('ADMIN', 'SUPERVISOR'), asyncHandler(async (req, res) => {
  const [pending, synced, failed, recent] = await Promise.all([
    db.googleSheetSyncLog.count({ where: { status: 'PENDING' } }),
    db.googleSheetSyncLog.count({ where: { status: 'SYNCED' } }),
    db.googleSheetSyncLog.count({ where: { status: 'FAILED' } }),
    db.googleSheetSyncLog.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  const sheetId = process.env.GOOGLE_SHEET_ID || null;
  res.json({
    pending, synced, failed, recent,
    googleAuth: getGoogleAuthStatus(),
    sheetUrl: sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : null,
  });
}));

router.post('/session/:sessionId', requireRole('ADMIN', 'SUPERVISOR'), asyncHandler(async (req, res) => {
  const session = await db.inspectionSession.findUnique({ where: { id: req.params.sessionId } });
  if (!session) throw new HttpError(404, 'Session not found.');
  queueSyncForSession(session.id);
  res.json({ message: 'Sync queued.' });
}));

router.post('/retry-failed', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const result = await syncAllPending();
  await writeAudit(req.user.id, 'SHEETS_SYNC_MANUAL', 'GoogleSheetSyncLog', null, result, req);
  res.json(result);
}));

module.exports = router;
