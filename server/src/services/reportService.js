const db = require('../lib/prisma');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPORTS_DIR = path.join(__dirname, '..', '..', 'reports');
if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });

const TEAMS = ['UNDER GEAR', 'UPPER GEAR', 'DMC'];

async function buildReportData(periodStart, periodEnd) {
  const sessions = await db.inspectionSession.findMany({
    where: { inspectionDate: { gte: periodStart, lte: periodEnd } },
    include: {
      rake: true,
      team: true,
      technician: { select: { name: true } },
      readings: {
        include: {
          point: true,
          technician: { select: { name: true } },
          approvedBy: { select: { name: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { inspectionDate: 'asc' },
  });

  const readings = sessions.flatMap(s => s.readings.map(r => ({ ...r, session: s })));
  const rakes = new Set(sessions.map(s => s.rake.rakeNumber));
  const technicians = new Set(readings.map(r => r.technician?.name || r.session.technician.name));

  const countBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); m[k] = (m[k] || 0) + 1; return m; }, {});

  const approvedSessions = sessions.filter(s => ['APPROVED', 'FINAL_APPROVED', 'LOCKED'].includes(s.status)).length;
  const pendingSessions = sessions.filter(s => s.status === 'SUBMITTED').length;
  const correctionSessions = sessions.filter(s => s.status === 'CORRECTION_REQUIRED').length;
  const rejectedSessions = sessions.filter(s => s.status === 'REJECTED').length;
  const completedSessions = sessions.filter(s => ['APPROVED', 'FINAL_APPROVED', 'LOCKED', 'REJECTED'].includes(s.status)).length;

  const summary = {
    totalRakes: rakes.size,
    totalSessions: sessions.length,
    totalPoints: new Set(readings.map(r => r.point.pointCode)).size,
    totalReadings: readings.length,
    totalTechnicians: technicians.size,
    completedInspections: completedSessions,
    pendingApprovals: pendingSessions,
    approvedInspections: approvedSessions,
    correctionRequired: correctionSessions,
    rejectedInspections: rejectedSessions,
    deltaAlerts: readings.filter(r => r.ambientTemperature != null && (r.temperature - r.ambientTemperature) > 25).length,
  };

  // Team-wise stats
  const teamStats = TEAMS.map(teamName => {
    const teamSessions = sessions.filter(s => s.team.name === teamName);
    const teamReadings = readings.filter(r => r.session.team.name === teamName);
    const avg = teamReadings.length ? teamReadings.reduce((a, r) => a + r.temperature, 0) / teamReadings.length : 0;
    return {
      team: teamName,
      sessions: teamSessions.length,
      readings: teamReadings.length,
      submitted: teamReadings.filter(r => r.session.status === 'SUBMITTED').length,
      approved: teamReadings.filter(r => ['APPROVED', 'FINAL_APPROVED', 'LOCKED'].includes(r.session.status) || r.status === 'APPROVED').length,
      pending: teamReadings.filter(r => r.session.status === 'SUBMITTED' || r.status === 'PENDING').length,
      correctionRequired: teamReadings.filter(r => r.status === 'CORRECTION_REQUIRED' || r.session.status === 'CORRECTION_REQUIRED').length,
      rejected: teamReadings.filter(r => r.status === 'REJECTED' || r.session.status === 'REJECTED').length,
      avgTemperature: Number(avg.toFixed(2)),
    };
  });

  // Daily activity Mon-Sun of the period
  const dailyActivity = [];
  const cursor = new Date(periodStart);
  while (cursor <= periodEnd) {
    const dayKey = cursor.toISOString().slice(0, 10);
    dailyActivity.push({
      date: dayKey,
      label: cursor.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }),
      readings: readings.filter(r => r.session.inspectionDate.toISOString().slice(0, 10) === dayKey).length,
      sessions: sessions.filter(s => s.inspectionDate.toISOString().slice(0, 10) === dayKey).length,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  // Approval status doughnut
  const approvalStatus = [
    { name: 'Approved', value: readings.filter(r => r.status === 'APPROVED').length, color: '#16a34a' },
    { name: 'Pending', value: readings.filter(r => r.status === 'PENDING').length, color: '#2563eb' },
    { name: 'Correction Required', value: readings.filter(r => r.status === 'CORRECTION_REQUIRED').length, color: '#d97706' },
    { name: 'Rejected', value: readings.filter(r => r.status === 'REJECTED').length, color: '#dc2626' },
  ];

  return { sessions, readings, rakes: rakes.size, summary, teamStats, dailyActivity, approvalStatus, periodStart, periodEnd };
}

// ---------------- PDF ----------------
const COLORS = { primary: '#1e3a8a', accent: '#2563eb', grid: '#e5e7eb', text: '#111827', muted: '#6b7280' };
const TEAM_COLORS = { 'UNDER GEAR': '#2563eb', 'UPPER GEAR': '#0891b2', 'DMC': '#7c3aed' };

function drawBarChart(doc, x, y, w, h, labels, values, colors, title) {
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.text).text(title, x, y - 14);
  const pad = 30, baseY = y + h - pad, chartH = h - pad - 20;
  const max = Math.max(...values, 1);
  const slot = (w - 20) / labels.length;
  const barW = Math.min(slot * 0.6, 60);
  labels.forEach((label, i) => {
    const bx = x + 10 + i * slot + (slot - barW) / 2;
    const bh = (values[i] / max) * chartH;
    doc.rect(bx, baseY - bh, barW, bh).fill(colors[i % colors.length]);
    doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted)
      .text(String(values[i]), bx - 4, baseY - bh - 10, { width: barW + 8, align: 'center' });
    doc.fontSize(7).fillColor(COLORS.text)
      .text(label, bx - slot / 2, baseY + 4, { width: slot, align: 'center' });
  });
  doc.moveTo(x + 5, baseY).lineTo(x + w - 5, baseY).strokeColor('#9ca3af').lineWidth(0.5).stroke();
}

function drawLineChart(doc, x, y, w, h, labels, values, title) {
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.text).text(title, x, y - 14);
  const padL = 30, padB = 26, chartW = w - padL - 10, chartH = h - padB - 15;
  const baseX = x + padL, baseY = y + h - padB;
  const max = Math.max(...values, 1);
  doc.strokeColor(COLORS.grid).lineWidth(0.5);
  for (let i = 0; i <= 4; i++) {
    const gy = baseY - (chartH * i) / 4;
    doc.moveTo(baseX, gy).lineTo(baseX + chartW, gy).stroke();
    doc.font('Helvetica').fontSize(6).fillColor(COLORS.muted)
      .text(String(Math.round((max * i) / 4)), x + 2, gy - 3);
  }
  const pts = values.map((v, i) => ({
    x: baseX + (values.length === 1 ? chartW / 2 : (chartW * i) / (values.length - 1)),
    y: baseY - (v / max) * chartH,
  }));
  doc.strokeColor(COLORS.accent).lineWidth(1.5);
  doc.moveTo(pts[0].x, pts[0].y);
  pts.slice(1).forEach(p => doc.lineTo(p.x, p.y));
  doc.stroke();
  pts.forEach(p => doc.circle(p.x, p.y, 2.5).fill(COLORS.accent));
  labels.forEach((l, i) => {
    doc.fontSize(6).fillColor(COLORS.muted)
      .text(l, pts[i].x - 14, baseY + 4, { width: 28, align: 'center' });
  });
  doc.moveTo(baseX, baseY).lineTo(baseX + chartW, baseY).strokeColor('#9ca3af').stroke();
}

function drawDoughnut(doc, cx, cy, radius, segments, title) {
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.text).text(title, cx - 120, cy - radius - 30, { width: 240, align: 'center' });
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  let angle = -Math.PI / 2;
  segments.forEach(s => {
    const sweep = (s.value / total) * Math.PI * 2;
    doc.save().translate(cx, cy).rotate(angle);
    doc.moveTo(0, 0);
    // approximate arc with lines
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const a = (sweep * i) / steps;
      const px = Math.cos(a) * radius, py = Math.sin(a) * radius;
      i === 0 ? doc.lineTo(px, py) : doc.lineTo(px, py);
    }
    doc.lineTo(0, 0).fill(s.color).restore();
    angle += sweep;
  });
  doc.circle(cx, cy, radius * 0.55).fill('#ffffff');
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text)
    .text(String(total === 1 && segments.every(s => s.value === 0) ? 0 : segments.reduce((a, s) => a + s.value, 0)), cx - 20, cy - 8, { width: 40, align: 'center' });
  doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted).text('readings', cx - 20, cy + 6, { width: 40, align: 'center' });
  // legend
  let lx = cx + radius + 20, ly = cy - radius / 2;
  segments.forEach(s => {
    doc.rect(lx, ly, 8, 8).fill(s.color);
    doc.font('Helvetica').fontSize(8).fillColor(COLORS.text).text(`${s.name}: ${s.value}`, lx + 12, ly);
    ly += 16;
  });
}

async function generatePdf(data, reportCode) {
  const PDFDocument = require('pdfkit');
  const fileName = `${reportCode}.pdf`;
  const filePath = path.join(REPORTS_DIR, fileName);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  const fmt = d => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const { summary, teamStats, dailyActivity, approvalStatus, periodStart, periodEnd } = data;
  const companyName = process.env.COMPANY_NAME || 'MEMU Industrial Services';

  // Header
  doc.rect(0, 0, doc.page.width, 90).fill(COLORS.primary);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(companyName, 40, 25);
  doc.font('Helvetica').fontSize(13).text('MEMU Thermal Scanning Weekly Report', 40, 52);
  doc.fontSize(9).text(`Report ID: ${reportCode}   Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`, 40, 70);

  let y = 110;
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(14).text('1. Reporting Period', 40, y);
  y += 20;
  doc.font('Helvetica').fontSize(10).fillColor(COLORS.muted)
    .text(`${fmt(periodStart)}  to  ${fmt(periodEnd)}  (Monday - Sunday)`, 40, y);
  y += 30;

  // Summary table
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('2. Overall Inspection Summary', 40, y);
  y += 22;
  const summaryRows = [
    ['Total Rakes Inspected', summary.totalRakes],
    ['Total Inspection Sessions', summary.totalSessions],
    ['Total Inspection Points', summary.totalPoints],
    ['Total Temperature Readings', summary.totalReadings],
    ['Total Technicians Participated', summary.totalTechnicians],
    ['Completed Inspections', summary.completedInspections],
    ['Pending Supervisor Approvals', summary.pendingApprovals],
    ['Approved Inspections', summary.approvedInspections],
    ['Correction Required', summary.correctionRequired],
    ['Rejected Inspections', summary.rejectedInspections],
  ];
  summaryRows.forEach(([k, v], i) => {
    const rowY = y + i * 18;
    if (i % 2 === 0) doc.rect(40, rowY - 3, 515, 18).fill('#f3f4f6');
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(9)
      .text(k, 45, rowY, { width: 380 })
      .fillColor(COLORS.primary).font('Helvetica-Bold')
      .text(String(v), 430, rowY, { width: 60, align: 'right' });
  });
  y += summaryRows.length * 18 + 20;

  // Team-wise table
  if (y > 700) { doc.addPage(); y = 60; }
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('3. Team-wise Performance', 40, y);
  y += 22;
  const tCols = ['Team', 'Sessions', 'Readings', 'Approved', 'Pending', 'Corr. Req.', 'Rejected', 'Avg Temp (°C)'];
  const colX = [45, 160, 230, 300, 360, 420, 470, 520];
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
  doc.rect(40, y - 4, 515, 18).fill(COLORS.primary);
  tCols.forEach((c, i) => doc.text(c, colX[i], y, { width: 60 }));
  y += 20;
  teamStats.forEach((t, i) => {
    if (i % 2 === 0) doc.rect(40, y - 4, 515, 18).fill('#f3f4f6');
    doc.fillColor(COLORS.text).font('Helvetica').fontSize(8);
    [t.team, t.sessions, t.readings, t.approved, t.pending, t.correctionRequired, t.rejected, t.avgTemperature]
      .forEach((v, j) => doc.text(String(v), colX[j], y, { width: 60 }));
    y += 18;
  });
  y += 20;

  // Charts page
  doc.addPage();
  y = 60;
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('4. Charts', 40, y);
  y += 15;

  // Chart 1: team comparison (readings)
  drawBarChart(doc, 40, y + 10, 250, 170,
    teamStats.map(t => t.team.replace(' GEAR', '').replace('DMC', 'DMC')),
    teamStats.map(t => t.readings),
    teamStats.map(t => TEAM_COLORS[t.team] || COLORS.accent),
    'Chart 1: Team-wise Inspection Comparison (Readings)');
  // Chart 4: approval doughnut
  drawDoughnut(doc, 430, y + 95, 62, approvalStatus, 'Chart 4: Approval Status');
  y += 200;

  // Chart 2: daily activity line
  drawLineChart(doc, 40, y, 515, 170,
    dailyActivity.map(d => d.label),
    dailyActivity.map(d => d.readings),
    'Chart 2: Daily Inspection Activity (Readings per Day)');
  y += 190;

  // Chart 3: avg temperature bar + trend
  if (y > 650) { doc.addPage(); y = 60; }
  drawBarChart(doc, 40, y, 250, 170,
    teamStats.map(t => t.team.replace(' GEAR', '')),
    teamStats.map(t => t.avgTemperature),
    teamStats.map(t => TEAM_COLORS[t.team] || COLORS.accent),
    'Chart 3: Team-wise Average Temperature (°C)');
  drawLineChart(doc, 320, y, 235, 170,
    dailyActivity.map(d => d.label),
    dailyActivity.map(d => d.sessions),
    'Chart 5: Inspection Trend (Sessions per Day)');
  y += 200;

  // Pending approvals & corrections
  if (y > 640) { doc.addPage(); y = 60; }
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('5. Pending Approvals & Correction Required', 40, y);
  y += 20;
  const pendingSessions = data.sessions.filter(s => s.status === 'SUBMITTED');
  const corrSessions = data.sessions.filter(s => s.status === 'CORRECTION_REQUIRED');

  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.text).text('Pending Supervisor Approvals:', 45, y);
  y += 14;
  if (pendingSessions.length === 0) {
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text('None', 50, y); y += 14;
  } else {
    pendingSessions.slice(0, 15).forEach(s => {
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.text)
        .text(`• ${s.sessionCode} | Rake ${s.rake.rakeNumber} | ${s.team.name} | ${s.technician.name} | ${s.readings.length} readings | ${fmt(s.inspectionDate)}`, 50, y, { width: 500 });
      y += 12;
    });
  }
  y += 8;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.text).text('Correction Required:', 45, y);
  y += 14;
  if (corrSessions.length === 0) {
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text('None', 50, y); y += 14;
  } else {
    corrSessions.slice(0, 15).forEach(s => {
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.text)
        .text(`• ${s.sessionCode} | Rake ${s.rake.rakeNumber} | ${s.team.name} | ${s.technician.name} | ${fmt(s.inspectionDate)}`, 50, y, { width: 500 });
      y += 12;
    });
  }
  y += 15;

  // Observations
  if (y > 700) { doc.addPage(); y = 60; }
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('6. Important Observations', 40, y);
  y += 20;
  const obs = [];
  if (summary.totalReadings === 0) obs.push('No inspection readings were recorded during this reporting period.');
  if (summary.pendingApprovals > 0) obs.push(`${summary.pendingApprovals} inspection session(s) are awaiting supervisor approval.`);
  if (summary.correctionRequired > 0) obs.push(`${summary.correctionRequired} inspection session(s) require correction before approval.`);
  const maxTempTeam = teamStats.reduce((a, b) => (a.avgTemperature > b.avgTemperature ? a : b), teamStats[0]);
  if (maxTempTeam && maxTempTeam.avgTemperature > 0) obs.push(`${maxTempTeam.team} recorded the highest average temperature (${maxTempTeam.avgTemperature} °C).`);
  const minTempTeam = teamStats.reduce((a, b) => (a.avgTemperature < b.avgTemperature ? a : b), teamStats[0]);
  if (minTempTeam && minTempTeam.avgTemperature > 0 && minTempTeam !== maxTempTeam) obs.push(`${minTempTeam.team} recorded the lowest average temperature (${minTempTeam.avgTemperature} °C).`);
  if (obs.length === 0) obs.push('All inspections during the period were completed and approved without pending actions.');
  obs.forEach(o => {
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.text).text(`• ${o}`, 45, y, { width: 510 });
    y += 14;
  });
  y += 10;

  // Final summary
  doc.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.text).text('7. Final Summary', 40, y);
  y += 20;
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.text)
    .text(`During ${fmt(periodStart)} – ${fmt(periodEnd)}, ${summary.totalSessions} inspection session(s) covering ${summary.totalRakes} rake(s) and ${summary.totalReadings} temperature reading(s) were recorded across ${summary.totalTechnicians} technician(s). ${summary.approvedInspections} session(s) were approved, ${summary.pendingApprovals} await approval, ${summary.correctionRequired} require correction, and ${summary.rejectedInspections} were rejected.`, 45, y, { width: 510 });
  y += 40;
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    .text('This report was generated automatically by the MEMU Thermal Scanning Management System. PostgreSQL is the primary data source; Google Sheets is a synchronized reporting layer.', 40, y, { width: 515, align: 'center' });

  doc.end();
  await new Promise((resolve, reject) => { stream.on('finish', resolve); stream.on('error', reject); });
  return { fileName, filePath: `reports/${fileName}` };
}

// ---------------- EXCEL ----------------
async function generateExcel(data, reportCode) {
  const ExcelJS = require('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MEMU Thermal Scanning Management System';
  workbook.created = new Date();

  const headerStyle = {
    font: { bold: true, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } },
    alignment: { vertical: 'middle', horizontal: 'center' },
  };
  const fmt = d => (d instanceof Date ? d.toLocaleDateString('en-IN') : d);

  function styleSheet(ws, widths) {
    ws.columns.forEach((c, i) => { c.width = widths[i] || 15; });
    const header = ws.getRow(1);
    header.eachCell(cell => { cell.style = headerStyle; });
    header.height = 20;
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }

  const { summary, teamStats, dailyActivity, approvalStatus, sessions, readings, periodStart, periodEnd } = data;

  // Sheet 1: Overall Summary
  const ws1 = workbook.addWorksheet('Overall Summary');
  ws1.addRow(['MEMU Thermal Scanning - Report Summary']);
  ws1.addRow(['Report ID', reportCode]);
  ws1.addRow(['Period', `${fmt(periodStart)} to ${fmt(periodEnd)}`]);
  ws1.addRow(['Generated', new Date().toLocaleString('en-IN')]);
  ws1.addRow([]);
  ws1.addRow(['Metric', 'Value']);
  Object.entries({
    'Total Rakes Inspected': summary.totalRakes,
    'Total Inspection Sessions': summary.totalSessions,
    'Total Inspection Points': summary.totalPoints,
    'Total Temperature Readings': summary.totalReadings,
    'Total Technicians Participated': summary.totalTechnicians,
    'Completed Inspections': summary.completedInspections,
    'Pending Supervisor Approvals': summary.pendingApprovals,
    'Approved Inspections': summary.approvedInspections,
    'Correction Required': summary.correctionRequired,
    'Rejected Inspections': summary.rejectedInspections,
    'Delta-T Alerts (>25°C)': summary.deltaAlerts,
  }).forEach(([k, v]) => ws1.addRow([k, v]));
  styleSheet(ws1, [40, 20]);
  ws1.getRow(1).font = { bold: true, size: 14 };

  // Sheets 2-4: team sheets
  teamStats.forEach(t => {
    const ws = workbook.addWorksheet(t.team.substring(0, 31));
    ws.addRow(['Team', t.team]);
    ws.addRow(['Metric', 'Value']);
    ['sessions', 'readings', 'submitted', 'approved', 'pending', 'correctionRequired', 'rejected', 'avgTemperature'].forEach(k => {
      ws.addRow([k, t[k]]);
    });
    styleSheet(ws, [30, 20]);
  });

  // Sheet 5: Detailed Inspection Records
  const ws5 = workbook.addWorksheet('Detailed Records');
  ws5.addRow(['S.No.', 'Inspection ID', 'Reading ID', 'Inspection Date', 'Rake Number', 'Team', 'Point ID', 'Max Temp (°C)', 'Ambient Temp (°C)', 'Delta T (°C)', 'Alert Status', 'Technician', 'Entry Time', 'Submission Time', 'Submission Status', 'Supervisor', 'Approval Status', 'Approval Time', 'Remarks', 'Entry Remark']);
  readings.forEach((r, i) => {
    ws5.addRow([
      i + 1, r.session.sessionCode, r.readingCode, fmt(r.session.inspectionDate),
      r.session.rake.rakeNumber, r.session.team.name, r.point.pointCode,
      r.temperature, r.ambientTemperature ?? '',
      r.ambientTemperature != null ? Number((r.temperature - r.ambientTemperature).toFixed(1)) : '',
      r.ambientTemperature != null ? (() => { const d = Number((r.temperature - r.ambientTemperature).toFixed(1)); return d > 25 ? 'ALERT' : d === 25 ? 'WARNING' : 'NORMAL'; })() : '',
      r.technician?.name || r.session.technician.name,
      r.entryTimestamp, r.session.submittedAt || '', r.session.status,
      r.approvedBy?.name || '', r.status, r.approvedAt || '', r.supervisorRemark || '',
      r.entryRemark || '',
    ]);
  });
  styleSheet(ws5, [7, 18, 20, 14, 14, 14, 12, 13, 15, 11, 12, 20, 20, 20, 16, 18, 16, 20, 30, 30]);
  ws5.autoFilter = { from: 'A1', to: `T${readings.length + 1}` };

  // Sheet 6: Approval Status
  const ws6 = workbook.addWorksheet('Approval Status');
  ws6.addRow(['Status', 'Readings Count']);
  approvalStatus.forEach(s => ws6.addRow([s.name, s.value]));
  ws6.addRow([]);
  ws6.addRow(['Session Status', 'Count']);
  const sessionStatusCounts = {};
  sessions.forEach(s => { sessionStatusCounts[s.status] = (sessionStatusCounts[s.status] || 0) + 1; });
  Object.entries(sessionStatusCounts).forEach(([k, v]) => ws6.addRow([k, v]));
  styleSheet(ws6, [30, 18]);

  // Sheet 7: Daily Inspection Activity
  const ws7 = workbook.addWorksheet('Daily Activity');
  ws7.addRow(['Date', 'Day', 'Inspection Sessions', 'Readings Entered']);
  dailyActivity.forEach(d => {
    ws7.addRow([d.date, new Date(d.date).toLocaleDateString('en-IN', { weekday: 'long' }), d.sessions, d.readings]);
  });
  styleSheet(ws7, [14, 15, 20, 18]);

  const fileName = `${reportCode}.xlsx`;
  const filePath = path.join(REPORTS_DIR, fileName);
  await workbook.xlsx.writeFile(filePath);
  return { fileName, filePath: `reports/${fileName}` };
}

// ---------------- Orchestrator ----------------
async function generateReport({ periodStart, periodEnd, reportType = 'CUSTOM', generatedById = null, sendEmail = true }) {
  const reportCode = `RPT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Prevent duplicate generation for identical period+type within 10 minutes
  const dup = await db.weeklyReport.findFirst({
    where: {
      reportType, periodStart, periodEnd,
      createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
    },
  });
  if (dup) return dup;

  const data = await buildReportData(periodStart, periodEnd);
  const report = await db.weeklyReport.create({
    data: {
      reportCode,
      reportType,
      periodStart,
      periodEnd,
      generatedById,
      totalSessions: data.summary.totalSessions,
      totalReadings: data.summary.totalReadings,
      totalRakes: data.summary.totalRakes,
      status: 'GENERATED',
    },
  });

  try {
    const pdf = await generatePdf(data, reportCode);
    const excel = await generateExcel(data, reportCode);
    // Store file bytes in the DB as well — hosting filesystems are ephemeral,
    // so downloads/emails must not depend on the local reports/ directory.
    const [pdfData, excelData] = await Promise.all([
      fs.promises.readFile(pdf.filePath),
      fs.promises.readFile(excel.filePath),
    ]);
    await db.weeklyReport.update({
      where: { id: report.id },
      data: { pdfPath: pdf.filePath, excelPath: excel.filePath, pdfData, excelData },
    });
    report.pdfPath = pdf.filePath;
    report.excelPath = excel.filePath;
    report.pdfData = pdfData;
    report.excelData = excelData;
  } catch (e) {
    console.error('[report] file generation failed:', e);
    await db.weeklyReport.update({ where: { id: report.id }, data: { status: 'FAILED' } });
    throw e;
  }

  if (sendEmail) {
    const { sendReportEmail } = require('./mailer');
    await sendReportEmail(report.id);
  }
  return db.weeklyReport.findUnique({ where: { id: report.id }, include: { emailLogs: true } });
}

module.exports = { buildReportData, generateReport, generatePdf, generateExcel };
