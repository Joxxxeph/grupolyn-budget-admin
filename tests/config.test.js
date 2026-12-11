const { getConfig_ } = require('../src/Config');
const sample = require('./fixtures/budget-data.sample.json');

const CATEGORY_TYPES = ['income', 'expense', 'savings'];

describe('getConfig_', () => {
  const cfg = getConfig_();
  const layout = cfg.SOURCE_LAYOUT;

  test('returns a fresh object on every call', () => {
    const mutated = getConfig_();
    mutated.THRESHOLD = 0.99;
    mutated.SOURCE_LAYOUT.plannedCol = 'Z';
    expect(getConfig_().THRESHOLD).toBe(0.15);
    expect(getConfig_().SOURCE_LAYOUT.plannedCol).toBe('D');
  });

  describe('SOURCE_LAYOUT', () => {
    test.each([
      'headerRow', 'firstDataRow', 'lastDataRow', 'sectionCol', 'categoryCol', 'labelCol',
      'plannedCol', 'actualCol', 'categoryRule', 'subtotalPrefix', 'sections', 'period'
    ])('defines %s', (key) => {
      expect(layout[key]).toBeDefined();
      expect(layout[key]).not.toBeNull();
    });

    test('columns are single letters and amounts sit right of the labels', () => {
      const cols = ['sectionCol', 'categoryCol', 'labelCol', 'plannedCol', 'actualCol'].map((k) => layout[k]);
      cols.forEach((c) => expect(c).toMatch(/^[A-Z]$/));
      expect(layout.sectionCol < layout.categoryCol && layout.categoryCol < layout.labelCol).toBe(true);
      expect(layout.labelCol < layout.plannedCol && layout.plannedCol < layout.actualCol).toBe(true);
    });

    test('data starts after the header row', () => {
      expect(layout.firstDataRow).toBeGreaterThan(layout.headerRow);
    });

    test('section and override types are valid category types', () => {
      Object.values(layout.sections).forEach((t) => expect(CATEGORY_TYPES).toContain(t));
      Object.values(layout.categoryTypeOverrides).forEach((t) => expect(CATEGORY_TYPES).toContain(t));
    });

    test('subtotal prefix matches "Total …" rows but not category names', () => {
      expect(layout.subtotalPrefix.test('Total Shelter')).toBe(true);
      expect(layout.subtotalPrefix.test('Total Food & Supplies')).toBe(true);
      expect(layout.subtotalPrefix.test('Shelter')).toBe(false);
    });

    test('exclude labels match the grand totals but not the section headers', () => {
      const isExcluded = (label) => layout.excludeLabels.some((re) => re.test(label));
      ['Total Income', 'Total Expenses', 'Total Expenses & Debt Repayment & Savings', 'Cash Flow Position']
        .forEach((label) => expect(isExcluded(label)).toBe(true));
      Object.keys(layout.sections).forEach((label) => expect(isExcluded(label)).toBe(false));
    });
  });

  describe('agreement with the audited template (tests/fixtures/budget-data.sample.json)', () => {
    test('every override names a category that exists in the template', () => {
      const names = sample.categories.map((c) => c.name);
      Object.keys(layout.categoryTypeOverrides).forEach((name) => expect(names).toContain(name));
    });

    test('every fixture category has a valid type and starts below the first data row', () => {
      sample.categories.forEach((c) => {
        expect(CATEGORY_TYPES).toContain(c.type);
        expect(c.row).toBeGreaterThanOrEqual(layout.firstDataRow);
      });
    });
  });

  test('analysis thresholds are sensible fractions', () => {
    [cfg.THRESHOLD, cfg.DRIVER_COVERAGE, cfg.DISTRIBUTED_BELOW].forEach((v) => {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    });
    expect(cfg.MAX_DRIVERS).toBeGreaterThanOrEqual(1);
  });

  test('UI copy matches the agreed texts', () => {
    expect(cfg.UI).toMatchObject({
      menuTitle: 'Admin',
      unlock: 'Unlock admin access…',
      setup: 'Set up admin code…',
      generate: 'Generate Monthly Comparison Report',
      lock: 'Lock admin access',
      invalidCode: 'Invalid code.',
      lockedOut: 'Too many failed attempts. Try again in {n} minutes.',
      sessionRequired: 'Admin session required. Use Admin › Unlock admin access.',
      busy: 'A report is already being generated. Try again in a moment.',
      noSignificant: 'No significant variances detected.'
    });
  });
});
