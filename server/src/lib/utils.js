const crypto = require('crypto');
const prisma = require('./prisma');

function generateCode(prefix) {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

async function nextSequentialCode(model, field, prefix) {
  // e.g. INS-2026-0001-AB12CD — sequential part + random suffix guarantees uniqueness
  const year = new Date().getFullYear();
  const count = await prisma[model].count({
    where: { [field]: { startsWith: `${prefix}-${year}-` } },
  });
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${String(count + 1).padStart(4, '0')}-${rand}`;
}

async function writeAudit(actorId, action, entity, entityId, details, req) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actorId || null,
        action,
        entity,
        entityId: entityId || null,
        details: typeof details === 'string' ? details : JSON.stringify(details || {}),
        ip: req?.ip || null,
      },
    });
  } catch (e) {
    console.error('[audit] failed to write audit log', e.message);
  }
}

async function notify(userId, type, title, message, link) {
  try {
    await prisma.notification.create({
      data: { userId, type, title, message, link: link || null },
    });
  } catch (e) {
    console.error('[notify] failed', e.message);
  }
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { generateCode, nextSequentialCode, writeAudit, notify, asyncHandler };
