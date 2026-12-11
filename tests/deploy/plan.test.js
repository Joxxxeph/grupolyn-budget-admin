/** Deployer planning logic (deploy/deployer/src/Plan.js): pure, no Apps Script services. */
const plan = require('../../deploy/deployer/src/Plan');
const { getDeployConfig_ } = require('../../deploy/deployer/src/DeployConfig');

const ID_A = '1DmWspcWSL1YCqj2PlEOdrbKYMyvpieZKrKParZi1doM';
const ID_B = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
const urlOf = (id) => 'https://docs.google.com/spreadsheets/d/' + id + '/edit?gid=0#gid=0';
const LIBRARY = { userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: 3 };
const BUNDLE = [
  { name: 'appsscript', type: 'JSON', source: JSON.stringify({ timeZone: 'America/Los_Angeles', runtimeVersion: 'V8' }) },
  { name: 'shell/Menu', type: 'SERVER_JS', source: 'function onOpen() {}' }
];

describe('extractSpreadsheetId_', () => {
  test.each([
    [urlOf(ID_A), ID_A],
    ['  ' + ID_A + '  ', ID_A],
    ['https://docs.google.com/spreadsheets/d/' + ID_B, ID_B],
    ['https://docs.google.com/document/d/' + ID_A + '/edit', null],
    ['not a url', null],
    ['', null],
    [null, null]
  ])('%j -> %j', (input, expected) => {
    expect(plan.extractSpreadsheetId_(input)).toBe(expected);
  });
});

describe('parseThresholdOverride_', () => {
  test.each([
    ['', true, null], [null, true, null], [0.2, true, 0.2], ['20%', true, 0.2], ['0.25', true, 0.25],
    [0, false, null], [1.5, false, null], ['abc', false, null], ['-5%', false, null]
  ])('%j -> ok %s, value %j', (raw, ok, value) => {
    expect(plan.parseThresholdOverride_(raw)).toEqual({ ok: ok, value: value });
  });
});

describe('parseTargets_', () => {
  test('accepts URLs and IDs, skips blanks, rejects invalid and duplicate rows with their row number', () => {
    const rows = [
      [urlOf(ID_A), ''],
      ['', ''],
      ['https://example.com/not-a-sheet', ''],
      [ID_A, ''],
      [ID_B, '20%'],
      [urlOf(ID_B).replace(ID_B, '1CxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'), 'lots']
    ];
    const result = plan.parseTargets_(rows, 2);
    expect(result.targets).toEqual([
      { row: 2, spreadsheetId: ID_A, overrides: {} },
      { row: 6, spreadsheetId: ID_B, overrides: { THRESHOLD: 0.2 } }
    ]);
    expect(result.rejected.map((r) => [r.row, r.reason])).toEqual([
      [4, 'Not a Google Sheets URL or ID.'],
      [5, 'Duplicate of row 2.'],
      [7, 'Invalid threshold "lots" (use 0.2 or 20%).']
    ]);
  });
});

describe('validateDeployConfig_', () => {
  test('the shipped config is incomplete until the library is published', () => {
    expect(plan.validateDeployConfig_(getDeployConfig_())).toEqual([
      'LIBRARY.libraryId is empty: publish the library and paste its Script ID.'
    ]);
  });

  test('ships with real deployment disabled (gate G4 / SPIKE-1)', () => {
    expect(getDeployConfig_().WRITE_ENABLED).toBe(false);
  });

  test('a complete config has no problems', () => {
    const cfg = Object.assign(getDeployConfig_(), { LIBRARY: LIBRARY });
    expect(plan.validateDeployConfig_(cfg)).toEqual([]);
  });
});

describe('buildClientFiles_', () => {
  test('pins the library version in the manifest (never HEAD) and adds the client overrides', () => {
    const files = plan.buildClientFiles_(BUNDLE, LIBRARY, { THRESHOLD: 0.2 });
    const manifest = JSON.parse(files.find((f) => f.name === 'appsscript').source);
    expect(manifest.dependencies.libraries).toEqual([
      { userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: '3', developmentMode: false }
    ]);
    expect(manifest.timeZone).toBe('America/Los_Angeles');
    const overrides = files.find((f) => f.name === 'ClientOverrides');
    expect(overrides.source).toContain('function clientOverrides_() {\n  return {"THRESHOLD":0.2};');
    expect(plan.hasLibraryDependency_(files, LIBRARY)).toBe(true);
  });

  test('replaces an older version of the same library and keeps other libraries', () => {
    const bundle = [{ name: 'appsscript', type: 'JSON', source: JSON.stringify({ dependencies: { libraries: [
      { userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: '2', developmentMode: false },
      { userSymbol: 'Other', libraryId: 'X', version: '1' }
    ] } }) }];
    const libs = JSON.parse(plan.buildClientFiles_(bundle, LIBRARY, {})[0].source).dependencies.libraries;
    expect(libs.map((l) => l.userSymbol + '@' + l.version)).toEqual(['Other@1', 'LynBudgetCore@3']);
  });

  test('does not modify the bundle it receives', () => {
    const before = JSON.stringify(BUNDLE);
    plan.buildClientFiles_(BUNDLE, LIBRARY, {});
    expect(JSON.stringify(BUNDLE)).toBe(before);
  });

  test('without a manifest it refuses to build', () => {
    expect(() => plan.buildClientFiles_([BUNDLE[1]], LIBRARY, {})).toThrow('no appsscript manifest');
  });
});

describe('hasLibraryDependency_', () => {
  const files = (lib) => [{ name: 'appsscript', source: JSON.stringify({ dependencies: { libraries: [lib] } }) }];
  test.each([
    [{ userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: '3', developmentMode: false }, true],
    [{ userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: '2', developmentMode: false }, false],
    [{ userSymbol: 'LynBudgetCore', libraryId: 'LIB_ID_1234567890', version: '3', developmentMode: true }, false],
    [{ userSymbol: 'LynBudgetCore', libraryId: 'OTHER', version: '3' }, false]
  ])('%j -> %s', (lib, expected) => {
    expect(plan.hasLibraryDependency_(files(lib), LIBRARY)).toBe(expected);
  });

  test('no manifest -> false', () => {
    expect(plan.hasLibraryDependency_([], LIBRARY)).toBe(false);
  });
});

describe('planTarget_', () => {
  const target = { spreadsheetId: ID_A };
  const ok = { ok: true };
  const entry = (extra) => Object.assign({ spreadsheetId: ID_A, scriptId: 'S1', libraryVersion: '3', contentHash: 'h1', status: 'OK' }, extra);

  test('no access -> ERROR with the reason', () => {
    expect(plan.planTarget_(target, { ok: false, reason: 'Not a Google Sheets file.' }, null, 'h1'))
      .toEqual({ action: 'ERROR', detail: 'Not a Google Sheets file.' });
  });
  test('not in the registry -> CREATE', () => {
    expect(plan.planTarget_(target, ok, null, 'h1').action).toBe('CREATE');
  });
  test('same content hash -> SKIP', () => {
    expect(plan.planTarget_(target, ok, entry(), 'h1')).toEqual({ action: 'SKIP', detail: 'Already up to date (library v3).' });
  });
  test('different content -> UPDATE', () => {
    expect(plan.planTarget_(target, ok, entry(), 'h2').action).toBe('UPDATE');
  });
  test('a previous run that did not finish -> UPDATE, never a second CREATE', () => {
    expect(plan.planTarget_(target, ok, entry({ status: 'CREATED_EMPTY', contentHash: '' }), 'h1').action).toBe('UPDATE');
  });
});

test('summarizeActions_ counts each action', () => {
  expect(plan.summarizeActions_([{ action: 'CREATE' }, { action: 'SKIP' }, { action: 'SKIP' }, { action: 'ERROR' }]))
    .toEqual({ CREATE: 1, UPDATE: 0, SKIP: 2, ERROR: 1 });
});
