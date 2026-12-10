/** @OnlyCurrentDoc */
/**
 * AISO Hub ⇄ personnel sheet: the workbook's doorbell (#aiso-personnel step 4).
 *
 * Add it inside the workbook, signed in as the account that owns it:
 * Extensions → Apps Script, replace what is there with this file, Save.
 * Reload the sheet, then AISO Hub → Turn on sync. Google asks to allow it the
 * first time. If that page says "unable to open the file" (Google's bug when
 * several Google accounts are signed in), open the workbook in a browser
 * window signed in to that one account only.
 *
 * It can reach only this workbook (the line at the top), and it sends no
 * cell values and no sign-in. On every edit, paste, row insert or delete it
 * tells the Hub "this workbook changed" (and which Hub ids were on the edited
 * rows); the Hub then reads the sheet itself and syncs both ways. Every five
 * minutes it rings once more, so nothing is missed. The Hub acts only on tabs
 * already linked in the Hub, so a ring for any other tab (Sheet1) does nothing.
 *
 * Tabs are linked in the Hub, never from here: Admin Panel, Personnel, a
 * concert, "Link the personnel sheet". AISO Hub → Link a tab in the Hub opens
 * that screen. The Hub keeps a locked "Hub" tab in this workbook: each linked
 * tab, its last sync, and the rows to look at.
 *
 * Source of truth: docs/aiso-sheet-sync.gs in the Hub's repository.
 */
var HUB = 'https://us-central1-aisymphony-hub.cloudfunctions.net/sheetEdited';
var PERSONNEL = 'https://app.aisymphonyorchestra.org/director/personnel';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('AISO Hub')
    .addItem('Link a tab in the Hub…', 'openHub')
    .addItem('Sync now', 'syncNow')
    .addSeparator()
    .addItem('Turn on sync (once per workbook)', 'connect')
    .addToUi();
}

/** Installs the three triggers (under the account that runs this) and rings once. */
function connect() {
  var ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('edited').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('changed').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('ring').timeBased().everyMinutes(5).create();
  say_('Sync is on for this workbook.\n\n' + ring());
}

/** An edit or a paste: which tab, and the Hub ids on the edited rows. */
function edited(e) {
  var sheet = e.range.getSheet();
  post_(sheet.getSheetId(), idsIn_(sheet, e.range));
}

/** Rows or columns added or removed, a sort, a new tab: ring for the whole workbook. */
function changed(e) {
  if (e && (e.changeType === 'FORMAT' || e.changeType === 'EDIT')) return; // edits ring through edited()
  post_(null, []);
}

function ring() { return post_(null, []); }

function syncNow() { say_(ring()); }

/** The menu: a small window with a link to the Hub's Personnel screen. */
function openHub() {
  var html = '<p style="font:14px Arial,sans-serif">Tabs are linked in the Hub: Admin Panel, Personnel, a concert, "Link the personnel sheet". '
    + 'Copy this tab\'s address from the address bar first.</p>'
    + '<p style="font:14px Arial,sans-serif"><a href="' + PERSONNEL + '" target="_blank" rel="noopener">Open Personnel in the Hub</a></p>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(420).setHeight(160), 'Link a tab in the Hub');
}

function say_(message) {
  try { SpreadsheetApp.getUi().alert(message); } catch (err) { Logger.log(message); }
}

function idsIn_(sheet, range) {
  var top = sheet.getRange(1, 1, Math.min(10, sheet.getMaxRows()), sheet.getLastColumn() || 1).getValues();
  for (var r = 0; r < top.length; r++) {
    for (var c = 0; c < top[r].length; c++) {
      if (String(top[r][c]).trim().toLowerCase() === 'hub id') {
        var rows = Math.min(range.getNumRows(), 500);
        return sheet.getRange(range.getRow(), c + 1, rows, 1).getValues()
          .map(function (x) { return String(x[0]).trim(); })
          .filter(function (x) { return /^[A-Za-z0-9]{10,40}$/.test(x); });
      }
    }
  }
  return [];
}

/** The doorbell: which workbook (and tab) changed, and the Hub ids on the edited rows. Nothing else. */
function post_(sheetId, ids) {
  var body = { spreadsheetId: SpreadsheetApp.getActive().getId(), ids: ids };
  if (sheetId !== null) body.sheetId = sheetId;
  var res = UrlFetchApp.fetch(HUB, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify(body),
  });
  var out = {};
  try { out = JSON.parse(res.getContentText()); } catch (err) { out = {}; }
  if (res.getResponseCode() !== 200 || !out.ok) return 'The Hub said: ' + (out.message || ('it answered ' + res.getResponseCode()));
  return out.linked
    ? 'The Hub is syncing this workbook. The Hub tab shows how it went.'
    : 'No tab of this workbook is linked in the Hub yet. Link one there: AISO Hub, Link a tab in the Hub.';
}
