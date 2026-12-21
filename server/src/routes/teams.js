const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { cached, invalidate } = require('../lib/cache');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const teams = await cached('teams', 60000, () => db.team.findMany({
    include: { _count: { select: { users: true, sessions: true } } },
    orderBy: { name: 'asc' },
  }));
  res.json(teams);
}));

router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { name, code } = req.body || {};
  if (!name || !code) throw new HttpError(400, 'name and code are required.');
  const team = await db.team.create({ data: { name: name.toUpperCase(), code: code.toUpperCase() } });
  await writeAudit(req.user.id, 'TEAM_CREATED', 'Team', team.id, { name: team.name }, req);
  invalidate('teams');
  res.status(201).json(team);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { name, code } = req.body || {};
  const team = await db.team.update({
    where: { id: req.params.id },
    data: {
      ...(name ? { name: name.toUpperCase() } : {}),
      ...(code ? { code: code.toUpperCase() } : {}),
    },
  });
  await writeAudit(req.user.id, 'TEAM_UPDATED', 'Team', team.id, req.body, req);
  invalidate('teams');
  res.json(team);
}));

module.exports = router;
