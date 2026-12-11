/**
 * Write-side test double: a spreadsheet whose sheets and ranges record every method call,
 * so tests can assert WHAT was written, in WHICH order, and how many API calls it took.
 * Also installs minimal SpreadsheetApp rich-text builders on `global`.
 */

function installSpreadsheetAppStub() {
  global.SpreadsheetApp = {
    newTextStyle: () => {
      const style = {};
      const builder = { setBold: (b) => { style.bold = b; return builder; }, build: () => style };
      return builder;
    },
    newRichTextValue: () => {
      const value = { runs: [] };
      const builder = {
        setText: (t) => { value.text = t; return builder; },
        setTextStyle: (start, end, style) => { value.runs.push({ start, end, style }); return builder; },
        build: () => value
      };
      return builder;
    }
  };
}

/**
 * @param {{existingReport?:('own'|'foreign'|null), cfg:Object}} options
 */
function recordingSpreadsheet(options) {
  const { existingReport = null, cfg } = options;
  const calls = [];
  const sheets = [];

  function makeSheet(name, metadata) {
    const sheet = {
      name,
      metadata: metadata || [],
      getName: () => name,
      getIndex: () => sheets.indexOf(sheet) + 1,
      getDeveloperMetadata: () => sheet.metadata.map(([k, v]) => ({ getKey: () => k, getValue: () => v })),
      addDeveloperMetadata: (k, v) => { sheet.metadata.push([k, v]); calls.push({ sheet: name, method: 'addDeveloperMetadata', args: [k, v] }); },
      getMaxRows: () => 1000,
      getMaxColumns: () => 26,
      getFilter: () => null,
      getBandings: () => [],
      getRange: (row, col, numRows, numCols) => rangeProxy(name, [row, col, numRows || 1, numCols || 1])
    };
    ['clear', 'clearConditionalFormatRules', 'setFrozenRows', 'setFrozenColumns', 'setColumnWidth',
      'insertRowsAfter', 'insertColumnsAfter'].forEach((method) => {
      sheet[method] = (...args) => { calls.push({ sheet: name, method, args }); };
    });
    return sheet;
  }

  function rangeProxy(sheetName, at) {
    const proxy = new Proxy({}, {
      get: (_, method) => (...args) => { calls.push({ sheet: sheetName, method, args, at }); return proxy; }
    });
    return proxy;
  }

  sheets.push(makeSheet('Cover'));
  sheets.push(makeSheet(cfg.SOURCE_SHEET));
  if (existingReport === 'own') sheets.push(makeSheet(cfg.REPORT_SHEET, [[cfg.REPORT_METADATA_KEY, cfg.REPORT_METADATA_VALUE]]));
  if (existingReport === 'foreign') sheets.push(makeSheet(cfg.REPORT_SHEET));

  return {
    calls,
    sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n, index) => {
      const sheet = makeSheet(n);
      sheets.splice(index === undefined ? sheets.length : index, 0, sheet);
      calls.push({ method: 'insertSheet', args: [n, index] });
      return sheet;
    },
    setActiveSheet: (s) => { calls.push({ method: 'setActiveSheet', args: [s.name] }); },
    getSpreadsheetTimeZone: () => 'America/Los_Angeles',
    writes: (method) => calls.filter((c) => c.method === method)
  };
}

module.exports = { recordingSpreadsheet, installSpreadsheetAppStub };
