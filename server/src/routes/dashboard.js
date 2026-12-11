const express = require('express');
const db = require('../lib/prisma');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../lib/utils');

const router = express.Router();
router.use(authenticate);

// Technician dashboard summary
router.get('/technician', asyncHandler(async (req, res) => {
  const tid = req.user.id;
  const [drafts, submitted, corrections, approved, locked, totalReadings] = await Promise.all([
    db.inspectionSession.count({ where: { technicianId: tid, status: 'DRAFT' } }),
    db.inspectionSession.count({ where: { technicianId: tid, status: 'SUBMITTED' } }),
    db.inspectionSession.count({ where: { technicianId: tid, status: 'CORRECTION_REQUIRED' } }),
    db.inspectionSession.count({ where: { technicianId: tid, status: 'APPROVED' } }),
    db.inspectionSession.count({ where: { technicianId: tid, status: { in: ['FINAL_APPROVED', 'LOCKED'] } } }),
    db.temperatureReading.count({ where: { technicianId: tid } }),
  ]);
  const recent = await db.inspectionSession.findMany({
    where: { technicianId: tid },
    include: { rake: true, team: true, _count: { select: { readings: true } } },
    orderBy: { updatedAt: 'desc' },
    take: 10,
  });
  res.json({ drafts, submitted, corrections, approved, locked, totalReadings, recent });
}));

// Supervisor dashboard summary
router.get('/supervisor', asyncHandler(async (req, res) => {
  const [sessions, readings, pendingApprovals, correctionReq, approved, rejected, locked, technicians, rakesInspected] = await Promise.all([
    db.inspectionSession.count(),
    db.temperatureReading.count(),
    db.inspectionSession.count({ where: { status: 'SUBMITTED' } }),
    db.inspectionSession.count({ where: { status: 'CORRECTION_REQUIRED' } }),
    db.inspectionSession.count({ where: { status: 'APPROVED' } }),
    db.inspectionSession.count({ where: { status: 'REJECTED' } }),
    db.inspectionSession.count({ where: { status: { in: ['FINAL_APPROVED', 'LOCKED'] } } }),
    db.user.count({ where: { role: 'TECHNICIAN', isActive: true } }),
    db.rake.count({ where: { sessions: { some: {} } } }),
  ]);

  const teams = await db.team.findMany({
    include: {
      _count: { select: { users: true } },
      sessions: { include: { readings: true } },
    },
  });
  const teamStats = teams.map(t => {
    const rs = t.sessions.flatMap(s => s.readings);
    const avg = rs.length ? rs.reduce((a, r) => a + r.temperature, 0) / rs.length : 0;
    return {
      team: t.name,
      code: t.code,
      technicians: t._count.users,
      sessions: t.sessions.length,
      totalReadings: rs.length,
      approved: rs.filter(r => r.status === 'APPROVED').length,
      pending: rs.filter(r => r.status === 'PENDING').length,
      correctionRequired: rs.filter(r => r.status === 'CORRECTION_REQUIRED').length,
      rejected: rs.filter(r => r.status === 'REJECTED').length,
      avgTemperature: Number(avg.toFixed(2)),
    };
  });

  res.json({
    sessions, readings, pendingApprovals, correctionReq, approved, rejected, locked,
    technicians, rakesInspected, teamStats,
  });
}));

// Supervisor chart data (last N days, default 7)
router.get('/supervisor/activity', asyncHandler(async (req, res) => {
  const days = Math.min(Number(req.query.days) || 7, 90);
  const since = new Date();
  since.setDate(since.getDate() - days);
  since.setHours(0, 0, 0, 0);

  const sessions = await db.inspectionSession.findMany({
    where: { inspectionDate: { gte: since } },
    include: { team: true, readings: { select: { id: true, temperature: true, status: true } } },
    orderBy: { inspectionDate: 'asc' },
  });

  const daily = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(since); d.setDate(since.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const daySessions = sessions.filter(s => s.inspectionDate.toISOString().slice(0, 10) === key);
    daily.push({
      date: key,
      label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }),
      readings: daySessions.reduce((a, s) => a + s.readings.length, 0),
      sessions: daySessions.length,
    });
  }

  const allReadings = sessions.flatMap(s => s.readings.map(r => ({ ...r, team: s.team.name })));
  const approvalStatus = [
    { name: 'Approved', value: allReadings.filter(r => r.status === 'APPROVED').length },
    { name: 'Pending', value: allReadings.filter(r => r.status === 'PENDING').length },
    { name: 'Correction', value: allReadings.filter(r => r.status === 'CORRECTION_REQUIRED').length },
    { name: 'Rejected', value: allReadings.filter(r => r.status === 'REJECTED').length },
  ];

  res.json({ daily, approvalStatus });
}));

// Admin dashboard
router.get('/admin', asyncHandler(async (req, res) => {
  const [users, teams, rakes, points, sessions, readings, auditCount, reports, syncFailed] = await Promise.all([
    db.user.count(),
    db.team.count(),
    db.rake.count(),
    db.inspectionPoint.count(),
    db.inspectionSession.count(),
    db.temperatureReading.count(),
    db.auditLog.count(),
    db.weeklyReport.count(),
    db.googleSheetSyncLog.count({ where: { status: 'FAILED' } }),
  ]);
  res.json({ users, teams, rakes, points, sessions, readings, auditCount, reports, syncFailed });
}));

module.exports = router;
