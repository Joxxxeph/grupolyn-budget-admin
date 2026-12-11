/**
 * Menu and entry points (src/shell/Menu.js, src/shell/Entrypoints.js): the manual tests (MT-xx)
 * that can be simulated, run against in-memory Apps Script doubles.
 * Report generation itself is covered by report.test.js; here generateReport_ is a stub.
 */
const { installAppsScriptStubs } = require('./helpers/appsScriptStubs');
const config = require('../src/Config');
const auth = require('../src/shell/Auth');
const menu = require('../src/shell/Menu');
const entry = require('../src/shell/Entrypoints');

Object.assign(global, config, auth, menu, entry);

const cfg = config.getConfig_();
const UI = cfg.UI;
const T0 = Date.UTC(2026, 11, 11, 15, 0, 0);
const MINUTE = 60000;
const CODE = 'blue-river-42';
const STATS = { categories: 16, significant: 10, warnings: 0 };

const LOCKED_SETUP = [UI.unlock, UI.setup];
const LOCKED = [UI.unlock];
const UNLOCKED = [UI.generate, UI.emailDraft, '---', UI.lock];

let env;
beforeEach(() => {
  env = installAppsScriptStubs();
  jest.spyOn(Date, 'now').mockReturnValue(T0);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  global.generateReport_ = jest.fn(() => ({ sheetName: cfg.REPORT_SHEET, stats: STATS }));
});
afterEach(() => jest.restoreAllMocks());

const adminMenu = () => env.menu(UI.menuTitle);
function configure() { auth.saveAdminCode_(CODE, cfg); }
function unlocked() { configure(); auth.startAdminSession_(cfg, T0); }

describe('onOpen (MT-01)', () => {
  test('no code configured yet: Unlock + Set up', () => {
    menu.onOpen({});
    expect(adminMenu()).toEqual(LOCKED_SETUP);
  });

  test('code configured, no session: only Unlock', () => {
    configure();
    menu.onOpen({});
    expect(adminMenu()).toEqual(LOCKED);
  });

  test('valid session: Generate, Email draft, separator, Lock', () => {
    unlocked();
    menu.onOpen({});
    expect(adminMenu()).toEqual(UNLOCKED);
  });

  test('menu items point to functions that exist as entry points', () => {
    unlocked();
    menu.onOpen({});
    const handlers = env.menus[UI.menuTitle].filter((i) => i.functionName).map((i) => i.functionName);
    env.menus = {};
    menu.buildMenu_(false, false);
    handlers.push(...env.menus[UI.menuTitle].map((i) => i.functionName));
    handlers.forEach((name) => expect(typeof entry[name]).toBe('function'));
  });

  test('restores the template menus via ProsprScript.onOpen(e) (decision P3)', () => {
    const e = { source: 'event' };
    menu.onOpen(e);
    expect(ProsprScript.onOpen).toHaveBeenCalledWith(e);
  });

  test('a failing ProsprScript.onOpen does not take the Admin menu down', () => {
    ProsprScript.onOpen.mockImplementation(() => { throw new Error('library unavailable'); });
    expect(() => menu.onOpen({})).not.toThrow();
    expect(adminMenu()).toEqual(LOCKED_SETUP);
  });

  test('CALL_TEMPLATE_ON_OPEN: false skips the template call', () => {
    const original = global.getConfig_;
    global.getConfig_ = () => Object.assign(original(), { CALL_TEMPLATE_ON_OPEN: false });
    try {
      menu.onOpen({});
      expect(ProsprScript.onOpen).not.toHaveBeenCalled();
    } finally {
      global.getConfig_ = original;
    }
  });

  test('if the admin state cannot be read, it falls back to the locked menu', () => {
    PropertiesService.getScriptProperties = () => { throw new Error('quota'); };
    menu.onOpen({});
    expect(adminMenu()).toEqual(LOCKED_SETUP);
  });
});

describe('setupAdminCode', () => {
  test('asks twice, saves the hash, shows the locked menu without Set up', () => {
    env.answerPrompts({ text: CODE }, { text: CODE });
    entry.setupAdminCode();
    expect(auth.verifyAdminCode_(CODE, cfg)).toBe(true);
    expect(adminMenu()).toEqual(LOCKED);
    expect(env.alerts).toEqual([UI.codeSaved]);
    expect(env.lockReleases).toBe(1);
  });

  test('rejects a code shorter than MIN_CODE_LENGTH', () => {
    env.answerPrompts({ text: '12345' });
    entry.setupAdminCode();
    expect(auth.isAdminCodeConfigured_()).toBe(false);
    expect(env.alerts).toEqual([UI.codeTooShort.replace('{n}', cfg.MIN_CODE_LENGTH)]);
  });

  test('rejects a confirmation that does not match', () => {
    env.answerPrompts({ text: CODE }, { text: CODE + '!' });
    entry.setupAdminCode();
    expect(auth.isAdminCodeConfigured_()).toBe(false);
    expect(env.alerts).toEqual([UI.codesDontMatch]);
  });

  test.each([
    ['first', [{ button: 'CANCEL' }]],
    ['second', [{ text: CODE }, { button: 'CLOSE' }]]
  ])('cancelling the %s prompt saves nothing', (which, answers) => {
    env.answerPrompts(...answers);
    entry.setupAdminCode();
    expect(auth.isAdminCodeConfigured_()).toBe(false);
    expect(env.alerts).toEqual([]);
  });

  test('never overwrites an existing code', () => {
    configure();
    const before = Object.assign({}, env.scriptStore.data);
    env.answerPrompts({ text: 'another-code' }, { text: 'another-code' });
    entry.setupAdminCode();
    expect(env.scriptStore.data).toEqual(before);
    expect(env.prompts).toEqual([]);
    expect(env.alerts).toEqual([UI.alreadyConfigured]);
  });

  test('another setup already in progress: busy, nothing asked', () => {
    env.lockAvailable = false;
    entry.setupAdminCode();
    expect(env.prompts).toEqual([]);
    expect(env.alerts).toEqual([UI.busy]);
  });
});

describe('unlockAdmin', () => {
  beforeEach(configure);

  test('MT-02: right code unlocks, rebuilds the menu once and shows a toast', () => {
    env.answerPrompts({ text: CODE });
    entry.unlockAdmin();
    expect(auth.isAdminSessionValid_(T0)).toBe(true);
    expect(adminMenu()).toEqual(UNLOCKED);
    expect(env.menuBuilds).toBe(1);
    expect(env.toasts.map((t) => t.message)).toEqual([UI.unlocked.replace('{n}', cfg.SESSION_MINUTES)]);
    expect(env.alerts).toEqual([]);
  });

  test('MT-03: wrong code shows a generic message and does not touch the menu', () => {
    env.answerPrompts({ text: 'wrong-code' });
    entry.unlockAdmin();
    expect(auth.isAdminSessionValid_(T0)).toBe(false);
    expect(env.alerts).toEqual([UI.invalidCode]);
    expect(env.menuBuilds).toBe(0);
  });

  test('MT-04: cancelling changes nothing and is not counted as a failure', () => {
    env.answerPrompts({ button: 'CANCEL' });
    entry.unlockAdmin();
    expect(env.alerts).toEqual([]);
    expect(env.userStore().data).toEqual({});
  });

  test('MT-05: the 5th wrong code locks the user out, even for the right code', () => {
    for (let i = 0; i < cfg.MAX_FAILED_ATTEMPTS; i++) env.answerPrompts({ text: 'wrong-' + i });
    for (let i = 0; i < cfg.MAX_FAILED_ATTEMPTS; i++) entry.unlockAdmin();
    const lockedOut = UI.lockedOut.replace('{n}', cfg.LOCKOUT_MINUTES);
    expect(env.alerts).toEqual([...Array(cfg.MAX_FAILED_ATTEMPTS - 1).fill(UI.invalidCode), lockedOut]);

    env.answerPrompts({ text: CODE });
    entry.unlockAdmin();
    expect(env.alerts[env.alerts.length - 1]).toBe(lockedOut);
    expect(env.prompts).toHaveLength(cfg.MAX_FAILED_ATTEMPTS); // no prompt while locked out
    expect(auth.isAdminSessionValid_(T0)).toBe(false);

    Date.now.mockReturnValue(T0 + cfg.LOCKOUT_MINUTES * MINUTE);
    entry.unlockAdmin();
    expect(auth.isAdminSessionValid_(Date.now())).toBe(true);
  });

  test('without a configured code it points to Set up', () => {
    env.scriptStore.deleteProperty('ADMIN_HASH');
    entry.unlockAdmin();
    expect(env.alerts).toEqual([UI.notConfigured]);
    expect(adminMenu()).toEqual(LOCKED_SETUP);
  });
});

describe('lockAdmin (MT-06)', () => {
  test('ends the session, locks the menu, and generating is no longer possible', () => {
    unlocked();
    entry.lockAdmin();
    expect(auth.isAdminSessionValid_(T0)).toBe(false);
    expect(adminMenu()).toEqual(LOCKED);
    expect(env.toasts.map((t) => t.message)).toEqual([UI.locked]);

    entry.generateMonthlyComparisonReport();
    expect(generateReport_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([UI.sessionRequired]);
  });
});

describe('generateMonthlyComparisonReport', () => {
  test('with a session: generates once under the document lock and reports the stats', () => {
    unlocked();
    expect(entry.generateMonthlyComparisonReport()).toEqual({ sheetName: cfg.REPORT_SHEET, stats: STATS });
    expect(generateReport_).toHaveBeenCalledTimes(1);
    expect(generateReport_).toHaveBeenCalledWith(env.activeSpreadsheet, expect.objectContaining({ REPORT_SHEET: cfg.REPORT_SHEET }));
    expect(env.toasts.map((t) => t.message)).toEqual([
      'Report generated: 16 categories, 10 significant variances, 0 warnings.'
    ]);
    expect(env.lockReleases).toBe(1);
  });

  test('MT-07: expired session -> "Admin session required" and the menu re-locks', () => {
    unlocked();
    Date.now.mockReturnValue(T0 + cfg.SESSION_MINUTES * MINUTE);
    entry.generateMonthlyComparisonReport();
    expect(generateReport_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([UI.sessionRequired]);
    expect(adminMenu()).toEqual(LOCKED);
  });

  test('MT-08: run from the editor without a session -> controlled log, nothing generated', () => {
    configure();
    env.withoutUi();
    expect(() => entry.generateMonthlyComparisonReport()).not.toThrow();
    expect(generateReport_).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith(UI.sessionRequired);
  });

  test('another report in progress: busy message, nothing generated', () => {
    unlocked();
    env.lockAvailable = false;
    entry.generateMonthlyComparisonReport();
    expect(generateReport_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([UI.busy]);
  });

  test('a known data/sheet error is shown as-is and the lock is released (MT-12, MT-13)', () => {
    unlocked();
    const message = UI.sourceMissing.replace('{name}', cfg.SOURCE_SHEET);
    generateReport_.mockImplementation(() => {
      const error = new Error(message);
      error.name = 'BudgetReadError';
      throw error;
    });
    entry.generateMonthlyComparisonReport();
    expect(env.alerts).toEqual([message]);
    expect(env.lockReleases).toBe(1);
  });

  test('an unexpected error is logged with its stack and explained in plain words', () => {
    unlocked();
    generateReport_.mockImplementation(() => { throw new TypeError('x is undefined'); });
    entry.generateMonthlyComparisonReport();
    expect(env.alerts).toEqual([UI.unexpectedError.replace('{message}', 'x is undefined')]);
    expect(console.error).toHaveBeenCalled();
    expect(env.lockReleases).toBe(1);
  });
});

describe('createClientEmailDraft', () => {
  const DRAFT = { recipient: 'client@example.com', subject: 'Your monthly budget review: Jan 2025', stats: STATS };
  beforeEach(() => {
    global.createReportDraft_ = jest.fn((ss, c, recipient) => Object.assign({}, DRAFT, { recipient }));
  });
  const done = (email) => UI.draftDone.replace('{email}', email).replace('{subject}', DRAFT.subject);

  test('requires an admin session: nothing is asked or created without it', () => {
    configure();
    entry.createClientEmailDraft();
    expect(env.prompts).toEqual([]);
    expect(createReportDraft_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([UI.sessionRequired]);
  });

  test('asks for the address, creates the draft and remembers the address for this file', () => {
    unlocked();
    env.answerPrompts({ text: '  client@example.com ' });
    entry.createClientEmailDraft();
    expect(ScriptApp.requireScopes).toHaveBeenCalledWith('FULL', [cfg.GMAIL_SCOPE]);
    expect(env.prompts[0].message).toBe(UI.draftPrompt);
    expect(createReportDraft_).toHaveBeenCalledWith(env.activeSpreadsheet, expect.objectContaining({ EMAIL: cfg.EMAIL }), 'client@example.com');
    expect(env.alerts).toEqual([done('client@example.com')]);
    expect(env.documentStore.getProperty('CLIENT_EMAIL')).toBe('client@example.com');
  });

  test('next time, a blank answer reuses the remembered address', () => {
    unlocked();
    env.documentStore.setProperty('CLIENT_EMAIL', 'client@example.com');
    env.answerPrompts({ text: '' });
    entry.createClientEmailDraft();
    expect(env.prompts[0].message).toBe(UI.draftPromptWithLast.replace('{email}', 'client@example.com'));
    expect(createReportDraft_).toHaveBeenCalledWith(env.activeSpreadsheet, expect.anything(), 'client@example.com');
  });

  test('Gmail permission not granted yet: Google\'s prompt ends the run before anything is asked or created', () => {
    unlocked();
    ScriptApp.requireScopes.mockImplementation(() => { throw new Error('Authorization is required to perform that action.'); });
    expect(() => entry.createClientEmailDraft()).toThrow('Authorization is required');
    expect(env.prompts).toEqual([]);
    expect(createReportDraft_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([]); // not swallowed into a "Something went wrong" alert
  });

  test('cancelling creates nothing', () => {
    unlocked();
    env.answerPrompts({ button: 'CANCEL' });
    entry.createClientEmailDraft();
    expect(createReportDraft_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([]);
  });

  test.each([
    ['blank with nothing remembered', '', UI.emailRequired],
    ['not an address', 'client.example.com', UI.invalidEmail.replace('{email}', 'client.example.com')],
    ['two addresses', 'a@x.com, b@y.com', UI.invalidEmail.replace('{email}', 'a@x.com, b@y.com')]
  ])('%s: explains it and creates nothing', (label, answer, message) => {
    unlocked();
    env.answerPrompts({ text: answer });
    entry.createClientEmailDraft();
    expect(createReportDraft_).not.toHaveBeenCalled();
    expect(env.alerts).toEqual([message]);
    expect(env.documentStore.getProperty('CLIENT_EMAIL')).toBeNull();
  });

  test('if the data has warnings, the admin is told to check the report before sending', () => {
    unlocked();
    createReportDraft_.mockReturnValue(Object.assign({}, DRAFT, { stats: { categories: 16, significant: 10, warnings: 2 } }));
    env.answerPrompts({ text: 'client@example.com' });
    entry.createClientEmailDraft();
    expect(env.alerts).toEqual([done('client@example.com') + ' ' + UI.draftWarnings.replace('{n}', 2)]);
  });

  test('a data error (e.g. the source tab was renamed) is shown as-is and nothing is remembered', () => {
    unlocked();
    const message = UI.sourceMissing.replace('{name}', cfg.SOURCE_SHEET);
    createReportDraft_.mockImplementation(() => {
      const error = new Error(message);
      error.name = 'BudgetReadError';
      throw error;
    });
    env.answerPrompts({ text: 'client@example.com' });
    entry.createClientEmailDraft();
    expect(env.alerts).toEqual([message]);
    expect(env.documentStore.getProperty('CLIENT_EMAIL')).toBeNull();
  });
});
