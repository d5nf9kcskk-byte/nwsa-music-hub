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
 * cell values and no sign-in. On every edit, paste, format change, row insert or delete it
 * tells the Hub "this workbook (or this tab) changed", and nothing else; the
 * Hub then reads the sheet itself, a few seconds later, and syncs both ways.
 * Every five minutes it rings once for the whole workbook, so nothing is missed. The Hub acts
 * only on tabs already linked in the Hub, so a ring for any other tab
 * (Sheet1) does nothing.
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

/** An edit or a paste: which tab. */
function edited(e) {
  post_(e.range.getSheet().getSheetId());
}

/**
 * Rows or columns added or removed, a sort, a new tab, a format change: ring
 * for the tab in front (the whole workbook if none). A format change rings
 * too: turning a typed date into a Sheets date, or a number into money,
 * changes what the cell reads, and onEdit never sees it.
 */
function changed(e) {
  if (e && e.changeType === 'EDIT') return; // edits ring through edited()
  var sheet = null;
  try { sheet = e.source.getActiveSheet(); } catch (err) { sheet = null; }
  post_(sheet ? sheet.getSheetId() : null);
}

function ring() { return post_(null); }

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

/** The doorbell: which workbook (and tab) changed. Nothing else. */
function post_(sheetId) {
  var body = { spreadsheetId: SpreadsheetApp.getActive().getId() };
  if (sheetId !== null) body.sheetId = sheetId;
  var res = UrlFetchApp.fetch(HUB, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify(body),
  });
  var out = {};
  try { out = JSON.parse(res.getContentText()); } catch (err) { out = {}; }
  if (res.getResponseCode() !== 200 || !out.ok) return 'The Hub said: ' + (out.message || ('it answered ' + res.getResponseCode()));
  return 'The Hub has it. Linked tabs sync in a few seconds; the Hub tab shows how it went. '
    + 'No Hub tab? Link a tab first: AISO Hub, Link a tab in the Hub.';
}
