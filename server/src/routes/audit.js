const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../lib/utils');

const router = express.Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/', asyncHandler(async (req, res) => {
  const { entity, entityId, actorId, from, to, page = 1, limit = 50 } = req.query;
  const where = {};
  if (entity) where.entity = entity;
  if (entityId) where.entityId = entityId;
  if (actorId) where.actorId = actorId;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }
  const take = Math.min(Number(limit) || 50, 200);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const [total, logs] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      include: { actor: { select: { name: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take, skip,
    }),
  ]);
  res.json({ total, page: Number(page) || 1, limit: take, logs });
}));

module.exports = router;
