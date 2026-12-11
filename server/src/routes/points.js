const express = require('express');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  // Technicians only see points for their team (or unassigned/global points)
  const where = req.user.role === 'TECHNICIAN'
    ? { isActive: true, OR: [{ teamId: req.user.teamId }, { teamId: null }] }
    : { isActive: true };
  const points = await db.inspectionPoint.findMany({
    where,
    include: { team: true },
    orderBy: { pointCode: 'asc' },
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
  res.json(point);
}));

module.exports = router;
