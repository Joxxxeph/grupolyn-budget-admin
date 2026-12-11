/**
 * @file Deployer configuration (bonus, see docs/deployment.md). The deployer is its own Apps Script
 * project, bound to a "LyN Deployment Console" spreadsheet; nothing here reaches client sheets
 * except through the Apps Script API, and only when WRITE_ENABLED is true.
 */
function getDeployConfig_() {
  return {
    // The master library every client project depends on. Fill in after publishing it
    // (docs/deployment.md, step 2). Rollback = set the previous version and run again.
    LIBRARY: { userSymbol: 'LynBudgetCore', libraryId: '', version: 1 },

    MANAGED_PROJECT_TITLE: 'LyN Admin (managed)',

    // Real deployment stays OFF until SPIKE-1 (docs/deployment.md) is validated. Dry runs always work.
    WRITE_ENABLED: false,

    SHEETS: {
      targets: { name: 'Targets', headers: ['Spreadsheet URL or ID', 'Threshold override (optional)'] },
      registry: { name: 'Registry', headers: ['spreadsheetId', 'scriptId', 'libraryVersion', 'contentHash', 'createdAt', 'updatedAt', 'status'] },
      log: { name: 'Log', headers: ['timestamp', 'runId', 'spreadsheetId', 'action', 'dryRun', 'detail'] }
    },

    API_BASE: 'https://script.googleapis.com/v1',
    MAX_RETRIES: 3,                    // only for 429 and 5xx
    BACKOFF_MS: 1000,                  // 1 s, 2 s, 4 s
    TIME_BUDGET_MS: 4.5 * 60 * 1000,   // stop before the 6-minute limit; re-running resumes (done targets are SKIP)
    BACKUP_FOLDER_NAME: 'LyN Deployer Backups'
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getDeployConfig_ };
}
