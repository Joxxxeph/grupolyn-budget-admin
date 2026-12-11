/**
 * @file Admin access: code setup and verification, per-user sessions and lockout.
 *
 * - Only a salted, iterated SHA-256 hash of the code is stored (Script Properties), never the code.
 * - Sessions, failed attempts and lockouts live in User Properties: each editor unlocks for
 *   themselves and nobody inherits someone else's session.
 * - Limit (documented in the README): editors can open the script editor and its properties,
 *   so this is a functional gate inside the sheet, not a security boundary against editors.
 */

/** Property names used by the admin gate. */
function adminPropertyKeys_() {
  return {
    HASH: 'ADMIN_HASH',
    SALT: 'ADMIN_SALT',
    SESSION: 'ADMIN_SESSION_EXP',
    FAILS: 'ADMIN_FAILS',
    LOCK_UNTIL: 'ADMIN_LOCK_UNTIL'
  };
}

/**
 * Error raised when an admin action is attempted without a valid session.
 * @returns {Error}
 */
function authError_() {
  const error = new Error('Admin session required.');
  error.name = 'AuthError';
  return error;
}

/** SHA-256 of a UTF-8 string, as lowercase hex (computeDigest returns signed bytes). */
function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

/**
 * Iterated, salted SHA-256 of the admin code.
 * @param {string} code
 * @param {string} salt
 * @param {number} iterations
 * @returns {string} hex digest
 */
function hashCode_(code, salt, iterations) {
  const input = salt + ':' + code;
  let hex = '';
  for (let i = 0; i < iterations; i++) hex = sha256Hex_(hex + input);
  return hex;
}

/** Compares two strings in time independent of where they first differ. */
function constantTimeEquals_(a, b) {
  const x = String(a);
  const y = String(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** Codes are compared without surrounding whitespace (a stray space is not a different code). */
function normalizeCode_(code) {
  return String(code === null || code === undefined ? '' : code).trim();
}

/** Whether an admin code has been set up for this file. */
function isAdminCodeConfigured_() {
  const props = PropertiesService.getScriptProperties();
  const keys = adminPropertyKeys_();
  return Boolean(props.getProperty(keys.HASH) && props.getProperty(keys.SALT));
}

/**
 * Stores the hash of a new admin code with a fresh random salt.
 * @param {string} code already validated by the caller
 * @param {Object} cfg
 */
function saveAdminCode_(code, cfg) {
  const keys = adminPropertyKeys_();
  const salt = Utilities.getUuid();
  const props = {};
  props[keys.SALT] = salt;
  props[keys.HASH] = hashCode_(normalizeCode_(code), salt, cfg.HASH_ITERATIONS);
  PropertiesService.getScriptProperties().setProperties(props);
}

/**
 * @param {string} code as typed by the user
 * @param {Object} cfg
 * @returns {boolean}
 */
function verifyAdminCode_(code, cfg) {
  const props = PropertiesService.getScriptProperties();
  const keys = adminPropertyKeys_();
  const salt = props.getProperty(keys.SALT);
  const stored = props.getProperty(keys.HASH);
  if (!salt || !stored) return false;
  return constantTimeEquals_(hashCode_(normalizeCode_(code), salt, cfg.HASH_ITERATIONS), stored);
}

/** @param {number} now epoch ms */
function isAdminSessionValid_(now) {
  const expires = Number(PropertiesService.getUserProperties().getProperty(adminPropertyKeys_().SESSION));
  return expires > now;
}

/** Opens a session for the current user and resets their failed attempts. */
function startAdminSession_(cfg, now) {
  const user = PropertiesService.getUserProperties();
  const keys = adminPropertyKeys_();
  user.setProperty(keys.SESSION, String(now + cfg.SESSION_MINUTES * 60000));
  user.deleteProperty(keys.FAILS);
}

/** Ends the current user's session. */
function endAdminSession_() {
  PropertiesService.getUserProperties().deleteProperty(adminPropertyKeys_().SESSION);
}

/** Minutes the current user must still wait after too many failures (0 = not locked out). */
function lockoutMinutesLeft_(now) {
  const until = Number(PropertiesService.getUserProperties().getProperty(adminPropertyKeys_().LOCK_UNTIL));
  return until > now ? Math.ceil((until - now) / 60000) : 0;
}

/**
 * Counts a failed attempt; on reaching the limit, locks the user out and resets the counter.
 * @returns {boolean} true if this attempt triggered a lockout
 */
function registerFailedAttempt_(cfg, now) {
  const user = PropertiesService.getUserProperties();
  const keys = adminPropertyKeys_();
  const fails = Number(user.getProperty(keys.FAILS) || 0) + 1;
  if (fails >= cfg.MAX_FAILED_ATTEMPTS) {
    user.setProperty(keys.LOCK_UNTIL, String(now + cfg.LOCKOUT_MINUTES * 60000));
    user.deleteProperty(keys.FAILS);
    return true;
  }
  user.setProperty(keys.FAILS, String(fails));
  return false;
}

/**
 * Guard for every privileged action. Hiding menu items protects nothing: the check
 * happens here, server-side, on every call. On failure it also re-locks the menu if there is a UI.
 * @throws {Error} AuthError
 */
function requireAdmin_() {
  if (isAdminSessionValid_(Date.now())) return;
  try {
    buildMenu_(false, isAdminCodeConfigured_());
  } catch (e) {
    // No UI context (e.g. run from the script editor): nothing to re-lock.
  }
  throw authError_();
}

// Node/Jest only: Apps Script has no `module`, so this block is skipped there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    adminPropertyKeys_, hashCode_, constantTimeEquals_, normalizeCode_, isAdminCodeConfigured_, saveAdminCode_,
    verifyAdminCode_, isAdminSessionValid_, startAdminSession_, endAdminSession_, lockoutMinutesLeft_,
    registerFailedAttempt_, requireAdmin_, sha256Hex_, authError_
  };
}
