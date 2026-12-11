const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const rakes = await db.rake.findMany({ orderBy: { rakeNumber: 'asc' } });
  res.json(rakes);
}));

router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { rakeNumber, description } = req.body || {};
  if (!rakeNumber) throw new HttpError(400, 'rakeNumber is required.');
  const exists = await db.rake.findUnique({ where: { rakeNumber: String(rakeNumber).trim() } });
  if (exists) throw new HttpError(409, 'Rake number already exists.');
  const rake = await db.rake.create({ data: { rakeNumber: String(rakeNumber).trim(), description } });
  await writeAudit(req.user.id, 'RAKE_CREATED', 'Rake', rake.id, { rakeNumber: rake.rakeNumber }, req);
  res.status(201).json(rake);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { rakeNumber, description, isActive } = req.body || {};
  const rake = await db.rake.update({
    where: { id: req.params.id },
    data: {
      ...(rakeNumber ? { rakeNumber: String(rakeNumber).trim() } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
    },
  });
  await writeAudit(req.user.id, 'RAKE_UPDATED', 'Rake', rake.id, req.body, req);
  res.json(rake);
}));

module.exports = router;
