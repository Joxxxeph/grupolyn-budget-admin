/**
 * @file Report orchestration: reader -> engine -> output (the report tab or a client email draft).
 *
 * The order is the safety guarantee: everything is read and validated first; the
 * spreadsheet is only modified by the writer, after the source sheet was read successfully,
 * and the writer itself checks the target tab before its first change. The email draft does
 * not modify the spreadsheet at all.
 */

/**
 * Reads the source tab and analyses it. Nothing is modified.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} cfg configuration (getConfig_())
 * @param {Date=} now generation time (injectable for tests); defaults to the current time
 * @returns {Object} ReportModel
 */
function readReportModel_(ss, cfg, now) {
  const data = readBudget_(ss, cfg);
  const timeZone = ss.getSpreadsheetTimeZone();
  const nowStr = Utilities.formatDate(now || new Date(), timeZone, 'yyyy-MM-dd HH:mm') + ' (' + timeZone + ')';
  return buildReportModel_(data, cfg, nowStr);
}

/**
 * Generates the Monthly Comparison Report in the given spreadsheet.
 * No UI, no session, no locks here: the caller (shell) owns those.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} cfg configuration (getConfig_())
 * @param {Date=} now generation time (injectable for tests)
 * @returns {{sheetName:string, stats:{categories:number, significant:number, warnings:number}}}
 */
function generateReport_(ss, cfg, now) {
  const model = readReportModel_(ss, cfg, now);
  const sheet = writeReport_(ss, model, cfg);
  return { sheetName: sheet.getName(), stats: model.stats };
}

/**
 * Creates a Gmail draft for the client with the month's summary. It is only a draft:
 * nothing is sent, and the spreadsheet is not modified.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} cfg configuration (getConfig_())
 * @param {string} recipient the client's email address (validated by the caller)
 * @param {Date=} now generation time (injectable for tests)
 * @returns {{recipient:string, subject:string, stats:{categories:number, significant:number, warnings:number}}}
 */
function createReportDraft_(ss, cfg, recipient, now) {
  const model = readReportModel_(ss, cfg, now);
  const email = buildEmailDraft_(model, cfg);
  GmailApp.createDraft(recipient, email.subject, email.body, { htmlBody: email.htmlBody });
  return { recipient: recipient, subject: email.subject, stats: model.stats };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { readReportModel_, generateReport_, createReportDraft_ };
}
