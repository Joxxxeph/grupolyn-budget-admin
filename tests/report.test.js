/**
 * generateReport_ wires reader -> engine -> writer through Apps Script's shared global scope,
 * so the test publishes those functions on `global`, exactly as Apps Script does.
 */
const path = require('path');
const reader = require('../src/core/BudgetReader');
const engine = require('../src/core/VarianceEngine');
const writer = require('../src/core/ReportWriter');
const { getConfig_ } = require('../src/Config');
const { fakeSpreadsheetFromCsv } = require('./helpers/fakeSpreadsheet');
const { recordingSpreadsheet, installSpreadsheetAppStub } = require('./helpers/recordingSpreadsheet');

Object.assign(global, reader, engine, writer);
global.Utilities = { formatDate: (date, tz, pattern) => '2026-12-11 10:30' };
installSpreadsheetAppStub();
const { generateReport_ } = require('../src/core/Report');

const cfg = getConfig_();
const CSV = path.join(__dirname, 'fixtures', 'monthly-budget.csv');

/** A spreadsheet that reads like the real template and records writes like the writer double. */
function templateSpreadsheet(options) {
  const readSide = fakeSpreadsheetFromCsv(CSV, options);
  const writeSide = recordingSpreadsheet({ cfg });
  return Object.assign({}, writeSide, {
    getSheetByName: (name) => (name === cfg.SOURCE_SHEET ? readSide.getSheetByName(name) : writeSide.getSheetByName(name))
  });
}

describe('generateReport_ (reader -> engine -> writer)', () => {
  test('generates the January report and returns its stats', () => {
    const ss = templateSpreadsheet();
    expect(generateReport_(ss, cfg)).toEqual({
      sheetName: cfg.REPORT_SHEET,
      stats: { categories: 16, significant: 10, warnings: 0 }
    });
    const values = ss.writes('setValues')[0].args[0];
    expect(values[1][0]).toContain('Generated: 2026-12-11 10:30 (America/Los_Angeles)');
  });

  test('MT-12: if the source tab is missing, nothing at all is written', () => {
    const ss = templateSpreadsheet({ sheetName: 'Renamed budget' });
    expect(() => generateReport_(ss, cfg)).toThrow('Sheet "Monthly Budget" not found. No changes were made.');
    expect(ss.calls).toEqual([]);
  });
});
