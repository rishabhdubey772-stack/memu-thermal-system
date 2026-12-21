const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { cached, invalidate } = require('../lib/cache');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.warn('[auth] WARNING: JWT_SECRET is not set. Set it in .env for production.');
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, teamId: user.teamId, name: user.name },
    JWT_SECRET || 'dev-only-secret-change-me',
    { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
  );
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Authentication required.' });
    const payload = jwt.verify(token, JWT_SECRET || 'dev-only-secret-change-me');
    // Cache the per-request user lookup — the remote DB has high latency and
    // this query runs on every API call. 30s TTL bounds deactivation delay.
    const user = await cached(`authuser:${payload.sub}`, 30000, () =>
      prisma.user.findUnique({ where: { id: payload.sub } }));
    if (!user || !user.isActive) {
      invalidate(`authuser:${payload.sub}`);
      return res.status(401).json({ message: 'Account disabled or not found.' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Authentication required.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

module.exports = { signToken, authenticate, requireRole };
