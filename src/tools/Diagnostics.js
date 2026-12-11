/**
 * @file Read-only diagnostics, run by hand from the Apps Script editor
 * (select the function in the toolbar -> Run -> check the Execution log).
 * Nothing here writes to the spreadsheet.
 */

/**
 * Reads "Monthly Budget" exactly as the report does and logs a per-category summary,
 * so the reader can be checked against the real sheet (compare with
 * tests/fixtures/budget-data.sample.json).
 * @returns {Object} the BudgetData that was read
 */
function debugReadBudget() {
  const cfg = getConfig_();
  const data = readBudget_(SpreadsheetApp.getActiveSpreadsheet(), cfg);
  const money = (n) => n.toFixed(2);
  const itemCount = data.categories.reduce((n, c) => n + c.items.length, 0);

  const lines = [
    'Period: ' + data.period,
    'Number format: ' + data.numberFormat,
    'Categories: ' + data.categories.length + ' | Items: ' + itemCount,
    ''
  ];
  data.categories.forEach((c) => {
    lines.push([
      c.name,
      c.type,
      'row ' + c.row,
      'items ' + c.items.length,
      'planned ' + money(c.planned),
      'actual ' + money(c.actual),
      'subtotal ' + (c.subtotal ? money(c.subtotal.planned) + '/' + money(c.subtotal.actual) : '-'),
      c.dataErrors.length ? 'DATA ERRORS: ' + c.dataErrors.join('; ') : 'ok'
    ].join(' | '));
  });
  lines.push('', 'Warnings (' + data.warnings.length + '):');
  data.warnings.forEach((w) => lines.push('- ' + w));

  console.log(lines.join('\n'));
  return data;
}
