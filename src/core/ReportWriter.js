/**
 * @file Report writer: ReportModel -> the "Monthly Comparison Report" tab.
 *
 * Two halves:
 *   - buildReportLayout_(model, cfg): PURE. Decides every value and every style as matrices.
 *     Covered by tests/reportWriter.test.js.
 *   - writeReport_(ss, model, cfg): applies that layout with a small, fixed number of bulk calls
 *     (one setValues for all values, one call per style matrix).
 *
 * It only ever touches its own tab, recognised by developer metadata: a user tab with
 * the same name is never overwritten.
 */

/** Presentation constants (colours by meaning, widths, indentation). */
function reportTheme_() {
  return {
    colors: { bad: '#c5221f', good: '#188038', text: '#202124', muted: '#5f6368' },
    backgrounds: { header: '#e8eaed', block: '#f1f3f4', none: '#ffffff' },
    fontSizes: { title: 14, subtitle: 9, body: 10 },
    columnWidths: [320, 115, 115, 115, 95, 130],
    indent: { headline: '   ', detail: '      ' },
    headers: ['Category', 'Actual', 'Planned', 'Variance', 'Variance %', 'Status'],
    blocks: [
      { type: 'expense', title: 'Expenses', totalLabel: 'Total expenses' },
      { type: 'income', title: 'Income', totalLabel: 'Total income' },
      { type: 'savings', title: 'Savings & Debt Repayment', totalLabel: 'Total savings & debt repayment' }
    ]
  };
}

/**
 * An error whose message is safe and useful to show to the user as-is.
 * @param {string} message
 * @returns {Error}
 */
function reportWriteError_(message) {
  const error = new Error(message);
  error.name = 'ReportWriteError';
  return error;
}

/**
 * Turns the report model into matrices of values and styles, row by row.
 * Category rows carry real numbers (never formatted strings); explanation lines sit in
 * column A only, so they overflow across the empty cells to their right.
 * @param {Object} model ReportModel
 * @param {Object} cfg configuration
 * @returns {Object} layout: values, numberFormats, fontWeights, fontStyles, fontColors,
 *          backgrounds, fontSizes (all numRows x numCols), plus richText runs, borders,
 *          headerRow, columnWidths, numRows, numCols
 */
function buildReportLayout_(model, cfg) {
  const theme = reportTheme_();
  const numCols = theme.headers.length;
  const rows = [];
  const add = (kind, cells, extra) => {
    const values = cells.slice(0, numCols);
    while (values.length < numCols) values.push('');
    rows.push(Object.assign({ kind: kind, values: values, tone: 'neutral' }, extra));
  };
  const pctCell = (pct) => (pct === null || pct === undefined ? '—' : pct);

  add('title', [model.title]);
  add('subtitle', [model.subtitle]);
  add('summary', [model.summary]);
  add('blank', []);
  add('header', theme.headers);
  const headerRow = rows.length;

  theme.blocks.forEach((block) => {
    const results = model.results.filter((r) => r.type === block.type);
    if (!results.length) return;
    add('block', [block.title]);

    results.forEach((r) => {
      add('category', [r.name, r.actual, r.planned, r.variance, pctCell(r.variancePct), r.statusLabel],
        { tone: r.tone, significant: r.significant });

      const hasHeadline = r.status !== 'DATA_ERROR';
      r.explanation.forEach((line, i) => {
        if (hasHeadline && i === 0) {
          add('headline', [theme.indent.headline + line]);
          return;
        }
        const driver = hasHeadline ? r.drivers[i - 1] : undefined;
        const text = theme.indent.detail + line;
        if (driver) {
          const start = theme.indent.detail.length + 2; // after "- "
          add('driver', [text], { tone: r.tone, bold: [start, start + driver.name.length] });
        } else {
          add('note', [text]);
        }
      });
    });

    const t = model.totals[block.type];
    add('total', [block.totalLabel, t.actual, t.planned, t.variance, pctCell(t.variancePct), '']);
    add('blank', []);
  });

  if (model.warnings.length) {
    add('warningsHeader', ['Data warnings']);
    model.warnings.forEach((w) => add('warning', [theme.indent.headline + '- ' + w]));
  }

  const toneColor = (tone) => (tone === 'bad' ? theme.colors.bad : tone === 'good' ? theme.colors.good : theme.colors.text);
  const boldKinds = { title: true, header: true, block: true, total: true, warningsHeader: true };
  const tableKinds = { header: true, category: true, total: true };

  const layout = {
    values: [], numberFormats: [], fontWeights: [], fontStyles: [], fontColors: [], backgrounds: [], fontSizes: [],
    horizontalAlignments: [],
    richText: [], borders: { top: [], bottom: [] }, headerRow: headerRow,
    columnWidths: theme.columnWidths, numRows: rows.length, numCols: numCols
  };

  rows.forEach((row, index) => {
    const sheetRow = index + 1;
    layout.values.push(row.values);
    layout.numberFormats.push(row.values.map((v, col) => {
      if (typeof v !== 'number') return '@'; // plain text: labels are stored literally, never parsed as formulas
      return col === 4 ? cfg.CURRENCY.percentFormat : cfg.CURRENCY.numberFormat;
    }));
    layout.fontWeights.push(row.values.map((_, col) =>
      (boldKinds[row.kind] || (row.kind === 'category' && row.significant && col === 0)) ? 'bold' : 'normal'));
    layout.fontStyles.push(row.values.map(() => (row.kind === 'headline' || row.kind === 'subtitle' ? 'italic' : 'normal')));
    layout.fontColors.push(row.values.map((_, col) => {
      if (row.kind === 'subtitle' || row.kind === 'note' || row.kind === 'warning') return theme.colors.muted;
      if (row.kind === 'driver') return toneColor(row.tone);
      if (row.kind === 'category' && col >= 3) return toneColor(row.tone); // Variance, Variance %, Status
      return theme.colors.text;
    }));
    layout.backgrounds.push(row.values.map(() =>
      row.kind === 'header' ? theme.backgrounds.header : row.kind === 'block' ? theme.backgrounds.block : theme.backgrounds.none));
    layout.fontSizes.push(row.values.map(() =>
      row.kind === 'title' ? theme.fontSizes.title : row.kind === 'subtitle' ? theme.fontSizes.subtitle : theme.fontSizes.body));
    // Numeric columns (Actual..Variance %) right-aligned in table rows, so headers and '—' line up with numbers.
    layout.horizontalAlignments.push(row.values.map((_, col) =>
      (tableKinds[row.kind] && col >= 1 && col <= 4) ? 'right' : 'left'));
    if (row.bold) layout.richText.push({ row: sheetRow, text: row.values[0], start: row.bold[0], end: row.bold[1] });
    if (row.kind === 'header') layout.borders.bottom.push(sheetRow);
    if (row.kind === 'total') layout.borders.top.push(sheetRow);
  });
  return layout;
}

/**
 * Whether a tab was created by this tool.
 * @returns {boolean}
 */
function isOwnReportSheet_(sheet, cfg) {
  return sheet.getDeveloperMetadata().some((m) =>
    m.getKey() === cfg.REPORT_METADATA_KEY && m.getValue() === cfg.REPORT_METADATA_VALUE);
}

/**
 * Returns an empty report tab: ours reset in place, or a new one right after the source tab.
 * Refuses (before changing anything) when a same-named tab was not created by this tool.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function prepareReportSheet_(ss, cfg) {
  const existing = ss.getSheetByName(cfg.REPORT_SHEET);
  if (existing) {
    if (!isOwnReportSheet_(existing, cfg)) {
      throw reportWriteError_(cfg.UI.foreignReportSheet.replace('{name}', cfg.REPORT_SHEET));
    }
    const filter = existing.getFilter();
    if (filter) filter.remove();
    existing.getBandings().forEach((banding) => banding.remove());
    existing.clearConditionalFormatRules();
    existing.clear();
    existing.setFrozenRows(0);
    existing.setFrozenColumns(0);
    return existing;
  }
  const source = ss.getSheetByName(cfg.SOURCE_SHEET);
  const sheet = source ? ss.insertSheet(cfg.REPORT_SHEET, source.getIndex()) : ss.insertSheet(cfg.REPORT_SHEET);
  sheet.addDeveloperMetadata(cfg.REPORT_METADATA_KEY, cfg.REPORT_METADATA_VALUE);
  return sheet;
}

/**
 * Bolds each driver's name inside its explanation line ("Resalta el o los conceptos…").
 * One setRichTextValues call per contiguous group of driver lines, i.e. per significant category.
 */
function applyDriverHighlights_(sheet, layout) {
  if (!layout.richText.length) return;
  const bold = SpreadsheetApp.newTextStyle().setBold(true).build();
  const groups = [];
  layout.richText.forEach((run) => {
    const last = groups[groups.length - 1];
    if (last && run.row === last[last.length - 1].row + 1) last.push(run);
    else groups.push([run]);
  });
  groups.forEach((group) => {
    const rich = group.map((run) => [SpreadsheetApp.newRichTextValue().setText(run.text).setTextStyle(run.start, run.end, bold).build()]);
    sheet.getRange(group[0].row, 1, group.length, 1).setRichTextValues(rich);
  });
}

/**
 * Writes the report tab. The layout is computed first (pure, cannot fail half-way on the sheet);
 * the ownership check runs before the first change.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} model ReportModel
 * @param {Object} cfg configuration
 * @returns {GoogleAppsScript.Spreadsheet.Sheet} the report tab
 */
function writeReport_(ss, model, cfg) {
  const layout = buildReportLayout_(model, cfg);
  const sheet = prepareReportSheet_(ss, cfg);

  if (sheet.getMaxRows() < layout.numRows) sheet.insertRowsAfter(sheet.getMaxRows(), layout.numRows - sheet.getMaxRows());
  if (sheet.getMaxColumns() < layout.numCols) sheet.insertColumnsAfter(sheet.getMaxColumns(), layout.numCols - sheet.getMaxColumns());

  const range = sheet.getRange(1, 1, layout.numRows, layout.numCols);
  range.setNumberFormats(layout.numberFormats); // before values, so text cells are stored as plain text
  range.setValues(layout.values);
  range.setFontWeights(layout.fontWeights);
  range.setFontStyles(layout.fontStyles);
  range.setFontColors(layout.fontColors);
  range.setBackgrounds(layout.backgrounds);
  range.setFontSizes(layout.fontSizes);
  range.setHorizontalAlignments(layout.horizontalAlignments);
  applyDriverHighlights_(sheet, layout);

  layout.borders.bottom.forEach((row) => sheet.getRange(row, 1, 1, layout.numCols).setBorder(null, null, true, null, null, null));
  layout.borders.top.forEach((row) => sheet.getRange(row, 1, 1, layout.numCols).setBorder(true, null, null, null, null, null));
  layout.columnWidths.forEach((width, i) => sheet.setColumnWidth(i + 1, width));
  sheet.setFrozenRows(layout.headerRow);
  ss.setActiveSheet(sheet);
  return sheet;
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildReportLayout_, writeReport_, prepareReportSheet_, isOwnReportSheet_, reportTheme_ };
}
