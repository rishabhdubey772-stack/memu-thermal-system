const express = require('express');
const db = require('../lib/prisma');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../lib/utils');

const router = express.Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const notifications = await db.notification.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json(notifications);
}));

router.get('/unread-count', asyncHandler(async (req, res) => {
  const count = await db.notification.count({ where: { userId: req.user.id, isRead: false } });
  res.json({ count });
}));

router.put('/:id/read', asyncHandler(async (req, res) => {
  await db.notification.updateMany({
    where: { id: req.params.id, userId: req.user.id },
    data: { isRead: true },
  });
  res.json({ message: 'Marked as read.' });
}));

router.put('/read-all', asyncHandler(async (req, res) => {
  await db.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
  res.json({ message: 'All notifications marked as read.' });
}));

module.exports = router;
