/**
 * @file Public API of the "LyN Budget Core" library (bonus, see docs/deployment.md).
 *
 * The library contains src/core + src/Config.js, copied by deploy/build.js. In a library, only
 * functions WITHOUT a trailing underscore are visible to client scripts, so this file is the
 * whole public surface. No PropertiesService, CacheService or LockService here: their
 * library-side stores would be shared by every client.
 */

/**
 * Generates the Monthly Comparison Report in the given spreadsheet.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet=} ss the client spreadsheet (defaults to the active one)
 * @param {Object=} cfg full configuration from the client shell; defaults to this library's own
 * @returns {{sheetName:string, stats:{categories:number, significant:number, warnings:number}}}
 */
function generateReport(ss, cfg) {
  return generateReport_(ss || SpreadsheetApp.getActiveSpreadsheet(), cfg || getConfig_());
}

/**
 * Default configuration, so a client can start from it and override a few values.
 * @returns {Object}
 */
function getDefaultConfig() {
  return getConfig_();
}
