/** One real CREATE/UPDATE (deploy/deployer/src/Deployment.js) with fake API, registry and backup. */
const plan = require('../../deploy/deployer/src/Plan');
const { getDeployConfig_ } = require('../../deploy/deployer/src/DeployConfig');

Object.assign(global, plan);
const { executeTarget_ } = require('../../deploy/deployer/src/Deployment');

const LIBRARY = { userSymbol: 'LynBudgetCore', libraryId: 'LIB', version: 3 };
const cfg = Object.assign(getDeployConfig_(), { LIBRARY: LIBRARY, WRITE_ENABLED: true });
const SHEET = 'SHEET_ID_0123456789012345678901';
const target = { spreadsheetId: SHEET };
const files = plan.buildClientFiles_([{ name: 'appsscript', type: 'JSON', source: '{}' }], LIBRARY, {});

/** Fake Apps Script API that stores project contents in memory and records every call. */
function fakeApi(options) {
  const opts = options || {};
  const projects = opts.projects || {};
  const calls = [];
  return {
    calls,
    projects,
    createProject: (title, parentId) => {
      calls.push('create');
      projects.NEW = { parentId: parentId, files: [] };
      return { scriptId: 'NEW' };
    },
    getProject: (id) => { calls.push('get ' + id); return { scriptId: id, parentId: projects[id].parentId }; },
    getContent: (id) => { calls.push('getContent ' + id); return { files: projects[id].files }; },
    updateContent: (id, f) => {
      calls.push('update ' + id);
      if (opts.failUpdate) throw new Error('Apps Script API 500: boom');
      projects[id].files = opts.dropManifest ? [] : f;
    }
  };
}

function fakeRegistry(initial) {
  const entries = Object.assign({}, initial);
  const writes = [];
  return {
    entries, writes,
    get: (id) => entries[id] || null,
    upsert: (entry) => { writes.push(Object.assign({}, entry)); entries[entry.spreadsheetId] = entry; }
  };
}

const deps = (api, registry, backups) => ({ cfg: cfg, api: api, registry: registry, backup: (...args) => backups.push(args), now: () => 'NOW' });

test('CREATE: registers the new project BEFORE pushing, then marks it OK', () => {
  const api = fakeApi();
  const registry = fakeRegistry();
  const result = executeTarget_(target, { action: 'CREATE' }, files, 'HASH', deps(api, registry, []));
  expect(result).toEqual({ action: 'CREATE', scriptId: 'NEW', detail: 'Created NEW with LynBudgetCore v3.' });
  expect(api.calls).toEqual(['create', 'update NEW', 'getContent NEW']);
  expect(registry.writes.map((w) => w.status)).toEqual(['CREATED_EMPTY', 'OK']);
  expect(registry.entries[SHEET]).toEqual(expect.objectContaining({ scriptId: 'NEW', contentHash: 'HASH', libraryVersion: '3', status: 'OK' }));
});

test('CREATE whose push fails keeps the scriptId (status ERROR), so the next run updates it instead of creating another', () => {
  const registry = fakeRegistry();
  const result = executeTarget_(target, { action: 'CREATE' }, files, 'HASH', deps(fakeApi({ failUpdate: true }), registry, []));
  expect(result.action).toBe('ERROR');
  expect(result.detail).toBe('CREATE failed: Apps Script API 500: boom');
  expect(registry.entries[SHEET]).toEqual(expect.objectContaining({ scriptId: 'NEW', status: 'ERROR' }));
  expect(plan.planTarget_(target, { ok: true }, registry.get(SHEET), 'HASH').action).toBe('UPDATE');
});

test('UPDATE: checks the parent, backs up the current content, pushes and verifies', () => {
  const api = fakeApi({ projects: { S1: { parentId: SHEET, files: [{ name: 'old' }] } } });
  const registry = fakeRegistry({ [SHEET]: { spreadsheetId: SHEET, scriptId: 'S1', status: 'OK', contentHash: 'OLD' } });
  const backups = [];
  const result = executeTarget_(target, { action: 'UPDATE' }, files, 'HASH', deps(api, registry, backups));
  expect(result.action).toBe('UPDATE');
  expect(api.calls).toEqual(['get S1', 'getContent S1', 'update S1', 'getContent S1']);
  expect(backups).toEqual([[SHEET, 'S1', { files: [{ name: 'old' }] }]]);
  expect(registry.entries[SHEET].contentHash).toBe('HASH');
});

test('UPDATE never touches a project that is not bound to this sheet', () => {
  const api = fakeApi({ projects: { S1: { parentId: 'SOMEONE_ELSES_SHEET', files: [] } } });
  const registry = fakeRegistry({ [SHEET]: { spreadsheetId: SHEET, scriptId: 'S1', status: 'OK' } });
  const backups = [];
  const result = executeTarget_(target, { action: 'UPDATE' }, files, 'HASH', deps(api, registry, backups));
  expect(result.action).toBe('ERROR');
  expect(result.detail).toContain('is not bound to this spreadsheet');
  expect(api.calls).toEqual(['get S1']);
  expect(backups).toEqual([]);
});

test('a push that does not end with the library dependency is reported as a failed verification', () => {
  const api = fakeApi({ dropManifest: true });
  const registry = fakeRegistry();
  const result = executeTarget_(target, { action: 'CREATE' }, files, 'HASH', deps(api, registry, []));
  expect(result.action).toBe('ERROR');
  expect(result.detail).toContain('Verification failed');
  expect(registry.entries[SHEET].status).toBe('ERROR');
});

test('SKIP and ERROR plans are returned untouched, with no API calls', () => {
  const api = fakeApi();
  ['SKIP', 'ERROR'].forEach((action) => {
    expect(executeTarget_(target, { action: action, detail: 'd' }, files, 'HASH', deps(api, fakeRegistry(), [])))
      .toEqual({ action: action, detail: 'd' });
  });
  expect(api.calls).toEqual([]);
});
