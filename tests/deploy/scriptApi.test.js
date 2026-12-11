/** Apps Script API client (deploy/deployer/src/ScriptApi.js) against a fake UrlFetchApp. */
const { scriptApi_ } = require('../../deploy/deployer/src/ScriptApi');
const { getDeployConfig_ } = require('../../deploy/deployer/src/DeployConfig');

const cfg = getDeployConfig_();
let requests;
let responses;

function respond(status, body) {
  return { getResponseCode: () => status, getContentText: () => (body === undefined ? '' : JSON.stringify(body)) };
}

beforeEach(() => {
  requests = [];
  responses = [];
  global.ScriptApp = { getOAuthToken: () => 'TOKEN' };
  global.Utilities = { sleep: jest.fn() };
  global.UrlFetchApp = {
    fetch: (url, options) => {
      requests.push({ url: url, options: options });
      return responses.shift() || respond(200, {});
    }
  };
});

test('projects.create: POST with title and parentId, authenticated, errors not thrown by UrlFetch', () => {
  responses.push(respond(200, { scriptId: 'NEW' }));
  expect(scriptApi_(cfg).createProject('LyN Admin (managed)', 'SHEET')).toEqual({ scriptId: 'NEW' });
  expect(requests[0].url).toBe('https://script.googleapis.com/v1/projects');
  expect(requests[0].options).toEqual(expect.objectContaining({
    method: 'post',
    headers: { Authorization: 'Bearer TOKEN' },
    muteHttpExceptions: true,
    payload: JSON.stringify({ title: 'LyN Admin (managed)', parentId: 'SHEET' })
  }));
});

test('get, getContent and updateContent hit the right endpoints', () => {
  const api = scriptApi_(cfg);
  api.getProject('S1');
  api.getContent('S1');
  api.updateContent('S1', [{ name: 'Code', type: 'SERVER_JS', source: '' }]);
  expect(requests.map((r) => r.options.method + ' ' + r.url)).toEqual([
    'get https://script.googleapis.com/v1/projects/S1',
    'get https://script.googleapis.com/v1/projects/S1/content',
    'put https://script.googleapis.com/v1/projects/S1/content'
  ]);
  expect(JSON.parse(requests[2].options.payload)).toEqual({ files: [{ name: 'Code', type: 'SERVER_JS', source: '' }] });
  expect(requests[0].options.payload).toBeUndefined();
});

test('retries 429 and 5xx with exponential backoff, then succeeds', () => {
  responses.push(respond(429, {}), respond(503, {}), respond(200, { ok: true }));
  expect(scriptApi_(cfg).getProject('S1')).toEqual({ ok: true });
  expect(Utilities.sleep.mock.calls).toEqual([[1000], [2000]]);
});

test('gives up after MAX_RETRIES and reports the API message', () => {
  for (let i = 0; i <= cfg.MAX_RETRIES; i++) responses.push(respond(500, { error: { message: 'Backend error' } }));
  expect(() => scriptApi_(cfg).getProject('S1')).toThrow('Apps Script API 500: Backend error');
  expect(requests).toHaveLength(cfg.MAX_RETRIES + 1);
});

test('does not retry client errors (403: API disabled or no permission)', () => {
  responses.push(respond(403, { error: { message: 'User has not enabled the Apps Script API.' } }));
  expect(() => scriptApi_(cfg).createProject('t', 'p')).toThrow(expect.objectContaining({ status: 403 }));
  expect(requests).toHaveLength(1);
  expect(Utilities.sleep).not.toHaveBeenCalled();
});
