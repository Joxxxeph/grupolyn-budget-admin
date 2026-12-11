const { buildReportLayout_, writeReport_, reportTheme_ } = require('../src/core/ReportWriter');
const { buildReportModel_, analyzeCategory_ } = require('../src/core/VarianceEngine');
const { getConfig_ } = require('../src/Config');
const { recordingSpreadsheet, installSpreadsheetAppStub } = require('./helpers/recordingSpreadsheet');
const sample = require('./fixtures/budget-data.sample.json');

const cfg = getConfig_();
const theme = reportTheme_();
const NOW = '2026-12-11 10:30 (America/Los_Angeles)';
const januaryModel = buildReportModel_(sample, cfg, NOW);

/** Finds the first row whose column A contains `text`; returns its 0-based index. */
const rowOf = (layout, text) => layout.values.findIndex((r) => String(r[0]).includes(text));

describe('buildReportLayout_ (pure)', () => {
  const layout = buildReportLayout_(januaryModel, cfg);

  test('every style matrix has the same shape as the values', () => {
    ['numberFormats', 'fontWeights', 'fontStyles', 'fontColors', 'backgrounds', 'fontSizes', 'horizontalAlignments'].forEach((key) => {
      expect(layout[key]).toHaveLength(layout.numRows);
      layout[key].forEach((row) => expect(row).toHaveLength(layout.numCols));
    });
    layout.values.forEach((row) => expect(row).toHaveLength(6));
  });

  test('title, subtitle, summary, then the frozen header row', () => {
    expect(layout.values[0][0]).toBe('Monthly Budget Comparison');
    expect(layout.values[1][0]).toBe('Period: Jan 2025 (1/1/2025 – 1/31/2025) · View: Current · Generated: ' + NOW + ' · Threshold: ±15%');
    expect(layout.values[2][0]).toBe('10 of 16 categories show a significant variance (±15% or more).');
    expect(layout.values[layout.headerRow - 1]).toEqual(['Category', 'Actual', 'Planned', 'Variance', 'Variance %', 'Status']);
    expect(layout.headerRow).toBe(5);
  });

  test('blocks appear in order: expenses, income, savings & debt', () => {
    const order = ['Expenses', 'Income', 'Savings & Debt Repayment'].map((t) => layout.values.findIndex((r) => r[0] === t));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test('category rows hold real numbers, never formatted strings', () => {
    const food = layout.values[rowOf(layout, 'Food & Supplies')];
    expect(food).toEqual(['Food & Supplies', 4301.42, 3540, 761.42, expect.any(Number), 'Over budget']);
    expect(food[4]).toBeCloseTo(0.2151, 4);
  });

  test('significant categories get their explanation right below, indented', () => {
    const i = rowOf(layout, 'Food & Supplies');
    expect(layout.values[i + 1][0]).toBe(theme.indent.headline + 'Food & Supplies is over budget by 21.5%.');
    expect(layout.values[i + 2][0]).toBe(theme.indent.detail + '- Grocery: $3,345.45 (Actual) vs $2,300 (Planned)');
    expect(layout.values[i + 3][0]).toBe('Medical');
  });

  test('non-significant categories have no explanation lines', () => {
    const i = rowOf(layout, 'Shelter');
    expect(layout.values[i][5]).toBe('Within threshold');
    expect(layout.values[i + 1][0]).toBe('Food & Supplies');
  });

  test('driver names are bolded inside their line ("Resalta")', () => {
    const run = layout.richText.find((r) => r.text.includes('Grocery'));
    expect(run.text.slice(run.start, run.end)).toBe('Grocery');
    expect(layout.richText).toHaveLength(14); // 1+1+1+1+2+1+3+2+1+1 driver lines across the 10 significant categories
  });

  test('colours follow meaning: overspend red, extra income green, savings neutral', () => {
    const color = (name) => layout.fontColors[rowOf(layout, name)][5];
    expect(color('Food & Supplies')).toBe(theme.colors.bad);       // expense over budget
    expect(color('Medical')).toBe(theme.colors.good);              // expense under budget
    expect(color('Other Income')).toBe(theme.colors.good);         // income above plan
    expect(color('Person 1')).toBe(theme.colors.bad);              // income below plan
    expect(layout.fontColors[layout.values.findIndex((r) => r[0] === 'Savings')][5]).toBe(theme.colors.text);
  });

  test('totals per block match the template grand totals', () => {
    const total = (label) => layout.values.find((r) => r[0] === label);
    expect(total('Total expenses').slice(1, 3)).toEqual([14514.17, 15031.75]);
    expect(total('Total income').slice(1, 3)).toEqual([19925, 20800]);
    expect(total('Total savings & debt repayment').slice(1, 3)).toEqual([5298.9, 5460.84]);
  });

  test('number formats: currency for amounts, percent for Variance %, plain text elsewhere', () => {
    const fmt = layout.numberFormats[rowOf(layout, 'Food & Supplies')];
    expect(fmt).toEqual(['@', cfg.CURRENCY.numberFormat, cfg.CURRENCY.numberFormat, cfg.CURRENCY.numberFormat, cfg.CURRENCY.percentFormat, '@']);
  });

  test('a label that looks like a formula is stored as plain text', () => {
    const model = buildReportModel_({ period: 'P', warnings: [], categories: [
      { name: '=IMPORTXML("http://x")', type: 'expense', row: 9, planned: 1, actual: 1, items: [], subtotal: null, dataErrors: [] }
    ] }, cfg, NOW);
    const l = buildReportLayout_(model, cfg);
    const i = rowOf(l, '=IMPORTXML');
    expect(l.numberFormats[i][0]).toBe('@');
  });

  test('unplanned categories show an em dash instead of a percentage, aligned like the numbers', () => {
    const i = rowOf(layout, 'Person 2');
    expect(layout.values[i][4]).toBe('—');
    expect(layout.horizontalAlignments[i]).toEqual(['left', 'right', 'right', 'right', 'right', 'left']);
  });

  test('numeric headers are right-aligned; explanation lines stay left so they overflow', () => {
    expect(layout.horizontalAlignments[layout.headerRow - 1]).toEqual(['left', 'right', 'right', 'right', 'right', 'left']);
    const headline = rowOf(layout, 'Food & Supplies') + 1;
    expect(layout.horizontalAlignments[headline].every((a) => a === 'left')).toBe(true);
  });

  test('warnings get their own section at the end', () => {
    const model = Object.assign({}, januaryModel, { warnings: ['Row 69 has amounts but no label; it was ignored.'] });
    const l = buildReportLayout_(model, cfg);
    expect(l.values[l.numRows - 2][0]).toBe('Data warnings');
    expect(l.values[l.numRows - 1][0]).toBe(theme.indent.headline + '- Row 69 has amounts but no label; it was ignored.');
  });

  test('data issues are listed under their category, in muted text', () => {
    const broken = analyzeCategory_({ name: 'Food', type: 'expense', row: 72, planned: 1, actual: 2, items: [], subtotal: null,
      dataErrors: ['F81 (not a number: "abc")'] }, cfg);
    const model = Object.assign({}, januaryModel, { results: [broken] });
    const l = buildReportLayout_(model, cfg);
    const i = rowOf(l, 'Food');
    expect(l.values[i + 1][0]).toBe(theme.indent.detail + '- Data issue: F81 (not a number: "abc").');
    expect(l.fontColors[i + 1][0]).toBe(theme.colors.muted);
  });
});

describe('writeReport_ (applies the layout)', () => {
  beforeAll(installSpreadsheetAppStub);

  test('first run: creates the tab right after the source tab and tags it as ours', () => {
    const ss = recordingSpreadsheet({ cfg });
    writeReport_(ss, januaryModel, cfg);
    expect(ss.writes('insertSheet')[0].args).toEqual([cfg.REPORT_SHEET, 2]);
    expect(ss.writes('addDeveloperMetadata')[0].args).toEqual([cfg.REPORT_METADATA_KEY, cfg.REPORT_METADATA_VALUE]);
    expect(ss.sheets.map((s) => s.name)).toEqual(['Cover', cfg.SOURCE_SHEET, cfg.REPORT_SHEET]);
  });

  test('writes all values with ONE setValues call and freezes the header', () => {
    const ss = recordingSpreadsheet({ cfg });
    writeReport_(ss, januaryModel, cfg);
    const setValues = ss.writes('setValues');
    expect(setValues).toHaveLength(1);
    expect(setValues[0].args[0]).toHaveLength(buildReportLayout_(januaryModel, cfg).numRows);
    expect(ss.writes('setFrozenRows').pop().args).toEqual([5]);
    expect(ss.writes('setActiveSheet')[0].args).toEqual([cfg.REPORT_SHEET]);
  });

  test('text formats are applied before values (labels stay literal)', () => {
    const ss = recordingSpreadsheet({ cfg });
    writeReport_(ss, januaryModel, cfg);
    const methods = ss.calls.map((c) => c.method);
    expect(methods.indexOf('setNumberFormats')).toBeLessThan(methods.indexOf('setValues'));
  });

  test('second run (idempotent): reuses its own tab, clears it first, creates nothing new', () => {
    const ss = recordingSpreadsheet({ cfg, existingReport: 'own' });
    writeReport_(ss, januaryModel, cfg);
    const methods = ss.calls.map((c) => c.method);
    expect(ss.writes('insertSheet')).toHaveLength(0);
    expect(methods.indexOf('clear')).toBeLessThan(methods.indexOf('setValues'));
    expect(ss.sheets.filter((s) => s.name === cfg.REPORT_SHEET)).toHaveLength(1);
  });

  test('a same-named tab that is not ours is never touched (MT-13)', () => {
    const ss = recordingSpreadsheet({ cfg, existingReport: 'foreign' });
    expect(() => writeReport_(ss, januaryModel, cfg)).toThrow(
      'A sheet named "Monthly Comparison Report" exists and was not created by this tool. Rename it and try again.');
    expect(ss.calls).toEqual([]);
  });

  test('driver highlights: one rich-text call per significant category', () => {
    const ss = recordingSpreadsheet({ cfg });
    writeReport_(ss, januaryModel, cfg);
    const rich = ss.writes('setRichTextValues');
    expect(rich).toHaveLength(10);
    const grocery = rich.flatMap((c) => c.args[0].flat()).find((v) => v.text.includes('Grocery'));
    expect(grocery.runs).toEqual([{ start: 8, end: 15, style: { bold: true } }]);
  });
});
