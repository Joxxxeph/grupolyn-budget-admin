/**
 * Client email (src/core/EmailDraft.js), built from the real January data of the template.
 * EmailDraft reuses the engine's formatting and the writer's theme through Apps Script's shared
 * global scope, so the test publishes them on `global`, exactly as Apps Script does.
 */
const engine = require('../src/core/VarianceEngine');
const writer = require('../src/core/ReportWriter');
const { getConfig_ } = require('../src/Config');
const sample = require('./fixtures/budget-data.sample.json');

Object.assign(global, engine, writer);
const { buildEmailDraft_, escapeHtml_, clientPeriod_, signedPercent_ } = require('../src/core/EmailDraft');

const cfg = getConfig_();
const NOW = '2026-12-11 10:30 (America/Los_Angeles)';
const january = () => buildEmailDraft_(engine.buildReportModel_(sample, cfg, NOW), cfg);

function category(name, planned, actual, extra) {
  return Object.assign({ name, type: 'expense', row: 10, planned, actual, items: [], subtotal: null, dataErrors: [] }, extra);
}
function modelOf(categories, period) {
  return engine.buildReportModel_({ period: period || 'Mar 2025 (3/1/2025 – 3/31/2025) · View: Current', categories, warnings: [] }, cfg, NOW);
}

describe('client email from the January data', () => {
  test('subject names the month', () => {
    expect(january().subject).toBe('Your monthly budget review: Jan 2025');
  });

  test('opens with the period and the bottom line of the month', () => {
    expect(january().body.split('\n').slice(0, 4)).toEqual([
      'Hi,',
      '',
      'Here is your budget summary for Jan 2025 (1/1/2025 – 1/31/2025).',
      'Overall, spending was $14,514.17 against a plan of $15,031.75 (3.4% under budget).'
    ]);
  });

  test('explains each significant variance exactly like the statement example', () => {
    const body = january().body;
    expect(body).toContain('Food & Supplies is over budget by 21.5%.\n- Grocery: $3,345.45 (Actual) vs $2,300 (Planned)');
    const headlines = body.split('\n').filter((l) => / is (over|under) budget by | is (above|below) plan by | with no planned /.test(l));
    expect(headlines).toHaveLength(10);
  });

  test('lists actual vs planned for every category, plus the totals of each block', () => {
    const body = january().body;
    expect(body).toContain('- Shelter: $3,949.97 (Actual) vs $4,009.94 (Planned)');
    expect(body).toContain('- Total expenses: $14,514.17 (Actual) vs $15,031.75 (Planned)');
    expect(body).toContain('- Total income: $19,925 (Actual) vs $20,800 (Planned)');
    expect(body).toContain('- Total savings & debt repayment: $5,298.90 (Actual) vs $5,460.84 (Planned)');
    sample.categories.forEach((c) => expect(body).toContain('- ' + c.name + ': '));
  });

  test('says nothing internal: no view setting, generation time or data warnings', () => {
    const { body, htmlBody } = january();
    [body, htmlBody].forEach((text) => {
      expect(text).not.toMatch(/View:|Generated|Data issue|Threshold:/);
    });
  });

  test('HTML highlights the responsible items with the meaning colour and escapes sheet text', () => {
    const { htmlBody } = january();
    const theme = writer.reportTheme_();
    expect(htmlBody).toContain('<b>Food &amp; Supplies is over budget by 21.5%.</b>');
    expect(htmlBody).toContain('<b style="color:' + theme.colors.bad + '">Grocery</b>: $3,345.45 (Actual) vs $2,300 (Planned)');
    expect(htmlBody).toContain('<b style="color:' + theme.colors.good + '">Therapy</b>');
    expect(htmlBody).not.toMatch(/Food & Supplies/); // always escaped in HTML
  });
});

describe('edge cases', () => {
  test('no significant variance: says so, and still lists the categories', () => {
    const email = buildEmailDraft_(modelOf([category('Shelter', 1000, 1050)]), cfg);
    expect(email.body).toContain('Everything stayed within 15% of plan this month.');
    expect(email.body).toContain('- Shelter: $1,050 (Actual) vs $1,000 (Planned)');
    expect(email.subject).toBe('Your monthly budget review: Mar 2025');
  });

  test('categories with data issues are left out of the client email', () => {
    const email = buildEmailDraft_(modelOf([
      category('Shelter', 1000, 1000),
      category('Food', 500, 0, { dataErrors: ['D20 is text'] })
    ]), cfg);
    expect(email.body).not.toContain('Food');
    expect(email.htmlBody).not.toContain('Food');
  });

  test('bottom line on plan and without a plan', () => {
    expect(buildEmailDraft_(modelOf([category('Shelter', 1000, 1000)]), cfg).body)
      .toContain('Overall, spending was $1,000, exactly on plan.');
    expect(buildEmailDraft_(modelOf([category('Gifts', 0, 120)]), cfg).body)
      .toContain('Overall, spending was $120.');
  });

  test('text from the sheet cannot inject HTML', () => {
    const email = buildEmailDraft_(modelOf([category('<img src=x onerror=alert(1)>', 100, 200)]), cfg);
    expect(email.htmlBody).not.toContain('<img');
    expect(email.htmlBody).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  test('helpers', () => {
    expect(escapeHtml_('a & "b" <c>')).toBe('a &amp; &quot;b&quot; &lt;c&gt;');
    expect(clientPeriod_('Jan 2025 (1/1/2025 – 1/31/2025) · View: Current'))
      .toEqual({ full: 'Jan 2025 (1/1/2025 – 1/31/2025)', short: 'Jan 2025' });
    expect(clientPeriod_('')).toEqual({ full: '', short: '' });
    expect(signedPercent_(0.215, cfg.CURRENCY)).toBe('+21.5%');
    expect(signedPercent_(-0.034, cfg.CURRENCY)).toBe('-3.4%');
    expect(signedPercent_(0, cfg.CURRENCY)).toBe('0%');
    expect(signedPercent_(0.0004, cfg.CURRENCY)).toBe('0%'); // Debt Repayment in January: no "+0%"
    expect(signedPercent_(null, cfg.CURRENCY)).toBe('—');
  });
});
