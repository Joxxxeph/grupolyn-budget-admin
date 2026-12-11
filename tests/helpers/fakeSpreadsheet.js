/**
 * Minimal, read-only stand-in for the SpreadsheetApp objects the reader uses, built from a
 * CSV export of the sheet (display values). It converts each display value into what
 * Range.getValues() would return for that cell, and it counts reads so tests can enforce
 * the "read in bulk" rule. It has no write methods: any write attempt fails loudly.
 */
const fs = require('fs');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Display text -> getValues() value: accounting numbers, "-" zeros and percentages become numbers. */
function toValue(display) {
  const s = display.trim();
  if (s === '') return '';
  if (s === '-') return 0;
  const accounting = /^(\()?\$?([\d,]+(?:\.\d+)?)\)?$/.exec(s);
  if (accounting) return (accounting[1] ? -1 : 1) * Number(accounting[2].replace(/,/g, ''));
  const signed = /^-\$?([\d,]+(?:\.\d+)?)$/.exec(s);
  if (signed) return -Number(signed[1].replace(/,/g, ''));
  const pct = /^(-?[\d.]+)%$/.exec(s);
  if (pct) return Number(pct[1]) / 100;
  return display;
}

class FakeSheet {
  constructor(name, display, numberFormat) {
    this.name = name;
    this.display = display;            // 2-D array of display strings (row 1 = index 0)
    this.numberFormat = numberFormat;
    this.reads = { getValues: 0, getDisplayValues: 0 };
  }

  getName() { return this.name; }

  getIndex() { return 2; } // "Monthly Budget" is the 2nd tab in the template

  getLastRow() { return this.display.length; }

  /** Supports getRange(row, col, numRows?, numCols?) and getRange('A1'). */
  getRange(rowOrA1, col, numRows, numCols) {
    if (typeof rowOrA1 === 'string') {
      const m = /^([A-Z]+)(\d+)$/.exec(rowOrA1);
      const c = m[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      return new FakeRange(this, Number(m[2]), c, 1, 1);
    }
    return new FakeRange(this, rowOrA1, col, numRows || 1, numCols || 1);
  }

  cellDisplay(row, col) {
    const r = this.display[row - 1];
    return r && r[col - 1] !== undefined ? r[col - 1] : '';
  }
}

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    Object.assign(this, { sheet, row, col, numRows, numCols });
  }

  matrix(fn) {
    return Array.from({ length: this.numRows }, (_, i) =>
      Array.from({ length: this.numCols }, (_, j) => fn(this.sheet.cellDisplay(this.row + i, this.col + j))));
  }

  getValues() { this.sheet.reads.getValues++; return this.matrix(toValue); }

  getDisplayValues() { this.sheet.reads.getDisplayValues++; return this.matrix((d) => d); }

  getNumberFormat() { return this.sheet.numberFormat; }
}

/**
 * @param {string} csvPath CSV export of the sheet
 * @param {{sheetName?:string, numberFormat?:string, edits?:Object<string,string>}} options
 *        edits: A1 -> display text, to simulate user changes (e.g. { F81: 'abc' })
 */
function fakeSpreadsheetFromCsv(csvPath, options) {
  const opts = Object.assign({ sheetName: 'Monthly Budget', numberFormat: 'General', edits: {} }, options);
  const display = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  Object.entries(opts.edits).forEach(([a1, text]) => {
    const m = /^([A-Z]+)(\d+)$/.exec(a1);
    const c = m[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    const r = Number(m[2]);
    while (display.length < r) display.push([]);
    display[r - 1][c - 1] = text;
  });
  const sheet = new FakeSheet(opts.sheetName, display, opts.numberFormat);
  return {
    sheet,
    getSheetByName: (name) => (name === sheet.name ? sheet : null)
  };
}

module.exports = { fakeSpreadsheetFromCsv, toValue };
