/**
 * In-memory doubles of the Apps Script services the shell uses (PropertiesService, Utilities,
 * SpreadsheetApp UI, LockService, ProsprScript), installed on `global` like Apps Script does.
 *
 * - Script and document properties are shared; user properties are per user (`env.switchUser('b')`, MT-15).
 * - Prompts answer from a queue: `env.answerPrompts({ text: '123456' }, { button: 'CANCEL' })`.
 * - `env.withoutUi()` simulates a run from the script editor, where getUi() throws.
 */
const crypto = require('crypto');

function memoryStore() {
  const data = {};
  return {
    data,
    getProperty: (key) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setProperty(key, value) { data[key] = String(value); return this; },
    setProperties(values) { Object.keys(values).forEach((k) => { data[k] = String(values[k]); }); return this; },
    deleteProperty(key) { delete data[key]; return this; }
  };
}

function installAppsScriptStubs() {
  const env = {
    scriptStore: memoryStore(),
    documentStore: memoryStore(),
    userStores: {},
    currentUser: 'a',
    menus: {},
    menuBuilds: 0,
    alerts: [],
    toasts: [],
    prompts: [],
    promptAnswers: [],
    hasUi: true,
    lockAvailable: true,
    lockReleases: 0,
    activeSpreadsheet: null
  };

  env.userStore = () => {
    if (!env.userStores[env.currentUser]) env.userStores[env.currentUser] = memoryStore();
    return env.userStores[env.currentUser];
  };
  env.switchUser = (id) => { env.currentUser = id; };
  env.answerPrompts = (...answers) => { env.promptAnswers.push(...answers); };
  env.withoutUi = () => { env.hasUi = false; };
  /** Labels of the Admin menu as last added to the UI ('---' = separator). */
  env.menu = (title) => (env.menus[title] || []).map((item) => item.label);

  const ui = {
    ButtonSet: { OK_CANCEL: 'OK_CANCEL' },
    Button: { OK: 'OK', CANCEL: 'CANCEL', CLOSE: 'CLOSE' },
    createMenu(title) {
      const items = [];
      const builder = {
        addItem(label, functionName) { items.push({ label, functionName }); return builder; },
        addSeparator() { items.push({ label: '---' }); return builder; },
        addToUi() { env.menus[title] = items; env.menuBuilds++; }
      };
      return builder;
    },
    alert(message) { env.alerts.push(message); return 'OK'; },
    prompt(title, message, buttons) {
      env.prompts.push({ title, message, buttons });
      const answer = env.promptAnswers.shift() || { button: 'CANCEL' };
      return {
        getSelectedButton: () => answer.button || 'OK',
        getResponseText: () => answer.text || ''
      };
    }
  };

  env.activeSpreadsheet = {
    toast(message, title, seconds) { env.toasts.push({ message, title, seconds }); }
  };

  global.PropertiesService = {
    getScriptProperties: () => env.scriptStore,
    getDocumentProperties: () => env.documentStore,
    getUserProperties: () => env.userStore()
  };

  global.Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
    // Like Apps Script: an array of SIGNED bytes (-128..127).
    computeDigest: (algorithm, text) =>
      Array.from(crypto.createHash('sha256').update(String(text), 'utf8').digest(), (b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID()
  };

  global.SpreadsheetApp = {
    getUi() {
      if (!env.hasUi) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.');
      return ui;
    },
    getActiveSpreadsheet: () => env.activeSpreadsheet
  };

  const lock = {
    tryLock: () => env.lockAvailable,
    releaseLock: () => { env.lockReleases++; }
  };
  global.LockService = { getDocumentLock: () => lock, getScriptLock: () => lock };

  global.ProsprScript = { onOpen: jest.fn() };

  // Granular consent: requireScopes shows Google's prompt and ends the run when a scope is missing.
  global.ScriptApp = { AuthMode: { FULL: 'FULL' }, requireScopes: jest.fn() };

  return env;
}

module.exports = { installAppsScriptStubs, memoryStore };
