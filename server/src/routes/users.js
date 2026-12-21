const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { cached, invalidate } = require('../lib/cache');

const router = express.Router();
router.use(authenticate);

const VALID_ROLES = ['ADMIN', 'SUPERVISOR', 'TECHNICIAN'];

router.get('/', requireRole('ADMIN', 'SUPERVISOR'), asyncHandler(async (req, res) => {
  const users = await cached('users', 60000, () => db.user.findMany({
    include: { team: true },
    orderBy: { createdAt: 'desc' },
  }));
  res.json(users.map(({ passwordHash, ...u }) => u));
}));

router.post('/', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { name, email, password, role, teamId } = req.body || {};
  if (!name || !email || !password || !role) throw new HttpError(400, 'name, email, password and role are required.');
  if (!VALID_ROLES.includes(role)) throw new HttpError(400, 'Invalid role.');
  // Team is optional here — technicians pick their team via the login popup

  const exists = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (exists) throw new HttpError(409, 'A user with this email already exists.');

  const passwordHash = await bcrypt.hash(String(password), 12);
  const user = await db.user.create({
    data: { name, email: email.trim().toLowerCase(), passwordHash, role, teamId: role === 'TECHNICIAN' ? teamId : null },
    include: { team: true },
  });
  await writeAudit(req.user.id, 'USER_CREATED', 'User', user.id, { email: user.email, role }, req);
  invalidate('users');
  const { passwordHash: _, ...safe } = user;
  res.status(201).json(safe);
}));

router.put('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { name, email, role, teamId, isActive, password } = req.body || {};
  const existing = await db.user.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'User not found.');

  const data = {};
  if (name !== undefined) data.name = name;
  if (email !== undefined) {
    const dup = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (dup && dup.id !== existing.id) throw new HttpError(409, 'Email already in use.');
    data.email = email.trim().toLowerCase();
  }
  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) throw new HttpError(400, 'Invalid role.');
    data.role = role;
  }
  if (isActive !== undefined) data.isActive = Boolean(isActive);
  if (teamId !== undefined) data.teamId = teamId || null;
  if (password) data.passwordHash = await bcrypt.hash(String(password), 12);

  const user = await db.user.update({ where: { id: existing.id }, data, include: { team: true } });
  await writeAudit(req.user.id, 'USER_UPDATED', 'User', user.id, { changes: Object.keys(data) }, req);
  invalidate('users');
  invalidate(`authuser:${user.id}`);
  const { passwordHash: _, ...safe } = user;
  res.json(safe);
}));

// Hard delete — blocked for your own account and for users with inspection data
router.delete('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const existing = await db.user.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { sessions: true, readings: true, revisions: true, correctionRequests: true, approvals: true, submissionHistory: true } } },
  });
  if (!existing) throw new HttpError(404, 'User not found.');
  if (existing.id === req.user.id) throw new HttpError(400, 'You cannot delete your own account.');
  const total = Object.values(existing._count).reduce((a, b) => a + b, 0);
  if (total > 0) {
    throw new HttpError(409, `Cannot delete ${existing.name}: they have inspection records. Deactivate the account instead.`);
  }
  await db.user.delete({ where: { id: existing.id } });
  await writeAudit(req.user.id, 'USER_DELETED', 'User', existing.id, { email: existing.email }, req);
  invalidate('users');
  invalidate(`authuser:${existing.id}`);
  res.json({ message: 'User deleted.' });
}));

// Technicians view their own profile / team
router.get('/me/profile', asyncHandler(async (req, res) => {
  const user = await db.user.findUnique({ where: { id: req.user.id }, include: { team: true } });
  const { passwordHash, ...safe } = user;
  res.json(safe);
}));

module.exports = router;
