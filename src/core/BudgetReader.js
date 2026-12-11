/**
 * @file Budget reader: the "Monthly Budget" sheet -> BudgetData (layout: docs/template-structure.md).
 *
 * Read-only by design: it never writes, formats or clears anything.
 * All amounts come from ONE getValues() call over the data block; the period
 * labels come from one getDisplayValues() call. Where things live in the sheet is
 * decided entirely by cfg.SOURCE_LAYOUT (see docs/template-structure.md).
 *
 * Row classification (categoryRule 'labelColumns'), in order:
 *   1. A, B and C empty            -> blank (warning if it still carries amounts)
 *   2. A has text                  -> section header or excluded grand total
 *   3. B starts with "Total "      -> subtotal: closes the open category, used only to validate
 *   4. B has text                  -> new category
 *   5. C has text                  -> item of the open category
 */

/** Layout fields the reader cannot work without. */
function requiredLayoutFields_() {
  return ['firstDataRow', 'lastDataRow', 'sectionCol', 'categoryCol', 'labelCol',
    'plannedCol', 'actualCol', 'categoryRule', 'subtotalPrefix', 'sections'];
}

/**
 * Fails fast when the layout is incomplete, before any read happens.
 * @param {Object} layout cfg.SOURCE_LAYOUT
 * @throws {Error} listing every missing field
 */
function assertLayoutConfigured_(layout) {
  const missing = requiredLayoutFields_().filter((key) => !layout || layout[key] === null || layout[key] === undefined);
  if (missing.length) throw new Error('SOURCE_LAYOUT not configured: ' + missing.join(', '));
  if (layout.categoryRule !== 'labelColumns') {
    throw new Error('Unsupported categoryRule "' + layout.categoryRule + '". Supported: labelColumns.');
  }
}

/**
 * An error whose message is safe and useful to show to the user as-is.
 * @param {string} message
 * @returns {Error}
 */
function budgetReadError_(message) {
  const error = new Error(message);
  error.name = 'BudgetReadError';
  return error;
}

/** "A" -> 1, "F" -> 6, "AA" -> 27. */
function columnIndex_(letters) {
  return String(letters).toUpperCase().split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
}

/** "F3" -> { row: 3, col: 6 }. */
function parseA1_(a1) {
  const match = /^([A-Z]+)(\d+)$/i.exec(String(a1).trim());
  if (!match) throw new Error('Invalid cell reference: ' + a1);
  return { row: Number(match[2]), col: columnIndex_(match[1]) };
}

/** Rounds to cents (local helper: the reader does not depend on the engine). */
function roundCents_(n) {
  const sign = n < 0 ? -1 : 1;
  const value = sign * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
  return value === 0 ? 0 : value;
}

/** Trimmed text of a label cell ('' for empty / non-text). */
function cellLabel_(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** Whether a cell holds no amount at all. */
function isBlankAmount_(value) {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/**
 * Parses an amount cell as returned by getValues().
 * Empty -> 0 (template convention). Numbers pass through. Anything else is a data error.
 * @param {*} value
 * @returns {{value:number, error:(string|null)}}
 */
function parseAmount_(value) {
  if (isBlankAmount_(value)) return { value: 0, error: null };
  if (typeof value === 'number' && isFinite(value)) return { value: value, error: null };
  const text = String(value).trim();
  if (/^#[A-Z0-9/]+[!?]?$/i.test(text)) return { value: 0, error: text }; // #REF!, #N/A, #DIV/0! …
  return { value: 0, error: 'not a number: "' + text + '"' };
}

/** Whether a label matches any of the given regular expressions. */
function matchesAny_(label, patterns) {
  return (patterns || []).some((re) => re.test(label));
}

/**
 * Builds the human-readable period from the selector cells, in one getDisplayValues() call.
 * Display values (not Date objects) avoid time-zone shifts between sheet and script.
 * @returns {{label:string, view:string}}
 */
function readPeriod_(sheet, period) {
  if (!period || period.type !== 'cells') return { label: '', view: '' };
  const keys = ['month', 'year', 'start', 'end', 'view'].filter((k) => period[k]);
  if (!keys.length) return { label: '', view: '' };

  const refs = keys.map((k) => parseA1_(period[k]));
  const top = Math.min.apply(null, refs.map((r) => r.row));
  const left = Math.min.apply(null, refs.map((r) => r.col));
  const bottom = Math.max.apply(null, refs.map((r) => r.row));
  const right = Math.max.apply(null, refs.map((r) => r.col));
  const display = sheet.getRange(top, left, bottom - top + 1, right - left + 1).getDisplayValues();

  const text = {};
  keys.forEach((k, i) => { text[k] = String(display[refs[i].row - top][refs[i].col - left]).trim(); });

  let label = [text.month, text.year].filter(Boolean).join(' ');
  if (text.start && text.end) label += ' (' + text.start + ' – ' + text.end + ')';
  if (text.view) label += ' · View: ' + text.view;
  return { label: label.trim(), view: text.view || '' };
}

/**
 * Reads the source sheet into BudgetData.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} cfg configuration (getConfig_())
 * @returns {{period:string, numberFormat:string, categories:Array<Object>, warnings:string[]}}
 * @throws {Error} BudgetReadError when the sheet is missing or empty; Error when the layout is incomplete
 */
function readBudget_(ss, cfg) {
  const layout = cfg.SOURCE_LAYOUT;
  assertLayoutConfigured_(layout);

  const sheet = ss.getSheetByName(cfg.SOURCE_SHEET);
  if (!sheet) throw budgetReadError_(cfg.UI.sourceMissing.replace('{name}', cfg.SOURCE_SHEET));

  const lastRow = layout.lastDataRow === 'auto' ? sheet.getLastRow() : layout.lastDataRow;
  if (lastRow < layout.firstDataRow) {
    throw budgetReadError_('Sheet "' + cfg.SOURCE_SHEET + '" has no data from row ' + layout.firstDataRow + '. No changes were made.');
  }

  const letters = [layout.sectionCol, layout.categoryCol, layout.labelCol, layout.plannedCol, layout.actualCol];
  const firstCol = Math.min.apply(null, letters.map(columnIndex_));
  const lastCol = Math.max.apply(null, letters.map(columnIndex_));
  const block = sheet.getRange(layout.firstDataRow, firstCol, lastRow - layout.firstDataRow + 1, lastCol - firstCol + 1).getValues();
  const cellOf = (rowValues, letter) => rowValues[columnIndex_(letter) - firstCol];

  const warnings = [];
  const categories = [];
  const headerAmounts = [];      // per category: amounts on its own header row (used when it has no items)
  let sectionType = null;
  let current = null;
  let firstItemRow = null;

  block.forEach((rowValues, i) => {
    const row = layout.firstDataRow + i;
    const sectionLabel = cellLabel_(cellOf(rowValues, layout.sectionCol));
    const categoryLabel = cellLabel_(cellOf(rowValues, layout.categoryCol));
    const itemLabel = cellLabel_(cellOf(rowValues, layout.labelCol));
    const plannedCell = cellOf(rowValues, layout.plannedCol);
    const actualCell = cellOf(rowValues, layout.actualCol);

    // 1. Blank row.
    if (!sectionLabel && !categoryLabel && !itemLabel) {
      if (!isBlankAmount_(plannedCell) || !isBlankAmount_(actualCell)) {
        warnings.push('Row ' + row + ' has amounts but no label; it was ignored.');
      }
      return;
    }

    // 2. Section header or grand total in column A.
    if (sectionLabel) {
      current = null;
      if (Object.prototype.hasOwnProperty.call(layout.sections, sectionLabel)) {
        sectionType = layout.sections[sectionLabel];
      } else if (!matchesAny_(sectionLabel, layout.excludeLabels)) {
        warnings.push('Unrecognised label "' + sectionLabel + '" in ' + layout.sectionCol + row + '; it was ignored.');
      }
      return;
    }

    // 3. Category subtotal ("Total Shelter"): validation only, never summed (no double counting).
    if (layout.subtotalPrefix.test(categoryLabel)) {
      if (!current) {
        warnings.push('"' + categoryLabel + '" in ' + layout.categoryCol + row + ' does not close any category; it was ignored.');
        return;
      }
      const closes = categoryLabel.replace(layout.subtotalPrefix, '').trim();
      if (closes !== current.name) {
        warnings.push('"' + categoryLabel + '" in ' + layout.categoryCol + row + ' closes category "' + current.name + '".');
      }
      const planned = parseAmount_(plannedCell);
      const actual = parseAmount_(actualCell);
      if (planned.error || actual.error) {
        warnings.push('Subtotal of "' + current.name + '" in row ' + row + ' could not be read; it was not validated.');
      } else {
        current.subtotal = { planned: planned.value, actual: actual.value };
      }
      current = null;
      return;
    }

    // 4. New category.
    if (categoryLabel) {
      const override = layout.categoryTypeOverrides && layout.categoryTypeOverrides[categoryLabel];
      if (!override && !sectionType) {
        warnings.push('Category "' + categoryLabel + '" (row ' + row + ') is outside any known section; treated as an expense.');
      }
      current = {
        name: categoryLabel,
        type: override || sectionType || 'expense',
        row: row,
        planned: 0,
        actual: 0,
        items: [],
        subtotal: null,
        dataErrors: []
      };
      categories.push(current);
      headerAmounts.push({ planned: parseAmount_(plannedCell), actual: parseAmount_(actualCell) });
      return;
    }

    // 5. Item.
    if (!current) {
      warnings.push('Item "' + itemLabel + '" in ' + layout.labelCol + row + ' has no category; it was ignored.');
      return;
    }
    const planned = parseAmount_(plannedCell);
    const actual = parseAmount_(actualCell);
    if (planned.error) current.dataErrors.push(layout.plannedCol + row + ' (' + planned.error + ')');
    if (actual.error) current.dataErrors.push(layout.actualCol + row + ' (' + actual.error + ')');
    current.items.push({ name: itemLabel, planned: planned.value, actual: actual.value, row: row });
    if (firstItemRow === null) firstItemRow = row;
  });

  categories.forEach((category, index) => {
    if (category.items.length) {
      // Items are the source of truth; the template subtotal only validates them.
      category.planned = roundCents_(category.items.reduce((sum, item) => sum + item.planned, 0));
      category.actual = roundCents_(category.items.reduce((sum, item) => sum + item.actual, 0));
      const sub = category.subtotal;
      if (sub && !category.dataErrors.length &&
          (Math.abs(sub.planned - category.planned) > cfg.SUBTOTAL_TOLERANCE ||
           Math.abs(sub.actual - category.actual) > cfg.SUBTOTAL_TOLERANCE)) {
        warnings.push('"Total ' + category.name + '" differs from the sum of its items (planned ' +
          sub.planned.toFixed(2) + ' vs ' + category.planned.toFixed(2) + ', actual ' +
          sub.actual.toFixed(2) + ' vs ' + category.actual.toFixed(2) + '); the sum of items was used.');
      }
    } else {
      // No detail: fall back to the subtotal, else to the category's own row.
      const own = category.subtotal || { planned: headerAmounts[index].planned.value, actual: headerAmounts[index].actual.value };
      category.planned = roundCents_(own.planned);
      category.actual = roundCents_(own.actual);
    }
    if (category.type === 'expense' && category.planned < 0) {
      warnings.push('Planned amount of "' + category.name + '" is negative; the variance is measured against its absolute value.');
    }
    if (category.dataErrors.length) {
      warnings.push('"' + category.name + '" has data issues in ' + category.dataErrors.join(', ') + '; it was not analysed.');
    }
  });

  const period = readPeriod_(sheet, layout.period);
  if (period.view && period.view !== 'Current') {
    warnings.push('The template view is "' + period.view + '": income rows show the previous month, expense rows the selected month.');
  }

  return {
    period: period.label,
    numberFormat: firstItemRow === null ? '' : sheet.getRange(firstItemRow, columnIndex_(layout.plannedCol)).getNumberFormat(),
    categories: categories,
    warnings: warnings
  };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { readBudget_, assertLayoutConfigured_, parseAmount_, columnIndex_, parseA1_ };
}
