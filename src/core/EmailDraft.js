/**
 * @file Client email: turns the report model into a message ready to send to the client
 * (subject, plain-text body and HTML body). Creating the Gmail draft is done by
 * createReportDraft_ (Report.js); this file is pure and uses no Apps Script services.
 *
 * It reuses the report's own pieces through the shared global scope: the explanation lines
 * (VarianceEngine), money/percent formatting (VarianceEngine) and colours/blocks (ReportWriter),
 * so the email and the report tab always say the same thing.
 */

/** Escapes text for HTML (category and item names come from the sheet, e.g. "Food & Supplies"). */
function escapeHtml_(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Period for the client, without the template's internal view setting.
 * "Jan 2025 (1/1/2025 – 1/31/2025) · View: Current" -> { full: "Jan 2025 (1/1/2025 – 1/31/2025)", short: "Jan 2025" }
 */
function clientPeriod_(period) {
  const full = String(period || '').split(' · ')[0].trim();
  const short = full.replace(/\s*\(.*\)\s*$/, '').trim();
  return { full: full, short: short || full };
}

/** "+21.5%", "-3.4%", "0%" (also when it rounds to zero) or "—" when there is no planned amount. */
function signedPercent_(pct, currency) {
  if (pct === null || pct === undefined) return '—';
  if (Math.round(Math.abs(pct) * 1000) === 0) return formatPercent_(0, currency);
  return (pct > 0 ? '+' : '-') + formatPercent_(pct, currency);
}

/** One sentence with the bottom line of the month (total expenses vs plan). */
function bottomLine_(expense, cfg) {
  const text = cfg.EMAIL;
  const money = (n) => formatMoney_(n, cfg.CURRENCY);
  if (expense.planned === 0) return text.bottomLineNoPlan.replace('{actual}', money(expense.actual));
  if (expense.variance === 0) return text.bottomLineOnPlan.replace('{actual}', money(expense.actual));
  return text.bottomLine
    .replace('{actual}', money(expense.actual))
    .replace('{planned}', money(expense.planned))
    .replace('{pct}', formatPercent_(expense.variancePct, cfg.CURRENCY))
    .replace('{direction}', expense.variance > 0 ? text.over : text.under);
}

/**
 * Builds the client email from the report model.
 * Categories with data issues are left out (they are for the admin, not the client); the caller
 * warns the admin through model.stats.warnings.
 * @param {Object} model ReportModel from buildReportModel_
 * @param {Object} cfg configuration (getConfig_())
 * @returns {{subject:string, body:string, htmlBody:string}}
 */
function buildEmailDraft_(model, cfg) {
  const text = cfg.EMAIL;
  const theme = reportTheme_();
  const money = (n) => formatMoney_(n, cfg.CURRENCY);
  const threshold = formatPercent_(cfg.THRESHOLD, cfg.CURRENCY);
  const period = clientPeriod_(model.period);
  const usable = model.results.filter((r) => r.status !== 'DATA_ERROR');

  // Blocks in the same order as the report tab; only those with categories.
  const blocks = theme.blocks
    .map((b) => ({
      title: b.title,
      totalLabel: b.totalLabel,
      results: usable.filter((r) => r.type === b.type),
      totals: model.totals[b.type]
    }))
    .filter((b) => b.results.length);
  const standouts = blocks.reduce((all, b) => all.concat(b.results.filter((r) => r.significant)), []);

  const subject = text.subject.replace('{period}', period.short);
  const intro = text.intro.replace('{period}', period.full);
  const bottomLine = bottomLine_(model.totals.expense, cfg);
  const standoutsTitle = text.standoutsTitle.replace('{threshold}', threshold);
  const noStandouts = text.noStandouts.replace('{threshold}', threshold);

  // ---- Plain text (also what Gmail shows in previews and plain-text clients).
  const lines = [text.greeting, '', intro, bottomLine, '', standoutsTitle.toUpperCase(), ''];
  if (standouts.length) {
    standouts.forEach((r) => { lines.push.apply(lines, r.explanation.concat([''])); });
  } else {
    lines.push(noStandouts, '');
  }
  lines.push(text.overviewTitle.toUpperCase());
  blocks.forEach((b) => {
    lines.push('', b.title);
    b.results.forEach((r) => {
      lines.push('- ' + r.name + ': ' + money(r.actual) + ' (Actual) vs ' + money(r.planned) + ' (Planned)');
    });
    if (b.totals) {
      lines.push('- ' + b.totalLabel + ': ' + money(b.totals.actual) + ' (Actual) vs ' + money(b.totals.planned) + ' (Planned)');
    }
  });
  lines.push('', text.closing, '', text.signature);
  const body = lines.join('\n');

  // ---- HTML: same content; the items responsible for each variance are highlighted.
  const colorOf = (r) => (r.significant && theme.colors[r.tone]) || theme.colors.text;
  const h = (title) => '<h3 style="font-size:15px;margin:20px 0 8px;color:' + theme.colors.text + '">' + escapeHtml_(title) + '</h3>';
  const cell = (content, style) => '<td style="padding:4px 10px;border-bottom:1px solid #e8eaed;' + (style || '') + '">' + content + '</td>';

  const html = [];
  html.push('<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:' + theme.colors.text + '">');
  html.push('<p>' + escapeHtml_(text.greeting) + '</p>');
  html.push('<p>' + escapeHtml_(intro) + '<br>' + escapeHtml_(bottomLine) + '</p>');

  html.push(h(standoutsTitle));
  if (standouts.length) {
    standouts.forEach((r) => {
      const color = colorOf(r);
      const details = r.explanation.slice(1 + r.drivers.length);
      html.push('<p style="margin:12px 0 4px"><b>' + escapeHtml_(r.explanation[0]) + '</b></p>');
      html.push('<ul style="margin:0 0 8px;padding-left:22px">');
      r.drivers.forEach((d) => {
        html.push('<li><b style="color:' + color + '">' + escapeHtml_(d.name) + '</b>: ' +
          escapeHtml_(money(d.actual)) + ' (Actual) vs ' + escapeHtml_(money(d.planned)) + ' (Planned)</li>');
      });
      details.forEach((line) => { html.push('<li>' + escapeHtml_(line.replace(/^-\s*/, '')) + '</li>'); });
      html.push('</ul>');
    });
  } else {
    html.push('<p>' + escapeHtml_(noStandouts) + '</p>');
  }

  html.push(h(text.overviewTitle));
  html.push('<table style="border-collapse:collapse;font-size:13px">');
  html.push('<tr style="background:' + theme.backgrounds.header + '">' +
    cell('<b>Category</b>') + cell('<b>Actual</b>', 'text-align:right') +
    cell('<b>Planned</b>', 'text-align:right') + cell('<b>Difference</b>', 'text-align:right') + '</tr>');
  blocks.forEach((b) => {
    html.push('<tr style="background:' + theme.backgrounds.block + '">' + cell('<b>' + escapeHtml_(b.title) + '</b>') +
      cell('') + cell('') + cell('') + '</tr>');
    b.results.forEach((r) => {
      const name = r.significant ? '<b>' + escapeHtml_(r.name) + '</b>' : escapeHtml_(r.name);
      html.push('<tr>' + cell(name) +
        cell(escapeHtml_(money(r.actual)), 'text-align:right') +
        cell(escapeHtml_(money(r.planned)), 'text-align:right') +
        cell(escapeHtml_(signedPercent_(r.variancePct, cfg.CURRENCY)), 'text-align:right;color:' + colorOf(r)) + '</tr>');
    });
    if (b.totals) {
      html.push('<tr>' + cell('<b>' + escapeHtml_(b.totalLabel) + '</b>') +
        cell('<b>' + escapeHtml_(money(b.totals.actual)) + '</b>', 'text-align:right') +
        cell('<b>' + escapeHtml_(money(b.totals.planned)) + '</b>', 'text-align:right') +
        cell('<b>' + escapeHtml_(signedPercent_(b.totals.variancePct, cfg.CURRENCY)) + '</b>', 'text-align:right') + '</tr>');
    }
  });
  html.push('</table>');

  html.push('<p style="margin-top:20px">' + escapeHtml_(text.closing) + '</p>');
  html.push('<p>' + escapeHtml_(text.signature) + '</p>');
  html.push('</div>');

  return { subject: subject, body: body, htmlBody: html.join('\n') };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildEmailDraft_, escapeHtml_, clientPeriod_, signedPercent_ };
}
