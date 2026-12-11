const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');

const router = express.Router();
router.use(authenticate);

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get('/', requireRole('ADMIN', 'SUPERVISOR'), asyncHandler(async (req, res) => {
  const recipients = await db.reportRecipient.findMany({ orderBy: { createdAt: 'asc' } });
  res.json(recipients);
}));

router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { email, name } = req.body || {};
  if (!email || !emailRe.test(email)) throw new HttpError(400, 'A valid email is required.');
  const exists = await db.reportRecipient.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (exists) throw new HttpError(409, 'Recipient already exists.');
  const r = await db.reportRecipient.create({ data: { email: email.trim().toLowerCase(), name } });
  await writeAudit(req.user.id, 'RECIPIENT_ADDED', 'ReportRecipient', r.id, { email: r.email }, req);
  res.status(201).json(r);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { email, name, active } = req.body || {};
  const r = await db.reportRecipient.update({
    where: { id: req.params.id },
    data: {
      ...(email ? { email: email.trim().toLowerCase() } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(active !== undefined ? { active: Boolean(active) } : {}),
    },
  });
  await writeAudit(req.user.id, 'RECIPIENT_UPDATED', 'ReportRecipient', r.id, req.body, req);
  res.json(r);
}));

router.delete('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  await db.reportRecipient.delete({ where: { id: req.params.id } });
  await writeAudit(req.user.id, 'RECIPIENT_DELETED', 'ReportRecipient', req.params.id, {}, req);
  res.json({ message: 'Recipient removed.' });
}));

module.exports = router;
