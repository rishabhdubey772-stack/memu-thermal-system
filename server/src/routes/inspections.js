const express = require('express');
const { Prisma } = require('@prisma/client');
const db = require('../lib/prisma');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, writeAudit, notify, nextSequentialCode, withDerived } = require('../lib/utils');
const { HttpError } = require('../middleware/error');
const { queueSyncForSession } = require('../services/sheetsSync');
const { notifySupervisors } = require('../services/notify');

const router = express.Router();
router.use(authenticate);

const SESSION_INCLUDE = {
  rake: true,
  team: true,
  technician: { select: { id: true, name: true, email: true } },
  readings: {
    include: {
      point: true,
      corrections: { orderBy: { createdAt: 'desc' } },
      revisions: { orderBy: { createdAt: 'desc' }, include: { changedBy: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'asc' },
  },
  correctionRequests: { include: { reading: { include: { point: true } } }, orderBy: { createdAt: 'desc' } },
  approvals: { orderBy: { createdAt: 'desc' }, include: { supervisor: { select: { name: true } } } },
  submissionHistory: { orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true } } } },
};

function canAccessSession(user, session) {
  if (user.role === 'ADMIN' || user.role === 'SUPERVISOR') return true;
  return session.technicianId === user.id;
}

function assertEditable(session, user) {
  if (session.status === 'LOCKED' || session.status === 'FINAL_APPROVED') {
    throw new HttpError(423, 'This inspection is locked and cannot be modified.');
  }
  if (!['DRAFT', 'CORRECTION_REQUIRED'].includes(session.status)) {
    throw new HttpError(409, `Inspection cannot be edited in status ${session.status}.`);
  }
  if (user.role === 'TECHNICIAN' && session.technicianId !== user.id) {
    throw new HttpError(403, 'You can only edit your own inspections.');
  }
}

// ---------- LIST ----------
router.get('/', asyncHandler(async (req, res) => {
  const { status, teamId, technicianId, rakeId, from, to, search, page = 1, limit = 20 } = req.query;
  const take = Math.min(Number(limit) || 20, 100);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

  // Single-round-trip query — Prisma `include` issues several sequential
  // queries and each round-trip to the remote DB costs ~400ms.
  const conds = [];
  if (req.user.role === 'TECHNICIAN') {
    conds.push(Prisma.sql`s."technicianId" = ${req.user.id}`);
  } else {
    if (teamId) conds.push(Prisma.sql`s."teamId" = ${teamId}`);
    if (technicianId) conds.push(Prisma.sql`s."technicianId" = ${technicianId}`);
    if (rakeId) conds.push(Prisma.sql`s."rakeId" = ${rakeId}`);
  }
  if (status) conds.push(Prisma.sql`s.status::text = ${status}`);
  if (from) conds.push(Prisma.sql`s."inspectionDate" >= ${from}::date`);
  if (to) conds.push(Prisma.sql`s."inspectionDate" <= ${to}::date`);
  if (search) {
    const like = `%${search}%`;
    conds.push(Prisma.sql`(s."sessionCode" ILIKE ${like} OR r."rakeNumber" ILIKE ${like} OR u.name ILIKE ${like})`);
  }
  const whereSql = conds.length ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}` : Prisma.sql``;
  const fromSql = Prisma.sql`FROM "InspectionSession" s
    JOIN "Rake" r ON r.id = s."rakeId"
    JOIN "Team" t ON t.id = s."teamId"
    JOIN "User" u ON u.id = s."technicianId" ${whereSql}`;

  // One round-trip: count(*) OVER () returns the filtered total on every row.
  const rows = await db.$queryRaw(Prisma.sql`SELECT s.*,
      r.id AS "rake_id", r."rakeNumber" AS "rake_rakeNumber", r.description AS "rake_description",
      r.remarks AS "rake_remarks", r."isActive" AS "rake_isActive", r."createdAt" AS "rake_createdAt",
      t.id AS "team_id", t.name AS "team_name", t.code AS "team_code", t."createdAt" AS "team_createdAt",
      u.id AS "tech_id", u.name AS "tech_name", u.email AS "tech_email",
      count(*) OVER ()::int AS "_total",
      (SELECT count(*)::int FROM "TemperatureReading" tr WHERE tr."sessionId" = s.id) AS "readingsCount"
    ${fromSql}
    ORDER BY s."createdAt" DESC
    LIMIT ${take} OFFSET ${skip}`);

  let total = rows.length ? rows[0]._total : 0;
  if (!rows.length && skip > 0) {
    const c = await db.$queryRaw(Prisma.sql`SELECT count(*)::int AS total ${fromSql}`);
    total = c[0]?.total ?? 0;
  }

  const sessions = rows.map((r) => {
    const {
      _total, readingsCount, rake_id, rake_rakeNumber, rake_description, rake_remarks, rake_isActive, rake_createdAt,
      team_id, team_name, team_code, team_createdAt,
      tech_id, tech_name, tech_email,
      ...session
    } = r;
    return {
      ...session,
      rake: { id: rake_id, rakeNumber: rake_rakeNumber, description: rake_description, remarks: rake_remarks, isActive: rake_isActive, createdAt: rake_createdAt },
      team: { id: team_id, name: team_name, code: team_code, createdAt: team_createdAt },
      technician: { id: tech_id, name: tech_name, email: tech_email },
      _count: { readings: readingsCount },
    };
  });

  res.json({ total, page: Number(page) || 1, limit: take, sessions });
}));

// ---------- EXPORT ALL INSPECTIONS (Excel) ----------
router.get('/export', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const { status, teamId, technicianId, rakeId, from, to, search } = req.query;
  const where = {};
  if (teamId) where.teamId = teamId;
  if (technicianId) where.technicianId = technicianId;
  if (rakeId) where.rakeId = rakeId;
  if (status) where.status = status;
  if (from || to) {
    where.inspectionDate = {};
    if (from) where.inspectionDate.gte = new Date(from);
    if (to) where.inspectionDate.lte = new Date(to);
  }
  if (search) {
    where.OR = [
      { sessionCode: { contains: search, mode: 'insensitive' } },
      { rake: { rakeNumber: { contains: search, mode: 'insensitive' } } },
      { technician: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const sessions = await db.inspectionSession.findMany({
    where,
    include: {
      rake: true,
      team: true,
      technician: { select: { name: true } },
      readings: { include: { point: true }, orderBy: { createdAt: 'asc' } },
    },
    orderBy: [{ inspectionDate: 'asc' }, { createdAt: 'asc' }],
    take: 5000,
  });

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MEMU Thermal Scanning Management System';
  wb.created = new Date();
  const ws = wb.addWorksheet('Inspections');
  ws.columns = [
    { header: 'Session Code', key: 'session', width: 20 },
    { header: 'Inspection Date', key: 'date', width: 14 },
    { header: 'Rake Number', key: 'rake', width: 14 },
    { header: 'Team', key: 'team', width: 14 },
    { header: 'Technician', key: 'tech', width: 20 },
    { header: 'Point ID', key: 'point', width: 24 },
    { header: 'Max Temp (°C)', key: 'temp', width: 12 },
    { header: 'Ambient Temp (°C)', key: 'ambient', width: 16 },
    { header: 'Delta T (°C)', key: 'delta', width: 12 },
    { header: 'Alert Status', key: 'alert', width: 12 },
    { header: 'Entry Remark', key: 'remark', width: 30 },
    { header: 'Reading Status', key: 'rstatus', width: 18 },
    { header: 'Supervisor Remark', key: 'sremark', width: 30 },
    { header: 'Entry Time', key: 'entryTime', width: 20 },
    { header: 'Session Status', key: 'sstatus', width: 18 },
  ];
  ws.getRow(1).font = { bold: true };

  for (const s of sessions) {
    for (const r of s.readings.map(withDerived)) {
      ws.addRow({
        session: s.sessionCode,
        date: new Date(s.inspectionDate).toISOString().slice(0, 10),
        rake: s.rake.rakeNumber,
        team: s.team.name,
        tech: s.technician.name,
        point: r.point.pointCode,
        temp: r.temperature,
        ambient: r.ambientTemperature ?? '',
        delta: r.deltaTemp ?? '',
        alert: r.alertStatus || '',
        remark: r.entryRemark || '',
        rstatus: r.status,
        sremark: r.supervisorRemark || '',
        entryTime: r.entryTimestamp ? new Date(r.entryTimestamp).toLocaleString('en-IN') : '',
        sstatus: s.status,
      });
    }
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="inspections-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

// ---------- DETAIL ----------
router.get('/:id', asyncHandler(async (req, res) => {
  const session = await db.inspectionSession.findUnique({
    where: { id: req.params.id },
    include: SESSION_INCLUDE,
  });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  if (!canAccessSession(req.user, session)) throw new HttpError(403, 'Access denied.');
  res.json({ ...session, readings: session.readings.map(withDerived) });
}));

// ---------- CREATE (draft with readings) ----------
router.post('/', requireRole('TECHNICIAN'), asyncHandler(async (req, res) => {
  const { rakeId, inspectionDate, readings, teamId: requestedTeamId } = req.body || {};
  if (!rakeId) throw new HttpError(400, 'rakeId is required.');
  if (!Array.isArray(readings) || readings.length === 0) throw new HttpError(400, 'At least one reading is required.');

  const technician = await db.user.findUnique({ where: { id: req.user.id }, include: { team: true } });

  // Technician may join any active team for this inspection (chosen at login popup)
  let teamId = technician.teamId;
  if (requestedTeamId) {
    const team = await db.team.findUnique({ where: { id: requestedTeamId } });
    if (!team) throw new HttpError(400, 'Invalid team selection.');
    teamId = team.id;
  }
  if (!teamId) throw new HttpError(400, 'Technician is not assigned to a team.');

  const rake = await db.rake.findUnique({ where: { id: rakeId } });
  if (!rake || !rake.isActive) throw new HttpError(400, 'Invalid rake.');

  const seen = new Set();
  for (const r of readings) {
    if (!r.pointId) throw new HttpError(400, 'Each reading requires a pointId.');
    const temp = Number(r.temperature);
    if (!Number.isFinite(temp)) throw new HttpError(400, 'Temperature must be a valid number.');
    const ambient = r.ambientTemperature === undefined || r.ambientTemperature === null || r.ambientTemperature === ''
      ? null : Number(r.ambientTemperature);
    if (ambient !== null && !Number.isFinite(ambient)) throw new HttpError(400, 'Ambient temperature must be a valid number.');
    const remark = r.entryRemark ? String(r.entryRemark).trim() : '';
    if (ambient !== null) {
      const d = Number((temp - ambient).toFixed(1));
      if (d < 0) throw new HttpError(400, `Max temperature cannot be less than ambient temperature (point ${r.pointId}).`);
      if (d >= 25 && !remark) throw new HttpError(400, `Entry remark is required when ΔT is 25°C or above (point ${r.pointId}).`);
    }
    if (seen.has(r.pointId)) throw new HttpError(400, `Duplicate Point ID in submission: ${r.pointId}`);
    seen.add(r.pointId);
  }

  const pointIds = readings.map(r => r.pointId);
  const points = await db.inspectionPoint.findMany({ where: { id: { in: pointIds }, isActive: true } });
  if (points.length !== pointIds.length) throw new HttpError(400, 'One or more inspection points are invalid or inactive.');

  const date = inspectionDate ? new Date(inspectionDate) : new Date();
  // Generate all codes BEFORE the transaction — each count query costs a network
  // round-trip and would blow the interactive-transaction timeout on high-latency DBs.
  const sessionCode = await nextSequentialCode('inspectionSession', 'sessionCode', 'INS');
  const readingCodes = await Promise.all(readings.map(() => nextSequentialCode('temperatureReading', 'readingCode', 'RD')));

  const session = await db.$transaction(async (tx) => {
    const s = await tx.inspectionSession.create({
      data: {
        sessionCode,
        rakeId,
        teamId,
        technicianId: technician.id,
        inspectionDate: date,
        status: 'DRAFT',
      },
    });
    for (let i = 0; i < readings.length; i++) {
      const r = readings[i];
      const ambient = r.ambientTemperature === undefined || r.ambientTemperature === null || r.ambientTemperature === ''
        ? null : Number(r.ambientTemperature);
      const remark = r.entryRemark ? String(r.entryRemark).trim() : null;
      await tx.temperatureReading.create({
        data: {
          readingCode: readingCodes[i],
          sessionId: s.id,
          pointId: r.pointId,
          temperature: Number(r.temperature),
          ambientTemperature: ambient,
          entryRemark: remark,
          technicianId: technician.id,
          status: 'PENDING',
        },
      });
    }
    await tx.submissionHistory.create({
      data: { sessionId: s.id, actorId: technician.id, action: 'CREATED', details: `${readings.length} readings` },
    });
    return s;
  }, { timeout: 30000, maxWait: 15000 });

  await writeAudit(technician.id, 'INSPECTION_CREATED', 'InspectionSession', session.id, { sessionCode, readings: readings.length }, req);
  res.status(201).json({ id: session.id, sessionCode });
}));

// ---------- UPDATE DRAFT / CORRECTION ----------
router.put('/:id', asyncHandler(async (req, res) => {
  const session = await db.inspectionSession.findUnique({ where: { id: req.params.id }, include: { readings: true } });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  assertEditable(session, req.user);

  const { readings, supervisorNotes } = req.body || {};
  if (readings !== undefined) {
    if (!Array.isArray(readings)) throw new HttpError(400, 'readings must be an array.');
    const existingByPoint = new Map(session.readings.map(r => [r.pointId, r]));
    const newCount = readings.filter(r => r.pointId && !existingByPoint.has(r.pointId)).length;
    const newCodes = await Promise.all(Array.from({ length: newCount }, () => nextSequentialCode('temperatureReading', 'readingCode', 'RD')));
    let codeIdx = 0;

    await db.$transaction(async (tx) => {
      for (const r of readings) {
        const point = await tx.inspectionPoint.findUnique({ where: { id: r.pointId } });
        if (!point) throw new HttpError(400, `Invalid pointId: ${r.pointId}`);
        const temp = Number(r.temperature);
        if (!Number.isFinite(temp)) throw new HttpError(400, 'Temperature must be a valid number.');
        const ambient = r.ambientTemperature === undefined
          ? undefined
          : (r.ambientTemperature === null || r.ambientTemperature === '' ? null : Number(r.ambientTemperature));
        if (ambient !== undefined && ambient !== null && !Number.isFinite(ambient)) {
          throw new HttpError(400, 'Ambient temperature must be a valid number.');
        }
        const remark = r.entryRemark === undefined ? undefined : (r.entryRemark ? String(r.entryRemark).trim() : null);

        const existing = existingByPoint.get(r.pointId);
        if (existing) {
          if (existing.locked) throw new HttpError(423, `Reading for point ${point.pointCode} is locked.`);
          const effAmbient = ambient !== undefined ? ambient : existing.ambientTemperature;
          if (effAmbient != null) {
            const d = Number((temp - effAmbient).toFixed(1));
            if (d < 0) throw new HttpError(400, `Max temperature cannot be less than ambient temperature (point ${point.pointCode}).`);
            const effRemark = remark !== undefined ? remark : existing.entryRemark;
            if (d >= 25 && !effRemark) {
              throw new HttpError(400, `Entry remark is required when ΔT is 25°C or above (point ${point.pointCode}).`);
            }
          }
          const remarkChanged = remark !== undefined && (existing.entryRemark ?? null) !== remark;
          const tempChanged = existing.temperature !== temp;
          const ambientChanged = ambient !== undefined && (existing.ambientTemperature ?? null) !== ambient;
          if (tempChanged || ambientChanged || remarkChanged) {
            if (tempChanged) {
              await tx.readingRevision.create({
                data: {
                  readingId: existing.id,
                  oldValue: existing.temperature,
                  newValue: temp,
                  changedById: req.user.id,
                  reason: r.reason || (session.status === 'CORRECTION_REQUIRED' ? 'Correction resubmission' : 'Draft edit'),
                },
              });
            }
            await tx.temperatureReading.update({
              where: { id: existing.id },
              data: {
                temperature: temp,
                ...(ambient !== undefined ? { ambientTemperature: ambient } : {}),
                ...(remark !== undefined ? { entryRemark: remark } : {}),
                ...(tempChanged ? {
                  status: session.status === 'CORRECTION_REQUIRED' ? 'PENDING' : existing.status,
                  version: { increment: 1 },
                  supervisorRemark: null,
                } : {}),
              },
            });
          }
        } else {
          if (ambient != null && temp < ambient) {
            throw new HttpError(400, `Max temperature cannot be less than ambient temperature (point ${point.pointCode}).`);
          }
          const readingCode = newCodes[codeIdx++];
          await tx.temperatureReading.create({
            data: {
              readingCode,
              sessionId: session.id,
              pointId: r.pointId,
              temperature: temp,
              ambientTemperature: ambient ?? null,
              entryRemark: remark ?? null,
              technicianId: req.user.id,
              status: 'PENDING',
            },
          });
        }
      }
    }, { timeout: 30000, maxWait: 15000 });
  }
  if (supervisorNotes !== undefined && (req.user.role !== 'TECHNICIAN')) {
    await db.inspectionSession.update({ where: { id: session.id }, data: { supervisorNotes } });
  }

  await db.submissionHistory.create({
    data: { sessionId: session.id, actorId: req.user.id, action: 'DRAFT_SAVED', details: readings ? `${readings.length} readings saved` : 'Session updated' },
  });
  await writeAudit(req.user.id, 'INSPECTION_UPDATED', 'InspectionSession', session.id, {}, req);
  res.json({ message: 'Inspection saved.' });
}));

// ---------- SUBMIT FOR REVIEW ----------
router.post('/:id/submit', asyncHandler(async (req, res) => {
  const session = await db.inspectionSession.findUnique({
    where: { id: req.params.id },
    include: { readings: true, technician: true, team: true, rake: true },
  });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  if (req.user.role === 'TECHNICIAN' && session.technicianId !== req.user.id) {
    throw new HttpError(403, 'You can only submit your own inspections.');
  }
  if (!['DRAFT', 'CORRECTION_REQUIRED'].includes(session.status)) {
    throw new HttpError(409, `Cannot submit inspection in status ${session.status}.`);
  }
  if (session.readings.length === 0) throw new HttpError(400, 'Cannot submit an inspection with no readings.');
  const flagged = session.readings.filter(r => r.status === 'CORRECTION_REQUIRED');
  if (flagged.length > 0) {
    throw new HttpError(400, `${flagged.length} reading(s) still require correction before submission.`);
  }

  const updated = await db.$transaction(async (tx) => {
    const s = await tx.inspectionSession.update({
      where: { id: session.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
    await tx.temperatureReading.updateMany({
      where: { sessionId: session.id, status: 'PENDING' },
      data: { status: 'PENDING' },
    });
    await tx.submissionHistory.create({
      data: {
        sessionId: session.id,
        actorId: req.user.id,
        action: session.status === 'CORRECTION_REQUIRED' ? 'RESUBMITTED' : 'SUBMITTED',
        details: `${session.readings.length} readings`,
      },
    });
    await tx.supervisorApproval.create({
      data: { sessionId: session.id, supervisorId: req.user.id, action: 'SUBMIT_REVIEW', remarks: 'Submitted for review' },
    });
    return s;
  }, { timeout: 30000, maxWait: 15000 });

  await writeAudit(req.user.id, 'INSPECTION_SUBMITTED', 'InspectionSession', session.id, { sessionCode: session.sessionCode }, req);
  await notifySupervisors(db, notify, {
    type: 'SUBMISSION',
    title: 'New inspection submitted',
    message: `${session.sessionCode} (${session.team.name}) submitted by ${session.technician.name} for rake ${session.rake.rakeNumber}.`,
    link: `/supervisor/inspections/${session.id}`,
  });
  queueSyncForSession(session.id);
  res.json({ message: 'Inspection submitted for review.', session: updated });
}));

// ---------- SUPERVISOR REVIEW ----------
router.post('/:id/review', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const { action, remarks, readingIds } = req.body || {};
  if (!['APPROVE', 'REJECT', 'REQUEST_CORRECTION'].includes(action)) {
    throw new HttpError(400, 'action must be APPROVE, REJECT or REQUEST_CORRECTION.');
  }
  if (action !== 'APPROVE' && !remarks) throw new HttpError(400, 'Remarks are required for this action.');

  const session = await db.inspectionSession.findUnique({
    where: { id: req.params.id },
    include: { readings: { include: { point: true } }, technician: true, team: true },
  });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  if (session.status !== 'SUBMITTED' && session.status !== 'CORRECTION_REQUIRED') {
    throw new HttpError(409, `Cannot review inspection in status ${session.status}.`);
  }
  if (req.user.role === 'TECHNICIAN') throw new HttpError(403, 'Technicians cannot review inspections.');

  const targets = readingIds && readingIds.length
    ? session.readings.filter(r => readingIds.includes(r.id))
    : session.readings;
  if (targets.length === 0) throw new HttpError(400, 'No matching readings found.');

  const newStatus = action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CORRECTION_REQUIRED';
  const readingStatus = action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CORRECTION_REQUIRED';

  await db.$transaction(async (tx) => {
    await tx.temperatureReading.updateMany({
      where: { id: { in: targets.map(t => t.id) } },
      data: {
        status: readingStatus,
        supervisorRemark: remarks || null,
        approvedById: action === 'APPROVE' ? req.user.id : null,
        approvedAt: action === 'APPROVE' ? new Date() : null,
      },
    });
    await tx.inspectionSession.update({
      where: { id: session.id },
      data: { status: action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'CORRECTION_REQUIRED' },
    });
    await tx.supervisorApproval.create({
      data: { sessionId: session.id, supervisorId: req.user.id, action, remarks: remarks || null },
    });
    const historyAction = { APPROVE: 'APPROVED', REJECT: 'REJECTED', REQUEST_CORRECTION: 'CORRECTION_REQUESTED' }[action];
    await tx.submissionHistory.create({
      data: { sessionId: session.id, actorId: req.user.id, action: historyAction, details: remarks || `${targets.length} readings` },
    });
    if (action === 'REQUEST_CORRECTION') {
      for (const r of targets) {
        await tx.correctionRequest.create({
          data: {
            readingId: r.id,
            sessionId: session.id,
            requestedById: req.user.id,
            remark: remarks,
            status: 'OPEN',
          },
        });
      }
    }
  }, { timeout: 30000, maxWait: 15000 });

  await writeAudit(req.user.id, `INSPECTION_${action}`, 'InspectionSession', session.id, { remarks, count: targets.length }, req);
  await notify(session.technicianId, 'CORRECTION',
    action === 'REQUEST_CORRECTION' ? 'Correction requested' : `Inspection ${action.toLowerCase()}d`,
    action === 'REQUEST_CORRECTION'
      ? `${session.sessionCode}: supervisor requested corrections. ${remarks}`
      : `${session.sessionCode} was ${action.toLowerCase()}d by supervisor. ${remarks || ''}`,
    `/technician/inspections/${session.id}`);
  queueSyncForSession(session.id);
  res.json({ message: `Inspection ${action.toLowerCase()}d successfully.` });
}));

// ---------- FINAL APPROVE (locks readings) ----------
router.post('/:id/final-approve', requireRole('SUPERVISOR', 'ADMIN'), asyncHandler(async (req, res) => {
  const { remarks } = req.body || {};
  const session = await db.inspectionSession.findUnique({
    where: { id: req.params.id },
    include: { readings: true, technician: true },
  });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  if (session.status !== 'APPROVED') {
    throw new HttpError(409, 'Only APPROVED inspections can be final approved.');
  }

  await db.$transaction(async (tx) => {
    await tx.temperatureReading.updateMany({
      where: { sessionId: session.id },
      data: { locked: true },
    });
    await tx.inspectionSession.update({
      where: { id: session.id },
      data: { status: 'LOCKED', finalApprovedAt: new Date(), lockedAt: new Date(), lockedById: req.user.id },
    });
    await tx.supervisorApproval.create({
      data: { sessionId: session.id, supervisorId: req.user.id, action: 'FINAL_APPROVE', remarks: remarks || null },
    });
    await tx.submissionHistory.create({
      data: { sessionId: session.id, actorId: req.user.id, action: 'FINAL_APPROVED', details: remarks || 'Final approval - records locked' },
    });
  }, { timeout: 30000, maxWait: 15000 });

  await writeAudit(req.user.id, 'INSPECTION_FINAL_APPROVED', 'InspectionSession', session.id, { remarks }, req);
  await notify(session.technicianId, 'APPROVAL', 'Inspection finally approved',
    `${session.sessionCode} has been finally approved and locked.`, `/technician/inspections/${session.id}`);
  queueSyncForSession(session.id);
  res.json({ message: 'Inspection final approved and locked.' });
}));

// ---------- ADMIN REOPEN ----------
router.post('/:id/reopen', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const { reason } = req.body || {};
  if (!reason || !String(reason).trim()) throw new HttpError(400, 'A reason is mandatory to reopen a locked inspection.');

  const session = await db.inspectionSession.findUnique({ where: { id: req.params.id }, include: { technician: true } });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  if (!['LOCKED', 'FINAL_APPROVED', 'APPROVED'].includes(session.status)) {
    throw new HttpError(409, `Inspection in status ${session.status} cannot be reopened.`);
  }

  await db.$transaction(async (tx) => {
    await tx.temperatureReading.updateMany({
      where: { sessionId: session.id },
      data: { locked: false },
    });
    await tx.inspectionSession.update({
      where: { id: session.id },
      data: {
        status: 'CORRECTION_REQUIRED',
        lockedAt: null,
        lockedById: null,
        reopenedReason: String(reason).trim(),
        reopenedById: req.user.id,
      },
    });
    await tx.supervisorApproval.create({
      data: { sessionId: session.id, supervisorId: req.user.id, action: 'REOPEN', remarks: String(reason).trim() },
    });
    await tx.submissionHistory.create({
      data: { sessionId: session.id, actorId: req.user.id, action: 'REOPENED', details: String(reason).trim() },
    });
  }, { timeout: 30000, maxWait: 15000 });

  await writeAudit(req.user.id, 'INSPECTION_REOPENED', 'InspectionSession', session.id, { reason }, req);
  await notify(session.technicianId, 'SYSTEM', 'Inspection reopened',
    `${session.sessionCode} was reopened by admin. Reason: ${reason}. Please review and resubmit.`,
    `/technician/inspections/${session.id}`);
  res.json({ message: 'Inspection reopened.' });
}));

// ---------- DELETE (admin only — removes session + all readings/history) ----------
router.delete('/:id', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const session = await db.inspectionSession.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { readings: true } } },
  });
  if (!session) throw new HttpError(404, 'Inspection not found.');
  await db.inspectionSession.delete({ where: { id: session.id } });
  await writeAudit(req.user.id, 'INSPECTION_DELETED', 'InspectionSession', session.id,
    { sessionCode: session.sessionCode, readings: session._count.readings, status: session.status }, req);
  res.json({ message: `Inspection ${session.sessionCode} and its ${session._count.readings} reading(s) deleted.` });
}));

module.exports = router;
