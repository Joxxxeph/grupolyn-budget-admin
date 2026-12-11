/**
 * @file The "Admin" menu.
 * Its content reflects the user's state, but it is only a convenience: every privileged action
 * re-checks the session on the server (requireAdmin_), so a stale menu cannot bypass it.
 */

/**
 * Simple trigger: builds the menu when the spreadsheet opens.
 * Any failure reading the state falls back to the safe default (locked).
 * @param {Object} e open event
 */
function onOpen(e) {
  const cfg = getConfig_();
  let configured = false;
  let unlocked = false;
  try {
    configured = isAdminCodeConfigured_();
    unlocked = configured && isAdminSessionValid_(Date.now());
  } catch (err) {
    console.warn('onOpen: could not read admin state; showing the locked menu.', err);
  }
  buildMenu_(unlocked, configured);

  // Restore the template's own menus, which the previous solution had removed (decision P3).
  if (cfg.CALL_TEMPLATE_ON_OPEN) {
    try {
      ProsprScript.onOpen(e);
    } catch (err) {
      console.warn('onOpen: ProsprScript.onOpen failed; the template menus are unavailable.', err);
    }
  }
}

/**
 * (Re)builds the Admin menu. Re-adding a menu with the same title replaces it.
 * @param {boolean} unlocked the current user has a valid admin session
 * @param {boolean} configured an admin code exists for this file
 */
function buildMenu_(unlocked, configured) {
  const text = getConfig_().UI;
  const menu = SpreadsheetApp.getUi().createMenu(text.menuTitle);
  if (unlocked) {
    menu.addItem(text.generate, 'generateMonthlyComparisonReport')
      .addItem(text.emailDraft, 'createClientEmailDraft')
      .addSeparator()
      .addItem(text.lock, 'lockAdmin');
  } else {
    menu.addItem(text.unlock, 'unlockAdmin');
    if (!configured) menu.addItem(text.setup, 'setupAdminCode');
  }
  menu.addToUi();
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { onOpen, buildMenu_ };
}
