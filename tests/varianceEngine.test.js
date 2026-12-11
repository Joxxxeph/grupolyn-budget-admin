const {
  round2_, formatMoney_, formatPercent_, selectDrivers_, describeStatus_, analyzeCategory_, buildReportModel_
} = require('../src/core/VarianceEngine');
const { getConfig_ } = require('../src/Config');
const sample = require('./fixtures/budget-data.sample.json');

const cfg = getConfig_();
const USD = cfg.CURRENCY;

/** Builds a BudgetCategory whose totals are the sum of its items (as the reader does). */
function category(name, items, overrides) {
  const list = items.map(([itemName, planned, actual], i) => ({ name: itemName, planned, actual, row: 10 + i }));
  return Object.assign({
    name,
    type: 'expense',
    row: 9,
    planned: list.reduce((s, i) => s + i.planned, 0),
    actual: list.reduce((s, i) => s + i.actual, 0),
    items: list,
    subtotal: null,
    dataErrors: []
  }, overrides);
}

/** A category with no items, totals given directly. */
function totalsOnly(planned, actual, overrides) {
  return Object.assign({ name: 'Cat', type: 'expense', row: 9, planned, actual, items: [], subtotal: null, dataErrors: [] }, overrides);
}

const analyze = (c) => analyzeCategory_(c, cfg);

describe('analyzeCategory_: statuses and threshold', () => {
  test('U-01 100/100 is on budget', () => {
    const r = analyze(totalsOnly(100, 100));
    expect(r).toMatchObject({ status: 'ON_BUDGET', variance: 0, variancePct: 0, significant: false, explanation: [] });
  });

  test('U-02 114/100 is over by 14%, not significant', () => {
    const r = analyze(totalsOnly(100, 114));
    expect(r).toMatchObject({ status: 'OVER', variance: 14, significant: false, statusLabel: 'Within threshold' });
    expect(r.variancePct).toBeCloseTo(0.14);
  });

  test('U-03 114.9/100 is over by 14.9%, not significant', () => {
    const r = analyze(totalsOnly(100, 114.9));
    expect(r).toMatchObject({ status: 'OVER', significant: false });
    expect(r.variancePct).toBeCloseTo(0.149);
  });

  test('U-04 115/100 is significant: the threshold is inclusive', () => {
    expect(analyze(totalsOnly(100, 115))).toMatchObject({ status: 'OVER', significant: true });
  });

  test('U-04b with THRESHOLD_INCLUSIVE=false, exactly 15% is not significant', () => {
    const strict = Object.assign(getConfig_(), { THRESHOLD_INCLUSIVE: false });
    expect(analyzeCategory_(totalsOnly(100, 115), strict).significant).toBe(false);
  });

  test('U-05 120/100 reads "is over budget by 20%."', () => {
    expect(analyze(totalsOnly(100, 120, { name: 'Shelter' })).explanation[0]).toBe('Shelter is over budget by 20%.');
  });

  test('U-06 80/100 reads "is under budget by 20%."', () => {
    const r = analyze(totalsOnly(100, 80, { name: 'Shelter' }));
    expect(r).toMatchObject({ status: 'UNDER', significant: true, statusLabel: 'Under budget' });
    expect(r.explanation[0]).toBe('Shelter is under budget by 20%.');
  });

  test('U-07 50/0 is unplanned and significant, with no division by zero', () => {
    const r = analyze(totalsOnly(0, 50, { name: 'Gifts' }));
    expect(r).toMatchObject({ status: 'UNPLANNED', variancePct: null, significant: true, statusLabel: 'Unplanned spend' });
    expect(r.explanation[0]).toBe('Gifts has $50 in actual spend with no planned budget.');
  });

  test('U-08 0/0 is on budget with no percentage', () => {
    expect(analyze(totalsOnly(0, 0))).toMatchObject({ status: 'ON_BUDGET', variancePct: null, significant: false });
  });

  test('U-09 0/100 is under by 100%, significant', () => {
    const r = analyze(totalsOnly(100, 0));
    expect(r).toMatchObject({ status: 'UNDER', variancePct: -1, significant: true });
  });

  test('U-18 floating point: 13.40 -> 15.41 is exactly 15% and must not be missed', () => {
    expect((15.41 - 13.4) / 13.4).toBeLessThan(0.15); // the raw float falls just short
    expect(analyze(totalsOnly(13.4, 15.41)).significant).toBe(true);
    expect(analyze(category('C', [['a', 0.1, 0.1], ['b', 0.2, 0.35]])).significant).toBe(true); // 0.1+0.2 planned
  });

  test('U-19 a category with data issues is not significant and explains the issue', () => {
    const r = analyze(totalsOnly(100, 500, { dataErrors: ['F81 (not a number: "n/a")'] }));
    expect(r).toMatchObject({ status: 'DATA_ERROR', significant: false, variancePct: null, statusLabel: 'Data issue' });
    expect(r.explanation).toEqual(['- Data issue: F81 (not a number: "n/a").']);
  });

  test('negative planned is measured against its absolute value', () => {
    const r = analyze(totalsOnly(-100, -80));
    expect(r.variancePct).toBeCloseTo(0.2);
  });
});

describe('selectDrivers_ and explanations', () => {
  test('U-10 reproduces the statement example verbatim', () => {
    const shelter = category('Shelter', [['Landscaping', 1000, 2000], ['Rent', 4000, 4000]]);
    const r = analyze(shelter);
    expect(r.explanation).toEqual([
      'Shelter is over budget by 20%.',
      '- Landscaping: $2,000 (Actual) vs $1,000 (Planned)'
    ]);
    expect(r.drivers.map((d) => d.name)).toEqual(['Landscaping']);
  });

  test('U-11 an item that offsets the variance is never blamed', () => {
    const food = category('Food', [['Groceries', 600, 900], ['Dining', 400, 300]]);
    const r = analyze(food);
    expect(r.drivers.map((d) => d.name)).toEqual(['Groceries']);
    expect(r.explanation.join('\n')).not.toContain('Dining');
  });

  test('U-12 a variance spread over many items is flagged as distributed', () => {
    const items = Array.from({ length: 10 }, (_, i) => ['Item ' + (i + 1), 100, 130]);
    const r = analyze(category('Misc', items));
    expect(r.drivers.map((d) => d.name)).toEqual(['Item 1', 'Item 2', 'Item 3']); // ties keep sheet order
    expect(r.coverage).toBeCloseTo(0.3);
    expect(r.note).toBe('DISTRIBUTED');
    expect(r.explanation).toContain('- Variance distributed across multiple items (top items explain 30% of the difference).');
  });

  test('U-13 a significant category without items says there is no detail', () => {
    const r = analyze(totalsOnly(100, 150));
    expect(r.note).toBe('NO_DETAIL');
    expect(r.explanation).toContain('- No item-level detail available for this category.');
  });

  test('U-14 never more than MAX_DRIVERS drivers', () => {
    const items = Array.from({ length: 5 }, (_, i) => ['Item ' + (i + 1), 100, 200]);
    const r = analyze(category('Misc', items));
    expect(r.drivers).toHaveLength(3);
    expect(r.coverage).toBeCloseTo(0.6);
    expect(r.note).toBeNull();
  });

  test('U-15 stops as soon as the drivers cover 80% of the variance', () => {
    const picked = selectDrivers_([
      { name: 'A', planned: 0, actual: 700, row: 1 },
      { name: 'B', planned: 0, actual: 200, row: 2 },
      { name: 'C', planned: 0, actual: 100, row: 3 }
    ], 1000, cfg);
    expect(picked.drivers.map((d) => d.name)).toEqual(['A', 'B']);
    expect(picked.coverage).toBeCloseTo(0.9);
  });

  test('NO_DRIVER when no item moves with the total (totals disagree with items)', () => {
    const picked = selectDrivers_([{ name: 'A', planned: 100, actual: 50, row: 1 }], 200, cfg);
    expect(picked).toMatchObject({ drivers: [], note: 'NO_DRIVER' });
  });

  test('drivers carry their own variance and sheet row', () => {
    const r = analyze(category('Shelter', [['Landscaping', 1000, 2000], ['Rent', 4000, 4000]]));
    expect(r.drivers[0]).toEqual({ name: 'Landscaping', planned: 1000, actual: 2000, row: 10, variance: 1000 });
  });
});

describe('category types: wording and tone', () => {
  test('U-20 income above plan uses neutral wording and a good tone', () => {
    const r = analyze(totalsOnly(1000, 1200, { name: 'Salary', type: 'income' }));
    expect(r.explanation[0]).toBe('Salary is above plan by 20%.');
    expect(r).toMatchObject({ statusLabel: 'Above plan', tone: 'good' });
  });

  test('income below plan is bad news', () => {
    expect(analyze(totalsOnly(1000, 500, { type: 'income' }))).toMatchObject({ statusLabel: 'Below plan', tone: 'bad' });
  });

  test('unplanned income does not talk about "spend"', () => {
    const r = analyze(totalsOnly(0, 25, { name: 'Person 2', type: 'income' }));
    expect(r.explanation[0]).toBe('Person 2 has $25 with no planned amount.');
    expect(r).toMatchObject({ statusLabel: 'Unplanned', tone: 'good' });
  });

  test('savings use neutral wording and never get a colour', () => {
    const r = analyze(totalsOnly(1000, 1300, { name: 'Savings', type: 'savings' }));
    expect(r.explanation[0]).toBe('Savings is above plan by 30%.');
    expect(r).toMatchObject({ statusLabel: 'Above plan', tone: 'neutral' });
  });

  test.each([
    ['expense', 'OVER', true, 'Over budget', 'bad'],
    ['expense', 'UNDER', true, 'Under budget', 'good'],
    ['expense', 'OVER', false, 'Within threshold', 'neutral'],
    ['expense', 'UNPLANNED', true, 'Unplanned spend', 'bad'],
    ['income', 'UNDER', true, 'Below plan', 'bad'],
    ['savings', 'UNPLANNED', true, 'Unplanned', 'neutral'],
    ['expense', 'ON_BUDGET', false, 'On budget', 'neutral'],
    ['expense', 'DATA_ERROR', false, 'Data issue', 'neutral']
  ])('describeStatus_(%s, %s, %s) -> %s / %s', (type, status, significant, label, tone) => {
    expect(describeStatus_(type, status, significant)).toEqual({ statusLabel: label, tone });
  });
});

describe('number formatting', () => {
  test('U-16 formatMoney_', () => {
    expect(formatMoney_(2000, USD)).toBe('$2,000');
    expect(formatMoney_(1234.5, USD)).toBe('$1,234.50');
    expect(formatMoney_(-1000, USD)).toBe('-$1,000');
    expect(formatMoney_(-54.42, USD)).toBe('-$54.42');
    expect(formatMoney_(0, USD)).toBe('$0');
    expect(formatMoney_(1234567.891, USD)).toBe('$1,234,567.89');
  });

  test('U-17 formatPercent_', () => {
    expect(formatPercent_(0.2)).toBe('20%');
    expect(formatPercent_(0.149)).toBe('14.9%');
    expect(formatPercent_(-0.2)).toBe('20%');
    expect(formatPercent_(23.875)).toBe('2,387.5%');
  });

  test('round2_ is symmetric and never returns -0', () => {
    expect(round2_(1.005)).toBe(1.01);
    expect(round2_(-1.005)).toBe(-1.01);
    expect(Object.is(round2_(-0.001), 0)).toBe(true);
  });
});

describe('buildReportModel_', () => {
  const NOW = '2026-12-11 10:30 (America/Los_Angeles)';
  const data = {
    period: 'Jan 2025',
    numberFormat: '',
    warnings: ['Template warning'],
    categories: [
      totalsOnly(1000, 1200, { name: 'Shelter' }),
      totalsOnly(500, 500, { name: 'Food' }),
      totalsOnly(2000, 2400, { name: 'Salary', type: 'income' }),
      totalsOnly(300, 300, { name: 'Savings', type: 'savings' })
    ]
  };

  test('U-20 income and savings are totalled apart from expenses', () => {
    const m = buildReportModel_(data, cfg, NOW);
    expect(m.totals.expense).toMatchObject({ planned: 1500, actual: 1700, variance: 200 });
    expect(m.totals.income).toMatchObject({ planned: 2000, actual: 2400, variance: 400 });
    expect(m.totals.savings).toMatchObject({ planned: 300, actual: 300, variance: 0 });
  });

  test('missing types have null totals', () => {
    const m = buildReportModel_({ period: 'P', categories: [totalsOnly(1, 1)], warnings: [] }, cfg, NOW);
    expect(m.totals.income).toBeNull();
    expect(m.totals.savings).toBeNull();
  });

  test('U-21 says so when nothing is significant', () => {
    const quiet = Object.assign({}, data, { categories: [totalsOnly(100, 105)] });
    const m = buildReportModel_(quiet, cfg, NOW);
    expect(m.summary).toBe('No significant variances detected.');
    expect(m.stats.significant).toBe(0);
  });

  test('U-22 is deterministic for the same input and timestamp', () => {
    expect(buildReportModel_(data, cfg, NOW)).toEqual(buildReportModel_(data, cfg, NOW));
  });

  test('title, subtitle, summary, warnings and stats', () => {
    const m = buildReportModel_(data, cfg, NOW);
    expect(m.title).toBe('Monthly Budget Comparison');
    expect(m.subtitle).toBe('Period: Jan 2025 · Generated: 2026-12-11 10:30 (America/Los_Angeles) · Threshold: ±15%');
    expect(m.summary).toBe('2 of 4 categories show a significant variance (±15% or more).');
    expect(m.stats).toEqual({ categories: 4, significant: 2, warnings: 1 });
  });

  test('categories with data issues are left out of totals, with a warning', () => {
    const broken = Object.assign({}, data, {
      categories: [totalsOnly(1000, 1200, { name: 'Shelter' }), totalsOnly(500, 9999, { name: 'Food', dataErrors: ['D9 (#REF!)'] })]
    });
    const m = buildReportModel_(broken, cfg, NOW);
    expect(m.totals.expense).toMatchObject({ planned: 1000, actual: 1200 });
    expect(m.warnings).toContain('Totals exclude categories with data issues: Food.');
  });

  test('does not mutate its input', () => {
    const copy = JSON.parse(JSON.stringify(data));
    buildReportModel_(data, cfg, NOW);
    expect(data).toEqual(copy);
  });
});

describe('integration: January 2025 from the real template (tests/fixtures/budget-data.sample.json)', () => {
  const model = buildReportModel_(sample, cfg, 'NOW');
  const byName = (name) => model.results.find((r) => r.name === name);

  test('10 of 16 categories are significant', () => {
    expect(model.stats).toMatchObject({ categories: 16, significant: 10 });
    expect(model.results.filter((r) => r.significant).map((r) => r.name)).toEqual([
      'Person 1', 'Person 2', 'Other Income', 'Food & Supplies', 'Medical', 'Education',
      'Personal Care', 'Clothing', 'Transportation', 'Other Expenses'
    ]);
  });

  test('Food & Supplies is explained by Grocery alone', () => {
    expect(byName('Food & Supplies').explanation).toEqual([
      'Food & Supplies is over budget by 21.5%.',
      '- Grocery: $3,345.45 (Actual) vs $2,300 (Planned)'
    ]);
  });

  test('Medical is explained by Therapy and Dentist', () => {
    expect(byName('Medical').explanation).toEqual([
      'Medical is under budget by 63.6%.',
      '- Therapy: $250 (Actual) vs $500 (Planned)',
      '- Dentist: $0 (Actual) vs $200 (Planned)'
    ]);
  });

  test('Shelter (-1.5%) and Entertainment/Vacation (-13.2%) stay within the threshold', () => {
    expect(byName('Shelter')).toMatchObject({ significant: false, statusLabel: 'Within threshold' });
    expect(byName('Entertainment/Vacation')).toMatchObject({ significant: false, statusLabel: 'Within threshold' });
  });

  test('totals match the template grand totals', () => {
    expect(model.totals.expense).toMatchObject({ planned: 15031.75, actual: 14514.17 }); // R207
    expect(model.totals.income).toMatchObject({ planned: 20800, actual: 19925 });       // R47
    expect(model.totals.savings).toMatchObject({ planned: 5460.84, actual: 5298.9 });   // R238 - R207
  });
});
