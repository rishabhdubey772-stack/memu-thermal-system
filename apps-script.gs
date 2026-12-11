/**
 * MEMU Thermal Scanning — Google Sheets sync endpoint.
 *
 * HOW TO INSTALL (one time, ~3 minutes):
 *  1. Open your spreadsheet: MEMU THERMAL SCANNING MASTER DATABASE
 *  2. Menu: Extensions → Apps Script
 *  3. Delete the default code, paste this ENTIRE file, Save.
 *  4. Click Deploy → New deployment → type: Web app
 *       - Execute as: Me
 *       - Who has access: Anyone
 *     → Deploy → copy the Web app URL.
 *  5. Give me the URL (or paste it into server/.env as GOOGLE_APPS_SCRIPT_URL).
 *
 * The script upserts rows keyed on "Reading ID" — re-syncs update in place,
 * never duplicate.
 */

const SHEET_NAME = 'Master';
const HEADERS = [
  'S.No.', 'Inspection ID', 'Reading ID', 'Inspection Date', 'Rake Number', 'Team',
  'Point ID', 'Temperature (°C)', 'Technician Name', 'Entry Time', 'Submission Time',
  'Submission Status', 'Supervisor Name', 'Approval Status', 'Approval Time', 'Supervisor Remarks'
];

const SHEET_ID = '1fgptHIgrH21d524qX3esslx34nxFbIe8YFQbe26Jbu0';

function getSheet() {
  // Works both container-bound (Extensions → Apps Script) and standalone
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { /* standalone */ }
  if (!ss) ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  } else {
    // Ensure header row exists
    const h = sh.getRange(1, 1, 1, HEADERS.length).getValues()[0];
    if (h.join('|') !== HEADERS.join('|')) {
      sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
        .setFontWeight('bold').setBackground('#1e3a8a').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const sh = getSheet();
    const lastRow = sh.getLastRow();

    // Payload: { readingCode, headers:[15 cols without S.No.], row:[15 values] }
    const readingCode = body.readingCode;
    const rowValues = [''].concat(body.row || []); // col A S.No. filled below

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
      sh.getRange(targetRow, 1, 1, HEADERS.length).setValues([rowValues]);
    } else {
      sh.getRange(targetRow, 1, 1, HEADERS.length).setValues([rowValues]);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, row: targetRow }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'MEMU Thermal Sheets Sync', time: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}
