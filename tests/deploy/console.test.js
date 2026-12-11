/**
 * Deployment console end to end (deploy/deployer/src/Console.js) with in-memory sheets, Drive and
 * Apps Script API. Covers the dry-run and real-run acceptance criteria.
 */
const crypto = require('crypto');
const build = require('../../deploy/build');

const modules = [
  require('../../deploy/deployer/src/DeployConfig'),
  require('../../deploy/deployer/src/Plan'),
  require('../../deploy/deployer/src/ScriptApi'),
  require('../../deploy/deployer/src/Deployment'),
  require('../../deploy/deployer/src/Console')
];
Object.assign(global, ...modules);
const consoleApi = modules[4];
const baseConfig = modules[0].getDeployConfig_;

const OK_ID = '1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const READONLY_ID = '1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const DOC_ID = '1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const MISSING_ID = '1DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD';
const url = (id) => 'https://docs.google.com/spreadsheets/d/' + id + '/edit';

/** Minimal in-memory sheet: values only, 1-based ranges. */
function fakeSheet(name) {
  const data = [];
  const sheet = {
    data,
    getName: () => name,
    getLastRow: () => data.length,
    setFrozenRows() {},
    getRange(row, col, numRows, numCols) {
      const range = {
        getValues: () => Array.from({ length: numRows || 1 }, (_, i) =>
          Array.from({ length: numCols || 1 }, (__, j) => ((data[row - 1 + i] || [])[col - 1 + j] ?? ''))),
        setValues(values) {
          values.forEach((r, i) => {
            data[row - 1 + i] = data[row - 1 + i] || [];
            r.forEach((v, j) => { data[row - 1 + i][col - 1 + j] = v; });
          });
          return range;
        },
        setFontWeight: () => range
      };
      return range;
    }
  };
  return sheet;
}

let env;
function install(configOverrides) {
  env = { alerts: [], sheets: {}, projects: {}, apiCalls: [], backups: [] };
  const ss = {
    getSheetByName: (n) => env.sheets[n] || null,
    insertSheet: (n) => (env.sheets[n] = fakeSheet(n))
  };
  global.getDeployConfig_ = () => Object.assign(baseConfig(), configOverrides);
  global.shellBundle_ = () => ({ files: build.shellFiles() });
  global.SpreadsheetApp = {
    getActiveSpreadsheet: () => ss,
    getUi: () => ({
      alert: (...args) => { env.alerts.push(args.length > 1 ? args[1] : args[0]); return 'YES'; },
      ButtonSet: { YES_NO: 'YES_NO' },
      Button: { YES: 'YES' }
    })
  };
  global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
  global.Utilities = {
    getUuid: () => 'run12345-xxxx',
    sleep() {},
    formatDate: () => '20261211T100000Z',
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(text, 'utf8').digest(), (b) => (b > 127 ? b - 256 : b))
  };
  global.MimeType = { GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet' };
  global.Session = { getEffectiveUser: () => ({ getEmail: () => 'admin@example.com' }) };
  const files = {
    [OK_ID]: { mime: MimeType.GOOGLE_SHEETS, access: 'OWNER' },
    [READONLY_ID]: { mime: MimeType.GOOGLE_SHEETS, access: 'VIEW' },
    [DOC_ID]: { mime: 'application/vnd.google-apps.document', access: 'OWNER' }
  };
  global.DriveApp = {
    Permission: { OWNER: 'OWNER', EDIT: 'EDIT', VIEW: 'VIEW' },
    getFileById: (id) => {
      if (!files[id]) throw new Error('No item with the given ID could be found.');
      return { getMimeType: () => files[id].mime, getAccess: () => files[id].access };
    },
    getFoldersByName: () => ({ hasNext: () => false }),
    createFolder: () => ({ createFile: (...args) => env.backups.push(args) })
  };
  global.ScriptApp = { getOAuthToken: () => 'TOKEN' };
  // Fake Apps Script API: create / get / getContent / updateContent on in-memory projects.
  global.UrlFetchApp = {
    fetch: (u, options) => {
      env.apiCalls.push(options.method + ' ' + u.replace('https://script.googleapis.com/v1/projects', ''));
      const reply = (body) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(body) });
      const m = u.match(/\/projects(?:\/([^/]+))?(\/content)?$/);
      const payload = options.payload ? JSON.parse(options.payload) : null;
      if (options.method === 'post') {
        const scriptId = 'SCRIPT_' + Object.keys(env.projects).length;
        env.projects[scriptId] = { parentId: payload.parentId, files: [] };
        return reply({ scriptId });
      }
      if (options.method === 'put') { env.projects[m[1]].files = payload.files; return reply({}); }
      return reply(m[2] ? { files: env.projects[m[1]].files } : { scriptId: m[1], parentId: env.projects[m[1]].parentId });
    }
  };
  return ss;
}

function fillTargets(rows) {
  consoleApi.setupConsole();
  env.sheets.Targets.getRange(2, 1, rows.length, 2).setValues(rows);
}

const logRows = () => env.sheets.Log.data.slice(1);
const READY = { LIBRARY: { userSymbol: 'LynBudgetCore', libraryId: 'LIB_SCRIPT_ID', version: 1 } };

test('setupConsole creates Targets, Registry and Log with their headers', () => {
  install();
  consoleApi.setupConsole();
  expect(Object.keys(env.sheets)).toEqual(['Targets', 'Registry', 'Log']);
  expect(env.sheets.Registry.data[0]).toEqual(['spreadsheetId', 'scriptId', 'libraryVersion', 'contentHash', 'createdAt', 'updatedAt', 'status']);
});

test('dry run: invalid URL, no access, not a sheet, missing file and a valid sheet are logged; nothing is written to Google', () => {
  install(READY);
  fillTargets([
    ['https://example.com/budget', ''],
    [url(READONLY_ID), ''],
    [url(DOC_ID), ''],
    [url(MISSING_ID), ''],
    [url(OK_ID), '20%']
  ]);
  expect(consoleApi.runDryRun()).toEqual({ runId: 'run12345', counts: { CREATE: 1, UPDATE: 0, SKIP: 0, ERROR: 4 } });
  expect(logRows().map((r) => [r[2], r[3], r[4], r[5]])).toEqual([
    ['https://example.com/budget', 'ERROR', true, 'Targets row 2: Not a Google Sheets URL or ID.'],
    [READONLY_ID, 'ERROR', true, 'You need edit access (current: VIEW).'],
    [DOC_ID, 'ERROR', true, 'Not a Google Sheets file.'],
    [MISSING_ID, 'ERROR', true, 'File not found or not shared with you.'],
    [OK_ID, 'CREATE', true, 'New managed project bound to the sheet, then push.']
  ]);
  expect(env.apiCalls).toEqual([]);
  expect(env.sheets.Registry.data).toHaveLength(1); // header only
  expect(env.alerts[0]).toBe('Dry run run12345: 1 create, 0 update, 0 skip, 4 error. Details in the Log tab.');
});

test('dry run with the library not yet published reports it as a CONFIG line', () => {
  install();
  fillTargets([[url(OK_ID), '']]);
  consoleApi.runDryRun();
  expect(logRows()[0].slice(3)).toEqual(['CONFIG', true, 'LIBRARY.libraryId is empty: publish the library and paste its Script ID.']);
});

test('real deployment is refused while WRITE_ENABLED is false (gate G4)', () => {
  install(READY);
  fillTargets([[url(OK_ID), '']]);
  expect(consoleApi.runDeployment()).toBeUndefined();
  expect(env.alerts[0]).toContain('Real deployment is disabled');
  expect(env.apiCalls).toEqual([]);
});

test('real run creates and pushes; a second run is SKIP; a new library version is an UPDATE with backup', () => {
  install(Object.assign({ WRITE_ENABLED: true }, READY));
  fillTargets([[url(OK_ID), ''], [url(READONLY_ID), '']]);

  expect(consoleApi.runDeployment().counts).toEqual({ CREATE: 1, UPDATE: 0, SKIP: 0, ERROR: 1 });
  expect(env.apiCalls).toEqual(['post ', 'put /SCRIPT_0/content', 'get /SCRIPT_0/content']);
  expect(env.projects.SCRIPT_0.parentId).toBe(OK_ID);
  expect(env.projects.SCRIPT_0.files.map((f) => f.name)).toContain('ClientOverrides');
  expect(env.sheets.Registry.data[1].slice(0, 3)).toEqual([OK_ID, 'SCRIPT_0', '1']);
  expect(env.sheets.Registry.data[1][6]).toBe('OK');

  env.apiCalls = [];
  expect(consoleApi.runDeployment().counts).toEqual({ CREATE: 0, UPDATE: 0, SKIP: 1, ERROR: 1 });
  expect(env.apiCalls).toEqual([]);

  global.getDeployConfig_ = () => Object.assign(baseConfig(), { WRITE_ENABLED: true, LIBRARY: Object.assign({}, READY.LIBRARY, { version: 2 }) });
  expect(consoleApi.runDeployment().counts).toEqual({ CREATE: 0, UPDATE: 1, SKIP: 0, ERROR: 1 });
  expect(env.apiCalls).toEqual(['get /SCRIPT_0', 'get /SCRIPT_0/content', 'put /SCRIPT_0/content', 'get /SCRIPT_0/content']);
  expect(env.backups).toHaveLength(1);
  expect(env.backups[0][0]).toBe(OK_ID + '_SCRIPT_0_20261211T100000Z.json');
  expect(env.sheets.Registry.data).toHaveLength(2); // still one client row: updated in place
  expect(env.sheets.Registry.data[1][2]).toBe('2');
});
