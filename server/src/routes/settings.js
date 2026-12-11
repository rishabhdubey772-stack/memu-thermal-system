const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');

const router = express.Router();
router.use(authenticate);

const ALLOWED_KEYS = ['reportScheduleEnabled', 'reportDay', 'reportTime', 'timezone', 'companyName', 'smtpFromName'];

router.get('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const settings = await db.systemSettings.findMany();
  const map = {};
  settings.forEach(s => { map[s.key] = s.value; });
  res.json(map);
}));

router.put('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const updates = req.body || {};
  for (const [key, value] of Object.entries(updates)) {
    if (!ALLOWED_KEYS.includes(key)) continue;
    await db.systemSettings.upsert({
      where: { key },
      update: { value: String(value) },
      create: { key, value: String(value) },
    });
  }
  await writeAudit(req.user.id, 'SETTINGS_UPDATED', 'SystemSettings', null, updates, req);
  res.json({ message: 'Settings updated.' });
}));

module.exports = router;
