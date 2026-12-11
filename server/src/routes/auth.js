const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../lib/prisma');
const { signToken, authenticate } = require('../middleware/auth');
const { asyncHandler, writeAudit } = require('../lib/utils');

const router = express.Router();

router.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required.' });

  const user = await db.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
    include: { team: true },
  });
  if (!user || !user.isActive) return res.status(401).json({ message: 'Invalid credentials.' });

  const ok = await bcrypt.compare(String(password), user.passwordHash);
  if (!ok) return res.status(401).json({ message: 'Invalid credentials.' });

  const token = signToken(user);
  await writeAudit(user.id, 'LOGIN', 'User', user.id, { email: user.email }, req);

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      teamId: user.teamId,
      team: user.team ? { id: user.team.id, name: user.team.name, code: user.team.code } : null,
    },
  });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const user = await db.user.findUnique({
    where: { id: req.user.id },
    include: { team: true },
  });
  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    teamId: user.teamId,
    team: user.team ? { id: user.team.id, name: user.team.name, code: user.team.code } : null,
  });
}));

module.exports = router;
