/**
 * Admin gate primitives (src/shell/Auth.js): hashing, sessions, lockout.
 * Apps Script services are in-memory doubles (tests/helpers/appsScriptStubs.js).
 */
const crypto = require('crypto');
const { installAppsScriptStubs } = require('./helpers/appsScriptStubs');
const config = require('../src/Config');
const auth = require('../src/shell/Auth');
const menu = require('../src/shell/Menu');

Object.assign(global, config, auth, menu);

const cfg = config.getConfig_();
const keys = auth.adminPropertyKeys_();
const T0 = Date.UTC(2026, 11, 11, 15, 0, 0);
const MINUTE = 60000;
const CODE = 'blue-river-42';

let env;
beforeEach(() => {
  env = installAppsScriptStubs();
  jest.spyOn(Date, 'now').mockReturnValue(T0);
});
afterEach(() => jest.restoreAllMocks());

describe('hashCode_', () => {
  test('one iteration is plain SHA-256 of "salt:code", as lowercase hex (signed bytes normalised)', () => {
    const expected = crypto.createHash('sha256').update('salt-1:' + CODE, 'utf8').digest('hex');
    expect(auth.hashCode_(CODE, 'salt-1', 1)).toBe(expected);
  });

  test('is deterministic and depends on code, salt and iterations', () => {
    const base = auth.hashCode_(CODE, 'salt-1', cfg.HASH_ITERATIONS);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(auth.hashCode_(CODE, 'salt-1', cfg.HASH_ITERATIONS)).toBe(base);
    expect(auth.hashCode_(CODE + 'x', 'salt-1', cfg.HASH_ITERATIONS)).not.toBe(base);
    expect(auth.hashCode_(CODE, 'salt-2', cfg.HASH_ITERATIONS)).not.toBe(base);
    expect(auth.hashCode_(CODE, 'salt-1', cfg.HASH_ITERATIONS - 1)).not.toBe(base);
  });
});

describe('constantTimeEquals_', () => {
  test.each([
    ['abc', 'abc', true],
    ['abc', 'abd', false],
    ['abc', 'abcd', false],
    ['', '', true],
    ['', 'a', false]
  ])('%j vs %j -> %s', (a, b, expected) => {
    expect(auth.constantTimeEquals_(a, b)).toBe(expected);
  });
});

describe('admin code storage', () => {
  test('stores a salted hash, never the code itself', () => {
    expect(auth.isAdminCodeConfigured_()).toBe(false);
    auth.saveAdminCode_(CODE, cfg);
    expect(auth.isAdminCodeConfigured_()).toBe(true);
    const stored = env.scriptStore.data;
    expect(Object.keys(stored).sort()).toEqual([keys.HASH, keys.SALT].sort());
    expect(stored[keys.HASH]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(CODE);
  });

  test('each setup uses a new salt, so the same code gives a different hash', () => {
    auth.saveAdminCode_(CODE, cfg);
    const first = Object.assign({}, env.scriptStore.data);
    auth.saveAdminCode_(CODE, cfg);
    expect(env.scriptStore.data[keys.SALT]).not.toBe(first[keys.SALT]);
    expect(env.scriptStore.data[keys.HASH]).not.toBe(first[keys.HASH]);
  });

  test('verifies the right code (ignoring surrounding spaces) and rejects anything else', () => {
    expect(auth.verifyAdminCode_(CODE, cfg)).toBe(false); // nothing configured yet
    auth.saveAdminCode_(CODE, cfg);
    expect(auth.verifyAdminCode_(CODE, cfg)).toBe(true);
    expect(auth.verifyAdminCode_('  ' + CODE + ' ', cfg)).toBe(true);
    expect(auth.verifyAdminCode_(CODE.toUpperCase(), cfg)).toBe(false);
    expect(auth.verifyAdminCode_('', cfg)).toBe(false);
    expect(auth.verifyAdminCode_(null, cfg)).toBe(false);
  });

  test('a half-configured store (hash without salt) counts as not configured', () => {
    env.scriptStore.setProperty(keys.HASH, 'abc');
    expect(auth.isAdminCodeConfigured_()).toBe(false);
    expect(auth.verifyAdminCode_(CODE, cfg)).toBe(false);
  });
});

describe('sessions', () => {
  test('last SESSION_MINUTES and then expire (MT-07)', () => {
    expect(auth.isAdminSessionValid_(T0)).toBe(false);
    auth.startAdminSession_(cfg, T0);
    expect(auth.isAdminSessionValid_(T0 + (cfg.SESSION_MINUTES * MINUTE) - 1)).toBe(true);
    expect(auth.isAdminSessionValid_(T0 + cfg.SESSION_MINUTES * MINUTE)).toBe(false);
  });

  test('ending a session locks immediately', () => {
    auth.startAdminSession_(cfg, T0);
    auth.endAdminSession_();
    expect(auth.isAdminSessionValid_(T0)).toBe(false);
  });

  test('are per user: another editor does not inherit the session (MT-15)', () => {
    auth.startAdminSession_(cfg, T0);
    env.switchUser('b');
    expect(auth.isAdminSessionValid_(T0)).toBe(false);
    env.switchUser('a');
    expect(auth.isAdminSessionValid_(T0)).toBe(true);
  });

  test('a successful unlock clears the failed-attempt counter', () => {
    auth.registerFailedAttempt_(cfg, T0);
    expect(env.userStore().getProperty(keys.FAILS)).toBe('1');
    auth.startAdminSession_(cfg, T0);
    expect(env.userStore().getProperty(keys.FAILS)).toBeNull();
  });
});

describe('lockout (MT-05)', () => {
  test(`locks the user out for LOCKOUT_MINUTES on the MAX_FAILED_ATTEMPTS-th failure`, () => {
    for (let i = 1; i < cfg.MAX_FAILED_ATTEMPTS; i++) {
      expect(auth.registerFailedAttempt_(cfg, T0)).toBe(false);
      expect(auth.lockoutMinutesLeft_(T0)).toBe(0);
    }
    expect(auth.registerFailedAttempt_(cfg, T0)).toBe(true);
    expect(auth.lockoutMinutesLeft_(T0)).toBe(cfg.LOCKOUT_MINUTES);
    expect(auth.lockoutMinutesLeft_(T0 + MINUTE + 1)).toBe(cfg.LOCKOUT_MINUTES - 1);
    expect(auth.lockoutMinutesLeft_(T0 + cfg.LOCKOUT_MINUTES * MINUTE)).toBe(0);
    expect(env.userStore().getProperty(keys.FAILS)).toBeNull(); // counter restarts after a lockout
  });

  test('is per user', () => {
    for (let i = 0; i < cfg.MAX_FAILED_ATTEMPTS; i++) auth.registerFailedAttempt_(cfg, T0);
    env.switchUser('b');
    expect(auth.lockoutMinutesLeft_(T0)).toBe(0);
  });
});

describe('requireAdmin_', () => {
  test('passes with a valid session', () => {
    auth.startAdminSession_(cfg, T0);
    expect(() => auth.requireAdmin_()).not.toThrow();
  });

  test('without a session: throws AuthError and re-locks the menu', () => {
    auth.saveAdminCode_(CODE, cfg);
    expect(() => auth.requireAdmin_()).toThrow(expect.objectContaining({ name: 'AuthError' }));
    expect(env.menu(cfg.UI.menuTitle)).toEqual([cfg.UI.unlock]);
  });

  test('after the session expires it throws too (MT-07)', () => {
    auth.startAdminSession_(cfg, T0);
    Date.now.mockReturnValue(T0 + cfg.SESSION_MINUTES * MINUTE);
    expect(() => auth.requireAdmin_()).toThrow(expect.objectContaining({ name: 'AuthError' }));
  });

  test('without a UI (script editor) it still throws AuthError, not a UI error (MT-08)', () => {
    env.withoutUi();
    expect(() => auth.requireAdmin_()).toThrow(expect.objectContaining({ name: 'AuthError' }));
  });
});
