const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { cached, invalidate } = require('../lib/cache');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  // Technicians see points for their joined team (or unassigned/global points);
  // ?teamId= lets them use the team chosen in the login popup
  const teamId = req.user.role === 'TECHNICIAN' ? (req.query.teamId || req.user.teamId) : null;
  const cacheKey = `points:${req.user.id}:${teamId || 'all'}`;
  const points = await cached(cacheKey, 60000, () => {
    const where = req.user.role === 'TECHNICIAN'
      ? { isActive: true, OR: [{ teamId: teamId || null }, { teamId: null }] }
      : { isActive: true };
    return db.inspectionPoint.findMany({
      where,
      include: { team: true },
      orderBy: { pointCode: 'asc' },
    });
  });
  res.json(points);
}));

router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { pointCode, description, teamId } = req.body || {};
  if (!pointCode) throw new HttpError(400, 'pointCode is required.');
  const exists = await db.inspectionPoint.findUnique({ where: { pointCode: String(pointCode).trim().toUpperCase() } });
  if (exists) throw new HttpError(409, 'Point code already exists.');
  const point = await db.inspectionPoint.create({
    data: { pointCode: String(pointCode).trim().toUpperCase(), description, teamId: teamId || null },
    include: { team: true },
  });
  await writeAudit(req.user.id, 'POINT_CREATED', 'InspectionPoint', point.id, { pointCode: point.pointCode }, req);
  invalidate('points:');
  res.status(201).json(point);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { pointCode, description, teamId, isActive } = req.body || {};
  const point = await db.inspectionPoint.update({
    where: { id: req.params.id },
    data: {
      ...(pointCode ? { pointCode: String(pointCode).trim().toUpperCase() } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(teamId !== undefined ? { teamId: teamId || null } : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
    },
    include: { team: true },
  });
  await writeAudit(req.user.id, 'POINT_UPDATED', 'InspectionPoint', point.id, req.body, req);
  invalidate('points:');
  res.json(point);
}));

// Hard delete — only allowed when the point has no readings
router.delete('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const point = await db.inspectionPoint.findUnique({ where: { id: req.params.id }, include: { _count: { select: { readings: true } } } });
  if (!point) throw new HttpError(404, 'Point not found.');
  if (point._count.readings > 0) {
    throw new HttpError(409, `Cannot delete point ${point.pointCode}: it has ${point._count.readings} reading(s). Deactivate it instead.`);
  }
  await db.inspectionPoint.delete({ where: { id: point.id } });
  await writeAudit(req.user.id, 'POINT_DELETED', 'InspectionPoint', point.id, { pointCode: point.pointCode }, req);
  invalidate('points:');
  res.json({ message: 'Point deleted.' });
}));

module.exports = router;
