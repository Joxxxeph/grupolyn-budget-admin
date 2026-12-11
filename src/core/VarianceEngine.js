/**
 * @file Variance engine: BudgetData -> ReportModel. PURE code.
 *
 * No Apps Script services, no globals, no clock: everything arrives as parameters
 * (configuration included), so the same input always yields the same output.
 * Self-contained on purpose: it calls no function from other files, which is why
 * it runs unchanged in Apps Script and in Node/Jest (tests/varianceEngine.test.js).
 *
 * Rules and rationale: docs/technical-approach.md.
 */

/**
 * Rounds to cents, symmetrically for negatives, and never returns -0.
 * @param {number} n
 * @returns {number}
 */
function round2_(n) {
  const sign = n < 0 ? -1 : 1;
  const value = sign * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return value === 0 ? 0 : value;
}

/**
 * Inserts a thousands separator into the integer part of a non-negative numeric string.
 * @param {string} digits e.g. "1234.50"
 * @param {string} thousands separator, e.g. ","
 * @param {string} decimal separator, e.g. "."
 * @returns {string}
 */
function groupThousands_(digits, thousands, decimal) {
  const parts = digits.split('.');
  const integer = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  return parts.length > 1 ? integer + decimal + parts[1] : integer;
}

/**
 * Money for explanation text: "$2,000", "$1,234.50", "-$1,000".
 * No decimals when the rounded value is whole, two otherwise.
 * @param {number} n
 * @param {{symbol:string, thousands:string, decimal:string}} currency
 * @returns {string}
 */
function formatMoney_(n, currency) {
  const value = round2_(n);
  const abs = Math.abs(value);
  const digits = Number.isInteger(abs) ? String(abs) : abs.toFixed(2);
  return (value < 0 ? '-' : '') + currency.symbol + groupThousands_(digits, currency.thousands, currency.decimal);
}

/**
 * Absolute percentage for explanation text, one decimal, trailing ".0" removed:
 * 0.2 -> "20%", 0.149 -> "14.9%", -0.2 -> "20%" (the direction is in the sentence).
 * @param {number} pct fraction, e.g. 0.2
 * @param {{thousands:string, decimal:string}=} currency separators (default "," and ".")
 * @returns {string}
 */
function formatPercent_(pct, currency) {
  const seps = currency || { thousands: ',', decimal: '.' };
  const tenths = Math.round(Math.abs(pct) * 1000 + Number.EPSILON);
  const digits = tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
  return groupThousands_(digits, seps.thousands, seps.decimal) + '%';
}

/**
 * Whether a variance percentage crosses the threshold (inclusive by default, with float tolerance).
 * @param {number} pct
 * @param {Object} cfg
 * @returns {boolean}
 */
function isSignificantPct_(pct, cfg) {
  const abs = Math.abs(pct);
  return cfg.THRESHOLD_INCLUSIVE ? abs >= cfg.THRESHOLD - cfg.EPSILON : abs > cfg.THRESHOLD + cfg.EPSILON;
}

/**
 * Picks the items that explain a category's net variance.
 * Only items moving in the same direction as the total qualify: an item that offsets
 * the variance is never blamed for it. Largest first, ties keep sheet order.
 * @param {Array<{name:string, planned:number, actual:number, row:number}>} items
 * @param {number} netVariance category variance (actual - planned)
 * @param {Object} cfg
 * @returns {{drivers:Array<Object>, coverage:(number|null), distributed:boolean,
 *            note:('NO_DETAIL'|'NO_DRIVER'|'DISTRIBUTED'|null)}}
 */
function selectDrivers_(items, netVariance, cfg) {
  if (!items || items.length === 0) {
    return { drivers: [], coverage: null, distributed: false, note: 'NO_DETAIL' };
  }
  const net = Math.abs(netVariance);
  if (net === 0) {
    return { drivers: [], coverage: null, distributed: false, note: null };
  }
  const direction = Math.sign(netVariance);
  const candidates = items
    .map((item, index) => Object.assign({}, item, { variance: round2_(item.actual - item.planned), index: index }))
    .filter((item) => Math.sign(item.variance) === direction)
    .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance) || a.index - b.index);

  if (candidates.length === 0) {
    return { drivers: [], coverage: 0, distributed: false, note: 'NO_DRIVER' };
  }

  const target = net * cfg.DRIVER_COVERAGE;
  const picked = [];
  let explained = 0;
  for (const candidate of candidates) {
    if (picked.length >= cfg.MAX_DRIVERS) break;
    picked.push(candidate);
    explained += Math.abs(candidate.variance);
    if (explained >= target - cfg.EPSILON) break;
  }

  const coverage = explained / net; // may exceed 1 when other items offset the total
  const distributed = coverage < cfg.DISTRIBUTED_BELOW;
  const drivers = picked.map((d) => ({ name: d.name, planned: d.planned, actual: d.actual, row: d.row, variance: d.variance }));
  return { drivers: drivers, coverage: coverage, distributed: distributed, note: distributed ? 'DISTRIBUTED' : null };
}

/**
 * Status label and colour tone shown in the report, by meaning rather than by sign:
 * overspending is bad, extra income is good, savings and debt stay neutral.
 * @param {string} type 'expense' | 'income' | 'savings'
 * @param {string} status
 * @param {boolean} significant
 * @returns {{statusLabel:string, tone:('good'|'bad'|'neutral')}}
 */
function describeStatus_(type, status, significant) {
  const isExpense = type === 'expense';
  const neutral = type === 'savings';
  switch (status) {
    case 'DATA_ERROR':
      return { statusLabel: 'Data issue', tone: 'neutral' };
    case 'ON_BUDGET':
      return { statusLabel: 'On budget', tone: 'neutral' };
    case 'UNPLANNED':
      return { statusLabel: isExpense ? 'Unplanned spend' : 'Unplanned', tone: neutral ? 'neutral' : (isExpense ? 'bad' : 'good') };
    default: {
      if (!significant) return { statusLabel: 'Within threshold', tone: 'neutral' };
      const over = status === 'OVER';
      const statusLabel = isExpense ? (over ? 'Over budget' : 'Under budget') : (over ? 'Above plan' : 'Below plan');
      const tone = neutral ? 'neutral' : ((over === isExpense) ? 'bad' : 'good');
      return { statusLabel: statusLabel, tone: tone };
    }
  }
}

/**
 * Explanation lines for a significant category. The headline and the "- Item: …" lines
 * reproduce the statement's example verbatim; indentation is left to the report writer.
 * @param {Object} result partial CategoryResult (name, type, status, actual, variancePct)
 * @param {Object} picked output of selectDrivers_
 * @param {Object} cfg
 * @returns {string[]}
 */
function buildExplanation_(result, picked, cfg) {
  const money = (n) => formatMoney_(n, cfg.CURRENCY);
  const pct = (p) => formatPercent_(p, cfg.CURRENCY);
  const lines = [];

  if (result.status === 'UNPLANNED') {
    lines.push(result.type === 'expense'
      ? result.name + ' has ' + money(result.actual) + ' in actual spend with no planned budget.'
      : result.name + ' has ' + money(result.actual) + ' with no planned amount.');
  } else {
    const over = result.status === 'OVER';
    const verb = result.type === 'expense'
      ? (over ? 'is over budget by ' : 'is under budget by ')
      : (over ? 'is above plan by ' : 'is below plan by ');
    lines.push(result.name + ' ' + verb + pct(result.variancePct) + '.');
  }

  picked.drivers.forEach((d) => {
    lines.push('- ' + d.name + ': ' + money(d.actual) + ' (Actual) vs ' + money(d.planned) + ' (Planned)');
  });
  if (picked.note === 'DISTRIBUTED') {
    lines.push('- Variance distributed across multiple items (top items explain ' + pct(picked.coverage) + ' of the difference).');
  } else if (picked.note === 'NO_DETAIL') {
    lines.push('- No item-level detail available for this category.');
  } else if (picked.note === 'NO_DRIVER') {
    lines.push('- No single item moved in the same direction as the category total.');
  }
  return lines;
}

/**
 * Classifies one category and, when significant, explains it.
 * @param {Object} category BudgetCategory
 * @param {Object} cfg
 * @returns {Object} CategoryResult
 */
function analyzeCategory_(category, cfg) {
  const planned = round2_(category.planned);
  const actual = round2_(category.actual);
  const base = {
    name: category.name,
    type: category.type,
    row: category.row,
    planned: planned,
    actual: actual,
    variance: round2_(actual - planned),
    variancePct: null,
    status: 'ON_BUDGET',
    significant: false,
    drivers: [],
    coverage: null,
    note: null,
    explanation: []
  };

  if (category.dataErrors && category.dataErrors.length) {
    return Object.assign(base, describeStatus_(base.type, 'DATA_ERROR', false), {
      status: 'DATA_ERROR',
      explanation: category.dataErrors.map((e) => '- Data issue: ' + e + '.')
    });
  }

  if (planned === 0) {
    base.status = actual === 0 ? 'ON_BUDGET' : 'UNPLANNED';
    base.significant = actual !== 0;
  } else {
    base.variancePct = base.variance / Math.abs(planned);
    base.status = base.variance === 0 ? 'ON_BUDGET' : (base.variance > 0 ? 'OVER' : 'UNDER');
    base.significant = base.status !== 'ON_BUDGET' && isSignificantPct_(base.variancePct, cfg);
  }

  if (base.significant) {
    const picked = selectDrivers_(category.items, base.variance, cfg);
    base.drivers = picked.drivers;
    base.coverage = picked.coverage;
    base.note = picked.note;
    base.explanation = buildExplanation_(base, picked, cfg);
  }
  return Object.assign(base, describeStatus_(base.type, base.status, base.significant));
}

/**
 * Sums the results of one category type. Categories with data issues are left out.
 * @param {Array<Object>} results CategoryResult[]
 * @param {string} type
 * @returns {({planned:number, actual:number, variance:number, variancePct:(number|null)}|null)}
 *          null when the type has no categories at all
 */
function totalsFor_(results, type) {
  const ofType = results.filter((r) => r.type === type);
  if (ofType.length === 0) return null;
  const valid = ofType.filter((r) => r.status !== 'DATA_ERROR');
  const planned = round2_(valid.reduce((sum, r) => sum + r.planned, 0));
  const actual = round2_(valid.reduce((sum, r) => sum + r.actual, 0));
  const variance = round2_(actual - planned);
  return { planned: planned, actual: actual, variance: variance, variancePct: planned !== 0 ? variance / Math.abs(planned) : null };
}

/**
 * Builds the complete, presentation-ready report model.
 * @param {Object} data BudgetData
 * @param {Object} cfg configuration (getConfig_())
 * @param {string} nowStr generation timestamp, already formatted by the caller (keeps this function pure)
 * @returns {Object} ReportModel
 */
function buildReportModel_(data, cfg, nowStr) {
  const results = data.categories.map((category) => analyzeCategory_(category, cfg));
  const significant = results.filter((r) => r.significant).length;
  const warnings = (data.warnings || []).slice();

  const withIssues = results.filter((r) => r.status === 'DATA_ERROR').map((r) => r.name);
  if (withIssues.length) {
    warnings.push('Totals exclude categories with data issues: ' + withIssues.join(', ') + '.');
  }

  const threshold = formatPercent_(cfg.THRESHOLD, cfg.CURRENCY);
  const summary = significant === 0
    ? cfg.UI.noSignificant
    : significant + ' of ' + results.length + ' categories show a significant variance (±' + threshold + ' or more).';

  return {
    title: 'Monthly Budget Comparison',
    period: data.period,
    subtitle: 'Period: ' + data.period + ' · Generated: ' + nowStr + ' · Threshold: ±' + threshold,
    summary: summary,
    results: results,
    totals: {
      expense: totalsFor_(results, 'expense') || { planned: 0, actual: 0, variance: 0, variancePct: null },
      income: totalsFor_(results, 'income'),
      savings: totalsFor_(results, 'savings')
    },
    warnings: warnings,
    stats: { categories: results.length, significant: significant, warnings: warnings.length }
  };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    round2_, formatMoney_, formatPercent_, isSignificantPct_, selectDrivers_,
    describeStatus_, analyzeCategory_, buildReportModel_
  };
}
