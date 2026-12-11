/**
 * @file The "LyN Deployment Console": menu, sheets (Targets, Registry, Log) and the run loop.
 * This is the only deployer file that talks to Apps Script services directly.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('LyN Deployment')
    .addItem('Set up console sheets', 'setupConsole')
    .addItem('Dry run (no changes)', 'runDryRun')
    .addSeparator()
    .addItem('Deploy to clients…', 'runDeployment')
    .addToUi();
}

/** Creates the Targets, Registry and Log tabs with their headers if they are missing. */
function setupConsole() {
  ensureConsoleSheets_(SpreadsheetApp.getActiveSpreadsheet(), getDeployConfig_());
}

/** Plans every target and logs what WOULD happen. Reads Drive metadata only; writes only to this console. */
function runDryRun() {
  return runDeployment_(false);
}

/** Real deployment: disabled until SPIKE-1; asks for confirmation. */
function runDeployment() {
  const cfg = getDeployConfig_();
  const ui = SpreadsheetApp.getUi();
  if (!cfg.WRITE_ENABLED) {
    ui.alert('Real deployment is disabled (WRITE_ENABLED: false) until SPIKE-1 is validated. See docs/deployment.md. Use "Dry run" meanwhile.');
    return undefined;
  }
  const problems = validateDeployConfig_(cfg);
  if (problems.length) {
    ui.alert('Fix the deployer configuration first:\n- ' + problems.join('\n- '));
    return undefined;
  }
  const answer = ui.alert('Deploy to clients',
    'This creates or updates the managed "' + cfg.MANAGED_PROJECT_TITLE + '" project in every target sheet ' +
    '(library ' + cfg.LIBRARY.userSymbol + ' v' + cfg.LIBRARY.version + '). Continue?', ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return undefined;
  return runDeployment_(true);
}

/**
 * Shared run loop. One failing client never stops the others. Stops before the 6-minute limit;
 * running again resumes, because finished targets are SKIP.
 * @param {boolean} write false = dry run
 */
function runDeployment_(write) {
  const cfg = getDeployConfig_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    SpreadsheetApp.getUi().alert('Another deployment run is in progress.');
    return undefined;
  }
  try {
    const started = Date.now();
    const runId = Utilities.getUuid().slice(0, 8);
    const sheets = ensureConsoleSheets_(ss, cfg);
    const log = [];
    const addLog = (id, action, detail) => log.push([new Date(), runId, id, action, !write, detail]);

    validateDeployConfig_(cfg).forEach((problem) => addLog('', 'CONFIG', problem));
    const parsed = parseTargets_(readTargetRows_(sheets.targets), 2);
    const results = parsed.rejected.map((r) => {
      addLog(r.input, 'ERROR', 'Targets row ' + r.row + ': ' + r.reason);
      return { action: 'ERROR' };
    });

    const registry = sheetRegistry_(sheets.registry);
    const deps = { cfg: cfg, api: scriptApi_(cfg), registry: registry, backup: driveBackup_(cfg), now: () => new Date() };
    const bundleFiles = shellBundle_().files;

    for (let i = 0; i < parsed.targets.length; i++) {
      const target = parsed.targets[i];
      if (Date.now() - started > cfg.TIME_BUDGET_MS) {
        addLog('', 'PAUSED', 'Time budget reached at Targets row ' + target.row + '. Run again to continue.');
        break;
      }
      const files = buildClientFiles_(bundleFiles, cfg.LIBRARY, target.overrides);
      const hash = contentHash_(files);
      const plan = planTarget_(target, checkAccess_(target.spreadsheetId), registry.get(target.spreadsheetId), hash);
      const result = write ? executeTarget_(target, plan, files, hash, deps) : plan;
      results.push(result);
      addLog(target.spreadsheetId, result.action, result.detail);
    }

    appendLog_(sheets.log, log);
    const counts = summarizeActions_(results);
    const summary = (write ? 'Deployment' : 'Dry run') + ' ' + runId + ': ' + counts.CREATE + ' create, ' + counts.UPDATE +
      ' update, ' + counts.SKIP + ' skip, ' + counts.ERROR + ' error. Details in the Log tab.';
    SpreadsheetApp.getUi().alert(summary);
    return { runId: runId, counts: counts };
  } finally {
    lock.releaseLock();
  }
}

/** Returns the three console sheets, creating any that is missing (header row frozen). */
function ensureConsoleSheets_(ss, cfg) {
  const result = {};
  Object.keys(cfg.SHEETS).forEach((key) => {
    const spec = cfg.SHEETS[key];
    let sheet = ss.getSheetByName(spec.name);
    if (!sheet) {
      sheet = ss.insertSheet(spec.name);
      sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    result[key] = sheet;
  });
  return result;
}

/** Targets!A2:B, read in one block. */
function readTargetRows_(sheet) {
  const last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2, 1, last - 1, 2).getValues();
}

/**
 * Registry backed by its sheet: read once, then each upsert writes one row immediately
 * (so a crash mid-run never loses a created scriptId).
 */
function sheetRegistry_(sheet) {
  const columns = ['spreadsheetId', 'scriptId', 'libraryVersion', 'contentHash', 'createdAt', 'updatedAt', 'status'];
  const last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, columns.length).getValues();
  const index = {};
  const entries = {};
  rows.forEach((row, i) => {
    if (!row[0]) return;
    const entry = {};
    columns.forEach((c, j) => { entry[c] = row[j]; });
    entries[row[0]] = entry;
    index[row[0]] = i + 2;
  });
  let nextRow = Math.max(last, 1) + 1;
  return {
    get: (id) => entries[id] || null,
    upsert: (entry) => {
      const row = index[entry.spreadsheetId] || nextRow++;
      index[entry.spreadsheetId] = row;
      entries[entry.spreadsheetId] = entry;
      sheet.getRange(row, 1, 1, columns.length).setValues([columns.map((c) => entry[c])]);
    }
  };
}

/** Appends the run's log lines in one write. */
function appendLog_(sheet, rows) {
  if (!rows.length) return;
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

/**
 * Checks that the target is a Google Sheet the person running the deployer can edit.
 * @returns {{ok:boolean, reason:string=}}
 */
function checkAccess_(spreadsheetId) {
  let file;
  try {
    file = DriveApp.getFileById(spreadsheetId);
  } catch (e) {
    return { ok: false, reason: 'File not found or not shared with you.' };
  }
  if (file.getMimeType() !== MimeType.GOOGLE_SHEETS) return { ok: false, reason: 'Not a Google Sheets file.' };
  const access = file.getAccess(Session.getEffectiveUser().getEmail());
  if (access !== DriveApp.Permission.OWNER && access !== DriveApp.Permission.EDIT) {
    return { ok: false, reason: 'You need edit access (current: ' + access + ').' };
  }
  return { ok: true };
}

/** SHA-256 (hex) of the exact files a client should have: equal hash = nothing to push. */
function contentHash_(files) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(files), Utilities.Charset.UTF_8);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

/** Saves a project's current content as JSON in a Drive folder before it is overwritten. */
function driveBackup_(cfg) {
  return (spreadsheetId, scriptId, content) => {
    const folders = DriveApp.getFoldersByName(cfg.BACKUP_FOLDER_NAME);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(cfg.BACKUP_FOLDER_NAME);
    const stamp = Utilities.formatDate(new Date(), 'UTC', "yyyyMMdd'T'HHmmss'Z'");
    folder.createFile(spreadsheetId + '_' + scriptId + '_' + stamp + '.json', JSON.stringify(content), 'application/json');
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    onOpen, setupConsole, runDryRun, runDeployment, runDeployment_, ensureConsoleSheets_, readTargetRows_,
    sheetRegistry_, appendLog_, checkAccess_, contentHash_, driveBackup_
  };
}
