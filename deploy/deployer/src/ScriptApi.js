/**
 * @file Minimal client for the Apps Script API (REST) via UrlFetchApp, with retries only for
 * 429 and 5xx. Requires the deployer to use a standard GCP project with the API enabled.
 * https://developers.google.com/apps-script/api/reference/rest
 */

/**
 * @param {Object} cfg deployer configuration
 * @returns {{createProject:Function, getProject:Function, getContent:Function, updateContent:Function}}
 */
function scriptApi_(cfg) {
  const base = cfg.API_BASE + '/projects';
  return {
    /** projects.create with parentId: a NEW project bound to the spreadsheet. */
    createProject: (title, parentId) => apiRequest_(cfg, 'post', base, { title: title, parentId: parentId }),
    getProject: (scriptId) => apiRequest_(cfg, 'get', base + '/' + encodeURIComponent(scriptId)),
    getContent: (scriptId) => apiRequest_(cfg, 'get', base + '/' + encodeURIComponent(scriptId) + '/content'),
    /** projects.updateContent REPLACES all files of the project: only for projects in our registry. */
    updateContent: (scriptId, files) =>
      apiRequest_(cfg, 'put', base + '/' + encodeURIComponent(scriptId) + '/content', { files: files })
  };
}

/** Error carrying the HTTP status, so callers can log it precisely. */
function apiError_(status, body) {
  let message = body;
  try {
    message = JSON.parse(body).error.message;
  } catch (e) {
    // body is not the usual JSON error; keep it as text
  }
  const error = new Error('Apps Script API ' + status + ': ' + String(message).slice(0, 300));
  error.name = 'ApiError';
  error.status = status;
  return error;
}

/**
 * One authenticated JSON request, retried with exponential backoff on 429/5xx.
 * @returns {Object} parsed JSON response
 */
function apiRequest_(cfg, method, url, payload) {
  const options = {
    method: method,
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  };
  if (payload !== undefined) options.payload = JSON.stringify(payload);

  for (let attempt = 0; ; attempt++) {
    const response = UrlFetchApp.fetch(url, options);
    const status = response.getResponseCode();
    const body = response.getContentText();
    if (status >= 200 && status < 300) return body ? JSON.parse(body) : {};
    const retryable = status === 429 || status >= 500;
    if (!retryable || attempt >= cfg.MAX_RETRIES) throw apiError_(status, body);
    Utilities.sleep(cfg.BACKOFF_MS * Math.pow(2, attempt));
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { scriptApi_, apiRequest_, apiError_ };
}
