/**
 * READ-ONLY template audit. Run from the Apps Script editor.
 * Copy the whole Execution log into docs/template-structure.md.
 */
function auditTemplateStructure() {
  var SOURCE_SHEET = 'Monthly Budget';
  var MAX_ROWS = 250;
  var MAX_COLS = 20;
  var SKIP_FORMATS = { '': true, 'General': true, '0.###############': true };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var out = [];

  out.push('# TEMPLATE AUDIT: ' + ss.getName());
  out.push('Locale: ' + ss.getSpreadsheetLocale() + ' | TimeZone: ' + ss.getSpreadsheetTimeZone());

  out.push('', '## Sheets');
  ss.getSheets().forEach(function (s) {
    out.push('- "' + s.getName() + '" lastRow=' + s.getLastRow() + ' lastCol=' + s.getLastColumn() +
      ' frozenRows=' + s.getFrozenRows() + ' frozenCols=' + s.getFrozenColumns() +
      ' hidden=' + s.isSheetHidden());
  });

  out.push('', '## Named ranges');
  var named = ss.getNamedRanges();
  if (!named.length) out.push('(none)');
  named.forEach(function (n) {
    var r = n.getRange();
    out.push('- ' + n.getName() + ' = ' + r.getSheet().getName() + '!' + r.getA1Notation());
  });

  var sh = ss.getSheetByName(SOURCE_SHEET);
  if (!sh) {
    out.push('', '!! Sheet "' + SOURCE_SHEET + '" NOT FOUND. Check exact names above.');
    flushAudit_(out);
    return;
  }

  var nRows = Math.min(Math.max(sh.getLastRow(), 1), MAX_ROWS);
  var nCols = Math.min(Math.max(sh.getLastColumn(), 1), MAX_COLS);
  var range = sh.getRange(1, 1, nRows, nCols);
  var values = range.getValues();
  var display = range.getDisplayValues();
  var formulas = range.getFormulas();
  var formats = range.getNumberFormats();
  var weights = range.getFontWeights();
  var backgrounds = range.getBackgrounds();
  var validations = range.getDataValidations();

  out.push('', '## "' + SOURCE_SHEET + '" scanned A1:' + colLetter_(nCols) + nRows +
    ' (real size ' + sh.getLastRow() + 'x' + sh.getLastColumn() + ')');
  out.push('Frozen rows: ' + sh.getFrozenRows() +
    ' | Conditional format rules: ' + sh.getConditionalFormatRules().length);

  out.push('', '### Merged ranges');
  var merged = range.getMergedRanges();
  if (!merged.length) out.push('(none)');
  merged.forEach(function (m) { out.push('- ' + m.getA1Notation()); });

  out.push('', '### Data validations (possible period selectors)');
  var dvFound = false;
  for (var r = 0; r < nRows; r++) {
    for (var c = 0; c < nCols; c++) {
      var dv = validations[r][c];
      if (!dv) continue;
      dvFound = true;
      var crit = dv.getCriteriaValues().map(function (v) {
        return (v && typeof v.getA1Notation === 'function') ? ('range:' + v.getA1Notation()) : v;
      });
      out.push('- ' + colLetter_(c + 1) + (r + 1) + ' type=' + dv.getCriteriaType() +
        ' criteria=' + JSON.stringify(crit).slice(0, 200));
    }
  }
  if (!dvFound) out.push('(none)');

  out.push('', '### Row groups');
  var groupsFound = false;
  for (var gr = 1; gr <= nRows; gr++) {
    try {
      var depth = sh.getRowGroupDepth(gr);
      if (depth > 0) { out.push('- row ' + gr + ' depth=' + depth); groupsFound = true; }
    } catch (e) { /* not supported in this context */ }
  }
  if (!groupsFound) out.push('(none)');

  out.push('', '### Non-empty cells by row');
  out.push('Legend: {type, b=bold, bg=background, fmt=number format, f=formula}');
  for (var i = 0; i < nRows; i++) {
    var parts = [];
    for (var j = 0; j < nCols; j++) {
      if (display[i][j] === '' && formulas[i][j] === '') continue;
      var v = values[i][j];
      var tags = [v instanceof Date ? 'date' : typeof v];
      if (weights[i][j] === 'bold') tags.push('b');
      if (backgrounds[i][j] && backgrounds[i][j] !== '#ffffff') tags.push('bg=' + backgrounds[i][j]);
      if (!SKIP_FORMATS[formats[i][j]]) tags.push('fmt=' + formats[i][j]);
      if (formulas[i][j]) tags.push('f=' + formulas[i][j]);
      parts.push(colLetter_(j + 1) + ':' + JSON.stringify(display[i][j]) + ' {' + tags.join(', ') + '}');
    }
    if (parts.length) out.push('R' + (i + 1) + ' | ' + parts.join(' | '));
  }

  if (sh.getLastRow() > MAX_ROWS || sh.getLastColumn() > MAX_COLS) {
    out.push('', '!! Sheet is larger than the scan window. Increase MAX_ROWS/MAX_COLS and rerun if data continues.');
  }
  flushAudit_(out);
}

function flushAudit_(lines) {
  var chunk = [];
  var size = 0;
  lines.forEach(function (line) {
    if (size + line.length > 7000 && chunk.length) {
      console.log(chunk.join('\n'));
      chunk = [];
      size = 0;
    }
    chunk.push(line);
    size += line.length + 1;
  });
  if (chunk.length) console.log(chunk.join('\n'));
}

function colLetter_(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}