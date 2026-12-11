/**
 * deploy/build.js: the library and the client-shell bundle are built from src/ and must be valid
 * Apps Script projects on their own. The last test runs the bundled client code in an isolated
 * context, as a managed client project would, against a fake library.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const build = require('../../deploy/build');
const plan = require('../../deploy/deployer/src/Plan');
const { installAppsScriptStubs } = require('../helpers/appsScriptStubs');

const topLevelFunctions = (source) => Array.from(source.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm), (m) => m[1]);

describe('library build', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lyn-library-'));
  const files = build.buildLibrary(out);
  const sources = files.filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(out, f), 'utf8'));
  afterAll(() => fs.rmSync(out, { recursive: true, force: true }));

  test('contains Config, core/ and the public API, nothing from shell/ or tools/', () => {
    expect(files).toEqual([
      'Api.js', 'Config.js', 'appsscript.json',
      'core/BudgetReader.js', 'core/EmailDraft.js', 'core/Report.js', 'core/ReportWriter.js', 'core/VarianceEngine.js'
    ]);
  });

  test('public surface (functions without "_") is exactly the API', () => {
    const names = sources.flatMap(topLevelFunctions);
    expect(names.filter((n) => !n.endsWith('_')).sort()).toEqual(['createEmailDraft', 'generateReport', 'getDefaultConfig']);
    expect(new Set(names).size).toBe(names.length);
  });

  test('uses no Properties/Cache/Lock service: they would be shared by every client', () => {
    sources.forEach((source) => expect(source).not.toMatch(/\b(PropertiesService|CacheService|LockService)\./));
  });
});

describe('client shell bundle', () => {
  const files = build.shellFiles();
  const byName = (name) => files.find((f) => f.name === name);

  test('has the manifest, Config, the shell and the library bridge', () => {
    expect(files.map((f) => f.name)).toEqual(['appsscript', 'Config', 'shell/Auth', 'shell/Entrypoints', 'shell/Menu', 'LibraryBridge']);
  });

  test('does not call the template onOpen (the client bound project already does)', () => {
    expect(byName('Config').source).toContain('CALL_TEMPLATE_ON_OPEN: false');
    expect(byName('Config').source).not.toContain('CALL_TEMPLATE_ON_OPEN: true');
  });

  test('the Gmail scope requested at runtime is the one in the manifest', () => {
    const { getConfig_ } = require('../../src/Config');
    expect(JSON.parse(byName('appsscript').source).oauthScopes).toContain(getConfig_().GMAIL_SCOPE);
  });

  test('requests only the sheet, UI and Gmail scopes (Gmail: the client email draft)', () => {
    expect(JSON.parse(byName('appsscript').source).oauthScopes).toEqual([
      'https://www.googleapis.com/auth/spreadsheets.currentonly',
      'https://www.googleapis.com/auth/script.container.ui',
      'https://mail.google.com/'
    ]);
  });

  test('with the generated overrides, every global name is unique and generateReport_ comes from the bridge', () => {
    const all = plan.buildClientFiles_(files, { userSymbol: 'LynBudgetCore', libraryId: 'L', version: 1 }, {});
    const declared = all.filter((f) => f.type === 'SERVER_JS').flatMap((f) => topLevelFunctions(f.source).map((n) => [n, f.name]));
    const names = declared.map((d) => d[0]);
    expect(new Set(names).size).toBe(names.length);
    expect(declared.find((d) => d[0] === 'generateReport_')[1]).toBe('LibraryBridge');
    expect(declared.find((d) => d[0] === 'createReportDraft_')[1]).toBe('LibraryBridge');
    expect(declared.find((d) => d[0] === 'clientOverrides_')[1]).toBe('ClientOverrides');
  });

  test('ShellBundle.js embeds exactly those files', () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lyn-bundle-')), 'ShellBundle.js');
    build.buildShellBundle(out);
    expect(require(out).shellBundle_().files).toEqual(files);
  });

  test('runs as a managed client project: admin gate local, report delegated to the library with overrides', () => {
    const env = installAppsScriptStubs();
    const library = { generateReport: jest.fn(() => ({ sheetName: 'Monthly Comparison Report', stats: { categories: 16, significant: 9, warnings: 0 } })) };
    const all = plan.buildClientFiles_(files, { userSymbol: 'LynBudgetCore', libraryId: 'L', version: 1 }, { THRESHOLD: 0.2 });
    const context = vm.createContext({
      PropertiesService, Utilities, SpreadsheetApp, LockService, ProsprScript, LynBudgetCore: library,
      console: { log() {}, warn() {}, error() {} }
    });
    all.filter((f) => f.type === 'SERVER_JS').forEach((f) => vm.runInContext(f.source, context, { filename: f.name }));

    context.onOpen({});
    expect(env.menu('Admin')).toEqual(['Unlock admin access…', 'Set up admin code…']);
    expect(ProsprScript.onOpen).not.toHaveBeenCalled();

    context.generateMonthlyComparisonReport(); // no session yet
    expect(library.generateReport).not.toHaveBeenCalled();

    env.answerPrompts({ text: 'client-code-1' }, { text: 'client-code-1' }, { text: 'client-code-1' });
    context.setupAdminCode();
    context.unlockAdmin();
    context.generateMonthlyComparisonReport();
    expect(library.generateReport).toHaveBeenCalledTimes(1);
    const [ss, cfg] = library.generateReport.mock.calls[0];
    expect(ss).toBe(env.activeSpreadsheet);
    expect(cfg.THRESHOLD).toBe(0.2);
    expect(cfg.SOURCE_SHEET).toBe('Monthly Budget');
  });
});
