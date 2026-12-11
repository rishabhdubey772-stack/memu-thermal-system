const db = require('../lib/prisma');
const fs = require('fs');
const path = require('path');

/**
 * Email delivery service.
 * Supports two authorized sending methods (configured via env):
 *  1. Gmail API OAuth2: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GMAIL_SENDER
 *  2. SMTP relay (e.g. Gmail app password or corporate relay): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 *
 * No credentials are stored in source code. Delivery is logged in EmailDeliveryLog
 * and retried safely; a report is never marked SENT until every recipient is accepted.
 */

let transporter = null;
let gmailClient = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;
  const nodemailer = require('nodemailer');
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

async function getGmailClient() {
  if (gmailClient) return gmailClient;
  const { clientId, clientSecret, refreshToken } = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
  };
  if (!clientId || !clientSecret || !refreshToken) return null;
  try {
    const { google } = require('googleapis');
    const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
    oauth2.setCredentials({ refresh_token: refreshToken });
    gmailClient = google.gmail({ version: 'v1', auth: oauth2 });
    return gmailClient;
  } catch (e) {
    console.error('[mailer] gmail init failed:', e.message);
    return null;
  }
}

function emailConfigured() {
  return Boolean(getTransporter() || (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN));
}

function buildHtmlBody(report, data) {
  const fmt = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const teamRows = data.teamStats.map(t => `
    <tr>
      <td style="padding:6px;border:1px solid #ddd">${t.team}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.sessions}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.readings}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.approved}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.pending}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.correctionRequired}</td>
      <td style="padding:6px;border:1px solid #ddd;text-align:center">${t.avgTemperature} °C</td>
    </tr>`).join('');

  return `
  <div style="font-family:Arial,sans-serif;max-width:700px;margin:auto;color:#111">
    <div style="background:#1e3a8a;color:#fff;padding:20px;border-radius:8px 8px 0 0">
      <h2 style="margin:0">MEMU Thermal Scanning Management System</h2>
      <p style="margin:4px 0 0">Weekly Inspection Report</p>
    </div>
    <div style="border:1px solid #ddd;border-top:none;padding:20px;border-radius:0 0 8px 8px">
      <p>Dear Supervisor,</p>
      <p>Please find attached the weekly MEMU Thermal Scanning Inspection Report.</p>
      <p><b>Reporting Period:</b> ${fmt(report.periodStart)} – ${fmt(report.periodEnd)} (Previous Monday to Sunday)</p>
      <p><b>Report ID:</b> ${report.reportCode}</p>
      <h3>Overall Summary</h3>
      <table style="border-collapse:collapse;width:100%;font-size:14px">
        <tr><td style="padding:6px;border:1px solid #ddd">Total Rakes Inspected</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.totalRakes}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Total Inspection Sessions</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.totalSessions}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Total Temperature Readings</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.totalReadings}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Pending Supervisor Approvals</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.pendingApprovals}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Approved Inspections</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.approvedInspections}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Correction Required</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.correctionRequired}</b></td></tr>
        <tr><td style="padding:6px;border:1px solid #ddd">Rejected Inspections</td><td style="padding:6px;border:1px solid #ddd;text-align:center"><b>${data.summary.rejectedInspections}</b></td></tr>
      </table>
      <h3>Team-wise Performance</h3>
      <table style="border-collapse:collapse;width:100%;font-size:13px">
        <tr style="background:#1e3a8a;color:#fff">
          <th style="padding:6px;border:1px solid #ddd">Team</th><th style="padding:6px;border:1px solid #ddd">Sessions</th>
          <th style="padding:6px;border:1px solid #ddd">Readings</th><th style="padding:6px;border:1px solid #ddd">Approved</th>
          <th style="padding:6px;border:1px solid #ddd">Pending</th><th style="padding:6px;border:1px solid #ddd">Corr. Req.</th>
          <th style="padding:6px;border:1px solid #ddd">Avg Temp</th>
        </tr>
        ${teamRows}
      </table>
      <p style="margin-top:16px">The report includes:</p>
      <ul>
        <li>Overall inspection performance.</li>
        <li>Team-wise inspection comparison.</li>
        <li>Daily inspection activity.</li>
        <li>Temperature analysis.</li>
        <li>Approval status.</li>
        <li>Pending supervisor approvals.</li>
        <li>Correction-required records.</li>
      </ul>
      <p>Please review the attached <b>Weekly_Report.pdf</b> and <b>Weekly_Data.xlsx</b>.</p>
      <p>Regards,<br>MEMU Thermal Scanning Management System</p>
    </div>
  </div>`;
}

function emailSubject(report) {
  const end = new Date(report.periodEnd).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `MEMU Thermal Scanning – Weekly Inspection Report (Week Ending: ${end.split('/').reverse().join('-')})`;
}

async function sendViaSmtp(to, subject, html, attachments) {
  const transport = getTransporter();
  if (!transport) throw new Error('SMTP not configured.');
  const info = await transport.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    html,
    attachments,
  });
  return info.messageId || 'smtp-accepted';
}

async function sendViaGmailApi(to, subject, html, attachments) {
  const gmail = await getGmailClient();
  if (!gmail) throw new Error('Gmail API not configured.');
  const sender = process.env.GMAIL_SENDER;
  const boundary = 'memu_boundary_' + Date.now();
  const enc = s => Buffer.from(s).toString('base64url');

  let raw = `From: MEMU Thermal System <${sender}>\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n`;
  raw += `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(html).toString('base64')}\r\n`;
  for (const att of attachments) {
    raw += `--${boundary}\r\nContent-Type: application/octet-stream; name="${att.filename}"\r\nContent-Disposition: attachment; filename="${att.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${att.content.toString('base64')}\r\n`;
  }
  raw += `--${boundary}--\r\n`;

  const res = await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw: Buffer.from(raw).toString('base64url') },
  });
  return res.data.id;
}

async function sendOneEmail(recipient, subject, html, attachments) {
  // Prefer Gmail API, fall back to SMTP
  const gmail = await getGmailClient();
  if (gmail) return sendViaGmailApi(recipient, subject, html, attachments);
  return sendViaSmtp(recipient, subject, html, attachments);
}

async function sendReportEmail(reportId, { force = false } = {}) {
  const report = await db.weeklyReport.findUnique({
    where: { id: reportId },
    include: { emailLogs: true },
  });
  if (!report) throw new Error('Report not found.');
  if (!report.pdfPath && !report.excelPath) throw new Error('Report files missing.');

  // Dedupe: skip recipients already SENT for this report unless forced
  const alreadySent = new Set(report.emailLogs.filter(l => l.status === 'SENT').map(l => l.recipient));
  const recipients = await db.reportRecipient.findMany({ where: { active: true } });
  const targets = recipients.filter(r => force || !alreadySent.has(r.email));

  if (targets.length === 0) {
    return { message: 'No pending recipients (already delivered or none configured).', sent: 0, failed: 0 };
  }
  if (!emailConfigured()) {
    // Log failure but do not throw — generation still succeeds
    for (const t of targets) {
      await db.emailDeliveryLog.create({
        data: { reportId: report.id, recipient: t.email, status: 'FAILED', subject: emailSubject(report), errorMessage: 'Email provider not configured (set Gmail OAuth or SMTP env vars).' },
      });
    }
    await db.weeklyReport.update({ where: { id: report.id }, data: { status: 'FAILED' } });
    return { message: 'Email provider not configured; delivery logged as failed.', sent: 0, failed: targets.length };
  }

  const { buildReportData } = require('./reportService');
  const data = await buildReportData(report.periodStart, report.periodEnd);
  const html = buildHtmlBody(report, data);
  const subject = emailSubject(report);

  const attachments = [];
  if (report.pdfPath && fs.existsSync(path.join(__dirname, '..', '..', report.pdfPath))) {
    attachments.push({
      filename: 'Weekly_Report.pdf',
      path: path.join(__dirname, '..', '..', report.pdfPath),
    });
  }
  if (report.excelPath && fs.existsSync(path.join(__dirname, '..', '..', report.excelPath))) {
    attachments.push({
      filename: 'Weekly_Data.xlsx',
      path: path.join(__dirname, '..', '..', report.excelPath),
    });
  }

  // nodemailer accepts {path}; gmail api path needs content — normalize to content buffers
  const normalized = attachments.map(a => ({ filename: a.filename, content: fs.readFileSync(a.path) }));

  let sent = 0, failed = 0;
  for (const t of targets) {
    const maxRetries = 3;
    let lastErr = null, delivered = false, messageId = null;
    for (let attempt = 1; attempt <= maxRetries && !delivered; attempt++) {
      try {
        // sendOneEmail expects nodemailer-style attachments for SMTP; adapt per transport
        const gmail = await getGmailClient();
        messageId = gmail
          ? await sendViaGmailApi(t.email, subject, html, normalized)
          : await sendViaSmtp(t.email, subject, html, normalized);
        delivered = true;
      } catch (e) {
        lastErr = e.message;
        await new Promise(r => setTimeout(r, 2000 * attempt));
      }
    }
    await db.emailDeliveryLog.create({
      data: {
        reportId: report.id,
        recipient: t.email,
        status: delivered ? 'SENT' : 'FAILED',
        subject,
        sentAt: delivered ? new Date() : null,
        retryCount: delivered ? 0 : maxRetries,
        errorMessage: delivered ? null : lastErr,
        messageId,
      },
    });
    if (delivered) sent++; else failed++;
  }

  const newStatus = failed === 0 ? 'SENT' : sent > 0 ? 'PARTIAL' : 'FAILED';
  await db.weeklyReport.update({
    where: { id: report.id },
    data: { status: newStatus, emailSentAt: sent > 0 ? new Date() : null, retryCount: { increment: 1 } },
  });
  return { message: `Delivery complete: ${sent} sent, ${failed} failed.`, sent, failed };
}

module.exports = { sendReportEmail, emailConfigured };
