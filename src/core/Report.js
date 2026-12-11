/**
 * @file Report orchestration: reader -> engine -> writer.
 *
 * The order is the safety guarantee: everything is read and validated first; the
 * spreadsheet is only modified by the writer, after the source sheet was read successfully,
 * and the writer itself checks the target tab before its first change.
 */

/**
 * Generates the Monthly Comparison Report in the given spreadsheet.
 * No UI, no session, no locks here: the caller (shell) owns those.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} cfg configuration (getConfig_())
 * @param {Date=} now generation time (injectable for tests); defaults to the current time
 * @returns {{sheetName:string, stats:{categories:number, significant:number, warnings:number}}}
 */
function generateReport_(ss, cfg, now) {
  const data = readBudget_(ss, cfg);
  const timeZone = ss.getSpreadsheetTimeZone();
  const nowStr = Utilities.formatDate(now || new Date(), timeZone, 'yyyy-MM-dd HH:mm') + ' (' + timeZone + ')';
  const model = buildReportModel_(data, cfg, nowStr);
  const sheet = writeReport_(ss, model, cfg);
  return { sheetName: sheet.getName(), stats: model.stats };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { generateReport_ };
}
