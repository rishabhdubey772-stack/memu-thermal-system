const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { cached, invalidate } = require('../lib/cache');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const rakes = await cached('rakes', 60000, () => db.rake.findMany({ orderBy: { rakeNumber: 'asc' } }));
  res.json(rakes);
}));

// Rake management is ADMIN-only; all roles can still GET the list
router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { rakeNumber, description, remarks } = req.body || {};
  if (!rakeNumber) throw new HttpError(400, 'rakeNumber is required.');
  const exists = await db.rake.findUnique({ where: { rakeNumber: String(rakeNumber).trim() } });
  if (exists) throw new HttpError(409, 'Rake number already exists.');
  const rake = await db.rake.create({
    data: { rakeNumber: String(rakeNumber).trim(), description, remarks: remarks ? String(remarks) : null },
  });
  await writeAudit(req.user.id, 'RAKE_CREATED', 'Rake', rake.id, { rakeNumber: rake.rakeNumber }, req);
  invalidate('rakes');
  res.status(201).json(rake);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { rakeNumber, description, remarks, isActive } = req.body || {};
  const rake = await db.rake.update({
    where: { id: req.params.id },
    data: {
      ...(rakeNumber ? { rakeNumber: String(rakeNumber).trim() } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(remarks !== undefined ? { remarks: remarks ? String(remarks) : null } : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
    },
  });
  await writeAudit(req.user.id, 'RAKE_UPDATED', 'Rake', rake.id, req.body, req);
  invalidate('rakes');
  res.json(rake);
}));

// Hard delete — only allowed when the rake has no inspection sessions
router.delete('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const rake = await db.rake.findUnique({ where: { id: req.params.id }, include: { _count: { select: { sessions: true } } } });
  if (!rake) throw new HttpError(404, 'Rake not found.');
  if (rake._count.sessions > 0) {
    throw new HttpError(409, `Cannot delete rake ${rake.rakeNumber}: it has ${rake._count.sessions} inspection session(s). Deactivate it instead.`);
  }
  await db.rake.delete({ where: { id: rake.id } });
  await writeAudit(req.user.id, 'RAKE_DELETED', 'Rake', rake.id, { rakeNumber: rake.rakeNumber }, req);
  invalidate('rakes');
  res.json({ message: 'Rake deleted.' });
}));

module.exports = router;
