/**
 * @file Central configuration: the single source of truth for every tunable value
 * (thresholds, source sheet layout, currency formats, admin access policy, UI copy).
 * Business logic reads from here and never hard-codes these values.
 *
 * Layout values come from the template audit; see docs/template-structure.md.
 * Rationale for each value: docs/technical-approach.md.
 */

/**
 * Returns a fresh configuration object on every call, so no caller can mutate shared state.
 * @returns {Object} The full configuration.
 */
function getConfig_() {
  return {
    SOURCE_SHEET: 'Monthly Budget',
    REPORT_SHEET: 'Monthly Comparison Report',
    REPORT_METADATA_KEY: 'lyn.report',
    REPORT_METADATA_VALUE: 'v1',

    // Variance analysis.
    THRESHOLD: 0.15,               // |variance %| >= 15% is significant
    THRESHOLD_INCLUSIVE: true,     // the statement says "15–20 % or more"
    EPSILON: 1e-9,                 // floating-point tolerance at the threshold
    MAX_DRIVERS: 3,                // at most 3 items explain a category
    DRIVER_COVERAGE: 0.8,          // stop once drivers explain 80% of the variance
    DISTRIBUTED_BELOW: 0.5,        // under 50% coverage the variance is "distributed"
    SUBTOTAL_TOLERANCE: 0.01,      // template subtotal vs sum of items

    // Admin access.
    SESSION_MINUTES: 30,
    MAX_FAILED_ATTEMPTS: 5,
    LOCKOUT_MINUTES: 15,
    MIN_CODE_LENGTH: 6,
    HASH_ITERATIONS: 500,
    LOCK_TIMEOUT_MS: 10000,
    CALL_TEMPLATE_ON_OPEN: true,   // also run ProsprScript.onOpen() to restore the template menus
    GMAIL_SCOPE: 'https://mail.google.com/',   // Gmail permission for the client email draft

    // Where the data lives in the source sheet (docs/template-structure.md §9).
    SOURCE_LAYOUT: {
      headerRow: 5,
      firstDataRow: 7,
      lastDataRow: 'auto',                   // sheet.getLastRow()
      sectionCol: 'A',                       // "Income", "Expenses & Debt Service" and grand totals
      categoryCol: 'B',                      // "Shelter" … closed by "Total Shelter"
      labelCol: 'C',                         // line items
      plannedCol: 'D',                       // "Budget" (month)
      actualCol: 'F',                        // "Actual" (month)
      categoryRule: 'labelColumns',          // hierarchy is given by the column, not by styling
      subtotalPrefix: /^Total\s+/i,          // in column B: closes the category; amount used only to validate
      sections: {                            // exact label in column A -> type of the categories below it
        'Income': 'income',
        'Expenses & Debt Service': 'expense'
      },
      categoryTypeOverrides: {               // reported in their own neutral block
        'Savings': 'savings',
        'Debt Repayment': 'savings'
      },
      excludeLabels: [/^Total\b/i, /^Cash Flow Position$/i],   // grand totals in column A
      period: { type: 'cells', month: 'F3', year: 'F2', start: 'H2', end: 'H3', view: 'J2' }
    },

    // Money formatting. The template shows no symbol; USD per docs/template-structure.md §5.
    CURRENCY: {
      symbol: '$',
      thousands: ',',
      decimal: '.',
      numberFormat: '_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)',
      percentFormat: '0.0%'
    },

    // User-facing copy. Placeholders: {n}, {name}, {categories}, {significant}, {warnings}.
    UI: {
      menuTitle: 'Admin',
      unlock: 'Unlock admin access…',
      setup: 'Set up admin code…',
      generate: 'Generate Monthly Comparison Report',
      emailDraft: 'Create client email draft…',
      lock: 'Lock admin access',
      invalidCode: 'Invalid code.',
      lockedOut: 'Too many failed attempts. Try again in {n} minutes.',
      sessionRequired: 'Admin session required. Use Admin › Unlock admin access.',
      busy: 'A report is already being generated. Try again in a moment.',
      noSignificant: 'No significant variances detected.',
      unlocked: 'Admin unlocked for {n} minutes.',
      locked: 'Admin access locked.',
      reportDone: 'Report generated: {categories} categories, {significant} significant variances, {warnings} warnings.',
      sourceMissing: 'Sheet "{name}" not found. No changes were made.',
      foreignReportSheet: 'A sheet named "{name}" exists and was not created by this tool. Rename it and try again.',
      toastTitle: 'Admin',
      unlockTitle: 'Admin access',
      unlockPrompt: 'Enter the admin code:',
      setupTitle: 'Set up admin code',
      setupPrompt: 'Choose an admin code (at least {n} characters):',
      setupConfirmPrompt: 'Enter the same code again:',
      codeTooShort: 'The code must have at least {n} characters. Nothing was saved.',
      codesDontMatch: 'The codes do not match. Nothing was saved.',
      codeSaved: 'Admin code saved. Use Admin › Unlock admin access… to start a session.',
      alreadyConfigured: 'An admin code is already configured. To reset it, the file owner deletes ADMIN_HASH in Extensions › Apps Script › Project Settings › Script properties.',
      notConfigured: 'No admin code is configured yet. Use Admin › Set up admin code… first.',
      unexpectedError: 'Something went wrong: {message}',
      draftTitle: 'Client email draft',
      draftPrompt: "Client's email address:",
      draftPromptWithLast: "Client's email address (leave blank to use {email}):",
      emailRequired: "Enter the client's email address. No draft was created.",
      invalidEmail: '"{email}" is not a valid email address. No draft was created.',
      draftDone: 'Draft ready in Gmail › Drafts, addressed to {email}: "{subject}". Review it and send it from Gmail.',
      draftWarnings: 'Note: the data has {n} warning(s); check the Monthly Comparison Report before sending.'
    },

    // Client email (Admin › Create client email draft…). Placeholders: {period}, {threshold},
    // {actual}, {planned}, {pct}, {direction}. Written for the client, in the template's language.
    EMAIL: {
      subject: 'Your monthly budget review: {period}',
      greeting: 'Hi,',
      intro: 'Here is your budget summary for {period}.',
      bottomLine: 'Overall, spending was {actual} against a plan of {planned} ({pct} {direction} budget).',
      bottomLineOnPlan: 'Overall, spending was {actual}, exactly on plan.',
      bottomLineNoPlan: 'Overall, spending was {actual}.',
      over: 'over',
      under: 'under',
      standoutsTitle: 'What stood out (differences of {threshold} or more)',
      noStandouts: 'Everything stayed within {threshold} of plan this month.',
      overviewTitle: 'Category overview',
      closing: 'Let me know if you would like to go through any of these together.',
      signature: 'Best regards,'
    }
  };
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getConfig_ };
}
