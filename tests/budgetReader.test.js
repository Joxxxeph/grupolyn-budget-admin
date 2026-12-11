const path = require('path');
const { readBudget_, assertLayoutConfigured_, parseAmount_, columnIndex_ } = require('../src/core/BudgetReader');
const { getConfig_ } = require('../src/Config');
const { fakeSpreadsheetFromCsv } = require('./helpers/fakeSpreadsheet');
const sample = require('./fixtures/budget-data.sample.json');

const CSV = path.join(__dirname, 'fixtures', 'monthly-budget.csv');
const cfg = getConfig_();
const open = (options) => fakeSpreadsheetFromCsv(CSV, Object.assign({ numberFormat: sample.numberFormat }, options));
const find = (data, name) => data.categories.find((c) => c.name === name);

describe('readBudget_ on the real January 2025 template', () => {
  test('returns exactly the expected BudgetData (tests/fixtures/budget-data.sample.json)', () => {
    expect(readBudget_(open(), cfg)).toEqual(sample);
  });

  test('reads all amounts with a single getValues() call', () => {
    const ss = open();
    readBudget_(ss, cfg);
    expect(ss.sheet.reads).toEqual({ getValues: 1, getDisplayValues: 1 });
  });
});

describe('readBudget_ failure modes (nothing is written: the fake sheet has no write methods)', () => {
  test('missing source sheet -> clear, user-facing error', () => {
    const ss = open({ sheetName: 'Renamed' });
    expect(() => readBudget_(ss, cfg)).toThrow('Sheet "Monthly Budget" not found. No changes were made.');
  });

  test('incomplete layout -> error listing the missing fields', () => {
    const broken = getConfig_();
    broken.SOURCE_LAYOUT.plannedCol = null;
    broken.SOURCE_LAYOUT.actualCol = undefined;
    expect(() => readBudget_(open(), broken)).toThrow('SOURCE_LAYOUT not configured: plannedCol, actualCol');
  });
});

describe('readBudget_ data issues', () => {
  test('text in an amount cell marks the category with the exact cell', () => {
    const data = readBudget_(open({ edits: { F81: 'refund?' } }), cfg);
    expect(find(data, 'Food & Supplies').dataErrors).toEqual(['F81 (not a number: "refund?")']);
    expect(data.warnings).toContain('"Food & Supplies" has data issues in F81 (not a number: "refund?"); it was not analysed.');
  });

  test('formula errors are data issues too', () => {
    const data = readBudget_(open({ edits: { D51: '#REF!' } }), cfg);
    expect(find(data, 'Shelter').dataErrors).toEqual(['D51 (#REF!)']);
  });

  test('a subtotal that disagrees with its items is reported; the items win', () => {
    const data = readBudget_(open({ edits: { D70: '9,999.00' } }), cfg);
    expect(find(data, 'Shelter').planned).toBe(4009.94);
    expect(data.warnings.join('\n')).toContain('"Total Shelter" differs from the sum of its items (planned 9999.00 vs 4009.94');
  });

  test('amounts on a row without any label are reported and ignored', () => {
    const data = readBudget_(open({ edits: { D69: '500.00' } }), cfg);
    expect(data.warnings).toContain('Row 69 has amounts but no label; it was ignored.');
    expect(find(data, 'Shelter').planned).toBe(4009.94);
  });

  test('a negative planned expense is flagged', () => {
    const data = readBudget_(open({ edits: { D73: '(5,000.00)' } }), cfg);
    expect(data.warnings.join('\n')).toContain('Planned amount of "Food & Supplies" is negative');
  });

  test('the "30 Day" view is flagged because it mixes months', () => {
    const data = readBudget_(open({ edits: { J2: '30 Day' } }), cfg);
    expect(data.period).toBe('Jan 2025 (1/1/2025 – 1/31/2025) · View: 30 Day');
    expect(data.warnings.join('\n')).toContain('income rows show the previous month');
  });

  test('an unknown label in the section column is reported', () => {
    const data = readBudget_(open({ edits: { A48: 'Mystery Section' } }), cfg);
    expect(data.warnings).toContain('Unrecognised label "Mystery Section" in A48; it was ignored.');
  });
});

describe('helpers', () => {
  test.each([
    ['', 0, null], [null, 0, null], ['   ', 0, null], [12.5, 12.5, null], [-54.42, -54.42, null],
    ['#N/A', 0, '#N/A'], ['#DIV/0!', 0, '#DIV/0!'], ['abc', 0, 'not a number: "abc"']
  ])('parseAmount_(%p) -> %p / %p', (input, value, error) => {
    expect(parseAmount_(input)).toEqual({ value, error });
  });

  test('columnIndex_', () => {
    expect(['A', 'F', 'Z', 'AA'].map(columnIndex_)).toEqual([1, 6, 26, 27]);
  });

  test('assertLayoutConfigured_ rejects unsupported category rules', () => {
    const layout = Object.assign({}, cfg.SOURCE_LAYOUT, { categoryRule: 'bold' });
    expect(() => assertLayoutConfigured_(layout)).toThrow('Unsupported categoryRule "bold"');
  });
});
