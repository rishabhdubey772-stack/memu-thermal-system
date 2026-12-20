/**
 * MEMU Thermal Scanning — Google Sheets sync endpoint.
 *
 * HOW TO INSTALL (one time, ~3 minutes):
 *  1. Open your spreadsheet: MEMU THERMAL SCANNING MASTER DATABASE
 *  2. Menu: Extensions → Apps Script
 *  3. Delete the default code, paste this ENTIRE file, Save.
 *  4. Click Deploy → Manage deployments → ✏️ → Version: New version → Deploy
 *     (keeps the same /exec URL — no need to send it again)
 *
 * The script upserts rows keyed on "Reading ID" — re-syncs update in place,
 * never duplicate. Column layout matches server HEADERS (19 columns).
 */

const SHEET_NAME = 'Master';
const HEADERS = [
  'S.No.', 'Inspection ID', 'Reading ID', 'Inspection Date', 'Rake Number', 'Team',
  'Point ID', 'Max Temp (°C)', 'Ambient Temp (°C)', 'Delta T (°C)', 'Alert Status',
  'Technician Name', 'Entry Time', 'Submission Time',
  'Submission Status', 'Supervisor Name', 'Approval Status', 'Approval Time', 'Supervisor Remarks', 'Entry Remark'
];

const SHEET_ID = '1fgptHIgrH21d524qX3esslx34nxFbIe8YFQbe26Jbu0';

// Shared secret — must match REPORT_EMAIL_SECRET in the server .env.
// Prevents strangers from using this webhook to send email / write rows.
const REPORT_EMAIL_SECRET = 'e3sc54rl9awijz0mqxogd71p8hbk6ntf';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Sends a report email via MailApp (Gmail of the account that deployed this
// script). Attachments arrive as base64 in the POST body.
function sendReportEmail(body) {
  const attachments = (body.attachments || []).map(a =>
    Utilities.newBlob(Utilities.base64Decode(a.base64), a.contentType || 'application/octet-stream', a.filename)
  );
  MailApp.sendEmail({
    to: body.to,
    subject: body.subject,
    htmlBody: body.html || body.text || '',
    attachments: attachments,
  });
  return jsonOut({ ok: true, via: 'mailapp', messageId: 'mailapp-' + Date.now() });
}

function styleHeader(sh) {
  sh.getRange(1, 1, 1, HEADERS.length)
    .setValues([HEADERS])
    .setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
  sh.setFrozenRows(1);
}

function getSheet() {
  // Works both container-bound (Extensions → Apps Script) and standalone
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { /* standalone */ }
  if (!ss) ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    styleHeader(sh);
  } else {
    // Ensure header row matches current layout (extends columns if needed)
    const h = sh.getRange(1, 1, 1, HEADERS.length).getValues()[0];
    if (h.join('|') !== HEADERS.join('|')) styleHeader(sh);
  }
  return sh;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    // Shared-secret check — rejects requests that don't carry REPORT_EMAIL_SECRET.
    if (body.secret !== REPORT_EMAIL_SECRET) return jsonOut({ ok: false, error: 'bad-secret' });
    if (body.action === 'email') return sendReportEmail(body);
    const sh = getSheet();
    const lastRow = sh.getLastRow();

    // Payload: { readingCode, headers:[18 cols without S.No.], row:[18 values] }
    const readingCode = body.readingCode;
    const rowValues = [''].concat(body.row || []);
    // Pad/truncate to header width so setValues never fails on size mismatch
    while (rowValues.length < HEADERS.length) rowValues.push('');
    rowValues.length = HEADERS.length;

    // Find existing row by Reading ID in column C
    let targetRow = -1;
    if (lastRow > 1) {
      const codes = sh.getRange(2, 3, lastRow - 1, 1).getValues(); // column C
      for (let i = 0; i < codes.length; i++) {
        if (codes[i][0] === readingCode) { targetRow = i + 2; break; }
      }
    }

    if (targetRow === -1) {
      targetRow = lastRow + 1;
      rowValues[0] = targetRow - 1; // S.No.
    }
    sh.getRange(targetRow, 1, 1, HEADERS.length).setValues([rowValues]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, row: targetRow }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'MEMU Thermal Sheets Sync', time: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}
