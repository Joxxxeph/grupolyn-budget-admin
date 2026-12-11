/**
 * @file Menu entry points (public functions, no trailing underscore) and their plumbing.
 *
 * Privileged actions go through runAdminAction_; today that is only report generation.
 * Unlock, lock and first-time setup are not privileged by nature: they manage the gate itself.
 */

/** Error types whose message is written for the user and can be shown as-is. */
function isUserFacingError_(error) {
  return Boolean(error) && ['BudgetReadError', 'ReportWriteError'].indexOf(error.name) !== -1;
}

/** Shows an alert; outside a UI context (script editor, triggers) it logs instead. */
function safeAlert_(message) {
  try {
    SpreadsheetApp.getUi().alert(message);
  } catch (e) {
    console.log(message);
  }
}

/** Shows a toast in the spreadsheet; logs if that is not possible. */
function safeToast_(message) {
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(message, getConfig_().UI.toastTitle, 6);
  } catch (e) {
    console.log(message);
  }
}

/** Logs an unexpected error with its stack and tells the user in plain words. */
function reportUnexpected_(action, error) {
  console.error('[' + action + ']', (error && error.stack) || error);
  const message = (error && error.message) || String(error);
  safeAlert_(isUserFacingError_(error) ? message : getConfig_().UI.unexpectedError.replace('{message}', message));
}

/**
 * The only way to run a privileged action: checks the admin session first, then runs `fn`.
 * @param {string} action name for logs
 * @param {function(): *} fn the privileged work
 * @returns {*} fn's result, or undefined if it did not run
 */
function runAdminAction_(action, fn) {
  try {
    requireAdmin_();
    return fn();
  } catch (error) {
    if (error && error.name === 'AuthError') {
      safeAlert_(getConfig_().UI.sessionRequired);
      return undefined;
    }
    reportUnexpected_(action, error);
    return undefined;
  }
}

/** Admin › Generate Monthly Comparison Report. */
function generateMonthlyComparisonReport() {
  return runAdminAction_('generateMonthlyComparisonReport', () => {
    const cfg = getConfig_();
    const lock = LockService.getDocumentLock();
    if (!lock.tryLock(cfg.LOCK_TIMEOUT_MS)) {
      safeAlert_(cfg.UI.busy);
      return undefined;
    }
    try {
      const result = generateReport_(SpreadsheetApp.getActiveSpreadsheet(), cfg);
      safeToast_(cfg.UI.reportDone
        .replace('{categories}', result.stats.categories)
        .replace('{significant}', result.stats.significant)
        .replace('{warnings}', result.stats.warnings));
      return result;
    } finally {
      lock.releaseLock();
    }
  });
}

/** Admin › Unlock admin access… */
function unlockAdmin() {
  const cfg = getConfig_();
  const text = cfg.UI;
  try {
    if (!isAdminCodeConfigured_()) {
      safeAlert_(text.notConfigured);
      buildMenu_(false, false);
      return;
    }
    const wait = lockoutMinutesLeft_(Date.now());
    if (wait > 0) {
      safeAlert_(text.lockedOut.replace('{n}', wait));
      return;
    }
    const ui = SpreadsheetApp.getUi();
    const response = ui.prompt(text.unlockTitle, text.unlockPrompt, ui.ButtonSet.OK_CANCEL);
    if (response.getSelectedButton() !== ui.Button.OK) return; // cancelled: nothing changes

    if (verifyAdminCode_(response.getResponseText(), cfg)) {
      startAdminSession_(cfg, Date.now());
      buildMenu_(true, true);
      safeToast_(text.unlocked.replace('{n}', cfg.SESSION_MINUTES));
    } else {
      const lockedOut = registerFailedAttempt_(cfg, Date.now());
      safeAlert_(lockedOut ? text.lockedOut.replace('{n}', cfg.LOCKOUT_MINUTES) : text.invalidCode);
    }
  } catch (error) {
    reportUnexpected_('unlockAdmin', error);
  }
}

/** Admin › Lock admin access. */
function lockAdmin() {
  try {
    endAdminSession_();
    buildMenu_(false, isAdminCodeConfigured_());
    safeToast_(getConfig_().UI.locked);
  } catch (error) {
    reportUnexpected_('lockAdmin', error);
  }
}

/** Admin › Set up admin code… (only offered, and only allowed, while no code exists). */
function setupAdminCode() {
  const cfg = getConfig_();
  const text = cfg.UI;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(cfg.LOCK_TIMEOUT_MS)) {
    safeAlert_(text.busy);
    return;
  }
  try {
    if (isAdminCodeConfigured_()) {
      safeAlert_(text.alreadyConfigured);
      buildMenu_(false, true);
      return;
    }
    const ui = SpreadsheetApp.getUi();
    const first = ui.prompt(text.setupTitle, text.setupPrompt.replace('{n}', cfg.MIN_CODE_LENGTH), ui.ButtonSet.OK_CANCEL);
    if (first.getSelectedButton() !== ui.Button.OK) return;
    const code = normalizeCode_(first.getResponseText());
    if (code.length < cfg.MIN_CODE_LENGTH) {
      safeAlert_(text.codeTooShort.replace('{n}', cfg.MIN_CODE_LENGTH));
      return;
    }
    const second = ui.prompt(text.setupTitle, text.setupConfirmPrompt, ui.ButtonSet.OK_CANCEL);
    if (second.getSelectedButton() !== ui.Button.OK) return;
    if (normalizeCode_(second.getResponseText()) !== code) {
      safeAlert_(text.codesDontMatch);
      return;
    }
    saveAdminCode_(code, cfg);
    buildMenu_(false, true);
    safeAlert_(text.codeSaved);
  } catch (error) {
    reportUnexpected_('setupAdminCode', error);
  } finally {
    lock.releaseLock();
  }
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    runAdminAction_, generateMonthlyComparisonReport, unlockAdmin, lockAdmin, setupAdminCode,
    safeAlert_, safeToast_, isUserFacingError_
  };
}
